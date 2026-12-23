import { and, eq, gte, inArray, lte } from 'drizzle-orm';
import { displayPaymentMethod, resolvePaymentMethod } from '../agent/config/paymentMethods';
import { resolveCategory } from '../agent/config/expenseCategories';
import { requireDb } from '../agent/db/client';
import { ownedBy } from '../agent/db/owner';
import { expenses, fixedExpenses, incomes, investmentEvents, loanPayments } from '../agent/db/schema';
import { getFixedExpensesDueOn, isBillContributionBuy } from '../agent/services/expenseService';
import {
    addDays,
    daysBetween,
    dueDateInMonth,
    isMonthlyExpenseDue,
    nextIntervalDueDate,
} from '../agent/services/fixedSchedule';
import { computeInstallmentSplit, loanFieldsFromRow } from '../agent/services/loanService';
import { listActivePaymentAccounts } from '../agent/services/paymentAccountService';
import { hasFixedBillsRunEnded, isSchedulerEnabled, logFixedBill } from './dailyJobs';
import { parseMonth, todayInKL } from './dateUtils';
import { loadJobSettings } from './schedulerSettings';
import { accountPeriodToDateRange } from './statementPeriod';

/**
 * paid: its expense is logged. confirm: logged, but a foreign-price charge still needs its RM amount.
 * due: today or later. missing: the day has passed and no expense was found.
 */
export type BillStatus = 'paid' | 'confirm' | 'due' | 'missing';

export interface BillOccurrence {
    billId: number;
    date: string;
    description: string;
    category: string;
    /** The logged amount once paid, otherwise the bill's usual amount. */
    amount: number;
    paymentMethod: string | null;
    isLoan: boolean;
    /** Price in the billing currency, when the bill is not charged in RM. */
    billingPrice: { amount: number; currency: string } | null;
    status: BillStatus;
    expenseId: number | null;
    /** The day the expense carries; can differ from `date` when it was logged by hand. */
    paidDate: string | null;
}

export interface CardStatement {
    accountId: number;
    name: string;
    periodStart: string;
    /** Last day of the statement period. */
    closeDate: string;
    /** Purchases less money back (cashback, refunds) in the period; card payments are left out. */
    amount: number;
    closed: boolean;
}

export interface BillsTimeline {
    month: string;
    today: string;
    /** The daily job that logs bills on their due date; off when the server or the user turned it off. */
    autoLog: {
        enabled: boolean;
        time: string;
        /** Today's run is over, so a bill due today that is still unpaid will not log itself. */
        ranToday: boolean;
    };
    bills: BillOccurrence[];
    statements: CardStatement[];
    /** Salary received this month. */
    salary: { id: number; date: string; description: string; amount: number }[];
}

type BillRow = typeof fixedExpenses.$inferSelect;
type LoggedExpense = {
    id: number;
    date: string;
    amount: number;
    category: string;
    description: string;
    recurringId: number | null;
    chargeConfirmed: boolean;
};

type Payment = { id: number | null; date: string; amount: number; confirmed: boolean };

/** An expense logged by hand this many days from the due date still counts as that bill's payment. */
const MATCH_DAYS = 5;

const roundMoney = (n: number) => Math.round(n * 100) / 100;
const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The bill's due dates in `month`: the days the daily job would log it. */
export function billDueDates(
    row: Pick<BillRow, 'dayOfMonth' | 'startMonth' | 'frequencyMonths' | 'intervalDays' | 'intervalStartDate'>,
    month: string
): string[] {
    const { start, end } = parseMonth(month);
    if (row.intervalDays != null) {
        if (!row.intervalStartDate) return [];
        const dates: string[] = [];
        let date = nextIntervalDueDate(row.intervalStartDate, row.intervalDays, start);
        while (date <= end) {
            dates.push(date);
            date = addDays(date, Math.max(1, row.intervalDays));
        }
        return dates;
    }
    const [year, monthNum] = month.split('-').map(Number);
    return isMonthlyExpenseDue(row, year, monthNum) ? [dueDateInMonth(row.dayOfMonth, year, monthNum)] : [];
}

