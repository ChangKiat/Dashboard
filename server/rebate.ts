import { resolvePaymentMethod } from '../agent/config/paymentMethods';
import type {
    PaymentAccount,
    RebateConfig,
    RebateCategoryDef,
    SimpleRebateConfig,
    TieredRebateConfig,
} from '../agent/services/paymentAccountService';
import {
    getPaymentAccountById,
    isSimpleRebateConfig,
    isTieredRebateConfig,
    listActivePaymentAccounts,
} from '../agent/services/paymentAccountService';
import { upsertRebateIncomes } from '../agent/services/incomeService';
import { requireDb } from '../agent/db/client';
import { ownedBy } from '../agent/db/owner';
import { expenses, incomes } from '../agent/db/schema';
import type { ExpenseRow, IncomeRow } from './accountBalances';
import { accountPeriodToDateRange, isDateInRange } from './statementPeriod';
import { parseMonth } from './dateUtils';

export type RebateCategoryResult = {
    category: string;
    spend: number;
    rate: number;
    earned: number;
    cap: number | null;
    remaining: number | null;
    fullyClaimed: boolean;
    requirementMet: boolean;
    requirementNote?: string;
    isDefault?: boolean;
    /** Amount already written as a Cashback income for this period, or null if none. */
    generatedAmount?: number | null;
};

export type RebateEligibleExpense = {
    id: number;
    date: string;
    description: string;
    category: string;
    rebateCategory: string;
    amount: number;
};

export type RebateSummary = {
    month: string;
    periodStart: string;
    periodEnd: string;
    ruleType: 'simple' | 'tiered';
    totalSpend: number;
    minSpendThreshold?: number;
    minSpendMet?: boolean;
    rate?: number;
    activeTier?: { minTotalSpend: number; label: string } | null;
    categories: RebateCategoryResult[];
    totalEarned: number;
    eligibleExpenses: RebateEligibleExpense[];
};

function parseAmount(value: string): number {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : 0;
}

function roundMoney(value: number): number {
    return Math.round(value * 100) / 100;
}

function matchesAccount(stored: string | null | undefined, accountName: string): boolean {
    if (!stored) return false;
    return resolvePaymentMethod(stored) === accountName;
}

function getFundedExpenseIds(incomeRows: IncomeRow[]): Set<number> {
    const funded = new Set<number>();
    for (const income of incomeRows) {
        if (income.category === 'Account transfer' && income.expenseId != null) {
            funded.add(income.expenseId);
        }
    }
    return funded;
}

/** Account transfer-outs from the credit card (non-investment destinations) as synthetic spend. */
function transferOutsAsSpend(
    account: PaymentAccount,
    incomeRows: IncomeRow[],
    range: { start: string; end: string },
    accountsByName: Map<string, PaymentAccount>
): ExpenseRow[] {
    const rows: ExpenseRow[] = [];
    for (const income of incomeRows) {
        if (income.category !== 'Account transfer') continue;
        if (!matchesAccount(income.fromPaymentMethod, account.name)) continue;
        if (!isDateInRange(income.date, range)) continue;

        const destName = income.paymentMethod
            ? resolvePaymentMethod(income.paymentMethod)
            : null;
        if (!destName) continue;

        const destAccount = accountsByName.get(destName.toLowerCase());
        if (destAccount?.accountType === 'investment') continue;

        const transferFee = income.transferFee ? parseAmount(String(income.transferFee)) : 0;
        const totalOut = parseAmount(income.amount) + transferFee;

        rows.push({
            id: -income.id,
            date: income.date,
            amount: String(totalOut),
            category: destName,
            description: income.description || '',
            paymentMethod: account.name,
        });
    }
    return rows;
}

function filterPeriodExpenses(
    account: PaymentAccount,
    expenseRows: ExpenseRow[],
    incomeRows: IncomeRow[],
    month: string,
    fundedExpenseIds: Set<number>,
    accountsByName: Map<string, PaymentAccount>
): { start: string; end: string; periodExpenses: ExpenseRow[] } {
    const { start, end } = accountPeriodToDateRange(account, month);
    const fromExpenses = expenseRows.filter(
        (expense) =>
            !fundedExpenseIds.has(expense.id) &&
            matchesAccount(expense.paymentMethod, account.name) &&
            isDateInRange(expense.date, { start, end })
    );
    const fromTransfers = transferOutsAsSpend(account, incomeRows, { start, end }, accountsByName);
    return { start, end, periodExpenses: [...fromExpenses, ...fromTransfers] };
}

