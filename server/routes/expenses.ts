import { Router } from 'express';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { requireDb } from '../../agent/db/client';
import { ownedBy } from '../../agent/db/owner';
import { expenses, fixedExpenses } from '../../agent/db/schema';
import {
    addFixedExpense,
    appendExpense,
    deactivateFixedExpenseById,
    deleteExpense,
    getActiveFixedExpenses,
    getSpendingReimbursements,
    getSpendingSummary,
    updateExpense,
    updateFixedExpenseById,
    type TripLeg,
} from '../../agent/services/expenseService';
import {
    getLatestExchangeRate,
    getTripById,
} from '../../agent/services/tripService';
import {
    appendReimbursements,
    deleteInvestmentFundingTransfer,
    fundingDestination,
    getIncomesByExpenseIds,
    isIncomeInputError,
    isInvestmentCategory,
    isOtherCategory,
    normalizeOtherAccounts,
    upsertInvestmentFundingTransfer,
    validateFundingAccounts,
} from '../../agent/services/incomeService';
import { enumerateDates, parseDateRange, parseMonth, parseMonthOrRange } from '../dateUtils';
import { getDailyCashflow, getMonthlyCashflow, monthsEndingAt } from '../monthlyCashflow';
import {
    enrichExpenseTransactions,
    groupExpensesByDateNet,
    groupFixedExpensesByCategory,
} from '../aggregators';
import { loadExpenseCategories, resolveCategory, upsertBudget } from '../../agent/config/expenseCategories';
import { resolvePaymentMethod } from '../../agent/config/paymentMethods';
import { getSalaryAfterTax } from '../../agent/services/financeSettings';
import {
    isDayOfMonth,
    isNonEmptyString,
    isNonNegativeNumber,
    isPositiveNumber,
    isValidDate,
    parseIdParam,
    unknownAccountError,
} from '../validation';
import {
    completeLoan,
    parseLoanMethod,
    type FixedExpenseLoanFields,
} from '../../agent/services/loanService';
import {
    attachHoldingContributionStatus,
    contributeDueFixedExpenses,
    contributeFixedExpense,
    resolveContributionHolding,
} from '../../agent/services/fixedContributionService';
import { getBillsTimeline, logMissedBill } from '../billsTimeline';
import { logMissedLoanPayment } from '../dailyJobs';

const router = Router();

function isLoanCategory(category: string): boolean {
    return category.trim().toLowerCase() === 'loan';
}

const INTERVAL_DAYS_ERROR = 'Repeat every must be a whole number of days from 1 to 3650';
const INTERVAL_START_ERROR = 'Pick the first payment date for a bill that repeats every N days';

function isIntervalDays(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 3650;
}

/** Loan installments and unit trust buys are worked out per month, so they stay on a day of the month. */
function intervalNotAllowedError(category: string, instrumentId: number | null): string | null {
    if (isLoanCategory(category)) return 'A Loan bill repeats monthly, not every N days';
    if (instrumentId != null) return 'A bill linked to a unit trust holding repeats monthly, not every N days';
    return null;
}

function parseLoanFields(
    body: Record<string, unknown>
): { loan?: FixedExpenseLoanFields | null; error?: string } {
    const hasLoanKeys =
        body.loanMethod !== undefined ||
        body.originalPrincipal !== undefined ||
        body.remainingPrincipal !== undefined ||
        body.annualRatePct !== undefined ||
        body.tenureMonths !== undefined ||
        body.loanStartDate !== undefined;
    if (!hasLoanKeys) return {};

    if (body.loanMethod === null || body.loanMethod === '') {
        return { loan: null };
    }

    const method = parseLoanMethod(typeof body.loanMethod === 'string' ? body.loanMethod : null);
    if (!method) {
        return { error: 'Loan method must be reducing, flat, or included' };
    }

    let loanStartDate: string | null = null;
    if (body.loanStartDate != null && body.loanStartDate !== '') {
        if (!isValidDate(body.loanStartDate)) {
            return { error: 'Invalid loan start date' };
        }
        loanStartDate = body.loanStartDate;
    }

    if (method === 'included') {
        if (!isNonNegativeNumber(body.remainingPrincipal)) {
            return { error: 'Remaining principal must be 0 or more' };
        }
        const remaining = body.remainingPrincipal;
        const original = isPositiveNumber(body.originalPrincipal)
            ? body.originalPrincipal
            : remaining;
        let tenureMonths: number | null = null;
        if (body.tenureMonths != null && body.tenureMonths !== '') {
            if (!isPositiveNumber(body.tenureMonths) || !Number.isInteger(body.tenureMonths)) {
                return { error: 'Tenure must be a positive integer' };
            }
            tenureMonths = body.tenureMonths;
        }
        return {
            loan: {
                loanMethod: method,
                originalPrincipal: original,
                remainingPrincipal: remaining,
                annualRatePct: null,
                tenureMonths,
                loanStartDate: null,
            },
        };
    }

    if (!isPositiveNumber(body.originalPrincipal)) {
        return { error: 'Original principal must be a positive number' };
    }
    if (!isNonNegativeNumber(body.remainingPrincipal)) {
        return { error: 'Remaining principal must be 0 or more' };
    }
    if (!isNonNegativeNumber(body.annualRatePct)) {
        return { error: 'Annual rate must be 0 or more' };
    }
    if (!isPositiveNumber(body.tenureMonths) || !Number.isInteger(body.tenureMonths)) {
        return { error: 'Tenure must be a positive integer' };
    }

    return {
        loan: {
            loanMethod: method,
            originalPrincipal: body.originalPrincipal,
            remainingPrincipal: body.remainingPrincipal,
            annualRatePct: body.annualRatePct,
            tenureMonths: body.tenureMonths,
            loanStartDate,
        },
    };
}

function parseOptionalInstrumentId(value: unknown): number | null | undefined | 'invalid' {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
    return 'invalid';
}

