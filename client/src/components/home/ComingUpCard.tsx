import type { BillOccurrence, BillsTimeline, CardStatement } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import HomeCard from './HomeCard';
import { dayLabel } from './homeDates';
import type { CardData } from './useCardData';

interface Props {
    today: string;
    /** Last day shown. */
    until: string;
    bills: CardData<BillsTimeline>;
    /** Next month's bills; its data is false when the window ends inside this month. */
    nextBills: CardData<BillsTimeline | false>;
}

const sum = (bills: BillOccurrence[]) => bills.reduce((total, bill) => total + bill.amount, 0);

/** Unpaid bills of the next two weeks, by the day they are due. */
export default function ComingUpCard({ today, until, bills, nextBills }: Props) {
    const formatMYR = useFormatMYR();
    const ready = bills.data !== null && nextBills.data !== null;
    const months = [bills.data, nextBills.data].filter((month): month is BillsTimeline => !!month);
    const inWindow = (date: string) => date >= today && date <= until;

    const due = months.flatMap((month) => month.bills).filter((bill) => bill.status === 'due' && inWindow(bill.date));
    const statements = months.flatMap((month) => month.statements).filter((card) => inWindow(card.closeDate));
    const cards = months
        .flatMap((month) => month.cardPayments)
        .filter((card) => card.left > 0 && card.status !== 'past' && inWindow(card.dueDate!));
    const cardTotal = cards.reduce((total, card) => total + card.left, 0);
    const dates = [
        ...due.map((bill) => bill.date),
        ...cards.map((card) => card.dueDate!),
        ...statements.map((card) => card.closeDate),
    ];
    const days = [...new Set(dates)]
        .sort()
        .map((date) => ({
            date,
            bills: due.filter((bill) => bill.date === date),
            cards: cards.filter((card) => card.dueDate === date),
            statements: statements.filter((card: CardStatement) => card.closeDate === date),
        }));

    return (
        <HomeCard title="Coming up" link={{ tab: 'bills', label: 'All bills' }} sources={[bills, nextBills]}>
            {ready && (
                <>
                    {due.length > 0 ? (
                        <p className="home-total">
                            <strong>{formatMYR(sum(due))}</strong>{' '}
                            <span className="home-soft">
                                in bills for the next 14 days
                                {cards.length > 0 && `, and ${formatMYR(cardTotal)} to pay on cards`}
                            </span>
                        </p>
                    ) : cards.length > 0 ? (
                        <p className="home-total">
                            <strong>{formatMYR(cardTotal)}</strong>{' '}
                            <span className="home-soft">to pay on cards in the next 14 days</span>
                        </p>
                    ) : (
                        <p className="home-empty">No bills to pay in the next 14 days.</p>
                    )}
                    {days.map((day) => (
                        <div key={day.date} className="home-day">
                            <h3>
                                <span>{dayLabel(day.date, today)}</span>
                                {day.bills.length + day.cards.length > 1 && (
                                    <span>
                                        {formatMYR(sum(day.bills) + day.cards.reduce((total, card) => total + card.left, 0))}
                                    </span>
                                )}
                            </h3>
                            <ul className="home-lines">
                                {day.bills.map((bill) => (
                                    <li key={`${bill.billId}-${bill.date}`}>
                                        <span>
                                            {bill.description}
                                            {bill.billingPrice && (
                                                <span className="home-soft">
                                                    {' '}
                                                    charged in {bill.billingPrice.currency}
                                                </span>
                                            )}
                                        </span>
                                        <span className="home-amount">
                                            {bill.billingPrice && 'about '}
                                            {formatMYR(bill.amount)}
                                        </span>
                                    </li>
                                ))}
                                {day.cards.map((card) => (
                                    <li key={`pay-${card.accountId}`}>
                                        <a className="home-link" href={`#accounts/${card.accountId}.${card.period}`}>
                                            Pay {card.name}
                                        </a>
                                        <span className="home-amount">
                                            {card.status === 'open' && 'about '}
                                            {formatMYR(card.left)}
                                        </span>
                                    </li>
                                ))}
                                {day.statements.map((card) => (
                                    <li key={`card-${card.accountId}`} className="home-soft">
                                        <span>{card.name} statement closes</span>
                                        <span className="home-amount">{formatMYR(card.amount)} so far</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </>
            )}
        </HomeCard>
    );
}