function buildEligibleExpenses(
    periodExpenses: ExpenseRow[],
    config: RebateConfig
): RebateEligibleExpense[] {
    return periodExpenses
        .map((expense) => {
            const rebateCategory = resolveRebateCategory(expense, config);
            if (!rebateCategory) return null;
            return {
                id: expense.id,
                date: expense.date,
                description: expense.description,
                category: expense.category,
                rebateCategory,
                amount: roundMoney(parseAmount(expense.amount)),
            };
        })
        .filter((e): e is RebateEligibleExpense => e != null)
        .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
}

function getDefaultCategoryName(config: RebateConfig): string | null {
    const cats =
        config.ruleType === 'tiered'
            ? config.categories
            : config.categories && config.categories.length > 0
              ? config.categories
              : config.rebateCategories.map((name) => ({ name, isDefault: false as boolean | undefined }));
    const found = cats.find((c) => c.isDefault);
    return found?.name ?? null;
}

function applyCap(rawEarned: number, cap: number | null): {
    earned: number;
    remaining: number | null;
    fullyClaimed: boolean;
} {
    if (cap == null) {
        return { earned: roundMoney(rawEarned), remaining: null, fullyClaimed: false };
    }
    const earned = roundMoney(Math.min(rawEarned, cap));
    return {
        earned,
        remaining: roundMoney(Math.max(0, cap - earned)),
        fullyClaimed: earned >= cap,
    };
}

// Word order in a multi-word keyword shouldn't matter (e.g. "Reload TNG" should also match "TNG Reload").
function matchesKeyword(searchText: string, keyword: string): boolean {
    const words = keyword.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return false;
    return words.every((word) => searchText.includes(word));
}

function resolveRebateCategory(expense: ExpenseRow, config: RebateConfig): string | null {
    const descriptionRules = config.descriptionRules ?? [];
    // Include category (destination account for transfers) so keyword rules like "Shopee" match.
    const searchText = `${expense.description} ${expense.category}`.toLowerCase();
    for (const rule of descriptionRules) {
        if (rule.expenseCategory && rule.expenseCategory !== expense.category) continue;
        if (rule.keywords.some((kw) => matchesKeyword(searchText, kw))) {
            return rule.rebateCategory;
        }
    }
    const mapped = config.categoryMappings[expense.category];
    if (mapped) return mapped;
    return getDefaultCategoryName(config);
}

function computeSimpleRebate(
    account: PaymentAccount,
    config: SimpleRebateConfig,
    expenseRows: ExpenseRow[],
    incomeRows: IncomeRow[],
    month: string,
    fundedExpenseIds: Set<number>,
    accountsByName: Map<string, PaymentAccount>
): RebateSummary {
    const { start, end, periodExpenses } = filterPeriodExpenses(
        account,
        expenseRows,
        incomeRows,
        month,
        fundedExpenseIds,
        accountsByName
    );

    const totalSpend = periodExpenses.reduce((sum, e) => sum + parseAmount(e.amount), 0);
    const minSpendMet = totalSpend >= config.minSpendThreshold;
    const baseRate = minSpendMet ? config.highRate : config.lowRate;

    const spendByRebateCategory = new Map<string, number>();
    const categoryDefs: Array<{
        name: string;
        cap: number | null;
        isDefault?: boolean;
        fixedRate?: number;
    }> =
        config.categories && config.categories.length > 0
            ? config.categories
            : config.rebateCategories.map((name) => ({ name, cap: config.categoryCap as number | null }));

    for (const cat of categoryDefs) {
        spendByRebateCategory.set(cat.name, 0);
    }

    for (const expense of periodExpenses) {
        const rebateCategory = resolveRebateCategory(expense, config);
        if (!rebateCategory) continue;
        if (!spendByRebateCategory.has(rebateCategory)) continue;
        spendByRebateCategory.set(
            rebateCategory,
            (spendByRebateCategory.get(rebateCategory) ?? 0) + parseAmount(expense.amount)
        );
    }

    const categories: RebateCategoryResult[] = categoryDefs.map((catDef) => {
        const spend = spendByRebateCategory.get(catDef.name) ?? 0;
        const rate = catDef.fixedRate != null ? catDef.fixedRate : baseRate;
        const rawEarned = spend * rate;
        const { earned, remaining, fullyClaimed } = applyCap(rawEarned, catDef.cap);
        return {
            category: catDef.name,
            spend: roundMoney(spend),
            rate,
            earned,
            cap: catDef.cap,
            remaining,
            fullyClaimed,
            requirementMet: true,
            isDefault: catDef.isDefault === true,
        };
    });

    return {
        month,
        periodStart: start,
        periodEnd: end,
        ruleType: 'simple',
        totalSpend: roundMoney(totalSpend),
        minSpendThreshold: config.minSpendThreshold,
        minSpendMet,
        rate: baseRate,
        categories,
        totalEarned: roundMoney(categories.reduce((sum, c) => sum + c.earned, 0)),
        eligibleExpenses: buildEligibleExpenses(periodExpenses, config),
    };
}

