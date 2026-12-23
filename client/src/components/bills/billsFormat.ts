import type { BillOccurrence, BillsTimeline, BillStatus, CardStatement } from '../../api';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const STATUS_LABELS: Record<BillStatus, string> = {
    paid: 'Paid',
    confirm: 'Check amount',
    missing: 'Not logged or not paid',
    due: 'Due',
};

/** What happened to a bill since the page was opened, kept so its row can say so. */
export interface BillResult {
    kind: 'logged' | 'checked';
    warnings: string[];
}

export type BillFilter = 'all' | 'topay' | 'paid';

function utc(iso: string) {
    const [year, month, day] = iso.split('-').map(Number);
    return Date.UTC(year, month - 1, day);
}

export function weekday(iso: string) {
    return WEEKDAYS[new Date(utc(iso)).getUTCDay()];
}

export function monthShort(iso: string) {
    return MONTHS[Number(iso.slice(5, 7)) - 1];
}

/** "24 Dec" */
export function shortDate(iso: string) {
    return `${Number(iso.slice(8))} ${monthShort(iso)}`;
}

/** "Thu 24 Dec" */
export function niceDate(iso: string) {
    return `${weekday(iso)} ${shortDate(iso)}`;
}

/** "today", "tomorrow", "in 3 days", "5 days ago" */
export function relativeDay(iso: string, today: string) {
    const days = Math.round((utc(iso) - utc(today)) / 86_400_000);
    if (days === 0) return 'today';
    if (days === 1) return 'tomorrow';
    if (days === -1) return 'yesterday';
    return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

/** "09:00" to "9:00 am" */
export function clockTime(time: string) {
    const [hour, minute] = time.split(':');
    const h = Number(hour);
    return `${h % 12 || 12}:${minute} ${h < 12 ? 'am' : 'pm'}`;
}

export function plural(count: number, noun: string) {
    return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function billKey(bill: Pick<BillOccurrence, 'billId' | 'date'>) {
    return `${bill.billId}|${bill.date}`;
}

export function isToPay(bill: BillOccurrence) {
    return bill.status === 'due' || bill.status === 'missing';
}

/** The due date is here and the daily job will not log this bill on its own any more today. */
export function canLog(bill: BillOccurrence, { today, autoLog }: BillsTimeline) {
    if (bill.status === 'missing') return true;
    return bill.status === 'due' && bill.date === today && (!autoLog.enabled || autoLog.ranToday);
}

export function sumBills(bills: BillOccurrence[]) {
    return bills.reduce((sum, bill) => sum + bill.amount, 0);
}

/** The state a whole day is marked with: the one that needs the user most. */
export function dayStatus(bills: BillOccurrence[], cards: CardStatement[] = []): BillStatus {
    const order: BillStatus[] = ['missing', 'confirm', 'due', 'paid'];
    const states = [...bills.map((bill) => bill.status), ...cards.map(cardBillStatus)];
    return order.find((status) => states.includes(status)) ?? 'paid';
}

/** Card payments worth a row: there is something to pay, or it was paid. */
export function cardPaymentsOf(data: BillsTimeline) {
    return data.cardPayments.filter((card) => card.left > 0 || card.paid > 0);
}

/** An older statement that was not fully paid is over: the rest went on to the next one. */
export function isCardToPay(card: CardStatement) {
    return card.left > 0 && card.status !== 'past';
}

/** Closed and not paid, on a card without a payment day, so no due date shows it. */
export function undatedCards(data: BillsTimeline) {
    return data.statements.filter((card) => card.status === 'due' && !card.dueDate);
}

/** What the day costs: what is left to pay, or what was paid. */
export function cardAmount(card: CardStatement) {
    return card.left > 0 ? card.left : card.paid;
}

/** The same marks as for bills. */
export function cardBillStatus(card: CardStatement): BillStatus {
    if (card.left <= 0) return 'paid';
    return card.status === 'late' || card.status === 'past' ? 'missing' : 'due';
}

export function dayId(date: string) {
    return `bills-day-${date}`;
}
