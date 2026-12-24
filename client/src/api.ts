export interface DateRange {
    start: string;
    end: string;
}

export interface ExpenseDailyPoint {
    date: string;
    total: number;
    byCategory: Record<string, number>;
}

export interface ExpenseDailyResponse {
    start: string;
    end: string;
    series: ExpenseDailyPoint[];
}

export interface ExpenseOverviewVariable {
    category: string;
    monthlyBudget: number;
    spending: number;
    overBudget: boolean;
}

export interface ExpenseOverviewFixed {
    category: string;
    amount: number;
}

export interface ExpenseOverviewResponse {
    month: string;
    /** The dates the totals cover: the month, or the requested range. */
    start: string;
    end: string;
    salaryAfterTax: number;
    variable: ExpenseOverviewVariable[];
    fixed: ExpenseOverviewFixed[];
    totals: {
        fixExpensesTotal: number;
        amountCanUse: number;
        budget: number;
        actualSpend: number;
        totalIncome: number;
        totalReimbursed: number;
        netCashflow: number;
    };
}

export interface ExpenseReimbursement {
    id: number;
    source: string | null;
    amount: number;
    date?: string | null;
    category?: string | null;
    description?: string | null;
    /** Account the money was received into. */
    paymentMethod?: string | null;
}

/** The Account transfer income an expense created (e.g. funding an investment account). */
export interface ExpenseLinkedTransfer {
    id: number;
    date: string;
    amount: number;
    description: string;
    paymentMethod: string | null;
    fromPaymentMethod: string | null;
    transferFee: number | null;
}

export type TripLeg = 'exchange' | 'fund' | 'card';

export interface ExpenseTransaction {
    id: number;
    date: string;
    /** When it was saved, to order entries of one day. */
    createdAt: string;
    amount: number;
    category: string;
    description: string;
    paymentMethod?: string | null;
    /** Destination investment account when this expense funds an investment. */
    toInvestmentAccount?: string | null;
    grossAmount?: number;
    reimbursed?: number;
    netAmount?: number;
    reimbursements?: ExpenseReimbursement[];
    linkedTransfer?: ExpenseLinkedTransfer | null;
    tripId?: number | null;
    tripLeg?: TripLeg | null;
    fxAmount?: number | null;
    fxCurrency?: string | null;
    fxRate?: number | null;
}

export interface Trip {
    id: number;
    name: string;
    startDate: string | null;
    endDate: string | null;
    tripCurrency: string;
    notes: string | null;
}

export interface TripWithTotals extends Trip {
    spentMyr: number;
    entryCount: number;
}

export interface TripCategorySpend {
    category: string;
    amountMyr: number;
    count: number;
}

export interface TripLinkCandidate {
    id: number;
    date: string;
    amount: number;
    category: string;
    description: string;
    paymentMethod: string | null;
}

export interface TripExpense {
    id: number;
    date: string;
    amount: number;
    reimbursed: number;
    netAmount: number;
    category: string;
    description: string;
    paymentMethod: string | null;
    tripLeg: TripLeg | null;
    fxAmount: number | null;
    fxCurrency: string | null;
    fxRate: number | null;
}

export interface TripSummary {
    trip: Trip;
    exchangedMyr: number;
    fundReceived: number;
    fundSpent: number;
    fundSpentMyr: number;
    fundRemaining: number;
    cardMyr: number;
    linkedMyr: number;
    reimbursedMyr: number;
    spentMyr: number;
    tripTotalMyr: number;
    days: number | null;
    byCategory: TripCategorySpend[];
    latestExchangeRate: number | null;
    expenses: TripExpense[];
}

export interface ExpenseTransactionsResponse {
    month: string;
    start: string;
    end: string;
    entries: ExpenseTransaction[];
}

export interface IncomeTransaction {
    id: number;
    date: string;
    /** When it was saved, to order entries of one day. */
    createdAt: string;
    amount: number;
    category: string;
    description: string;
    source: string | null;
    expenseId: number | null;
    paymentMethod?: string | null;
    fromPaymentMethod?: string | null;
    transferFee?: number | null;
}

export interface IncomeTransactionsResponse {
    month: string;
    start: string;
    end: string;
    entries: IncomeTransaction[];
}

export interface IncomeDailyPoint {
    date: string;
    total: number;
    byCategory: Record<string, number>;
}

export interface IncomeDailyResponse {
    start: string;
    end: string;
    series: IncomeDailyPoint[];
}

export type LoanMethod = 'reducing' | 'flat' | 'included';

export interface FixedExpenseConfig {
    billingPrice?: { amount: number; currency: string } | null;
    pendingCharges?: {id: number; date: string}[];
    id: number;
    description: string;
    category: string;
    amount: number;
    dayOfMonth: number;
    frequencyMonths: number;
    startMonth: number;
    /** Set when the bill repeats every N days from intervalStartDate instead of on dayOfMonth. */
    intervalDays?: number | null;
    intervalStartDate?: string | null;
    currency: string;
    paymentMethod?: string | null;
    toInvestmentAccount?: string | null;
    instrumentId?: number | null;
    instrumentName?: string | null;
    contributedThisMonth?: boolean;
    loanMethod?: LoanMethod | null;
    originalPrincipal?: number | null;
    remainingPrincipal?: number | null;
    annualRatePct?: number | null;
    tenureMonths?: number | null;
    loanStartDate?: string | null;
}

export interface FixedExpensesResponse {
    entries: FixedExpenseConfig[];
}

export type InterestFrequency = 'daily' | 'monthly';

export interface InterestScheduleConfig {
    id: number;
    paymentMethod: string;
    frequency: InterestFrequency;
    dayOfMonth: number | null;
    annualRatePct: number | null;
    fixedAmount: number | null;
    currency: string;
    description: string;
}

export interface InterestSchedulesResponse {
    entries: InterestScheduleConfig[];
}

export type PaymentAccountType = 'account' | 'credit' | 'investment';

export interface AccountHolding {
    id: number;
    name: string;
    kind: 'equity' | 'fund' | 'fd' | 'other';
}

export const REBATE_CATEGORIES = ['Petrol', 'Groceries', 'Dining', 'Grab'] as const;

export type RebateRuleType = 'simple' | 'tiered';

export interface DescriptionMappingRule {
    keywords: string[];
    rebateCategory: string;
    expenseCategory?: string;
}

export interface SimpleRebateCategory {
    name: string;
    cap: number | null;
    isDefault?: boolean;
    fixedRate?: number;
}

