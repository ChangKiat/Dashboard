import { useState } from 'react';
import type { TripExpense, TripSummary } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import { firstDays, groupByDay } from '../../utils/tripLog';
import CategoryIcon from '../CategoryIcon';
import { niceDate } from '../bills/billsFormat';
import { ChevronRightIcon, CoinsIcon } from '../icons';

const PREVIEW_COUNT = 12;

interface Props {
    summary: TripSummary;
    foreign: (amount: number, currency?: string | null) => string;
    category: string | null;
    onShowAll: () => void;
    onOpen: (row: TripExpense) => void;
}

/** The trip as a diary: every day with what it cost, and each entry to press. */
export default function TripDays({ summary, foreign, category, onShowAll, onOpen }: Props) {
    const money = useFormatMYR();
    const [showAll, setShowAll] = useState(false);
    const rows = category === null ? summary.expenses : summary.expenses.filter((row) => row.category === category && row.tripLeg !== 'exchange');
    const days = groupByDay(rows, summary.trip);
    const preview = firstDays(days, PREVIEW_COUNT);
    const shown = showAll ? days : preview;

    return (
        <section className="card trip-days" aria-labelledby="trip-days-title">
            <div className="trip-days-head">
                <h3 id="trip-days-title">{category ?? 'Day by day'}</h3>
                {category !== null && (
                    <button type="button" className="rec-link" onClick={onShowAll}>
                        Show everything
                    </button>
                )}
            </div>
            {days.length === 0 && <p className="rec-soft">Nothing here yet. Add what you spend, or pick expenses you already logged.</p>}
            {shown.map((day) => (
                <section key={day.date} aria-label={niceDate(day.date)}>
                    <h4 className="trip-day-title">
                        <span>
                            {niceDate(day.date)}
                            {day.label && <span className="rec-soft"> · {day.label}</span>}
                        </span>
                        <span>{money(day.total)}</span>
                    </h4>
                    <ul className="rec-list">
                        {day.rows.map((row) => {
                            const isExchange = row.tripLeg === 'exchange';
                            const paidWith = row.tripLeg === 'fund' ? `${row.fxCurrency ?? summary.trip.tripCurrency} cash` : row.paymentMethod;
                            return (
                                <li key={row.id}>
                                    <button type="button" id={`trip-entry-${row.id}`} className="rec-row" onClick={() => onOpen(row)}>
                                        {isExchange ? (
                                            <span className="category-icon category-icon--sm" aria-hidden="true">
                                                <CoinsIcon size={16} />
                                            </span>
                                        ) : (
                                            <CategoryIcon category={row.category} size="sm" />
                                        )}
                                        <span className="rec-row-text">
                                            <strong className="trip-entry-name">{row.description}</strong>
                                            <span className="rec-soft">
                                                {[isExchange ? 'Money exchanged, not counted as spent' : category === null && row.category, paidWith].filter(Boolean).join(' · ')}
                                            </span>
                                        </span>
                                        <span className="rec-row-end">
                                            {isExchange ? <span className="rec-soft">{money(row.amount)}</span> : <strong>{money(row.netAmount)}</strong>}
                                            {row.fxAmount !== null && <span className="rec-soft">{foreign(row.fxAmount, row.fxCurrency)}</span>}
                                            {row.reimbursed > 0 && <span className="rec-soft">after {money(row.reimbursed)} back</span>}
                                        </span>
                                        <ChevronRightIcon size={16} />
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                </section>
            ))}
            {days.length > preview.length && (
                <button type="button" className="show-more-btn" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
                    {showAll ? 'Show fewer' : `Show all ${rows.length} entries`}
                </button>
            )}
        </section>
    );
}