function checkTieredRequirements(
    catDef: RebateCategoryDef,
    spendByExpenseCategory: Map<string, number>,
    totalCategorySpend: number
): { met: boolean; note?: string } {
    if (catDef.minSpendPerMapping != null) {
        const mappedExpenseCats = [...spendByExpenseCategory.keys()];
        if (mappedExpenseCats.length === 0) {
            return { met: false, note: 'No mapped spend' };
        }
        for (const expenseCat of mappedExpenseCats) {
            const subSpend = spendByExpenseCategory.get(expenseCat) ?? 0;
            if (subSpend < catDef.minSpendPerMapping) {
                return {
                    met: false,
                    note: `Need RM${catDef.minSpendPerMapping} in ${expenseCat} (have RM${roundMoney(subSpend)})`,
                };
            }
        }
    }
    if (catDef.minTotalSpend != null && totalCategorySpend < catDef.minTotalSpend) {
        return {
            met: false,
            note: `Need RM${catDef.minTotalSpend} total (have RM${roundMoney(totalCategorySpend)})`,
        };
    }
    return { met: true };
}

function formatTierLabel(minTotalSpend: number, tiers: TieredRebateConfig['tiers']): string {
    const sorted = [...tiers].sort((a, b) => b.minTotalSpend - a.minTotalSpend);
    const idx = sorted.findIndex((t) => t.minTotalSpend === minTotalSpend);
    if (idx < 0) return `RM${minTotalSpend.toLocaleString()}+ tier`;
    const nextHigher = sorted[idx - 1];
    if (nextHigher) {
        return `RM${minTotalSpend.toLocaleString()}–RM${(nextHigher.minTotalSpend - 0.01).toLocaleString('en-MY', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} tier`;
    }
    return `RM${minTotalSpend.toLocaleString()}+ tier`;
}

function computeTieredRebate(
    account: PaymentAccount,
    config: TieredRebateConfig,
    expenseRows: ExpenseRow[],
    incomeRows: IncomeRow[],
    month: string,
    fundedExpenseIds: Set<number>,
    accountsByName: Map<string, PaymentAccount>
): RebateSummary {
    const { start, end, periodExpenses } = filterPeriodExpenses(
        account,
        expenseRows,
        incomeRows,
        month,
        fundedExpenseIds,
        accountsByName
    );

    const totalSpend = periodExpenses.reduce((sum, e) => sum + parseAmount(e.amount), 0);
    const sortedTiers = [...config.tiers].sort((a, b) => b.minTotalSpend - a.minTotalSpend);
    const activeTierDef = sortedTiers.find((t) => totalSpend >= t.minTotalSpend) ?? null;

    const spendByRebateCategory = new Map<string, number>();
    const spendByRebateAndExpense = new Map<string, Map<string, number>>();

    for (const cat of config.categories) {
        spendByRebateCategory.set(cat.name, 0);
        spendByRebateAndExpense.set(cat.name, new Map());
    }

    for (const expense of periodExpenses) {
        const rebateCategory = resolveRebateCategory(expense, config);
        if (!rebateCategory) continue;
        const amount = parseAmount(expense.amount);
        spendByRebateCategory.set(
            rebateCategory,
            (spendByRebateCategory.get(rebateCategory) ?? 0) + amount
        );
        const subMap = spendByRebateAndExpense.get(rebateCategory) ?? new Map<string, number>();
        subMap.set(expense.category, (subMap.get(expense.category) ?? 0) + amount);
        spendByRebateAndExpense.set(rebateCategory, subMap);
    }

    const categories: RebateCategoryResult[] = config.categories.map((catDef) => {
        const spend = spendByRebateCategory.get(catDef.name) ?? 0;
        const rate =
            catDef.fixedRate != null ? catDef.fixedRate : (activeTierDef?.rates[catDef.name] ?? 0);
        const subMap = spendByRebateAndExpense.get(catDef.name) ?? new Map();
        const { met, note } = checkTieredRequirements(catDef, subMap, spend);
        const rawEarned = met ? spend * rate : 0;
        const { earned, remaining, fullyClaimed } = applyCap(rawEarned, catDef.cap);
        return {
            category: catDef.name,
            spend: roundMoney(spend),
            rate,
            earned,
            cap: catDef.cap,
            remaining,
            fullyClaimed,
            requirementMet: met,
            requirementNote: met ? undefined : note,
            isDefault: catDef.isDefault === true,
        };
    });

    return {
        month,
        periodStart: start,
        periodEnd: end,
        ruleType: 'tiered',
        totalSpend: roundMoney(totalSpend),
        activeTier: activeTierDef
            ? {
                  minTotalSpend: activeTierDef.minTotalSpend,
                  label: formatTierLabel(activeTierDef.minTotalSpend, config.tiers),
              }
            : null,
        categories,
        totalEarned: roundMoney(categories.reduce((sum, c) => sum + c.earned, 0)),
        eligibleExpenses: buildEligibleExpenses(periodExpenses, config),
    };
}