async function applyHoldingDestination(
    category: string,
    instrumentId: number | null | undefined,
    toInvestmentAccount: string | null
): Promise<{ instrumentId: number | null; toInvestmentAccount: string | null } | { error: string }> {
    if (!isInvestmentCategory(category) || instrumentId == null) {
        return { instrumentId: null, toInvestmentAccount };
    }
    const resolved = await resolveContributionHolding(instrumentId);
    if ('error' in resolved) return { error: resolved.error };
    return { instrumentId: resolved.instrumentId, toInvestmentAccount: resolved.parentName };
}

const TRIP_LEGS = new Set(['exchange', 'fund', 'card']);

function parseTripLeg(value: unknown): TripLeg | null | 'invalid' {
    if (value == null || value === '') return null;
    if (typeof value !== 'string' || !TRIP_LEGS.has(value)) return 'invalid';
    return value as TripLeg;
}

function roundMoney(n: number): number {
    return Math.round(n * 100) / 100;
}

/**
 * MYR per 1 foreign unit. Never round this like money: VND's ~0.00016 became 0.
 * The fx_rate column keeps 6 decimals; readers derive exchange rates from the two amounts.
 */
function effectiveRate(myrAmount: number, fxAmount: number): number {
    return myrAmount / fxAmount;
}

/** Optional trip grouping for a plain (non trip-leg) transaction. */
async function parseGroupTripId(value: unknown): Promise<number | null | { error: string }> {
    if (value == null || value === '') return null;
    if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
        return { error: 'Invalid tripId' };
    }
    const trip = await getTripById(value);
    if (!trip) return { error: 'Trip not found' };
    return value;
}

/** Resolve MYR amount + FX fields for trip legs. Returns error string or payload. */
async function resolveTripExpenseFields(body: Record<string, unknown>): Promise<
    | { error: string }
    | {
          amount: number;
          paymentMethod: string | null;
          tripId: number;
          tripLeg: TripLeg;
          fxAmount: number;
          fxCurrency: string;
          fxRate: number;
      }
> {
    const tripLeg = parseTripLeg(body.tripLeg);
    if (tripLeg === 'invalid') return { error: 'Invalid trip leg' };
    if (!tripLeg) return { error: 'tripLeg is required for trip expenses' };

    const tripId =
        typeof body.tripId === 'number' && Number.isInteger(body.tripId) && body.tripId > 0
            ? body.tripId
            : null;
    if (!tripId) return { error: 'Invalid tripId' };

    const trip = await getTripById(tripId);
    if (!trip) return { error: 'Trip not found' };

    if (!isPositiveNumber(body.fxAmount)) {
        return { error: 'Foreign amount must be a positive number' };
    }
    const fxAmount = body.fxAmount;
    const fxCurrency = isNonEmptyString(body.fxCurrency)
        ? body.fxCurrency.trim().toUpperCase()
        : trip.tripCurrency;

    if (tripLeg === 'exchange') {
        if (!isPositiveNumber(body.amount)) {
            return { error: 'MYR amount must be a positive number' };
        }
        if (!isNonEmptyString(body.paymentMethod)) {
            return { error: 'Exchange requires a payment method (bank/cash)' };
        }
        const amount = body.amount;
        const fxRate =
            isPositiveNumber(body.fxRate) ? body.fxRate : effectiveRate(amount, fxAmount);
        return {
            amount,
            paymentMethod: body.paymentMethod.trim(),
            tripId,
            tripLeg,
            fxAmount,
            fxCurrency,
            fxRate,
        };
    }

    if (tripLeg === 'fund') {
        const rate =
            isPositiveNumber(body.fxRate)
                ? body.fxRate
                : await getLatestExchangeRate(tripId);
        if (rate == null || !(rate > 0)) {
            return { error: 'No exchange rate on this trip yet — add an exchange first' };
        }
        return {
            amount: roundMoney(fxAmount * rate),
            paymentMethod: null,
            tripId,
            tripLeg,
            fxAmount,
            fxCurrency,
            fxRate: rate,
        };
    }

    // card
    if (!isNonEmptyString(body.paymentMethod)) {
        return { error: 'Card spend requires a credit payment method' };
    }
    let amount: number;
    let fxRate: number;
    if (isPositiveNumber(body.amount)) {
        amount = body.amount;
        fxRate = isPositiveNumber(body.fxRate) ? body.fxRate : effectiveRate(amount, fxAmount);
    } else if (isPositiveNumber(body.fxRate)) {
        fxRate = body.fxRate;
        amount = roundMoney(fxAmount * fxRate);
    } else {
        return { error: 'Card spend requires MYR amount or FX rate' };
    }
    return {
        amount,
        paymentMethod: body.paymentMethod.trim(),
        tripId,
        tripLeg,
        fxAmount,
        fxCurrency,
        fxRate,
    };
}

function parseReimbursements(
    value: unknown
): { source: string; amount: number; paymentMethod?: string | null }[] | undefined | 'invalid' {
    if (value == null) return undefined;
    if (!Array.isArray(value)) return 'invalid';
    const items: { source: string; amount: number; paymentMethod?: string | null }[] = [];
    for (const item of value) {
        if (typeof item !== 'object' || item == null) return 'invalid';
        const source = (item as { source?: unknown }).source;
        const amount = (item as { amount?: unknown }).amount;
        const paymentMethod = (item as { paymentMethod?: unknown }).paymentMethod;
        if (!isNonEmptyString(source) || !isPositiveNumber(amount)) return 'invalid';
        if (paymentMethod != null && paymentMethod !== '' && !isNonEmptyString(paymentMethod)) {
            return 'invalid';
        }
        items.push({
            source: source.trim(),
            amount,
            paymentMethod:
                paymentMethod != null && isNonEmptyString(paymentMethod)
                    ? paymentMethod.trim()
                    : null,
        });
    }
    return items;
}