type Bill = {
    id: number;
    category: string;
    description: string;
    amount: number;
    foreign: boolean;
    isLoan: boolean;
    monthly: boolean;
};

/** Whether the daily job would take this expense as the bill's payment (findLoggedBillExpense), and so not log it again. */
function jobAccepts(bill: Bill, date: string, expense: LoggedExpense): boolean {
    if (bill.foreign) return expense.recurringId === bill.id && expense.date === date;
    return (
        (bill.isLoan ? expense.date.slice(0, 7) === date.slice(0, 7) : expense.date === date) &&
        sameText(resolveCategory(expense.category), bill.category) &&
        sameText(expense.description, bill.description) &&
        roundMoney(expense.amount) === roundMoney(bill.amount)
    );
}

/**
 * How well a logged expense fits a bill due on `date`: 0 is no match, higher is better.
 * A repriced or renamed bill, or an expense whose date was corrected, still matches.
 */
export function matchScore(bill: Bill, date: string, expense: LoggedExpense): number {
    const gap = Math.abs(daysBetween(date, expense.date));
    const sameMonth = bill.monthly && expense.date.slice(0, 7) === date.slice(0, 7);
    // First choice for its own month: after a change of payment day, 28 Nov must not pay the new 2 Dec.
    const ownMonth = sameMonth ? 1000 : 0;
    if (expense.recurringId != null) {
        return expense.recurringId === bill.id && (gap <= MATCH_DAYS || sameMonth) ? ownMonth + 1000 - gap : 0;
    }
    const category = sameText(resolveCategory(expense.category), bill.category);
    const name = sameText(expense.description, bill.description);
    const amount = roundMoney(expense.amount) === roundMoney(bill.amount);
    // Another name: only on the day itself, or any purchase at the same price would count.
    if (!name) return category && amount && gap === 0 ? 300 : 0;
    // Another category (an instalment's first payment logged as Shopping): the price must agree too.
    if (!category && !amount) return 0;
    if (gap <= MATCH_DAYS) return ownMonth + 400 + (category ? 100 : 0) + (amount ? 200 : 0) - gap;
    // Its payment day was changed since, so that month's expense sits on the old day.
    return category && sameMonth ? ownMonth + 100 - gap : 0;
}

/** What each unpaid instalment from today to `lastMonth` will be; a date is missing once the loan is paid off. */
function plannedInstalments(row: BillRow, today: string, lastMonth: string, isPaid: (date: string) => boolean) {
    const terms = loanFieldsFromRow(row);
    const planned = new Map<string, number>();
    if (!terms.loanMethod) return planned;
    let remaining = terms.remainingPrincipal ?? 0;
    for (let month = today.slice(0, 7); month <= lastMonth && remaining > 0; month = shiftMonth(month, 1)) {
        for (const date of billDueDates(row, month)) {
            if (date < today || isPaid(date)) continue;
            const split = instalment(row, remaining);
            if (!split) break;
            planned.set(date, split.installment);
            remaining = split.remainingAfter;
        }
    }
    return planned;
}

function instalment(row: BillRow, remaining: number) {
    const terms = loanFieldsFromRow(row);
    if (!terms.loanMethod) return null;
    return computeInstallmentSplit({
        method: terms.loanMethod,
        installment: parseFloat(row.amount),
        remaining,
        originalPrincipal: terms.originalPrincipal ?? 0,
        annualRatePct: terms.annualRatePct ?? 0,
        tenureMonths: terms.tenureMonths ?? 0,
    });
}

function shiftMonth(month: string, by: number): string {
    const [year, monthNum] = month.split('-').map(Number);
    return new Date(Date.UTC(year, monthNum - 1 + by, 1)).toISOString().slice(0, 7);
}

const dayInKL = (time: Date) => time.toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' });

