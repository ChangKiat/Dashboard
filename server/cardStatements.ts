import { and, eq, inArray, sql } from 'drizzle-orm';
import { boolean, integer, jsonb, numeric, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';
import { resolvePaymentMethod } from '../agent/config/paymentMethods';
import { requireDb } from '../agent/db/client';
import { currentUserId, ownedBy } from '../agent/db/owner';
import { appendIncome } from '../agent/services/incomeService';
import { getPaymentAccountById, listActivePaymentAccounts, type PaymentAccount } from '../agent/services/paymentAccountService';
import { buildAccountActivity, type AccountActivityEntry } from './accountBalances';
import { todayInKL } from './dateUtils';
import { matchLines, type LineMatch, type MatchEntry, type StatementLine } from './statementMatch';
import { dueDateAfter, shiftMonth, statementPeriodToDateRange } from './statementPeriod';
import { loadAllTransactions } from './transactions';

// Dashboard-only tables (scripts/migrate-card-statements.sql), so not in the vendored schema.
const cardDueDays = pgTable('card_due_days', {
    accountId: integer('account_id').primaryKey(),
    userId: integer('user_id').notNull(),
    dueDay: integer('due_day').notNull(),
});
const cardStatements = pgTable('card_statements', {
    accountId: integer('account_id').notNull(),
    period: text('period').notNull(),
    userId: integer('user_id').notNull(),
    bankTotal: numeric('bank_total', { precision: 12, scale: 2 }),
    lines: jsonb('lines').$type<StatementLine[]>().notNull().default([]),
}, (t) => [primaryKey({ columns: [t.accountId, t.period] })]);
const cardStatementEntries = pgTable('card_statement_entries', {
    accountId: integer('account_id').notNull(),
    entryKey: text('entry_key').notNull(),
    userId: integer('user_id').notNull(),
    period: text('period'),
    checked: boolean('checked').notNull().default(false),
}, (t) => [primaryKey({ columns: [t.accountId, t.entryKey] })]);

/**
 * open: still running. due: the latest closed one, not fully paid. late: the same, past its due date.
 * paid: fully paid, or nothing was owed. past: an older one that was not fully paid; what was left
 * went on to the next statement.
 */
export type StatementStatus = 'open' | 'due' | 'late' | 'paid' | 'past';

export interface CardStatement {
    accountId: number;
    name: string;
    /** Month label, as in statementPeriod.ts. */
    period: string;
    periodStart: string;
    /** Last day of the statement period. */
    closeDate: string;
    /** Null until the user gives the card a payment due day. */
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
    /** Still to pay: the bank's total, or the expected one without it, less what was paid from the closing day on. */
    left: number;
}

export interface StatementEntry extends MatchEntry {
    id: number;
    type: 'expense' | 'income' | 'transfer_out';
    category: string;
    checked: boolean;
    /** Put here by the user; its date falls in another statement. */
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
    lines: (StatementLine & LineMatch)[];
    /** The entries the lines point at that are not on this statement. */
    elsewhere: (MatchEntry & { period: string })[];
}

export interface CardStatementView {
    statementDay: number | null;
    dueDay: number | null;
    today: string;
    firstPeriod: string | null;
    /** The one running now. */
    openPeriod: string | null;
    /** The account that last paid this card. */
    usualAccount: string | null;
    statement: StatementDetail | null;
}

const roundMoney = (n: number) => Math.round(n * 100) / 100;
const closeOf = (day: number, period: string) => statementPeriodToDateRange(period, day).end;

/** The statement a purchase falls in: the first one that closes on or after its date. */
export function periodOfCharge(day: number, date: string): string {
    let period = date.slice(0, 7);
    while (closeOf(day, period) < date) period = shiftMonth(period, 1);
    return period;
}

/** The statement a card payment settles: the last one closed by then. Paying on the closing day counts. */
export function periodOfPayment(day: number, date: string): string {
    let period = shiftMonth(date.slice(0, 7), 1);
    while (closeOf(day, period) > date) period = shiftMonth(period, -1);
    return period;
}

export function isMissingTable(error: unknown): boolean {
    const e = error as { code?: string; cause?: { code?: string } };
    return e?.code === '42P01' || e?.cause?.code === '42P01';
}

type Saved = {
    dueDays: Map<number, number>;
    statements: (typeof cardStatements.$inferSelect)[];
    entries: (typeof cardStatementEntries.$inferSelect)[];
};

/** Nothing saved yet when the tables are not there: statements still show, only without the extras. */
async function loadSaved(): Promise<Saved> {
    const db = requireDb();
    try {
        const [dueDays, statements, entries] = await Promise.all([
            db.select().from(cardDueDays).where(ownedBy(cardDueDays)),
            db.select().from(cardStatements).where(ownedBy(cardStatements)),
            db.select().from(cardStatementEntries).where(ownedBy(cardStatementEntries)),
        ]);
        return { dueDays: new Map(dueDays.map((row) => [row.accountId, row.dueDay])), statements, entries };
    } catch (error) {
        if (isMissingTable(error)) return { dueDays: new Map(), statements: [], entries: [] };
        throw error;
    }
}

type Transactions = Awaited<ReturnType<typeof loadAllTransactions>>;
type Placed = AccountActivityEntry & { key: string; period: string; moved: boolean; checked: boolean };

const keyOf = (entry: Pick<AccountActivityEntry, 'type' | 'id'>) =>
    `${entry.type === 'expense' ? 'expense' : 'income'}:${entry.id}`;
const isPayment = (entry: Pick<AccountActivityEntry, 'type'>) => entry.type === 'transfer_in';
const signedAmount = (entry: Pick<AccountActivityEntry, 'direction' | 'amount'>) =>
    entry.direction === 'out' ? entry.amount : -entry.amount;
const toMatch = (entry: Placed): MatchEntry => ({
    key: entry.key,
    date: entry.date,
    description: entry.description,
    amount: signedAmount(entry),
});

/** One card with every entry put on its statement. */
function openCard(account: PaymentAccount, day: number, rows: Transactions, saved: Saved, today: string) {
    const marks = new Map(saved.entries.filter((row) => row.accountId === account.id).map((row) => [row.entryKey, row]));
    const placed = buildAccountActivity(account, rows.expenseRows, rows.incomeRows, rows.investedExpenseIds).map(
        (entry): Placed => {
            const key = keyOf(entry);
            const mark = marks.get(key);
            const own = isPayment(entry) ? periodOfPayment(day, entry.date) : periodOfCharge(day, entry.date);
            const period = mark?.period ?? own;
            return { ...entry, key, period, moved: period !== own, checked: mark?.checked ?? false };
        }
    );
    const savedStatements = new Map(
        saved.statements.filter((row) => row.accountId === account.id).map((row) => [row.period, row])
    );
    const dueDay = saved.dueDays.get(account.id) ?? null;
    const openPeriod = periodOfCharge(day, today);

    const firstPeriod = placed.reduce((first, entry) => (entry.period < first ? entry.period : first), openPeriod);
    const summaries = new Map<string, CardStatement & { rest: number }>();

    function summary(period: string): CardStatement {
        const { rest: _, ...statement } = summarize(period);
        return statement;
    }

    /** `rest` is what is left with its sign: below zero when too much was paid. */
    function summarize(period: string): CardStatement & { rest: number } {
        const known = summaries.get(period);
        if (known) return known;
        const closeDate = closeOf(day, period);
        const dueDate = dueDay == null ? null : dueDateAfter(closeDate, dueDay);
        const own = placed.filter((entry) => entry.period === period);
        const amount = roundMoney(own.filter((e) => !isPayment(e)).reduce((sum, e) => sum + signedAmount(e), 0));
        const paid = roundMoney(own.filter(isPayment).reduce((sum, e) => sum + e.amount, 0));
        const printed = savedStatements.get(period)?.bankTotal;
        const bankTotal = printed == null ? null : parseFloat(printed);
        // The bank's total already has payments from before the closing day taken off.
        const early = own.filter((e) => isPayment(e) && e.date < closeDate).reduce((sum, e) => sum + e.amount, 0);
        const before = period > firstPeriod ? summarize(shiftMonth(period, -1)).rest : 0;
        // What is still to pay on the closed statement is asked for there, not again on the open one.
        const carried = period >= openPeriod ? Math.min(0, before) : before;
        const expected = roundMoney(amount + carried - early);
        const rest = roundMoney((bankTotal ?? expected) - (paid - early));
        const left = Math.max(0, rest);
        let status: StatementStatus = 'paid';
        if (period >= openPeriod) status = 'open';
        else if (left > 0) {
            if (period < shiftMonth(openPeriod, -1)) status = 'past';
            else status = dueDate && dueDate < today ? 'late' : 'due';
        }
        const result = {
            accountId: account.id,
            name: account.name,
            period,
            // The day after the last one closed, so a short month never puts one day on two statements.
            periodStart: nextDay(closeOf(day, shiftMonth(period, -1))),
            closeDate,
            dueDate,
            status,
            amount,
            carried,
            expected,
            bankTotal,
            paid,
            left,
            rest,
        };
        summaries.set(period, result);
        return result;
    }

    /** Entries a line pasted for `period` already stands for. */
    function matchedOn(period: string): (string | null)[] {
        const lines = savedStatements.get(period)?.lines ?? [];
        if (lines.length === 0) return [];
        const own = placed.filter((entry) => entry.period === period && !isPayment(entry));
        return matchLines(lines, own.map(toMatch), [], placed.filter(isPayment).map(toMatch))
            .filter((match) => match.state === 'matched')
            .map((match) => match.key);
    }

    function detail(period: string): StatementDetail {
        const own = placed.filter((entry) => entry.period === period);
        const charges = own.filter((entry) => !isPayment(entry));
        const around = [shiftMonth(period, -1), shiftMonth(period, 1)];
        const taken = new Set(around.flatMap(matchedOn));
        const nearby = placed.filter(
            (entry) => !isPayment(entry) && !entry.checked && !taken.has(entry.key) && around.includes(entry.period)
        );
        const lines = savedStatements.get(period)?.lines ?? [];
        const matches = matchLines(lines, charges.map(toMatch), nearby.map(toMatch), placed.filter(isPayment).map(toMatch));
        const foreign = new Map(
            rows.expenseRows
                .filter((row) => row.recurringId != null && !row.chargeConfirmed)
                .map((row) => [row.id, row.recurringId])
        );
        const paidFrom = new Map(rows.incomeRows.map((row) => [row.id, row.fromPaymentMethod]));
        return {
            ...summary(period),
            entries: charges.map((entry) => ({
                ...toMatch(entry),
                id: entry.id,
                type: entry.type as StatementEntry['type'],
                category: entry.category,
                checked: entry.checked,
                moved: entry.moved,
                confirmBillId: entry.type === 'expense' ? (foreign.get(entry.id) ?? null) : null,
            })),
            payments: own.filter(isPayment).map((entry) => ({
                key: entry.key,
                id: entry.id,
                date: entry.date,
                amount: entry.amount,
                from: paidFrom.get(entry.id) ?? null,
                moved: entry.moved,
            })),
            lines: lines.map((line, index) => ({ ...line, ...matches[index] })),
            elsewhere: nearby
                .filter((entry) => matches.some((match) => match.state === 'elsewhere' && match.key === entry.key))
                .map((entry) => ({ ...toMatch(entry), period: entry.period })),
        };
    }

    // Entries come newest first.
    const lastPayment = placed.find(isPayment);
    const paidFrom = rows.incomeRows.find((row) => row.id === lastPayment?.id)?.fromPaymentMethod;
    const usualAccount = resolvePaymentMethod(paidFrom ?? '');
    return { dueDay, openPeriod, firstPeriod, usualAccount, placed, summary, detail };
}

function nextDay(date: string): string {
    const day = new Date(`${date}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + 1);
    return day.toISOString().slice(0, 10);
}

/** For the bills timeline: statements that close in `month`, and those to be paid in it. */
export async function getStatementsInMonth(month: string) {
    const [accounts, rows, saved] = await Promise.all([listActivePaymentAccounts(), loadAllTransactions(), loadSaved()]);
    const today = todayInKL();
    const all = accounts.flatMap((account) => {
        if (account.accountType !== 'credit' || account.statementDay == null) return [];
        const card = openCard(account, account.statementDay, rows, saved, today);
        // Day 1 closes a month before its label; a payment is due up to a month after the close.
        return [-1, 0, 1].map((by) => card.summary(shiftMonth(month, by)));
    });
    return {
        closing: all
            .filter((s) => s.closeDate.startsWith(month))
            .sort((a, b) => a.closeDate.localeCompare(b.closeDate) || a.name.localeCompare(b.name)),
        due: all
            .filter((s) => s.dueDate?.startsWith(month))
            .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!) || b.left - a.left),
    };
}

/** What the user asked for cannot be done; the message is for them. */
export class StatementError extends Error {}

async function requireCard(accountId: number): Promise<PaymentAccount> {
    const account = await getPaymentAccountById(accountId);
    if (!account || account.accountType !== 'credit') throw new StatementError('Card not found');
    return account;
}

async function requireOpenCard(accountId: number) {
    const account = await requireCard(accountId);
    if (account.statementDay == null) throw new StatementError('Set the statement day first');
    const [rows, saved] = await Promise.all([loadAllTransactions(), loadSaved()]);
    return openCard(account, account.statementDay, rows, saved, todayInKL());
}

/** Without a period: the latest closed statement, the one to check and pay. */
export async function getCardStatement(accountId: number, period?: string): Promise<CardStatementView> {
    const account = await requireCard(accountId);
    const today = todayInKL();
    const [rows, saved] = await Promise.all([loadAllTransactions(), loadSaved()]);
    if (account.statementDay == null) {
        const dueDay = saved.dueDays.get(accountId) ?? null;
        return { statementDay: null, dueDay, today, firstPeriod: null, openPeriod: null, usualAccount: null, statement: null };
    }
    const card = openCard(account, account.statementDay, rows, saved, today);
    const latest = shiftMonth(card.openPeriod, -1);
    let shown = period ?? (latest < card.firstPeriod ? card.openPeriod : latest);
    if (shown > card.openPeriod) shown = card.openPeriod;
    return {
        statementDay: account.statementDay,
        dueDay: card.dueDay,
        today,
        firstPeriod: card.firstPeriod,
        openPeriod: card.openPeriod,
        usualAccount: card.usualAccount,
        statement: card.detail(shown),
    };
}

export async function saveDueDay(accountId: number, dueDay: number | null) {
    await requireCard(accountId);
    const db = requireDb();
    if (dueDay == null) {
        await db.delete(cardDueDays).where(and(ownedBy(cardDueDays), eq(cardDueDays.accountId, accountId)));
        return;
    }
    await db
        .insert(cardDueDays)
        .values({ accountId, userId: currentUserId(), dueDay })
        .onConflictDoUpdate({ target: cardDueDays.accountId, set: { dueDay }, setWhere: ownedBy(cardDueDays) });
}

/**
 * Saved totals, lines and moved entries are kept by month label, and a label can mean other dates once the
 * statement day changes (day 1 closes a month earlier). Puts them on the statement that closes nearest.
 */
export async function relabelStatements(accountId: number, oldDay: number, newDay: number) {
    const label = todayInKL().slice(0, 7);
    const distance = (by: number) =>
        Math.abs(Date.parse(closeOf(newDay, shiftMonth(label, by))) - Date.parse(closeOf(oldDay, label)));
    const by = [0, -1, 1].reduce((best, next) => (distance(next) < distance(best) ? next : best));
    if (by === 0) return;
    try {
        await requireDb().transaction(async (tx) => {
            const ofCard = and(ownedBy(cardStatements), eq(cardStatements.accountId, accountId));
            // Taken out and put back, because moving them one by one would run into the next month's row.
            const rows = await tx.delete(cardStatements).where(ofCard).returning();
            if (rows.length > 0) {
                await tx.insert(cardStatements).values(
                    rows.map((row) => ({ ...row, userId: currentUserId(), period: shiftMonth(row.period, by) }))
                );
            }
            const entries = await tx
                .select()
                .from(cardStatementEntries)
                .where(and(ownedBy(cardStatementEntries), eq(cardStatementEntries.accountId, accountId)));
            for (const { entryKey, period } of entries) {
                if (period == null) continue;
                await tx
                    .update(cardStatementEntries)
                    .set({ period: shiftMonth(period, by) })
                    .where(
                        and(
                            ownedBy(cardStatementEntries),
                            eq(cardStatementEntries.accountId, accountId),
                            eq(cardStatementEntries.entryKey, entryKey)
                        )
                    );
            }
        });
    } catch (error) {
        if (!isMissingTable(error)) throw error;
    }
}

export async function saveStatement(
    accountId: number,
    period: string,
    fields: { bankTotal?: number | null; lines?: StatementLine[] }
) {
    await requireCard(accountId);
    const set = {
        ...(fields.bankTotal !== undefined && { bankTotal: fields.bankTotal == null ? null : fields.bankTotal.toFixed(2) }),
        ...(fields.lines && { lines: fields.lines }),
    };
    if (Object.keys(set).length === 0) return;
    await requireDb()
        .insert(cardStatements)
        .values({ accountId, period, userId: currentUserId(), ...set })
        .onConflictDoUpdate({
            target: [cardStatements.accountId, cardStatements.period],
            set,
            setWhere: ownedBy(cardStatements),
        });
}

export async function ignoreLine(accountId: number, period: string, index: number, ignored: boolean) {
    await requireCard(accountId);
    await requireDb()
        .update(cardStatements)
        .set({ lines: sql`jsonb_set(${cardStatements.lines}, ARRAY[${String(index)}, 'ignored'], to_jsonb(${ignored}::boolean))` })
        .where(
            and(
                ownedBy(cardStatements),
                eq(cardStatements.accountId, accountId),
                eq(cardStatements.period, period),
                sql`jsonb_array_length(${cardStatements.lines}) > ${index}`
            )
        );
}

/** Ticks an entry, or puts it on another statement; a null period goes back to the one its date falls in. */
export async function markEntry(accountId: number, key: string, fields: { checked?: boolean; period?: string | null }) {
    const card = await requireOpenCard(accountId);
    if (!card.placed.some((entry) => entry.key === key)) throw new StatementError('This entry is not on this card any more');
    await requireDb()
        .insert(cardStatementEntries)
        .values({ accountId, entryKey: key, userId: currentUserId(), ...fields })
        .onConflictDoUpdate({
            target: [cardStatementEntries.accountId, cardStatementEntries.entryKey],
            set: fields,
            setWhere: ownedBy(cardStatementEntries),
        });
}

const cardsBeingPaid = new Set<number>();

/**
 * Records a payment into the card, and puts it on `period` when its date alone would not.
 * The ticks on that statement are cleared, also when only a part was paid.
 */
export async function payStatement(
    accountId: number,
    payment: { period: string; date: string; amount: number; from: string }
) {
    // A double click must not record it twice.
    if (cardsBeingPaid.has(accountId)) throw new StatementError('This payment is already being saved');
    cardsBeingPaid.add(accountId);
    try {
        const account = await requireCard(accountId);
        if (account.statementDay == null) throw new StatementError('Set the statement day first');
        const card = await requireOpenCard(accountId);
        const own = periodOfPayment(account.statementDay, payment.date);
        const elsewhere = own !== payment.period;
        // What was left on an older statement is part of the next one by now, so paying it there would not count.
        if (elsewhere && payment.period < shiftMonth(card.openPeriod, -1)) {
            throw new StatementError('A payment on this date belongs to a later statement. Record it there.');
        }
        // A second try after a lost answer. Two real ones the same can still be logged as transfers.
        if (card.placed.some((e) => isPayment(e) && e.date === payment.date && e.amount === payment.amount)) {
            throw new StatementError('A payment of this amount on this date is already recorded');
        }
        const ticked = card.placed.filter((e) => e.period === payment.period && e.checked).map((e) => e.key);
        await requireDb().transaction(async (tx) => {
            const id = await appendIncome(
                payment.date,
                payment.amount,
                'MYR',
                'Account transfer',
                `Payment to ${account.name}`,
                undefined,
                undefined,
                account.name,
                payment.from,
                undefined,
                tx
            );
            if (elsewhere) {
                await tx
                    .insert(cardStatementEntries)
                    .values({ accountId, entryKey: `income:${id}`, userId: currentUserId(), period: payment.period });
            }
            if (ticked.length > 0) {
                await tx
                    .update(cardStatementEntries)
                    .set({ checked: false })
                    .where(
                        and(
                            ownedBy(cardStatementEntries),
                            eq(cardStatementEntries.accountId, accountId),
                            inArray(cardStatementEntries.entryKey, ticked)
                        )
                    );
            }
        });
    } finally {
        cardsBeingPaid.delete(accountId);
    }
}