export interface SimpleRebateConfig {
    enabled: true;
    ruleType: 'simple';
    minSpendThreshold: number;
    highRate: number;
    lowRate: number;
    categoryCap: number;
    rebateCategories: string[];
    categories?: SimpleRebateCategory[];
    categoryMappings: Record<string, string>;
    descriptionRules?: DescriptionMappingRule[];
}

export interface RebateCategoryDef {
    name: string;
    cap: number | null;
    isDefault?: boolean;
    fixedRate?: number;
    minSpendPerMapping?: number;
    minTotalSpend?: number;
}

export interface RebateTier {
    minTotalSpend: number;
    rates: Record<string, number>;
}

export interface TieredRebateConfig {
    enabled: true;
    ruleType: 'tiered';
    tiers: RebateTier[];
    categories: RebateCategoryDef[];
    categoryMappings: Record<string, string>;
    descriptionRules?: DescriptionMappingRule[];
}

export type RebateConfig = SimpleRebateConfig | TieredRebateConfig;

export interface PaymentAccount {
    id: number;
    name: string;
    accountType: PaymentAccountType;
    initialBalance: number;
    balanceBaselineDate: string;
    creditLimit: number | null;
    statementDay?: number | null;
    rebateConfig?: RebateConfig | null;
    active: boolean;
    balance?: number;
    amountOwed?: number;
    availableCredit?: number;
    /** Market value of holdings (investment accounts). */
    holdingsMarketValue?: number;
    /** Cost basis of holdings (investment accounts). */
    totalCostBasis?: number;
    /** Unrealized P/L of holdings (investment accounts). */
    unrealizedGain?: number;
    /** Holding names under this investment account (e.g. Maybank, Public Bank). */
    holdingNames?: string[];
    holdings?: AccountHolding[];
    /** Cash balance + holdings market value (investment accounts). */
    nav?: number;
    /** Locked FD principal on debit accounts. */
    fdLocked?: number;
    /** Ledger balance minus locked FD principal. */
    available?: number;
}

export interface PaymentAccountsResponse {
    entries: PaymentAccount[];
}

export type AccountActivityType = 'expense' | 'income' | 'transfer_in' | 'transfer_out';

export interface AccountActivityEntry {
    id: number;
    date: string;
    type: AccountActivityType;
    description: string;
    category: string;
    amount: number;
    direction: 'in' | 'out';
    beforeBaseline?: boolean;
    runningBalance?: number;
    runningOwed?: number;
}

export interface AccountActivityResponse {
    account: PaymentAccount;
    entries: AccountActivityEntry[];
}

export interface BalancePoint {
    date: string;
    value: number;
}

/** A bank account's balance, or a credit card's amount owed, over time. */
export interface AccountBalanceHistory {
    id: number;
    /** Latest transaction date, including ones before the balance baseline. */
    lastActivity: string | null;
    /** Starts the day before tracking began; then the end-of-day value on each day it changed. */
    points: BalancePoint[];
}

export interface RebateCategoryResult {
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
}

export interface RebateEligibleExpense {
    id: number;
    date: string;
    description: string;
    category: string;
    rebateCategory: string;
    amount: number;
}

export interface RebateSummary {
    month: string;
    periodStart: string;
    periodEnd: string;
    ruleType: RebateRuleType;
    totalSpend: number;
    minSpendThreshold?: number;
    minSpendMet?: boolean;
    rate?: number;
    activeTier?: { minTotalSpend: number; label: string } | null;
    categories: RebateCategoryResult[];
    totalEarned: number;
    eligibleExpenses: RebateEligibleExpense[];
}

export interface WorkoutDailyPoint {
    trainingLoadKg: number | null;
    date: string;
    sessionCount: number;
    totalSets: number;
    exercises: string[];
}

export interface WorkoutDailyResponse {
    start: string;
    end: string;
    series: WorkoutDailyPoint[];
    totalSessions: number;
    totalSets: number;
}

export interface WorkoutExercisesResponse {
    start: string;
    end: string;
    top: { exercise: string; count: number }[];
    uniqueExercises: number;
    mostTrained: string | null;
    totalSessions: number;
}

export interface WorkoutEntry {
    id: number;
    date: string;
    exercise: string;
    sets: number | null;
    reps: number | null;
    weightKg: number | null;
    /** Progressive set weights, e.g. "10/20/30". */
    weightsKg: string | null;
    durationMin: number | null;
    notes: string | null;
    caloriesBurned: number | null;
    fatBurnG: number | null;
    sessionId: string | null;
    sessionLabel: string | null;
    /** Pair exercises in a session (same number = one superset). */
    supersetGroup: number | null;
}

/** What a lift is measured in. "help" is a machine's assistance in kg, where less is better. */
export type LiftUnit = 'kg' | 'help' | 'min' | 'reps';

export interface LiftPoint {
    date: string;
    value: number;
    /** Better than every day before it. */
    record: boolean;
}

/** One exercise over time, under all its spellings. */
export interface Lift {
    key: string;
    name: string;
    unit: LiftUnit;
    /** Whether a figure can beat another; not for cardio over a distance. */
    judged: boolean;
    days: number;
    /** The first day it was done, with or without a figure. */
    since: string;
    best: LiftPoint;
    last: LiftPoint;
    /** One a day, oldest first. */
    points: LiftPoint[];
}

export interface WorkoutExercise extends Omit<WorkoutEntry, 'date' | 'sessionId' | 'sessionLabel'> {
    lift: string;
    unit: LiftUnit | null;
    value: number | null;
    /** The same lift's figure the time before. */
    previous: number | null;
    record: boolean;
}

export interface Workout {
    key: string;
    date: string;
    label: string | null;
    title: string;
    version: string;
    exercises: WorkoutExercise[];
}

export interface WorkoutOverview {
    month: string;
    today: string;
    /** Newest first. */
    workouts: Workout[];
    /** Workouts in the month before, up to the same day while this month is running. */
    countBefore: number;
    last: { date: string; title: string } | null;
    records: { lift: string; name: string; unit: LiftUnit; value: number; was: number; date: string }[];
    /** The ones done most often first. */
    lifts: Lift[];
}

export interface WorkoutFormChoices {
    /** Your kinds of workout, each with its latest exercises. */
    types: { name: string; date: string; exercises: WorkoutExercise[] }[];
    exercises: { name: string; spellings: string[]; last: WorkoutExercise & { date: string } }[];
}

