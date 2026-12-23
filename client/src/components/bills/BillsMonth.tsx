import type { BillsTimeline, BillStatus } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import { getCalendarCells } from '../../utils/dateRange';
import { STATUS_LABELS, cardAmount, cardPaymentsOf, dayStatus, niceDate, plural, sumBills } from './billsFormat';
import StatusMark from './StatusMark';

const WEEKDAY_HEADS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LEGEND: BillStatus[] = ['due', 'paid', 'missing', 'confirm'];

interface Props {
    data: BillsTimeline;
    showCards: boolean;
    picked: string | null;
    onPick: (date: string) => void;
}

/** The month at a glance: a mark on each day with a bill, bigger when more money is due. */
export default function BillsMonth({ data, showCards, picked, onPick }: Props) {
    const formatMYR = useFormatMYR();
    const cards = showCards ? cardPaymentsOf(data) : [];
    const dates = new Set([...data.bills.map((bill) => bill.date), ...cards.map((card) => card.dueDate!)]);
    const days = new Map(
        [...dates].map((date) => {
            const bills = data.bills.filter((bill) => bill.date === date);
            const payments = cards.filter((card) => card.dueDate === date);
            const total = sumBills(bills) + payments.reduce((sum, card) => sum + cardAmount(card), 0);
            return [date, { bills, payments, total, status: dayStatus(bills, payments) }];
        })
    );
    const most = Math.max(0, ...[...days.values()].map((day) => day.total));
    const shown = LEGEND.filter((status) => [...days.values()].some((day) => day.status === status));

    return (
        <section className="bills-card bills-month" aria-label="Days with bills">
            <div className="bills-grid">
                {WEEKDAY_HEADS.map((name) => (
                    <span key={name} className="bills-weekday" aria-hidden="true">
                        {name}
                    </span>
                ))}
                {getCalendarCells(data.month).map((date, index) => {
                    if (!date) return <span key={`blank-${index}`} />;
                    const due = days.get(date);
                    const isToday = date === data.today;
                    const className = `bills-cell${isToday ? ' bills-cell--today' : ''}`;
                    const day = Number(date.slice(8));
                    if (!due) {
                        return (
                            <span key={date} className={className} aria-hidden="true">
                                {day}
                            </span>
                        );
                    }
                    const { bills, payments, total, status } = due;
                    const what = [
                        bills.length > 0 && plural(bills.length, 'bill'),
                        payments.length > 0 && plural(payments.length, 'card payment'),
                    ].filter(Boolean);
                    const share = most > 0 ? total / most : 0;
                    const label = `${niceDate(date)}${isToday ? ', today' : ''}: ${what.join(' and ')}, ${formatMYR(total)}, ${STATUS_LABELS[status].toLowerCase()}`;
                    return (
                        <button
                            key={date}
                            type="button"
                            className={`${className} bills-cell--bill`}
                            aria-label={label}
                            aria-pressed={picked === date}
                            title={label}
                            onClick={() => onPick(date)}
                        >
                            {day}
                            <StatusMark status={status} size={share > 0.6 ? 20 : share > 0.2 ? 16 : 12} />
                        </button>
                    );
                })}
            </div>
            {shown.length > 0 && (
                <>
                    <ul className="bills-legend">
                        {shown.map((status) => (
                            <li key={status}>
                                <StatusMark status={status} size={14} />
                                {STATUS_LABELS[status]}
                            </li>
                        ))}
                    </ul>
                    <p className="bills-sub bills-month-hint">Press a day to see its bills.</p>
                </>
            )}
        </section>
    );
}
