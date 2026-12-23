import type { BillOccurrence, BillsTimeline, BillStatus } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import { getCalendarCells } from '../../utils/dateRange';
import { STATUS_LABELS, dayStatus, niceDate, plural, sumBills } from './billsFormat';
import StatusMark from './StatusMark';

const WEEKDAY_HEADS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LEGEND: BillStatus[] = ['due', 'paid', 'missing', 'confirm'];

interface Props {
    data: BillsTimeline;
    picked: string | null;
    onPick: (date: string) => void;
}

/** The month at a glance: a mark on each day with a bill, bigger when more money is due. */
export default function BillsMonth({ data, picked, onPick }: Props) {
    const formatMYR = useFormatMYR();
    const byDate = new Map<string, BillOccurrence[]>();
    for (const bill of data.bills) byDate.set(bill.date, [...(byDate.get(bill.date) ?? []), bill]);
    const most = Math.max(0, ...[...byDate.values()].map(sumBills));
    const shown = LEGEND.filter((status) => [...byDate.values()].some((bills) => dayStatus(bills) === status));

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
                    const bills = byDate.get(date);
                    const isToday = date === data.today;
                    const className = `bills-cell${isToday ? ' bills-cell--today' : ''}`;
                    const day = Number(date.slice(8));
                    if (!bills) {
                        return (
                            <span key={date} className={className} aria-hidden="true">
                                {day}
                            </span>
                        );
                    }
                    const total = sumBills(bills);
                    const status = dayStatus(bills);
                    const share = most > 0 ? total / most : 0;
                    const label = `${niceDate(date)}${isToday ? ', today' : ''}: ${plural(bills.length, 'bill')}, ${formatMYR(total)}, ${STATUS_LABELS[status].toLowerCase()}`;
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