export interface WorkoutHistoryResponse {
    start: string;
    end: string;
    entries: WorkoutEntry[];
}

export interface NutritionDailyPoint {
    date: string;
    protein: number;
    carbs: number;
    fat: number;
    calories: number;
    mealCount: number;
    targets: {
        protein: number;
        carbs: number;
        fat: number;
        calories: number;
    };
}

export interface NutritionDailyResponse {
    start: string;
    end: string;
    series: NutritionDailyPoint[];
    targets: NutritionDailyPoint['targets'] & { bodyWeightKg: number | null };
    totals: {
        protein: number;
        carbs: number;
        fat: number;
        calories: number;
        mealCount: number;
    };
    averages: {
        calories: number;
        protein: number;
        daysWithData: number;
    };
}

export interface MealEntry {
    id: number;
    date: string;
    mealType: string | null;
    description: string;
    proteinG: number;
    carbsG: number | null;
    fatG: number | null;
    calories: number | null;
}

export interface MealsResponse {
    start: string;
    end: string;
    entries: MealEntry[];
}

function qs(range: DateRange): string {
    return `start=${range.start}&end=${range.end}`;
}

let pageAccount: string | null = null;

/** The account this page shows. The server refuses requests once another tab signs in as someone else. */
export function setPageAccount(email: string | null) {
    pageAccount = email;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
    const res = await fetch(url, {
        ...init,
        credentials: 'include',
        headers: {
            ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
            ...(pageAccount ? { 'X-Account': encodeURIComponent(pageAccount) } : {}),
            ...init?.headers,
        },
    });
    if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        // Signed out, or someone else signed in, in another tab: stop showing this account's data.
        if (pageAccount && (res.status === 401 || body.code === 'account_changed')) window.location.reload();
        throw new Error(body.error || `Request failed: ${res.status}`);
    }
    return res.json();
}

export interface AuthUser {
    email: string;
    /** Null until the user connects Telegram from the profile page. */
    telegramUserId: number | null;
    /** False for accounts that can sign in but cannot open the dashboard data yet. */
    dataAccess: boolean;
}

export function getAuthMe() {
    return fetchJson<{ authenticated: boolean; user?: AuthUser }>('/api/auth/me');
}

export function fetchProfile() {
    return fetchJson<{ user: AuthUser }>('/api/profile');
}

/** A one-time code to send to the bot as `/link <code>`. */
export function createTelegramLinkCode() {
    return fetchJson<{ code: string; expiresAt: string }>('/api/profile/telegram-link-code', { method: 'POST' });
}

export function disconnectTelegram() {
    return fetchJson<{ ok: true }>('/api/profile/telegram', { method: 'DELETE' });
}

export function logoutAuth() {
    return fetchJson<{ ok: true }>('/api/auth/logout', { method: 'POST' });
}

export function fetchExpenseDaily(range: DateRange) {
    return fetchJson<ExpenseDailyResponse>(`/api/expenses/daily?${qs(range)}`);
}

export interface MonthlyCashflowPoint {
    month: string;
    income: number;
    spending: number;
    net: number;
}

export interface DailyCashflowPoint {
    date: string;
    income: number;
    spending: number;
    net: number;
}

/** Income, spending and net for each day of `month`, on the same rules as the monthly series. */
export function fetchDailyCashflow(month: string) {
    return fetchJson<{ month: string; series: DailyCashflowPoint[] }>(
        `/api/expenses/daily-cashflow?month=${month}`
    );
}

/** Income, spending and net for the `months` months ending at `month`, oldest first. */
export function fetchMonthlyCashflow(month: string, months = 12) {
    return fetchJson<{ month: string; series: MonthlyCashflowPoint[] }>(
        `/api/expenses/monthly?month=${month}&months=${months}`
    );
}

/** `?month=…`, plus explicit dates when a multi-month period is showing. */
function monthQuery(month: string, range?: DateRange) {
    return range ? `month=${month}&${qs(range)}` : `month=${month}`;
}

export function fetchExpenseOverview(month: string, range?: DateRange) {
    return fetchJson<ExpenseOverviewResponse>(`/api/expenses/overview?${monthQuery(month, range)}`);
}

export function updateCategoryBudget(category: string, monthlyBudget: number) {
    return fetchJson<{ ok: true; category: string; monthlyBudget: number }>(
        `/api/expenses/budgets/${encodeURIComponent(category)}`,
        { method: 'PUT', body: JSON.stringify({ monthlyBudget }) }
    );
}

export function fetchExpenseTransactions(month: string, range?: DateRange) {
    return fetchJson<ExpenseTransactionsResponse>(`/api/expenses/transactions?${monthQuery(month, range)}`);
}

export function fetchFixedExpenses() {
    return fetchJson<FixedExpensesResponse>('/api/expenses/fixed');
}

export function createExpenseTransaction(
    fields: Pick<ExpenseTransaction, 'date' | 'category' | 'description'> & {
        amount?: number;
        paymentMethod?: string | null;
        toInvestmentAccount?: string | null;
        reimbursements?: { source: string; amount: number; paymentMethod?: string | null }[];
        tripId?: number | null;
        tripLeg?: TripLeg;
        fxAmount?: number;
        fxCurrency?: string;
        fxRate?: number;
    }
) {
    return fetchJson<{ ok: true; id: number }>('/api/expenses/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function updateExpenseTransaction(
    id: number,
    fields: Partial<
        Pick<
            ExpenseTransaction,
            'date' | 'amount' | 'category' | 'description' | 'paymentMethod' | 'toInvestmentAccount' | 'tripId'
        >
    >
) {
    return fetchJson<{ ok: true }>(`/api/expenses/transactions/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function deleteExpenseTransaction(id: number) {
    return fetchJson<{ ok: true }>(`/api/expenses/transactions/${id}`, { method: 'DELETE' });
}

export function confirmRecurringCharge(id: number, charge: number, amount: number) {
    return fetchJson(`/api/expenses/fixed/${id}/confirm/${charge}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amount })
    });
}