export async function getBillsTimeline(requestedMonth?: string): Promise<BillsTimeline> {
    const { month, start, end } = parseMonth(requestedMonth);
    const today = todayInKL();
    const db = requireDb();
    // The months either side are matched too, so an expense near a month's edge pays its own bill.
    const months = [shiftMonth(month, -1), month, shiftMonth(month, 1)];
    const from = addDays(`${months[0]}-01`, -MATCH_DAYS);
    const to = addDays(parseMonth(months[2]).end, MATCH_DAYS);

    const [billRows, expenseRows, incomeRows, accounts, jobs, ranToday] = await Promise.all([
        db.select().from(fixedExpenses).where(and(ownedBy(fixedExpenses), eq(fixedExpenses.active, true))),
        db
            .select()
            .from(expenses)
            .where(and(ownedBy(expenses), gte(expenses.date, from), lte(expenses.date, to))),
        db
            .select()
            .from(incomes)
            .where(and(ownedBy(incomes), gte(incomes.date, from), lte(incomes.date, to))),
        listActivePaymentAccounts(),
        loadJobSettings(),
        hasFixedBillsRunEnded(today),
    ]);
    const job = jobs.jobs.find((entry) => entry.name === 'fixed-bills');
    const autoLog = { enabled: isSchedulerEnabled() && job?.enabled !== false, time: job?.time ?? '09:00', ranToday };
    const jobStillRuns = (date: string) => autoLog.enabled && (date > today || (date === today && !ranToday));

    const loanIds = billRows.filter((row) => row.loanMethod).map((row) => row.id);
    const payments = loanIds.length
        ? await db
              .select({
                  billId: loanPayments.fixedExpenseId,
                  expenseId: loanPayments.expenseId,
                  date: loanPayments.date,
                  amount: loanPayments.installment,
              })
              .from(loanPayments)
              .where(and(ownedBy(loanPayments), inArray(loanPayments.fixedExpenseId, loanIds)))
        : [];
    // The job only takes a payment on the exact day, so while it still has to run no other day counts.
    const paysInstalment = (payment: { date: string }, date: string) =>
        jobStillRuns(date) ? payment.date === date : payment.date.slice(0, 7) === date.slice(0, 7);
    const planned = new Map(
        billRows
            .filter((row) => row.loanMethod)
            .map((row) => [
                row.id,
                plannedInstalments(row, today, months[2], (date) =>
                    payments.some((p) => p.billId === row.id && paysInstalment(p, date))
                ),
            ])
    );

    const instrumentIds = billRows.flatMap((row) => row.instrumentId ?? []);
    const buys = instrumentIds.length
        ? await db
              .select({
                  instrumentId: investmentEvents.instrumentId,
                  date: investmentEvents.date,
                  amount: investmentEvents.amount,
                  linkedExpenseId: investmentEvents.linkedExpenseId,
                  expenseCategory: expenses.category,
                  expenseDescription: expenses.description,
              })
              .from(investmentEvents)
              .leftJoin(expenses, and(ownedBy(expenses), eq(expenses.id, investmentEvents.linkedExpenseId)))
              .where(
                  and(
                      ownedBy(investmentEvents),
                      inArray(investmentEvents.instrumentId, instrumentIds),
                      eq(investmentEvents.eventType, 'buy'),
                      gte(investmentEvents.date, from),
                      lte(investmentEvents.date, to)
                  )
              )
        : [];

    const logged: LoggedExpense[] = expenseRows.map((row) => ({
        id: row.id,
        date: row.date,
        amount: parseFloat(row.amount),
        category: row.category,
        description: row.description,
        recurringId: row.recurringId,
        chargeConfirmed: row.chargeConfirmed,
    }));

    const occurrences = billRows.flatMap((row) => {
        const bill: Bill = {
            id: row.id,
            category: resolveCategory(row.category),
            description: row.description,
            amount: parseFloat(row.amount),
            foreign: row.billingPrice != null,
            isLoan: Boolean(row.loanMethod),
            monthly: row.intervalDays == null,
        };
        return months.flatMap((m) => billDueDates(row, m)).map((date) => ({ row, bill, date }));
    });

    const paidBy = new Map<number, Payment>();
    const used = new Set<number>();
    // A recorded instalment pays its own loan for that month, even if its expense was edited or moved.
    occurrences.forEach(({ bill, date }, index) => {
        const payment = payments
            .filter((p) => p.billId === bill.id && paysInstalment(p, date))
            .sort((a, b) => Math.abs(daysBetween(date, a.date)) - Math.abs(daysBetween(date, b.date)))[0];
        if (!payment) return;
        payments.splice(payments.indexOf(payment), 1);
        if (payment.expenseId != null) used.add(payment.expenseId);
        paidBy.set(index, {
            id: payment.expenseId,
            date: payment.date,
            amount: parseFloat(payment.amount),
            confirmed: true,
        });
    });
    for (const p of payments) if (p.expenseId != null) used.add(p.expenseId);

    // Best fits first, and each expense pays one bill, so two bills with one price don't share it.
    const pairs = occurrences
        .flatMap((occurrence, index) =>
            logged.map((expense) => ({
                index,
                expense,
                // While the job still has to run, only what stops it counts: it would log the bill again.
                score:
                    jobStillRuns(occurrence.date) && !jobAccepts(
                        // A loan's last instalment can be smaller than the usual one.
                        { ...occurrence.bill, amount: planned.get(occurrence.bill.id)?.get(occurrence.date) ?? occurrence.bill.amount },
                        occurrence.date,
                        expense
                    )
                        ? 0
                        : matchScore(occurrence.bill, occurrence.date, expense),
            }))
        )
        .filter((pair) => pair.score > 0)
        .sort((a, b) => b.score - a.score || a.expense.id - b.expense.id);
    for (const { index, expense } of pairs) {
        if (paidBy.has(index) || used.has(expense.id)) continue;
        paidBy.set(index, {
            id: expense.id,
            date: expense.date,
            amount: expense.amount,
            confirmed: expense.recurringId == null || expense.chargeConfirmed,
        });
        used.add(expense.id);
    }

    // A holding's buy outlives its expense when that is deleted; the job then takes the bill as paid.
    occurrences.forEach(({ row, bill, date }, index) => {
        if (row.instrumentId == null || paidBy.has(index)) return;
        const at = buys.findIndex(
            (buy) =>
                buy.instrumentId === row.instrumentId &&
                buy.date === date &&
                (buy.linkedExpenseId == null || !used.has(buy.linkedExpenseId)) &&
                isBillContributionBuy(buy, bill)
        );
        if (at < 0) return;
        const [buy] = buys.splice(at, 1);
        paidBy.set(index, {
            id: buy.linkedExpenseId,
            date,
            amount: parseFloat(buy.amount ?? row.amount),
            confirmed: true,
        });
    });

    const bills = occurrences.flatMap(({ row, bill, date }, index): BillOccurrence[] => {
        if (date < start || date > end) return [];
        const payment = paidBy.get(index);
        let unpaidAmount = bill.amount;
        if (!payment) {
            // Not a bill yet on that day, or a loan that is paid off: nothing was due.
            if (date < dayInKL(row.createdAt)) return [];
            if (row.remainingPrincipal != null && parseFloat(row.remainingPrincipal) <= 0) return [];
            if (bill.isLoan) {
                const due =
                    date < today
                        ? instalment(row, parseFloat(row.remainingPrincipal ?? '0'))?.installment
                        : planned.get(row.id)?.get(date);
                if (due == null) return [];
                unpaidAmount = due;
            }
        }
        let status: BillStatus = date < today ? 'missing' : 'due';
        if (payment) status = payment.confirmed ? 'paid' : 'confirm';
        return [
            {
                billId: row.id,
                date,
                description: row.description,
                category: bill.category,
                amount: payment ? payment.amount : unpaidAmount,
                paymentMethod: displayPaymentMethod(row.paymentMethod),
                isLoan: bill.isLoan,
                billingPrice: row.billingPrice ?? null,
                status,
                expenseId: payment?.id ?? null,
                paidDate: payment?.date ?? null,
            },
        ];
    });
    bills.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount);

    // An expense that put money into another account is also stored as a transfer: count it once.
    const fundedBy = new Set(
        incomeRows.flatMap((row) => (row.category === 'Account transfer' && row.fromPaymentMethod ? (row.expenseId ?? []) : []))
    );
    const statements = accounts
        .filter((account) => account.accountType === 'credit' && account.statementDay != null)
        .map((account): CardStatement => {
            // The statement that closes in this month: day 1 closes on the last day of the month before.
            const label = account.statementDay === 1 ? addDays(end, 1).slice(0, 7) : month;
            const period = accountPeriodToDateRange(account, label);
            const inPeriod = (date: string) => date >= period.start && date <= period.end;
            const onCard = (name: string | null) => name != null && resolvePaymentMethod(name) === account.name;
            const spent = expenseRows
                .filter((row) => inPeriod(row.date) && onCard(row.paymentMethod))
                // Paid from trip money, which left the card when it was exchanged.
                .filter((row) => row.tripLeg !== 'fund' && !fundedBy.has(row.id))
                .reduce((sum, row) => sum + parseFloat(row.amount), 0);
            const cashOut = incomeRows
                .filter((row) => inPeriod(row.date) && onCard(row.fromPaymentMethod))
                .reduce((sum, row) => sum + parseFloat(row.amount) + parseFloat(row.transferFee ?? '0'), 0);
            const back = incomeRows
                .filter((row) => inPeriod(row.date) && onCard(row.paymentMethod) && row.category !== 'Account transfer')
                .reduce((sum, row) => sum + parseFloat(row.amount), 0);
            return {
                accountId: account.id,
                name: account.name,
                periodStart: period.start,
                closeDate: period.end,
                amount: roundMoney(spent + cashOut - back),
                closed: period.end < today,
            };
        })
        .sort((a, b) => a.closeDate.localeCompare(b.closeDate) || a.name.localeCompare(b.name));

    return {
        month,
        today,
        autoLog,
        bills,
        statements,
        salary: incomeRows
            .filter((row) => row.category === 'Salary' && row.date >= start && row.date <= end)
            .map((row) => ({
                id: row.id,
                date: row.date,
                description: row.description,
                amount: parseFloat(row.amount),
            }))
            .sort((a, b) => a.date.localeCompare(b.date)),
    };
}