router.get('/overview', async (req, res) => {
    try {
        const { month, start, end } = parseMonthOrRange(
            req.query.month as string | undefined,
            req.query.start as string | undefined,
            req.query.end as string | undefined
        );
        const [categories, salaryAfterTax] = await Promise.all([
            loadExpenseCategories(),
            getSalaryAfterTax(),
        ]);
        // After loadExpenseCategories: both of these resolve category names from the cache it refreshes.
        const [summary, fixedRows] = await Promise.all([
            getSpendingSummary(undefined, undefined, start, end),
            getActiveFixedExpenses(),
        ]);

        const variable = categories.map(({ category, monthlyBudget }) => {
            // In sen, so float dust does not put a category spent to its exact budget over it.
            const spending = roundMoney(summary.breakdown[category] ?? 0);
            return {
                category,
                monthlyBudget,
                spending,
                overBudget: spending > monthlyBudget,
            };
        });

        const fixedRaw = fixedRows.map((row) => ({
            category: row.category,
            amount: row.amount,
        }));
        const fixed = groupFixedExpensesByCategory(fixedRaw);

        const fixExpensesTotal = fixed.reduce((sum, row) => sum + row.amount, 0);
        const budget = roundMoney(variable.reduce((sum, row) => sum + row.monthlyBudget, 0));
        const actualSpend = roundMoney(variable.reduce((sum, row) => sum + row.spending, 0));

        res.json({
            month,
            start,
            end,
            salaryAfterTax,
            variable,
            fixed,
            totals: {
                fixExpensesTotal,
                amountCanUse: salaryAfterTax - fixExpensesTotal,
                budget,
                actualSpend,
                totalIncome: summary.totalIncome,
                totalReimbursed: summary.totalReimbursed,
                netCashflow: summary.netCashflow,
            },
        });
    } catch (err) {
        console.error('GET /api/expenses/overview', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.get('/monthly', async (req, res) => {
    try {
        const { month } = parseMonth(req.query.month as string | undefined);
        const requested = parseInt(String(req.query.months ?? '12'), 10);
        const count = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 120) : 12;
        const series = await getMonthlyCashflow(monthsEndingAt(month, count));
        res.json({ month, series });
    } catch (err) {
        console.error('GET /api/expenses/monthly', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

/** Income, spending and net for each day of a month, on the same rules as /monthly. */
router.get('/daily-cashflow', async (req, res) => {
    try {
        const { month, start, end } = parseMonth(req.query.month as string | undefined);
        const series = await getDailyCashflow(start, end);
        res.json({ month, series });
    } catch (err) {
        console.error('GET /api/expenses/daily-cashflow', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.get('/daily', async (req, res) => {
    try {
        const { start, end } = parseDateRange(
            req.query.start as string | undefined,
            req.query.end as string | undefined
        );

        const db = requireDb();
        const rows = await db
            .select()
            .from(expenses)
            .where(and(ownedBy(expenses), gte(expenses.date, start), lte(expenses.date, end)));

        const reimbursedByExpenseId = await getSpendingReimbursements(rows);
        const grouped = groupExpensesByDateNet(rows, reimbursedByExpenseId);
        const series = enumerateDates(start, end).map((date) => ({
            date,
            total: grouped[date]?.total ?? 0,
            byCategory: grouped[date]?.byCategory ?? {},
        }));

        res.json({ start, end, series });
    } catch (err) {
        console.error('GET /api/expenses/daily', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.get('/transactions', async (req, res) => {
    try {
        const { month, start, end } = parseMonthOrRange(
            req.query.month as string | undefined,
            req.query.start as string | undefined,
            req.query.end as string | undefined
        );

        const db = requireDb();
        const rows = await db
            .select()
            .from(expenses)
            .where(and(ownedBy(expenses), gte(expenses.date, start), lte(expenses.date, end)))
            .orderBy(desc(expenses.date), desc(expenses.id));

        const expenseIds = rows.map((r) => r.id);
        const [reimbursedByExpenseId, incomeRows] = await Promise.all([
            getSpendingReimbursements(rows),
            getIncomesByExpenseIds(expenseIds),
        ]);
        const reimbursementsByExpenseId = new Map<number, typeof incomeRows>();
        const fundingToByExpenseId = new Map<number, string>();
        const transferByExpenseId = new Map<number, (typeof incomeRows)[number]>();
        for (const income of incomeRows) {
            if (income.expenseId == null) continue;
            if (income.category === 'Account transfer') {
                if (income.paymentMethod) {
                    fundingToByExpenseId.set(income.expenseId, income.paymentMethod);
                }
                transferByExpenseId.set(income.expenseId, income);
                continue;
            }
            const list = reimbursementsByExpenseId.get(income.expenseId) || [];
            list.push(income);
            reimbursementsByExpenseId.set(income.expenseId, list);
        }

        res.json({
            month,
            start,
            end,
            entries: enrichExpenseTransactions(
                rows,
                reimbursedByExpenseId,
                reimbursementsByExpenseId,
                fundingToByExpenseId,
                transferByExpenseId
            ),
        });
    } catch (err) {
        console.error('GET /api/expenses/transactions', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.get('/categories', async (req, res) => {
    try {
        const { start, end } = parseDateRange(
            req.query.start as string | undefined,
            req.query.end as string | undefined
        );

        const summary = await getSpendingSummary(undefined, undefined, start, end);
        res.json({ start, end, ...summary });
    } catch (err) {
        console.error('GET /api/expenses/categories', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.get('/fixed', async (_req, res) => {
    try {
        const entries = await attachHoldingContributionStatus(await getActiveFixedExpenses());
        res.json({ entries });
    } catch (err) {
        console.error('GET /api/expenses/fixed', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

/** One month of bills by due date, with which are logged, plus the card statements closing in it. */
router.get('/bills', async (req, res) => {
    try {
        res.json(await getBillsTimeline(req.query.month as string | undefined));
    } catch (err) {
        console.error('GET /api/expenses/bills', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

/** A bill the 9am job missed, logged as the job would (body: { date }, one of its due dates). */
router.post('/fixed/:id/log', async (req, res) => {
    try {
        const id = parseIdParam(req.params.id);
        if (!id) return res.status(400).json({ error: 'Invalid id' });
        const date = req.body?.date;
        if (!isValidDate(date)) return res.status(400).json({ error: 'Invalid date' });
        const logged = await logMissedBill(id, date);
        if (!logged) {
            return res.status(409).json({
                error: `Nothing to log for ${date}: it is already logged, in the future, or not a due date of this bill.`,
            });
        }
        res.json({ ok: true, ...logged });
    } catch (err) {
        console.error('POST /api/expenses/fixed/:id/log', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

/** Change an existing category's monthly budget (the Telegram bot reads the same table). */
router.put('/budgets/:category', async (req, res) => {
    try {
        const monthlyBudget = req.body?.monthlyBudget;
        if (!isPositiveNumber(monthlyBudget)) {
            return res.status(400).json({ error: 'Monthly budget must be a positive number' });
        }
        const categories = await loadExpenseCategories();
        const match = categories.find(
            (c) => c.category.toLowerCase() === String(req.params.category).toLowerCase()
        );
        if (!match) return res.status(404).json({ error: 'Unknown category' });

        const result = await upsertBudget(match.category, monthlyBudget);
        res.json({ ok: true, category: result.category, monthlyBudget: result.monthlyBudget });
    } catch (err) {
        console.error('PUT /api/expenses/budgets/:category', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.post('/transactions', async (req, res) => {
    try {
        const body = req.body ?? {};
        if (!isValidDate(body.date)) return res.status(400).json({ error: 'Invalid date' });
        if (!isNonEmptyString(body.category)) {
            return res.status(400).json({ error: 'Invalid category' });
        }
        if (!isNonEmptyString(body.description)) {
            return res.status(400).json({ error: 'Invalid description' });
        }

        const tripLegHint = parseTripLeg(body.tripLeg);
        if (tripLegHint === 'invalid') {
            return res.status(400).json({ error: 'Invalid trip leg' });
        }

        let amount: number;
        let paymentMethod: string | null;
        let currency = 'MYR';
        let tripFields:
            | {
                  tripId: number;
                  tripLeg: TripLeg;
                  fxAmount: number;
                  fxCurrency: string;
                  fxRate: number;
              }
            | undefined;

        if (tripLegHint) {
            const resolved = await resolveTripExpenseFields(body);
            if ('error' in resolved) {
                return res.status(400).json({ error: resolved.error });
            }
            amount = resolved.amount;
            paymentMethod = resolved.paymentMethod;
            tripFields = {
                tripId: resolved.tripId,
                tripLeg: resolved.tripLeg,
                fxAmount: resolved.fxAmount,
                fxCurrency: resolved.fxCurrency,
                fxRate: resolved.fxRate,
            };
        } else {
            if (!isPositiveNumber(body.amount)) {
                return res.status(400).json({ error: 'Amount must be a positive number' });
            }
            amount = body.amount;
            currency =
                body.currency != null && isNonEmptyString(body.currency)
                    ? body.currency.trim()
                    : 'MYR';
            paymentMethod =
                body.paymentMethod != null && isNonEmptyString(body.paymentMethod)
                    ? body.paymentMethod.trim()
                    : null;
        }

        const reimbursements = parseReimbursements(body.reimbursements);
        if (reimbursements === 'invalid') {
            return res.status(400).json({ error: 'Invalid reimbursements' });
        }

        const category = body.category.trim();
        let toInvestmentAccount =
            body.toInvestmentAccount != null && isNonEmptyString(body.toInvestmentAccount)
                ? body.toInvestmentAccount.trim()
                : null;

        if (!tripLegHint && isOtherCategory(category)) {
            ({ paymentMethod, toInvestmentAccount } = normalizeOtherAccounts(
                paymentMethod,
                toInvestmentAccount
            ));
        }

        // Plain, exchange and card rows; plus the funding destination, checked before anything is written.
        const accountError = unknownAccountError(
            paymentMethod,
            tripLegHint ? null : fundingDestination(category, paymentMethod, toInvestmentAccount)
        );
        if (accountError) return res.status(400).json({ error: accountError });

        if (!tripLegHint) {
            const fundingError = validateFundingAccounts(
                category,
                paymentMethod,
                toInvestmentAccount
            );
            if (fundingError) {
                return res.status(400).json({ error: fundingError });
            }
        }

        let groupTripId: number | null = null;
        if (!tripLegHint) {
            const parsedTrip = await parseGroupTripId(body.tripId);
            if (parsedTrip != null && typeof parsedTrip === 'object') {
                return res.status(400).json({ error: parsedTrip.error });
            }
            groupTripId = parsedTrip;
        }

        const expenseId = await appendExpense(
            body.date,
            amount,
            currency,
            category,
            body.description.trim(),
            paymentMethod,
            tripFields ?? (groupTripId != null ? { tripId: groupTripId } : undefined)
        );

        if (reimbursements?.length) {
            await appendReimbursements(expenseId, reimbursements, body.date);
        }

        if (!tripLegHint) {
            const destination = fundingDestination(category, paymentMethod, toInvestmentAccount);
            if (paymentMethod && destination) {
                await upsertInvestmentFundingTransfer({
                    expenseId,
                    date: body.date,
                    amount,
                    description: body.description.trim(),
                    fromPaymentMethod: paymentMethod,
                    toInvestmentAccount: destination,
                });
            }
        }

        res.json({ ok: true, id: expenseId });
    } catch (err) {
        console.error('POST /api/expenses/transactions', err);
        // A linked funding transfer can be refused (e.g. unknown account): bad input, not a crash.
        const status = isIncomeInputError(err) ? 400 : 500;
        res.status(status).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.post('/fixed', async (req, res) => {
    try {
        const body = req.body ?? {};
        if (!isNonEmptyString(body.description)) {
            return res.status(400).json({ error: 'Invalid description' });
        }
        if (!isNonEmptyString(body.category)) {
            return res.status(400).json({ error: 'Invalid category' });
        }
        if (!isPositiveNumber(body.amount)) {
            return res.status(400).json({ error: 'Amount must be a positive number' });
        }
        // Every-N-days bill: the day, frequency and start month columns are filled from its first date.
        let interval: { days: number; startDate: string } | null = null;
        if (body.intervalDays != null) {
            if (!isIntervalDays(body.intervalDays)) {
                return res.status(400).json({ error: INTERVAL_DAYS_ERROR });
            }
            if (!isValidDate(body.intervalStartDate)) {
                return res.status(400).json({ error: INTERVAL_START_ERROR });
            }
            interval = { days: body.intervalDays, startDate: body.intervalStartDate };
        }
        if (body.intervalStartDate != null && !isValidDate(body.intervalStartDate)) {
            return res.status(400).json({ error: INTERVAL_START_ERROR });
        }
        const dayOfMonth = interval ? parseInt(interval.startDate.slice(8, 10), 10) : body.dayOfMonth;
        const frequencyMonths = interval ? 1 : body.frequencyMonths;
        if (!isDayOfMonth(dayOfMonth)) {
            return res.status(400).json({ error: 'Day of month must be 1–31' });
        }
        if (!isPositiveNumber(frequencyMonths) || !Number.isInteger(frequencyMonths)) {
            return res.status(400).json({ error: 'Frequency must be a positive integer' });
        }
        const startMonth = interval
            ? parseInt(interval.startDate.slice(5, 7), 10)
            : body.startMonth != null && Number.isInteger(body.startMonth) && body.startMonth >= 1 && body.startMonth <= 12
              ? body.startMonth
              : new Date().getMonth() + 1;
        const currency =
            body.currency != null && isNonEmptyString(body.currency)
                ? body.currency.trim()
                : 'MYR';
        let paymentMethod =
            body.paymentMethod != null && isNonEmptyString(body.paymentMethod)
                ? body.paymentMethod.trim()
                : null;
        const category = body.category.trim();
        let toInvestmentAccount =
            body.toInvestmentAccount != null && isNonEmptyString(body.toInvestmentAccount)
                ? body.toInvestmentAccount.trim()
                : null;

        if (isOtherCategory(category)) {
            ({ paymentMethod, toInvestmentAccount } = normalizeOtherAccounts(
                paymentMethod,
                toInvestmentAccount
            ));
        }

        const parsedInstrumentId = parseOptionalInstrumentId(body.instrumentId);
        if (parsedInstrumentId === 'invalid') {
            return res.status(400).json({ error: 'Invalid holding' });
        }
        const holding = await applyHoldingDestination(
            category,
            parsedInstrumentId ?? null,
            fundingDestination(category, paymentMethod, toInvestmentAccount)
        );
        if ('error' in holding) {
            return res.status(400).json({ error: holding.error });
        }
        toInvestmentAccount = holding.toInvestmentAccount;

        const fundingError = validateFundingAccounts(
            category,
            paymentMethod,
            toInvestmentAccount,
            'fixed'
        );
        if (fundingError) {
            return res.status(400).json({ error: fundingError });
        }
        const accountError = unknownAccountError(paymentMethod, toInvestmentAccount);
        if (accountError) return res.status(400).json({ error: accountError });

        const loanParsed = parseLoanFields(body);
        if (loanParsed.error) {
            return res.status(400).json({ error: loanParsed.error });
        }
        if (loanParsed.loan && !isLoanCategory(category)) {
            return res.status(400).json({ error: 'Loan fields are only valid for the Loan category' });
        }
        if (interval) {
            const intervalError = intervalNotAllowedError(category, holding.instrumentId);
            if (intervalError) return res.status(400).json({ error: intervalError });
        }

        if (body.billingPrice != null && (!/^[A-Z]{3}$/.test(body.billingPrice.currency) || body.billingPrice.currency === 'MYR' || !isPositiveNumber(body.billingPrice.amount))) {
            return res.status(400).json({ error: 'Invalid foreign currency or billing amount' });
        }
        await addFixedExpense(
            dayOfMonth,
            body.amount,
            currency,
            category,
            body.description.trim(),
            frequencyMonths,
            startMonth,
            paymentMethod,
            holding.toInvestmentAccount,
            isLoanCategory(category) ? loanParsed.loan ?? null : null,
            holding.instrumentId,
            interval ?? (body.intervalStartDate ? { days: null, startDate: body.intervalStartDate } : null),
            body.billingPrice
        );
        res.json({ ok: true });
    } catch (err) {
        console.error('POST /api/expenses/fixed', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.patch('/transactions/:id', async (req, res) => {
    try {
        const id = parseIdParam(req.params.id);
        if (!id) return res.status(400).json({ error: 'Invalid id' });

        const body = req.body ?? {};
        const fields: {
            date?: string;
            amount?: number;
            currency?: string;
            category?: string;
            description?: string;
            paymentMethod?: string | null;
            tripId?: number | null;
            fxRate?: number;
        } = {};

        if (body.tripId !== undefined) {
            const parsedTrip = await parseGroupTripId(body.tripId);
            if (parsedTrip != null && typeof parsedTrip === 'object') {
                return res.status(400).json({ error: parsedTrip.error });
            }
            fields.tripId = parsedTrip;
        }

        if (body.date != null) {
            if (!isValidDate(body.date)) return res.status(400).json({ error: 'Invalid date' });
            fields.date = body.date;
        }
        if (body.amount != null) {
            if (!isPositiveNumber(body.amount)) {
                return res.status(400).json({ error: 'Amount must be a positive number' });
            }
            fields.amount = body.amount;
        }
        if (body.currency != null) {
            if (!isNonEmptyString(body.currency)) {
                return res.status(400).json({ error: 'Invalid currency' });
            }
            fields.currency = body.currency.trim();
        }
        if (body.category != null) {
            if (!isNonEmptyString(body.category)) {
                return res.status(400).json({ error: 'Invalid category' });
            }
            fields.category = body.category.trim();
        }
        if (body.description != null) {
            if (!isNonEmptyString(body.description)) {
                return res.status(400).json({ error: 'Invalid description' });
            }
            fields.description = body.description.trim();
        }
        if (body.paymentMethod !== undefined) {
            if (body.paymentMethod === null || body.paymentMethod === '') {
                fields.paymentMethod = null;
            } else if (isNonEmptyString(body.paymentMethod)) {
                fields.paymentMethod = body.paymentMethod.trim();
            } else {
                return res.status(400).json({ error: 'Invalid payment method' });
            }
        }

        if (Object.keys(fields).length === 0 && body.toInvestmentAccount === undefined) {
            return res.status(400).json({ error: 'No fields to update' });
        }

        const db = requireDb();
        const [beforeUpdate] = await db.select().from(expenses).where(and(ownedBy(expenses), eq(expenses.id, id))).limit(1);
        if (!beforeUpdate) return res.status(404).json({ error: 'Expense not found' });

        if (fields.tripId !== undefined && beforeUpdate.tripLeg != null) {
            if (fields.tripId !== beforeUpdate.tripId) {
                return res
                    .status(400)
                    .json({ error: 'Exchange / fund / card entries cannot be moved to another trip' });
            }
            delete fields.tripId;
        }

        // A trip-leg row's rate is MYR ÷ foreign amount; keep it in step with an edited MYR amount.
        if (fields.amount !== undefined && beforeUpdate.tripLeg != null && beforeUpdate.fxAmount != null) {
            const fx = parseFloat(beforeUpdate.fxAmount);
            if (fx > 0) fields.fxRate = effectiveRate(fields.amount, fx);
        }

        // updateExpense refuses a changed paymentMethod that is not an active account ("Unknown payment
        // account", 400 below) before writing, but keeps an unchanged stored one even if it no longer
        // resolves. The linked funding transfer is only written after the expense is updated, and
        // appendIncome / updateIncome refuse a new or changed account that does not resolve, so check
        // both ends of the transfer first; the transfer's current accounts may stay as they are.
        const requestedTo = isNonEmptyString(body.toInvestmentAccount)
            ? body.toInvestmentAccount.trim()
            : null;
        const nextCategory =
            fields.category != null ? resolveCategory(fields.category) : beforeUpdate.category;
        const writesTransfer =
            isInvestmentCategory(nextCategory) || (isOtherCategory(nextCategory) && requestedTo != null);
        const fromValue =
            fields.paymentMethod !== undefined ? fields.paymentMethod : beforeUpdate.paymentMethod;
        const nextFrom = fromValue?.trim() || null;
        const staleName = (name: string | null): string | null =>
            writesTransfer && name && !resolvePaymentMethod(name) ? name : null;
        const staleTo = staleName(requestedTo);
        const staleFrom = staleName(nextFrom);
        if (staleTo || staleFrom) {
            const linkedTransfer = (await getIncomesByExpenseIds([id])).find(
                (income) => income.category === 'Account transfer'
            );
            const isStored = (stored: string | null | undefined, next: string) =>
                stored?.trim().toLowerCase() === next.toLowerCase();
            if (staleTo && !isStored(linkedTransfer?.paymentMethod, staleTo)) {
                return res.status(400).json({ error: `Unknown payment account: ${staleTo}` });
            }
            if (staleFrom && !isStored(linkedTransfer?.fromPaymentMethod, staleFrom)) {
                return res.status(400).json({ error: `Unknown payment account: ${staleFrom}` });
            }
        }

        if (Object.keys(fields).length > 0) {
            const ok = await updateExpense(id, fields);
            if (!ok) return res.status(404).json({ error: 'Expense not found' });
        }

        const [updated] = await db.select().from(expenses).where(and(ownedBy(expenses), eq(expenses.id, id))).limit(1);
        if (!updated) return res.status(404).json({ error: 'Expense not found' });

        const category = updated.category;
        const paymentMethod = updated.paymentMethod;
        const amount = parseFloat(updated.amount);
        const toInvestmentAccount =
            body.toInvestmentAccount != null && isNonEmptyString(body.toInvestmentAccount)
                ? body.toInvestmentAccount.trim()
                : null;

        if (isInvestmentCategory(category)) {
            const fundingError = validateFundingAccounts(
                category,
                paymentMethod,
                toInvestmentAccount
            );
            if (fundingError) {
                return res.status(400).json({ error: fundingError });
            }
            await upsertInvestmentFundingTransfer({
                expenseId: id,
                date: updated.date,
                amount,
                description: updated.description,
                fromPaymentMethod: paymentMethod!,
                toInvestmentAccount: toInvestmentAccount!,
            });
        } else if (isOtherCategory(category)) {
            const rawTo =
                body.toInvestmentAccount != null && isNonEmptyString(body.toInvestmentAccount)
                    ? body.toInvestmentAccount.trim()
                    : null;
            const rawFrom =
                body.paymentMethod !== undefined
                    ? body.paymentMethod === null || body.paymentMethod === ''
                        ? null
                        : isNonEmptyString(body.paymentMethod)
                          ? body.paymentMethod.trim()
                          : paymentMethod
                    : paymentMethod;
            const normalized = normalizeOtherAccounts(rawFrom, rawTo);
            const fundingError = validateFundingAccounts(
                category,
                normalized.paymentMethod,
                normalized.toInvestmentAccount
            );
            if (fundingError) {
                return res.status(400).json({ error: fundingError });
            }
            if (normalized.paymentMethod !== paymentMethod) {
                await updateExpense(id, { paymentMethod: normalized.paymentMethod });
            }
            if (normalized.paymentMethod && normalized.toInvestmentAccount) {
                await upsertInvestmentFundingTransfer({
                    expenseId: id,
                    date: updated.date,
                    amount,
                    description: updated.description,
                    fromPaymentMethod: normalized.paymentMethod,
                    toInvestmentAccount: normalized.toInvestmentAccount,
                });
            } else {
                await deleteInvestmentFundingTransfer(id);
            }
        } else if (body.category != null || body.toInvestmentAccount === null) {
            await deleteInvestmentFundingTransfer(id);
        }

        res.json({ ok: true });
    } catch (err) {
        console.error('PATCH /api/expenses/transactions/:id', err);
        // updateExpense or the linked funding transfer can refuse an account ("Unknown payment
        // account", Account transfer errors): bad input, not a crash.
        const status = isIncomeInputError(err) ? 400 : 500;
        res.status(status).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.delete('/transactions/:id', async (req, res) => {
    try {
        const id = parseIdParam(req.params.id);
        if (!id) return res.status(400).json({ error: 'Invalid id' });

        const ok = await deleteExpense(id);
        if (!ok) return res.status(404).json({ error: 'Expense not found' });

        res.json({ ok: true });
    } catch (err) {
        console.error('DELETE /api/expenses/transactions/:id', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.post('/fixed/:id/confirm/:charge', async (req, res) => {
    const id = parseIdParam(req.params.id);
    const charge = parseIdParam(req.params.charge);
    const amount = req.body?.amount;
    if (!id || !charge || !isPositiveNumber(amount)) return res.status(400).json({ error: 'Enter a positive RM amount' });
    const confirmed = await requireDb().transaction(async tx => {
        const [row] = await tx.update(expenses).set({ amount: String(amount), chargeConfirmed: true })
            .where(and(ownedBy(expenses), eq(expenses.id, charge), eq(expenses.recurringId, id), eq(expenses.chargeConfirmed, false))).returning({ id: expenses.id });
        if (!row) return false;
        await tx.update(fixedExpenses).set({ amount: String(amount) }).where(and(ownedBy(fixedExpenses), eq(fixedExpenses.id, id)));
        return true;
    });
    return confirmed ? res.json({ ok: true }) : res.status(409).json({ error: 'Charge already confirmed or unavailable' });
});

router.patch('/fixed/:id', async (req, res) => {
    try {
        const id = parseIdParam(req.params.id);
        if (!id) return res.status(400).json({ error: 'Invalid id' });

        const body = req.body ?? {};
        if (body.billingPrice != null && (!/^[A-Z]{3}$/.test(body.billingPrice.currency) || body.billingPrice.currency === 'MYR' || !isPositiveNumber(body.billingPrice.amount))) {
            return res.status(400).json({ error: 'Invalid foreign currency or billing amount' });
        }
        const fields: {
            billingPrice?: { amount: number; currency: string } | null;
            description?: string;
            category?: string;
            amount?: number;
            dayOfMonth?: number;
            frequencyMonths?: number;
            intervalDays?: number | null;
            intervalStartDate?: string | null;
            paymentMethod?: string | null;
            toInvestmentAccount?: string | null;
            instrumentId?: number | null;
            loan?: FixedExpenseLoanFields | null;
        } = { billingPrice: body.billingPrice };

        if (body.description != null) {
            if (!isNonEmptyString(body.description)) {
                return res.status(400).json({ error: 'Invalid description' });
            }
            fields.description = body.description.trim();
        }
        if (body.category != null) {
            if (!isNonEmptyString(body.category)) {
                return res.status(400).json({ error: 'Invalid category' });
            }
            fields.category = body.category.trim();
        }
        if (body.amount != null) {
            if (!isPositiveNumber(body.amount)) {
                return res.status(400).json({ error: 'Amount must be a positive number' });
            }
            fields.amount = body.amount;
        }
        if (body.dayOfMonth != null) {
            if (!isDayOfMonth(body.dayOfMonth)) {
                return res.status(400).json({ error: 'Day of month must be 1–31' });
            }
            fields.dayOfMonth = body.dayOfMonth;
        }
        if (body.frequencyMonths != null) {
            if (!isPositiveNumber(body.frequencyMonths) || !Number.isInteger(body.frequencyMonths)) {
                return res.status(400).json({ error: 'Frequency must be a positive integer' });
            }
            fields.frequencyMonths = body.frequencyMonths;
        }
        // intervalDays: null goes back to a day of the month; a number repeats every N days.
        if (body.intervalDays === null) {
            fields.intervalDays = null;
        } else if (body.intervalDays !== undefined) {
            if (!isIntervalDays(body.intervalDays)) {
                return res.status(400).json({ error: INTERVAL_DAYS_ERROR });
            }
            fields.intervalDays = body.intervalDays;
        }
        if (body.intervalStartDate != null) {
            if (!isValidDate(body.intervalStartDate)) {
                return res.status(400).json({ error: INTERVAL_START_ERROR });
            }
            fields.intervalStartDate = body.intervalStartDate;
        }
        if (body.paymentMethod !== undefined) {
            if (body.paymentMethod === null || body.paymentMethod === '') {
                fields.paymentMethod = null;
            } else if (isNonEmptyString(body.paymentMethod)) {
                fields.paymentMethod = body.paymentMethod.trim();
            } else {
                return res.status(400).json({ error: 'Invalid payment method' });
            }
        }
        if (body.toInvestmentAccount !== undefined) {
            if (body.toInvestmentAccount === null || body.toInvestmentAccount === '') {
                fields.toInvestmentAccount = null;
            } else if (isNonEmptyString(body.toInvestmentAccount)) {
                fields.toInvestmentAccount = body.toInvestmentAccount.trim();
            } else {
                return res.status(400).json({ error: 'Invalid investment account' });
            }
        }
        const parsedInstrumentId = parseOptionalInstrumentId(body.instrumentId);
        if (parsedInstrumentId === 'invalid') {
            return res.status(400).json({ error: 'Invalid holding' });
        }
        if (parsedInstrumentId !== undefined) {
            fields.instrumentId = parsedInstrumentId;
        }

        const existing = (await getActiveFixedExpenses()).find((row) => row.id === id);
        if (!existing && Object.keys(fields).length === 0) {
            return res.status(404).json({ error: 'Fixed expense not found' });
        }

        const nextCategory = fields.category ?? existing?.category ?? '';
        const paymentMethod =
            fields.paymentMethod !== undefined
                ? fields.paymentMethod
                : (existing?.paymentMethod ?? null);
        const toInvestmentAccount =
            fields.toInvestmentAccount !== undefined
                ? fields.toInvestmentAccount
                : (existing?.toInvestmentAccount ?? null);
        const nextInstrumentId =
            fields.instrumentId !== undefined
                ? fields.instrumentId
                : (existing?.instrumentId ?? null);

        if (isInvestmentCategory(nextCategory)) {
            const holding = await applyHoldingDestination(
                nextCategory,
                nextInstrumentId,
                toInvestmentAccount
            );
            if ('error' in holding) {
                return res.status(400).json({ error: holding.error });
            }
            const fundingError = validateFundingAccounts(
                nextCategory,
                paymentMethod,
                holding.toInvestmentAccount,
                'fixed'
            );
            if (fundingError) {
                return res.status(400).json({ error: fundingError });
            }
            fields.toInvestmentAccount = holding.toInvestmentAccount;
            fields.instrumentId = holding.instrumentId;
        } else if (isOtherCategory(nextCategory)) {
            const normalized = normalizeOtherAccounts(paymentMethod, toInvestmentAccount);
            const fundingError = validateFundingAccounts(
                nextCategory,
                normalized.paymentMethod,
                normalized.toInvestmentAccount,
                'fixed'
            );
            if (fundingError) {
                return res.status(400).json({ error: fundingError });
            }
            fields.paymentMethod = normalized.paymentMethod;
            fields.toInvestmentAccount = fundingDestination(
                nextCategory,
                normalized.paymentMethod,
                normalized.toInvestmentAccount
            );
            fields.instrumentId = null;
        } else if (fields.category != null) {
            fields.toInvestmentAccount = null;
            fields.instrumentId = null;
        }

        const loanParsed = parseLoanFields(body);
        if (loanParsed.error) {
            return res.status(400).json({ error: loanParsed.error });
        }
        if (loanParsed.loan && !isLoanCategory(nextCategory)) {
            return res.status(400).json({ error: 'Loan fields are only valid for the Loan category' });
        }
        if (loanParsed.loan !== undefined) {
            fields.loan = isLoanCategory(nextCategory) ? loanParsed.loan : null;
        }

        const nextIntervalDays =
            fields.intervalDays !== undefined ? fields.intervalDays : (existing?.intervalDays ?? null);
        if (nextIntervalDays != null) {
            if (!(fields.intervalStartDate ?? existing?.intervalStartDate)) {
                return res.status(400).json({ error: INTERVAL_START_ERROR });
            }
            const intervalError = intervalNotAllowedError(
                nextCategory,
                fields.instrumentId !== undefined ? fields.instrumentId : (existing?.instrumentId ?? null)
            );
            if (intervalError) return res.status(400).json({ error: intervalError });
        }

        if (Object.keys(fields).length === 0) {
            return res.status(400).json({ error: 'No fields to update' });
        }

        const ok = await updateFixedExpenseById(id, fields);
        if (!ok) return res.status(404).json({ error: 'Fixed expense not found' });
        res.json({ ok: true });
    } catch (err) {
        console.error('PATCH /api/expenses/fixed/:id', err);
        // updateFixedExpenseById refuses a changed account that is not active ("Unknown payment account").
        const status = isIncomeInputError(err) ? 400 : 500;
        res.status(status).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.post('/fixed/contribute-due', async (_req, res) => {
    try {
        // A bill that fails is rolled back and listed in `failed` ({ id, error }); the others still
        // run, so this stays 200 and the client can warn about the failed bills.
        const { applied, skipped, failed } = await contributeDueFixedExpenses();
        if (failed.length > 0) {
            console.warn('POST /api/expenses/fixed/contribute-due: some bills failed', failed);
        }
        res.json({ ok: true, applied, skipped, failed });
    } catch (err) {
        console.error('POST /api/expenses/fixed/contribute-due', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.post('/fixed/:id/contribute', async (req, res) => {
    try {
        const id = parseIdParam(req.params.id);
        if (!id) return res.status(400).json({ error: 'Invalid id' });
        const body = req.body ?? {};
        if (body.date != null && !isValidDate(body.date)) {
            return res.status(400).json({ error: 'Invalid date' });
        }
        const result = await contributeFixedExpense(
            id,
            typeof body.date === 'string' ? body.date : undefined
        );
        res.json(result);
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Server error';
        if (
            message === 'Fixed expense not found' ||
            message === 'Holding not found' ||
            message === 'Investment account not found'
        ) {
            return res.status(404).json({ error: message });
        }
        if (
            message.startsWith('Only Investment') ||
            message.startsWith('Select a unit trust') ||
            message.startsWith('Recurring contributions') ||
            message.startsWith('Holding must belong') ||
            isIncomeInputError(err)
        ) {
            return res.status(400).json({ error: message });
        }
        console.error('POST /api/expenses/fixed/:id/contribute', err);
        res.status(500).json({ error: message });
    }
});

/** A loan installment the 9am job missed, logged as the job would (body: { date }, a payment day). */
router.post('/fixed/:id/loan-payment', async (req, res) => {
    try {
        const id = parseIdParam(req.params.id);
        if (!id) return res.status(400).json({ error: 'Invalid id' });
        const date = req.body?.date;
        if (!isValidDate(date)) return res.status(400).json({ error: 'Invalid date' });
        const logged = await logMissedLoanPayment(id, date);
        if (!logged) {
            return res.status(409).json({
                error: `Nothing to log for ${date}: it is already paid, in the future, not a payment day of this loan, or the loan is paid off.`,
            });
        }
        res.json({ ok: true, ...logged });
    } catch (err) {
        console.error('POST /api/expenses/fixed/:id/loan-payment', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.post('/fixed/:id/complete-loan', async (req, res) => {
    try {
        const id = parseIdParam(req.params.id);
        if (!id) return res.status(400).json({ error: 'Invalid id' });
        if (!(await completeLoan(id))) return res.status(404).json({ error: 'Loan not found' });
        res.json({ ok: true });
    } catch (err) {
        console.error('POST /api/expenses/fixed/:id/complete-loan', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.delete('/fixed/:id', async (req, res) => {
    try {
        const id = parseIdParam(req.params.id);
        if (!id) return res.status(400).json({ error: 'Invalid id' });

        const ok = await deactivateFixedExpenseById(id);
        if (!ok) return res.status(404).json({ error: 'Fixed expense not found' });
        res.json({ ok: true });
    } catch (err) {
        console.error('DELETE /api/expenses/fixed/:id', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

export default router;