export function createFixedExpense(
    fields: Pick<
        FixedExpenseConfig,
        | 'description'
        | 'category'
        | 'amount'
        | 'dayOfMonth'
        | 'frequencyMonths'
        | 'startMonth'
    > & {
        intervalDays?: number | null;
        intervalStartDate?: string | null;
        paymentMethod?: string | null;
        toInvestmentAccount?: string | null;
        instrumentId?: number | null;
        loanMethod?: LoanMethod | null;
        originalPrincipal?: number | null;
        remainingPrincipal?: number | null;
        annualRatePct?: number | null;
        tenureMonths?: number | null;
        loanStartDate?: string | null;
    }
) {
    return fetchJson<{ ok: true }>('/api/expenses/fixed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function updateFixedExpense(
    id: number,
    fields: Partial<
        Pick<
            FixedExpenseConfig,
            | 'description'
            | 'category'
            | 'amount'
            | 'dayOfMonth'
            | 'frequencyMonths'
            | 'intervalDays'
            | 'intervalStartDate'
            | 'paymentMethod'
            | 'toInvestmentAccount'
            | 'instrumentId'
            | 'loanMethod'
            | 'originalPrincipal'
            | 'remainingPrincipal'
            | 'annualRatePct'
            | 'tenureMonths'
            | 'loanStartDate'
        >
    >
) {
    return fetchJson<{ ok: true }>(`/api/expenses/fixed/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function deleteFixedExpense(id: number) {
    return fetchJson<{ ok: true }>(`/api/expenses/fixed/${id}`, { method: 'DELETE' });
}

export interface LoggedLoanPayment {
    ok: true;
    expenseId: number;
    /** An expense already logged by hand that month was used: only the balance was lowered. */
    linked: boolean;
    payment: { interest: number; principal: number; installment: number; remainingAfter: number } | null;
    warnings: string[];
}

/** Logs a loan installment the daily job missed, on one of the loan's payment days. */
export function logLoanPayment(id: number, date: string) {
    return fetchJson<LoggedLoanPayment>(`/api/expenses/fixed/${id}/loan-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date }),
    });
}

export type BillStatus = 'paid' | 'confirm' | 'due' | 'missing';

/** One due date of a bill (server/billsTimeline.ts). */
export interface BillOccurrence {
    billId: number;
    date: string;
    description: string;
    category: string;
    /** The logged amount once paid, otherwise the bill's usual amount. */
    amount: number;
    paymentMethod: string | null;
    isLoan: boolean;
    billingPrice: { amount: number; currency: string } | null;
    /** confirm: logged, but its RM amount still has to be checked. missing: the day passed with no expense found. */
    status: BillStatus;
    expenseId: number | null;
    paidDate: string | null;
}

/**
 * open: still running. due: the latest closed one, not fully paid. late: the same, past its due date.
 * paid: nothing left to pay. past: an older one that was not fully paid.
 */
export type StatementStatus = 'open' | 'due' | 'late' | 'paid' | 'past';

export interface CardStatement {
    accountId: number;
    name: string;
    /** Month label, YYYY-MM. */
    period: string;
    periodStart: string;
    /** Last day of the statement period. */
    closeDate: string;
    /** Null until the card has a payment due day. */
    dueDate: string | null;
    status: StatementStatus;
    /** Logged purchases less money back; card payments are left out. */
    amount: number;
    /** Not paid on the statement before, so owed on this one; below zero when it was paid too much. */
    carried: number;
    /** What the bank's total should be: amount and carried, less what was paid before the closing day. */
    expected: number;
    /** The total printed on the bank's statement, once entered. */
    bankTotal: number | null;
    paid: number;
    left: number;
}

/** A charge is above zero, money coming in below. */
export interface StatementLine {
    date: string;
    description: string;
    amount: number;
    ignored?: boolean;
}

export interface MatchedLine extends StatementLine {
    state: 'matched' | 'payment' | 'elsewhere' | 'amount' | 'missing' | 'ignored';
    /** The logged entry it is about. */
    key: string | null;
}

export interface StatementEntry {
    key: string;
    id: number;
    type: 'expense' | 'income' | 'transfer_out';
    date: string;
    description: string;
    category: string;
    amount: number;
    checked: boolean;
    /** Put on this statement by hand; its date falls in another one. */
    moved: boolean;
    /** The bill of a foreign charge whose RM amount is still an estimate. */
    confirmBillId: number | null;
}

export interface StatementPayment {
    key: string;
    id: number;
    date: string;
    amount: number;
    from: string | null;
    moved: boolean;
}

export interface StatementDetail extends CardStatement {
    entries: StatementEntry[];
    payments: StatementPayment[];
    lines: MatchedLine[];
    elsewhere: { key: string; date: string; description: string; amount: number; period: string }[];
}

export interface CardStatementView {
    statementDay: number | null;
    dueDay: number | null;
    today: string;
    firstPeriod: string | null;
    openPeriod: string | null;
    /** The account that last paid this card. */
    usualAccount: string | null;
    statement: StatementDetail | null;
}

/** Without a period: the latest closed statement. */
export function fetchCardStatement(id: number, period?: string) {
    return fetchJson<CardStatementView>(`/api/card-statements/${id}${period ? `?period=${period}` : ''}`);
}

function changeStatement(method: 'PUT' | 'POST', path: string, body: unknown) {
    return fetchJson<CardStatementView>(`/api/card-statements/${path}`, { method, body: JSON.stringify(body) });
}

export function saveCardDates(id: number, dates: { statementDay: number; dueDay: number | null }) {
    return changeStatement('PUT', `${id}/dates`, dates);
}

export function saveCardStatement(
    id: number,
    period: string,
    fields: { bankTotal?: number | null; lines?: StatementLine[] }
) {
    return changeStatement('PUT', `${id}/statement`, { period, ...fields });
}

export function ignoreStatementLine(id: number, period: string, index: number, ignored: boolean) {
    return changeStatement('PUT', `${id}/lines/${index}`, { period, ignored });
}

export function checkStatementEntry(id: number, period: string, key: string, checked: boolean) {
    return changeStatement('PUT', `${id}/entries`, { period, key, checked });
}

/** `moveTo` null puts it back where its date falls. Answers with the statement `period`. */
export function moveStatementEntry(id: number, period: string, key: string, moveTo: string | null) {
    return changeStatement('PUT', `${id}/entries`, { period, key, moveTo });
}

export function payCardStatement(
    id: number,
    payment: { period: string; date: string; amount: number; from: string }
) {
    return changeStatement('POST', `${id}/payments`, payment);
}

export interface BillsTimeline {
    month: string;
    today: string;
    /** The daily job that logs each bill on its due date. */
    autoLog: { enabled: boolean; time: string; ranToday: boolean };
    bills: BillOccurrence[];
    /** Card statements that close this month. */
    statements: CardStatement[];
    /** Card statements to be paid this month; only cards with a payment due day. */
    cardPayments: CardStatement[];
    salary: { id: number; date: string; description: string; amount: number }[];
}