const billsBeingLogged = new Set<string>();

/**
 * The timeline's "Log it": a bill the daily job missed, logged the way the job logs it. Null when
 * there is nothing to log: not a due date of this bill, a future day, or already paid.
 */
export async function logMissedBill(billId: number, date: string): Promise<{ warnings: string[] } | null> {
    if (date > todayInKL()) return null;
    // A double click must not log it twice: the second request comes before the first one's expense is saved.
    const key = `${billId}:${date}`;
    if (billsBeingLogged.has(key)) return null;
    billsBeingLogged.add(key);
    try {
        // The job looks for the exact day and price only; the timeline also knows moved or edited expenses.
        const { bills } = await getBillsTimeline(date.slice(0, 7));
        const row = bills.find((bill) => bill.billId === billId && bill.date === date);
        if (row?.status !== 'missing' && row?.status !== 'due') return null;
        const exp = (await getFixedExpensesDueOn(date)).find((due) => due.id === billId);
        const line = exp ? await logFixedBill(exp) : null;
        if (line == null) return null;
        // The confirmation is Telegram Markdown; only its ⚠️ lines matter here.
        const warnings = line
            .split('\n')
            .filter((part) => part.includes('⚠️'))
            .map((part) => part.replace('⚠️', '').replace(/\\([_*`[])/g, '$1').trim());
        return { warnings };
    } finally {
        billsBeingLogged.delete(key);
    }
}
