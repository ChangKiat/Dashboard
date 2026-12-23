import type { BillsTimeline } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import { cardPaymentsOf, isCardToPay, isToPay, niceDate, plural, relativeDay, sumBills, undatedCards } from './billsFormat';

export default function BillsSummary({ data }: { data: BillsTimeline }) {
    const formatMYR = useFormatMYR();
    const toPay = data.bills.filter(isToPay);
    const paid = data.bills.filter((bill) => !isToPay(bill));
    const missing = toPay.filter((bill) => bill.status === 'missing').length;
    const upcoming = data.bills.filter((bill) => bill.status === 'due');
    // Bills arrive sorted by date.
    const nextDate = upcoming[0]?.date;
    const nextTotal = sumBills(upcoming.filter((bill) => bill.date === nextDate));
    const salary = data.salary.reduce((sum, row) => sum + row.amount, 0);
    const left = salary - sumBills(data.bills);

    const cards = cardPaymentsOf(data).filter(isCardToPay);
    const undated = undatedCards(data);
    const cardTotal = cards.reduce((sum, card) => sum + card.left, 0);

    return (
        <section className="bills-card bills-summary" aria-label="Totals for the month">
            <div className="bills-figures">
                <div>
                    <span className="bills-label">Still to pay</span>
                    <strong className="bills-figure">{formatMYR(sumBills(toPay))}</strong>
                    <span className="bills-sub">
                        {plural(toPay.length, 'bill')}
                        {missing > 0 && `, ${missing} not logged`}
                    </span>
                </div>
                <div>
                    <span className="bills-label">Paid</span>
                    <strong className="bills-figure bills-figure--paid">{formatMYR(sumBills(paid))}</strong>
                    <span className="bills-sub">{plural(paid.length, 'bill')}</span>
                </div>
            </div>
            {nextDate && (
                <p className="bills-next">
                    Next: <strong>{niceDate(nextDate)}</strong>, <strong>{formatMYR(nextTotal)}</strong>{' '}
                    <span className="bills-sub">({relativeDay(nextDate, data.today)})</span>
                </p>
            )}
            {cards.length > 0 && (
                <p className="bills-next">
                    Card payments due this month: <strong>{formatMYR(cardTotal)}</strong>{' '}
                    <span className="bills-sub">
                        for {plural(cards.length, 'card')}. Kept apart from the bills, because this spending was already
                        counted when you bought it.
                    </span>
                </p>
            )}
            {undated.length > 0 && (
                <p className="bills-next">
                    <strong>{formatMYR(undated.reduce((sum, card) => sum + card.left, 0))}</strong> to pay on{' '}
                    {plural(undated.length, 'card')} without a payment day.{' '}
                    <span className="bills-sub">Open the card and set the day, to see when to pay it.</span>
                </p>
            )}
            {salary > 0 && (
                <dl className="bills-salary">
                    <div>
                        <dt>Salary this month</dt>
                        <dd className="bills-in">{formatMYR(salary)}</dd>
                    </div>
                    <div>
                        <dt>{left >= 0 ? 'Left after all bills' : 'Bills are more than salary by'}</dt>
                        <dd>{formatMYR(Math.abs(left))}</dd>
                    </div>
                </dl>
            )}
        </section>
    );
}