export function computeRebate(
    account: PaymentAccount,
    config: RebateConfig,
    expenseRows: ExpenseRow[],
    incomeRows: IncomeRow[],
    month: string,
    fundedExpenseIds: Set<number>,
    accountsByName: Map<string, PaymentAccount>
): RebateSummary {
    if (isTieredRebateConfig(config)) {
        return computeTieredRebate(
            account,
            config,
            expenseRows,
            incomeRows,
            month,
            fundedExpenseIds,
            accountsByName
        );
    }
    return computeSimpleRebate(
        account,
        config,
        expenseRows,
        incomeRows,
        month,
        fundedExpenseIds,
        accountsByName
    );
}

export async function computeAccountRebate(
    accountId: number,
    month?: string
): Promise<RebateSummary | null> {
    const account = await getPaymentAccountById(accountId);
    if (!account || account.accountType !== 'credit' || !account.rebateConfig?.enabled) {
        return null;
    }

    const resolvedMonth = month && /^\d{4}-\d{2}$/.test(month) ? month : parseMonth().month;
    const config = account.rebateConfig;

    const db = requireDb();
    const [expenseDbRows, incomeDbRows, accounts] = await Promise.all([
        db.select().from(expenses).where(ownedBy(expenses)),
        db.select().from(incomes).where(ownedBy(incomes)),
        listActivePaymentAccounts(),
    ]);

    const expenseRows: ExpenseRow[] = expenseDbRows.map((row) => ({
        id: row.id,
        date: row.date,
        amount: String(row.amount),
        category: row.category,
        description: row.description,
        paymentMethod: row.paymentMethod,
    }));
    const incomeRows: IncomeRow[] = incomeDbRows.map((row) => ({
        id: row.id,
        date: row.date,
        amount: String(row.amount),
        category: row.category,
        description: row.description,
        paymentMethod: row.paymentMethod,
        fromPaymentMethod: row.fromPaymentMethod,
        expenseId: row.expenseId,
        transferFee: row.transferFee != null ? String(row.transferFee) : null,
    }));
    const fundedExpenseIds = getFundedExpenseIds(incomeRows);
    const accountsByName = new Map(accounts.map((a) => [a.name.toLowerCase(), a]));

    const summary = computeRebate(
        account,
        config,
        expenseRows,
        incomeRows,
        resolvedMonth,
        fundedExpenseIds,
        accountsByName
    );

    const generatedByCategory = new Map<string, number>();
    for (const row of incomeDbRows) {
        if (
            row.rebateAccountId === account.id &&
            row.rebatePeriodMonth === resolvedMonth &&
            row.rebateCategory
        ) {
            generatedByCategory.set(row.rebateCategory, parseAmount(String(row.amount)));
        }
    }

    return {
        ...summary,
        categories: summary.categories.map((c) => ({
            ...c,
            generatedAmount: generatedByCategory.get(c.category) ?? null,
        })),
    };
}

/** `amountOverrides` replaces the computed earned value per category (e.g. to match the bank statement). */
export async function computeAndSyncRebate(
    accountId: number,
    month?: string,
    amountOverrides: Map<string, number> = new Map()
): Promise<RebateSummary | null> {
    const summary = await computeAccountRebate(accountId, month);
    if (!summary) return null;

    const account = await getPaymentAccountById(accountId);
    if (!account) return null;

    const resolvedMonth = month && /^\d{4}-\d{2}$/.test(month) ? month : parseMonth().month;

    const amounts = summary.categories.map((c) => ({
        category: c.category,
        earned: roundMoney(amountOverrides.get(c.category) ?? c.earned),
    }));

    await upsertRebateIncomes(account.id, account.name, resolvedMonth, summary.periodEnd, amounts);

    return {
        ...summary,
        categories: summary.categories.map((c, i) => ({
            ...c,
            generatedAmount: amounts[i].earned > 0 ? amounts[i].earned : null,
        })),
    };
}