export function fetchBillsTimeline(month: string) {
    return fetchJson<BillsTimeline>(`/api/expenses/bills?month=${month}`);
}

/** Logs a bill the daily job missed, on one of its due dates. */
export function logMissedBill(id: number, date: string) {
    return fetchJson<{ ok: true; warnings: string[] }>(`/api/expenses/fixed/${id}/log`, {
        method: 'POST',
        body: JSON.stringify({ date }),
    });
}

export function completeLoan(id: number) {
    return fetchJson<{ ok: true }>(`/api/expenses/fixed/${id}/complete-loan`, {
        method: 'POST',
    });
}

let dueContributionsPromise: Promise<{ ok: true; applied: number; skipped: number }> | null = null;

export function applyDueFixedContributions() {
    if (!dueContributionsPromise) {
        dueContributionsPromise = fetchJson<{ ok: true; applied: number; skipped: number }>(
            '/api/expenses/fixed/contribute-due',
            { method: 'POST' }
        ).catch((err) => {
            dueContributionsPromise = null;
            throw err;
        });
    }
    return dueContributionsPromise;
}

export function fetchInterestSchedules() {
    return fetchJson<InterestSchedulesResponse>('/api/interest-schedules');
}

export function createInterestSchedule(
    fields: Pick<
        InterestScheduleConfig,
        'paymentMethod' | 'frequency' | 'description' | 'currency'
    > & {
        dayOfMonth?: number | null;
        annualRatePct?: number | null;
        fixedAmount?: number | null;
    }
) {
    return fetchJson<{ ok: true }>('/api/interest-schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function updateInterestSchedule(
    id: number,
    fields: Partial<
        Pick<
            InterestScheduleConfig,
            | 'paymentMethod'
            | 'frequency'
            | 'dayOfMonth'
            | 'annualRatePct'
            | 'fixedAmount'
            | 'currency'
            | 'description'
        >
    >
) {
    return fetchJson<{ ok: true }>(`/api/interest-schedules/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function deleteInterestSchedule(id: number) {
    return fetchJson<{ ok: true }>(`/api/interest-schedules/${id}`, { method: 'DELETE' });
}

export function fetchPaymentAccounts() {
    return fetchJson<PaymentAccountsResponse>('/api/payment-accounts');
}

export function createPaymentAccount(fields: {
    name: string;
    accountType: PaymentAccountType;
    initialBalance?: number;
    creditLimit?: number;
    statementDay?: number | null;
}) {
    return fetchJson<{ ok: true; id: number }>('/api/payment-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function updatePaymentAccount(
    id: number,
    fields: Partial<
        Pick<
            PaymentAccount,
            | 'name'
            | 'accountType'
            | 'active'
            | 'initialBalance'
            | 'creditLimit'
            | 'statementDay'
            | 'rebateConfig'
        >
    >
) {
    return fetchJson<{ ok: true }>(`/api/payment-accounts/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function deletePaymentAccount(id: number) {
    return fetchJson<{ ok: true }>(`/api/payment-accounts/${id}`, { method: 'DELETE' });
}

export function fetchAccountActivity(id: number) {
    return fetchJson<AccountActivityResponse>(`/api/payment-accounts/${id}/activity`);
}

export function fetchAccountHistory() {
    return fetchJson<{ entries: AccountBalanceHistory[] }>('/api/payment-accounts/history');
}

export function fetchAccountRebate(id: number, month: string) {
    return fetchJson<RebateSummary>(`/api/payment-accounts/${id}/rebate?month=${encodeURIComponent(month)}`);
}

/** `amounts` overrides the computed cashback per category before writing incomes. */
export function syncAccountRebate(id: number, month: string, amounts?: Record<string, number>) {
    return fetchJson<RebateSummary>(
        `/api/payment-accounts/${id}/rebate/sync?month=${encodeURIComponent(month)}`,
        { method: 'POST', body: JSON.stringify({ amounts }) }
    );
}

export function fetchIncomeTransactions(month: string, range?: DateRange) {
    return fetchJson<IncomeTransactionsResponse>(`/api/incomes/transactions?${monthQuery(month, range)}`);
}

export function fetchIncomeDaily(range: DateRange) {
    return fetchJson<IncomeDailyResponse>(`/api/incomes/daily?${qs(range)}`);
}

export function createIncomeTransaction(
    fields: Pick<IncomeTransaction, 'date' | 'amount' | 'category' | 'description'> & {
        source?: string | null;
        expenseId?: number | null;
        paymentMethod?: string | null;
        fromPaymentMethod?: string | null;
        transferFee?: number | null;
    }
) {
    return fetchJson<{ ok: true; id: number }>('/api/incomes/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function updateIncomeTransaction(
    id: number,
    fields: Partial<
        Pick<
            IncomeTransaction,
            | 'date'
            | 'amount'
            | 'category'
            | 'description'
            | 'source'
            | 'expenseId'
            | 'paymentMethod'
            | 'fromPaymentMethod'
            | 'transferFee'
        >
    >
) {
    return fetchJson<{ ok: true }>(`/api/incomes/transactions/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function deleteIncomeTransaction(id: number) {
    return fetchJson<{ ok: true }>(`/api/incomes/transactions/${id}`, { method: 'DELETE' });
}

export function fetchWorkoutDaily(range: DateRange) {
    return fetchJson<WorkoutDailyResponse>(`/api/workouts/daily?${qs(range)}`);
}

export function fetchWorkoutExercises(range: DateRange) {
    return fetchJson<WorkoutExercisesResponse>(`/api/workouts/exercises?${qs(range)}`);
}

export function fetchWorkoutHistory(range: DateRange) {
    return fetchJson<WorkoutHistoryResponse>(`/api/workouts/history?${qs(range)}`);
}

export function fetchWorkoutOverview(month: string) {
    return fetchJson<WorkoutOverview>(`/api/workouts/overview?month=${month}`);
}

export function fetchWorkoutForm() {
    return fetchJson<WorkoutFormChoices>('/api/workouts/form');
}

/** Saves a whole workout. `ids` are the rows it had before, empty for a new one. */
export function saveWorkout(workout: {
    date: string;
    label: string | null;
    sessionId: string;
    ids: number[];
    /** The version that was changed; null for a new one. */
    version: string | null;
    exercises: (Pick<WorkoutEntry, 'exercise' | 'sets' | 'reps' | 'durationMin' | 'caloriesBurned' | 'notes'> & {
        id?: number;
        weights: number[];
    })[];
}) {
    return fetchJson<{ ok: true; key: string }>('/api/workouts/session', { method: 'PUT', body: JSON.stringify(workout) });
}

export function deleteWorkout(ids: number[]) {
    return fetchJson<{ ok: true }>('/api/workouts/session', { method: 'DELETE', body: JSON.stringify({ ids }) });
}

export interface NutritionSettings {
    dailyCalorieTarget: number;
    dailyProteinTargetG: number;
    dailyCarbsTargetG: number;
    dailyFatTargetG: number;
    bodyWeightKg: number | null;
    heightCm: number | null;
    age: number | null;
    sex: 'male' | 'female' | null;
}

export function fetchNutritionSettings() {
    return fetchJson<NutritionSettings>('/api/nutrition/settings');
}

export function updateNutritionSettings(fields: Partial<NutritionSettings>) {
    return fetchJson<{ ok: true } & NutritionSettings>('/api/nutrition/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function fetchNutritionDaily(range: DateRange) {
    return fetchJson<NutritionDailyResponse>(`/api/nutrition/daily?${qs(range)}`);
}

export function fetchMeals(range: DateRange) {
    return fetchJson<MealsResponse>(`/api/nutrition/meals?${qs(range)}`);
}

export function createMeal(
    fields: Pick<MealEntry, 'date' | 'description' | 'mealType' | 'proteinG' | 'carbsG' | 'fatG' | 'calories'>
) {
    return fetchJson<{ ok: true }>('/api/nutrition/meals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function updateMeal(
    id: number,
    fields: Partial<
        Pick<MealEntry, 'date' | 'description' | 'mealType' | 'proteinG' | 'carbsG' | 'fatG' | 'calories'>
    >
) {
    return fetchJson<{ ok: true }>(`/api/nutrition/meals/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function deleteMeal(id: number) {
    return fetchJson<{ ok: true }>(`/api/nutrition/meals/${id}`, { method: 'DELETE' });
}

export interface BodyWeightLogEntry {
    id: number;
    date: string;
    weightKg: number;
}

export interface BodyWeightLogsResponse {
    start: string;
    end: string;
    entries: BodyWeightLogEntry[];
    latest: BodyWeightLogEntry | null;
    previous: BodyWeightLogEntry | null;
}

export function fetchBodyWeightLogs(range: DateRange) {
    return fetchJson<BodyWeightLogsResponse>(`/api/nutrition/body-weight?${qs(range)}`);
}

export function upsertBodyWeightLog(fields: { date: string; weightKg: number }) {
    return fetchJson<{ ok: true; entry: BodyWeightLogEntry }>('/api/nutrition/body-weight', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function deleteBodyWeightLog(id: number) {
    return fetchJson<{ ok: true }>(`/api/nutrition/body-weight/${id}`, { method: 'DELETE' });
}

export interface DailyActivityLogEntry {
    id: number;
    date: string;
    steps: number;
}

export interface DailyActivityLogsResponse {
    start: string;
    end: string;
    entries: DailyActivityLogEntry[];
}

export function fetchDailyActivityLogs(range: DateRange) {
    return fetchJson<DailyActivityLogsResponse>(`/api/nutrition/daily-activity?${qs(range)}`);
}

export function upsertDailyActivityLog(fields: { date: string; steps: number }) {
    return fetchJson<{ ok: true; entry: DailyActivityLogEntry }>('/api/nutrition/daily-activity', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function deleteDailyActivityLog(id: number) {
    return fetchJson<{ ok: true }>(`/api/nutrition/daily-activity/${id}`, { method: 'DELETE' });
}

export function fetchHealth() {
    return fetchJson<{ ok: boolean; database: string; telegramUser: string }>('/api/health');
}

export type SyncScope = 'expenses' | 'health';

export function fetchSyncStatus(month: string, scope: SyncScope) {
    return fetchJson<{ fingerprint: string }>(`/api/sync-status?month=${month}&scope=${scope}`);
}

export function fetchTrips() {
    return fetchJson<{ entries: TripWithTotals[] }>('/api/trips');
}

export function createTrip(fields: {
    name: string;
    tripCurrency: string;
    startDate?: string | null;
    endDate?: string | null;
    notes?: string | null;
}) {
    return fetchJson<{ ok: true; trip: Trip }>('/api/trips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function updateTrip(
    id: number,
    fields: Partial<{
        name: string;
        tripCurrency: string;
        startDate: string | null;
        endDate: string | null;
        notes: string | null;
    }>
) {
    return fetchJson<{ ok: true; trip: Trip }>(`/api/trips/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function deleteTrip(id: number) {
    return fetchJson<{ ok: true }>(`/api/trips/${id}`, { method: 'DELETE' });
}

export function fetchTripSummary(id: number) {
    return fetchJson<TripSummary>(`/api/trips/${id}/summary`);
}

export function fetchTripLinkCandidates(id: number, range?: { start?: string; end?: string }) {
    const params = new URLSearchParams();
    if (range?.start) params.set('start', range.start);
    if (range?.end) params.set('end', range.end);
    const query = params.toString();
    return fetchJson<{ start: string; end: string; entries: TripLinkCandidate[] }>(
        `/api/trips/${id}/candidates${query ? `?${query}` : ''}`
    );
}

export function linkTripExpenses(id: number, expenseIds: number[]) {
    return fetchJson<{ ok: true; linked: number }>(`/api/trips/${id}/link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expenseIds }),
    });
}

export function unlinkTripExpense(id: number, expenseId: number) {
    return fetchJson<{ ok: true }>(`/api/trips/${id}/link/${expenseId}`, { method: 'DELETE' });
}

export type InstrumentKind = 'equity' | 'fund' | 'fd' | 'other';
export type InvestmentEventType =
    | 'buy'
    | 'sell'
    | 'dividend'
    | 'interest'
    | 'fee'
    | 'price_mark';

export interface InvestmentInstrument {
    id: number;
    paymentAccountId: number;
    kind: InstrumentKind;
    symbol: string | null;
    name: string;
    currency: string;
    lastPrice: number | null;
    lastPriceAt: string | null;
    principal: number | null;
    annualRatePct: number | null;
    startDate: string | null;
    maturityDate: string | null;
    active: boolean;
}

export interface InvestmentEvent {
    id: number;
    instrumentId: number;
    eventType: InvestmentEventType;
    date: string;
    quantity: number | null;
    unitPrice: number | null;
    amount: number | null;
    realizedGain: number | null;
    notes: string | null;
    linkedIncomeId: number | null;
    linkedExpenseId: number | null;
}

export interface HoldingPosition {
    instrument: InvestmentInstrument;
    quantity: number;
    costBasis: number;
    marketValue: number;
    unrealizedGain: number;
    lastPrice: number | null;
}

export interface PortfolioSummary {
    paymentAccountId: number;
    holdings: HoldingPosition[];
    events: InvestmentEvent[];
    totalCostBasis: number;
    totalMarketValue: number;
    totalUnrealizedGain: number;
    totalRealizedGain: number;
    cashBalance: number;
    nav: number;
    fdLocked?: number;
    available?: number;
}

export function fetchPortfolio(accountId: number) {
    return fetchJson<PortfolioSummary>(`/api/investments/accounts/${accountId}/portfolio`);
}

export function createInstrument(fields: {
    paymentAccountId: number;
    kind: InstrumentKind;
    name: string;
    symbol?: string | null;
    currency?: string;
    lastPrice?: number | null;
    principal?: number | null;
    annualRatePct?: number | null;
    startDate?: string | null;
    maturityDate?: string | null;
    tenureMonths?: number | null;
}) {
    return fetchJson<{ ok: true; id: number }>('/api/investments/instruments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function updateInstrument(
    id: number,
    fields: Partial<{
        name: string;
        symbol: string | null;
        lastPrice: number | null;
        principal: number | null;
        annualRatePct: number | null;
        startDate: string | null;
        maturityDate: string | null;
        active: boolean;
    }>
) {
    return fetchJson<{ ok: true }>(`/api/investments/instruments/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function deleteInstrument(id: number) {
    return fetchJson<{ ok: true }>(`/api/investments/instruments/${id}`, { method: 'DELETE' });
}

export function recordPortfolioBuy(fields: {
    instrumentId: number;
    date: string;
    quantity: number;
    unitPrice: number;
    notes?: string | null;
    fee?: number | null;
    fromPaymentMethod?: string | null;
}) {
    return fetchJson<{ ok: true; eventId: number; lotId: number }>('/api/investments/events/buy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function recordPortfolioSell(fields: {
    instrumentId: number;
    date: string;
    quantity: number;
    unitPrice: number;
    notes?: string | null;
    fee?: number | null;
    toPaymentMethod?: string | null;
}) {
    return fetchJson<{ ok: true; eventId: number; realizedGain: number }>(
        '/api/investments/events/sell',
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(fields),
        }
    );
}

export function recordFundInvest(fields: {
    instrumentId: number;
    date: string;
    amount: number;
    notes?: string | null;
    fromPaymentMethod?: string | null;
}) {
    return fetchJson<{ ok: true; eventId: number }>('/api/investments/events/fund-invest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function recordFundWithdraw(fields: {
    instrumentId: number;
    date: string;
    amount: number;
    notes?: string | null;
    toPaymentMethod?: string | null;
}) {
    return fetchJson<{ ok: true; eventId: number }>('/api/investments/events/fund-withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function recordPortfolioDividend(fields: {
    instrumentId: number;
    date: string;
    amount: number;
    notes?: string | null;
    toPaymentMethod?: string | null;
}) {
    return fetchJson<{ ok: true; eventId: number }>('/api/investments/events/dividend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function recordPortfolioInterest(fields: {
    instrumentId: number;
    date: string;
    amount: number;
    notes?: string | null;
    toPaymentMethod?: string | null;
    syncCash?: boolean;
}) {
    return fetchJson<{ ok: true; eventId: number }>('/api/investments/events/interest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function recordPortfolioPriceMark(fields: {
    instrumentId: number;
    date: string;
    unitPrice: number;
    notes?: string | null;
}) {
    return fetchJson<{ ok: true; eventId: number }>('/api/investments/events/price-mark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

/** Sets the current value (RM) of several unit trusts on one investment account at once. */
export function recordFundValues(
    accountId: number,
    fields: { date: string; values: { instrumentId: number; value: number }[] }
) {
    return fetchJson<{ ok: true; updated: number }>(
        `/api/investments/accounts/${accountId}/fund-values`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(fields),
        }
    );
}

export function accrueFdInterest(
    instrumentId: number,
    fields: {
        toDate: string;
        amountOverride?: number;
        toPaymentMethod?: string | null;
        syncCash?: boolean;
    }
) {
    return fetchJson<{ ok: true; eventId: number; amount: number }>(
        `/api/investments/instruments/${instrumentId}/accrue-fd`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(fields),
        }
    );
}

export type CarServiceCategory = 'Material' | 'Lubricants' | 'Labour' | 'Other';

export interface CarServiceItem {
    id: number;
    visitId: number;
    category: CarServiceCategory;
    description: string;
    amount: number;
}

export const carVisitTypes = ['Normal service', 'Accessory repair'] as const;
export type CarVisitType = typeof carVisitTypes[number];

export interface CarServiceVisit {
    visitType: CarVisitType;
    id: number;
    date: string;
    odometerKm: number | null;
    notes: string | null;
    total: number;
    items: CarServiceItem[];
    kmSincePrev: number | null;
}

export interface CarServiceItemTotal {
    category: CarServiceCategory;
    description: string;
    total: number;
    count: number;
}

export interface NextServiceSummary {
    byDate: string;
    byOdometerKm: number;
    predictedDate: string;
    limitingFactor: 'date' | 'km';
    avgKmPerDay: number | null;
}

export interface CarServiceOverview {
    visits: CarServiceVisit[];
    itemTotals: CarServiceItemTotal[];
    catalog: { category: CarServiceCategory; description: string }[];
    summary: {
        visitCount: number;
        lifetimeTotal: number;
        latestOdometerKm: number | null;
        latestDate: string | null;
        avgCostPerVisit: number;
        avgKmBetweenVisits: number | null;
        nextService: NextServiceSummary | null;
    };
}

export function fetchCarServiceOverview() {
    return fetchJson<CarServiceOverview>('/api/car-service');
}

export function createCarServiceVisit(fields: {
    visitType?: CarVisitType;
    date: string;
    odometerKm?: number | null;
    notes?: string | null;
    items?: { category: string; description: string; amount: number }[];
}) {
    return fetchJson<{ ok: true; visit: CarServiceVisit }>('/api/car-service/visits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function updateCarServiceVisit(
    id: number,
    fields: Partial<{ visitType: CarVisitType; date: string; odometerKm: number | null; notes: string | null; items: (Pick<CarServiceItem, 'category' | 'description' | 'amount'> & { id?: number })[] }>
) {
    return fetchJson<{ ok: true; visit: CarServiceVisit }>(`/api/car-service/visits/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields),
    });
}

export function deleteCarServiceVisit(id: number) {
    return fetchJson<{ ok: true }>(`/api/car-service/visits/${id}`, { method: 'DELETE' });
}

export function upsertCarServiceItem(
    visitId: number,
    fields: { category: string; description: string; amount: number }
) {
    return fetchJson<{ ok: true; item: CarServiceItem | null }>(
        `/api/car-service/visits/${visitId}/items`,
        {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(fields),
        }
    );
}

export function deleteCarServiceItem(id: number) {
    return fetchJson<{ ok: true }>(`/api/car-service/items/${id}`, { method: 'DELETE' });
}

export interface TaxReliefCategory {
    id: string;
    label: string;
    limit: number | null;
    hint: string;
    group: string;
    /** False for status-based reliefs (spouse, child) that need no receipt */
    receipt: boolean;
}

export interface TaxReliefReceipt {
    id: number;
    claimId: number;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
}

export interface TaxReliefClaim {
    id: number;
    year: number;
    date: string;
    category: string;
    description: string;
    amount: number;
    notes: string | null;
    receipts: TaxReliefReceipt[];
}

export interface TaxReliefCategorySummary {
    category: string;
    label: string;
    limit: number | null;
    claimed: number;
    eligible: number;
    claimCount: number;
}

export interface TaxReliefOverview {
    year: number;
    years: number[];
    categories: TaxReliefCategory[];
    claims: TaxReliefClaim[];
    byCategory: TaxReliefCategorySummary[];
    summary: {
        totalClaimed: number;
        totalEligible: number;
        individualRelief: number;
        claimCount: number;
        receiptCount: number;
        missingReceiptCount: number;
    };
}

export interface TaxReliefClaimFields {
    date: string;
    category: string;
    description: string;
    amount: number;
    notes: string | null;
}

export function fetchTaxReliefOverview(year: number) {
    return fetchJson<TaxReliefOverview>(`/api/tax-relief?year=${year}`);
}

export type TaxReliefDocumentKind = 'ea' | 'lhdn';

export interface TaxReliefDocument {
    id: number;
    kind: TaxReliefDocumentKind;
    fileName: string;
}

export function taxReliefDocumentUrl(year: number, id: number) {
    return `/api/tax-relief/documents/${year}/${id}`;
}

export function fetchTaxReliefDocuments(year: number) {
    return fetchJson<TaxReliefDocument[]>(`/api/tax-relief/documents/${year}`);
}

export function uploadTaxReliefDocument(year: number, kind: TaxReliefDocumentKind, file: File) {
    return fetchJson<TaxReliefDocument>(`/api/tax-relief/documents/${year}/${kind}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/pdf', 'X-File-Name': encodeURIComponent(file.name) },
        body: file,
    });
}

export function deleteTaxReliefDocument(year: number, id: number) {
    return fetchJson<{ ok: true }>(taxReliefDocumentUrl(year, id), { method: 'DELETE' });
}

export function createTaxReliefClaim(fields: TaxReliefClaimFields) {
    return fetchJson<{ ok: true; id: number }>('/api/tax-relief/claims', {
        method: 'POST',
        body: JSON.stringify(fields),
    });
}

export function updateTaxReliefClaim(id: number, fields: Partial<TaxReliefClaimFields>) {
    return fetchJson<{ ok: true }>(`/api/tax-relief/claims/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(fields),
    });
}

export function deleteTaxReliefClaim(id: number) {
    return fetchJson<{ ok: true }>(`/api/tax-relief/claims/${id}`, { method: 'DELETE' });
}

export function uploadTaxReliefReceipt(claimId: number, file: File) {
    return fetchJson<{ ok: true; receipt: TaxReliefReceipt }>(
        `/api/tax-relief/claims/${claimId}/receipts`,
        {
            method: 'POST',
            headers: {
                'Content-Type': file.type || 'application/octet-stream',
                'X-File-Name': encodeURIComponent(file.name),
            },
            body: file,
        }
    );
}

export function taxReliefReceiptUrl(id: number, download = false) {
    return `/api/tax-relief/receipts/${id}${download ? '?download=1' : ''}`;
}

export function deleteTaxReliefReceipt(id: number) {
    return fetchJson<{ ok: true }>(`/api/tax-relief/receipts/${id}`, { method: 'DELETE' });
}

export interface SchedulerJob { name: string; label: string; enabled: boolean; time: string }
export interface SchedulerSettings { ready: boolean; serverEnabled: boolean; timezone: string; jobs: SchedulerJob[] }
export function fetchSchedulerSettings() { return fetchJson<SchedulerSettings>('/api/scheduler/settings'); }
export function saveSchedulerSettings(jobs: SchedulerJob[]) {
    return fetchJson<{ ok: true }>('/api/scheduler/settings', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobs }),
    });
}

export type AssetStatus = 'active' | 'sold' | 'broken';

export interface Asset {
    id: number;
    name: string;
    category: string;
    status: AssetStatus;
    purchaseDate: string;
    purchaseValue: number;
    currentValue: number | null;
    notes: string | null;
    /** 0 when there is no picture. */
    imageVersion: number;
}

export type AssetFields = Omit<Asset, 'id' | 'imageVersion'>;

export function fetchAssets() {
    return fetchJson<Asset[]>('/api/assets');
}

/** A null id adds a new asset. */
export function saveAsset(id: number | null, fields: AssetFields) {
    return fetchJson<{ id: number }>(id == null ? '/api/assets' : `/api/assets/${id}`, {
        method: id == null ? 'POST' : 'PUT',
        body: JSON.stringify(fields),
    });
}

export function deleteAsset(id: number) {
    return fetchJson<{ ok: true }>(`/api/assets/${id}`, { method: 'DELETE' });
}

export function uploadAssetImage(id: number, image: Blob) {
    return fetchJson<{ ok: true }>(`/api/assets/${id}/image`, {
        method: 'PUT',
        headers: { 'Content-Type': image.type },
        body: image,
    });
}

export function assetImageUrl(asset: Pick<Asset, 'id' | 'imageVersion'>) {
    return `/api/assets/${asset.id}/image?v=${asset.imageVersion}`;
}
