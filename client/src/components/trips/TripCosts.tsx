import type { TripSummary } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import { rateText } from '../../utils/tripLog';
import CategoryIcon from '../CategoryIcon';

interface Props {
    summary: TripSummary;
    foreign: (amount: number, currency?: string | null) => string;
    /** The category the day list is showing, or null for all. */
    category: string | null;
    onCategory: (category: string | null) => void;
}

/** What the money went on, and how it was paid. */
export default function TripCosts({ summary, foreign, category, onCategory }: Props) {
    const money = useFormatMYR();
    const { spentMyr, linkedMyr, cardMyr, fundSpentMyr, reimbursedMyr, exchangedMyr, fundReceived, fundSpent, fundRemaining, tripTotalMyr } = summary;
    const paid = [
        { label: 'From your accounts and cards', amount: linkedMyr },
        { label: `By card in ${summary.trip.tripCurrency}`, amount: cardMyr },
        { label: 'With exchanged cash', amount: fundSpentMyr, note: fundSpent > 0 && foreign(fundSpent) },
        { label: 'Paid back to you', amount: -reimbursedMyr },
    ].filter((line) => Math.abs(line.amount) >= 0.005);
    const leftMyr = summary.latestExchangeRate === null ? null : Math.abs(fundRemaining) * summary.latestExchangeRate;

    return (
        <div className="trip-costs">
            <section className="card" aria-labelledby="trip-categories-title">
                <h3 id="trip-categories-title">What it went on</h3>
                {summary.byCategory.length === 0 ? (
                    <p className="rec-soft">Nothing spent on this trip yet.</p>
                ) : (
                    <>
                        <p className="rec-soft">Press one to see only that.</p>
                        <ul className="trip-categories">
                            {summary.byCategory.map((row) => {
                                const percent = (row.amountMyr / spentMyr) * 100;
                                const active = category === row.category;
                                return (
                                    <li key={row.category}>
                                        <button type="button" className="trip-category" aria-pressed={active} onClick={() => onCategory(active ? null : row.category)}>
                                            <CategoryIcon category={row.category} size="sm" />
                                            <span className="rec-row-text">
                                                <strong>{row.category}</strong>
                                                <span className="rec-soft">{row.count} {row.count === 1 ? 'entry' : 'entries'}</span>
                                            </span>
                                            <span className="rec-row-end">
                                                <strong>{money(row.amountMyr)}</strong>
                                                <span className="rec-soft">{percent < 1 ? '<1' : Math.round(percent)}%</span>
                                            </span>
                                            <span className="trip-bar" aria-hidden="true">
                                                <span style={{ width: `${Math.min(100, percent)}%` }} />
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    </>
                )}
            </section>

            {paid.length > 0 && (
                <section className="card" aria-labelledby="trip-paid-title">
                    <h3 id="trip-paid-title">How it was paid</h3>
                    <ul className="rec-list">
                        {paid.map((line) => (
                            <li key={line.label} className="trip-line">
                                <span>
                                    {line.label}
                                    {line.note && <span className="rec-soft"> · {line.note}</span>}
                                </span>
                                <span>{line.amount < 0 ? `− ${money(-line.amount)}` : money(line.amount)}</span>
                            </li>
                        ))}
                        <li className="trip-line trip-line--total">
                            <span>Total spent</span>
                            <span>{money(spentMyr)}</span>
                        </li>
                    </ul>
                </section>
            )}

            {(exchangedMyr > 0 || fundReceived > 0) && (
                <section className="card" aria-labelledby="trip-cash-title">
                    <h3 id="trip-cash-title">Your {summary.trip.tripCurrency} cash</h3>
                    <ul className="rec-list">
                        <li className="trip-line">
                            <span>
                                Exchanged<span className="rec-soft"> · {money(exchangedMyr)}</span>
                            </span>
                            <span>{foreign(fundReceived)}</span>
                        </li>
                        <li className="trip-line">
                            <span>Used</span>
                            <span>{foreign(fundSpent)}</span>
                        </li>
                        <li className="trip-line trip-line--total">
                            <span>
                                {fundRemaining < 0 ? 'Used more than you exchanged' : 'Left'}
                                {leftMyr !== null && leftMyr >= 0.005 && <span className="rec-soft"> · about {money(leftMyr)}</span>}
                            </span>
                            <span>{foreign(Math.abs(fundRemaining))}</span>
                        </li>
                    </ul>
                    <p className="rec-soft">
                        {fundReceived > 0 && `${rateText(exchangedMyr, fundReceived, summary.trip.tripCurrency)}. `}
                        {Math.abs(tripTotalMyr - spentMyr) >= 0.005 && `With all the cash you exchanged, ${money(tripTotalMyr)} left your accounts.`}
                    </p>
                </section>
            )}
        </div>
    );
}
