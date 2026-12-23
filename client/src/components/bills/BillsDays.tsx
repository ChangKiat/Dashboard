import { useEffect, useRef } from 'react';
import type { BillOccurrence, BillsTimeline, CardStatement } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import { CardIcon, IncomeIcon } from '../icons';
import BillRow from './BillRow';
import CardPaymentRow from './CardPaymentRow';
import {
    billKey,
    canLog,
    cardAmount,
    cardPaymentsOf,
    dayId,
    dayStatus,
    isCardToPay,
    isToPay,
    niceDate,
    plural,
    relativeDay,
    shortDate,
    sumBills,
    undatedCards,
    weekday,
    type BillFilter,
    type BillResult,
} from './billsFormat';

interface Day {
    date: string;
    bills: BillOccurrence[];
    statements: CardStatement[];
    payments: CardStatement[];
    salary: BillsTimeline['salary'];
}

interface Props {
    data: BillsTimeline;
    filter: BillFilter;
    showCards: boolean;
    showEarlier: boolean;
    onToggleEarlier: () => void;
    picked: { date: string } | null;
    results: Record<string, BillResult>;
    onResult: (key: string, result: BillResult) => void;
}

function groupDays({ data, filter, showCards, results }: Pick<Props, 'data' | 'filter' | 'showCards' | 'results'>) {
    const days = new Map<string, Day>();
    const at = (date: string) => {
        let day = days.get(date);
        if (!day) days.set(date, (day = { date, bills: [], statements: [], payments: [], salary: [] }));
        return day;
    };
    for (const bill of data.bills) {
        // A bill just logged here stays in view, so its message can be read.
        if (filter === 'all' || (filter === 'topay') === isToPay(bill) || results[billKey(bill)]) {
            at(bill.date).bills.push(bill);
        }
    }
    if (showCards) {
        for (const card of cardPaymentsOf(data)) {
            if (filter === 'all' || (filter === 'topay' ? isCardToPay(card) : card.left <= 0)) {
                at(card.dueDate!).payments.push(card);
            }
        }
        if (filter === 'topay') for (const card of undatedCards(data)) at(card.closeDate).statements.push(card);
    }
    if (filter === 'all') {
        for (const row of data.salary) at(row.date).salary.push(row);
        if (showCards) for (const statement of data.statements) at(statement.closeDate).statements.push(statement);
    }
    return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export default function BillsDays(props: Props) {
    const { data, filter, showCards, showEarlier, onToggleEarlier, picked, results, onResult } = props;
    const formatMYR = useFormatMYR();
    const listRef = useRef<HTMLOListElement>(null);
    const { today } = data;
    const isCurrent = today.startsWith(data.month);

    useEffect(() => {
        if (!picked) return;
        const day = listRef.current?.querySelector<HTMLElement>(`#${dayId(picked.date)}`);
        if (!day) return;
        const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        day.querySelector<HTMLElement>('.bills-date')?.focus({ preventScroll: true });
        day.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
    }, [picked]);

    const days = groupDays(props);
    // Only in the full list: under Paid, folding would hide what was asked for.
    const earlier =
        isCurrent && filter === 'all'
            ? days.filter(
                  (day) =>
                      day.date < today &&
                      day.bills.every((bill) => bill.status === 'paid' && !results[billKey(bill)]) &&
                      !day.payments.some((card) => card.left > 0) &&
                      !day.statements.some(isCardToPay)
              )
            : [];
    const earlierBills = earlier.flatMap((day) => day.bills);
    const visible = showEarlier ? days : days.filter((day) => !earlier.includes(day));
    const earlierCards = earlier.flatMap((day) => day.payments);
    const earlierText = [
        earlierBills.length > 0 && `${plural(earlierBills.length, 'bill')}, ${formatMYR(sumBills(earlierBills))}`,
        earlierCards.length > 0 &&
            `${plural(earlierCards.length, 'card payment')}, ${formatMYR(earlierCards.reduce((sum, card) => sum + card.paid, 0))}`,
    ].filter(Boolean);
    const nothingToday =
        !data.bills.some((bill) => bill.date === today) &&
        !data.cardPayments.some((card) => card.dueDate === today && isCardToPay(card));
    const cardsHidden = !showCards && [...data.cardPayments, ...undatedCards(data)].some(isCardToPay);

    if (days.length === 0) {
        return (
            <p className="bills-card bills-empty">
                {filter === 'topay'
                    ? cardsHidden
                        ? 'No bills left to pay this month. Turn on Cards to see the cards to pay.'
                        : 'Nothing left to pay this month.'
                    : filter === 'paid'
                      ? 'No bills paid yet this month.'
                      : 'Nothing to show. Turn on cards to see when to pay them.'}
            </p>
        );
    }

    const todayLine = (
        <li key="today" className="bills-today-line">
            <span>
                Today, {niceDate(today)}
                {nothingToday && <span className="bills-sub"> · nothing due</span>}
            </span>
        </li>
    );
    // A day that is today carries the word itself, so the divider is only for the gap between days.
    const dividerBefore =
        isCurrent && !visible.some((day) => day.date === today)
            ? (visible.find((day) => day.date > today)?.date ?? 'end')
            : null;

    return (
        <ol className="bills-timeline" ref={listRef}>
            {earlier.length > 0 && (
                <li className="bills-earlier">
                    <span>
                        {earlierText.length > 0 ? `Paid earlier: ${earlierText.join(', and ')}` : 'Earlier this month'}
                    </span>
                    <button
                        type="button"
                        className="btn-secondary bills-btn"
                        aria-expanded={showEarlier}
                        aria-label={showEarlier ? 'Hide earlier days' : 'Show earlier days'}
                        onClick={onToggleEarlier}
                    >
                        {showEarlier ? 'Hide' : 'Show'}
                    </button>
                </li>
            )}
            {visible.flatMap((day) => {
                const isToday = day.date === today;
                const toShow = day.bills.length + day.payments.length > 0;
                const status = toShow ? dayStatus(day.bills, day.payments) : 'none';
                const total = sumBills(day.bills) + day.payments.reduce((sum, card) => sum + cardAmount(card), 0);
                const upTo = data.bills.filter((bill) => isToPay(bill) && bill.date <= day.date);
                const showUpTo =
                    day.date >= today && day.bills.some(isToPay) && upTo.some((bill) => bill.date !== day.date);
                const node = (
                    <li
                        key={day.date}
                        id={dayId(day.date)}
                        className={`bills-day bills-day--${status}${isToday ? ' bills-day--today' : ''}${
                            picked?.date === day.date ? ' bills-day--picked' : ''
                        }`}
                    >
                        <div className="bills-day-head">
                            <h3 className="bills-date" tabIndex={-1}>
                                {weekday(day.date)} {Number(day.date.slice(8))}
                                <span className="bills-when">{relativeDay(day.date, today)}</span>
                            </h3>
                            {toShow && <strong className="bills-day-total">{formatMYR(total)}</strong>}
                        </div>
                        <ul className="bills-card bills-rows">
                            {day.salary.map((row) => (
                                <li key={`salary-${row.id}`} className="bills-row bills-row--in">
                                    <div className="bills-row-main">
                                        <span className="bills-row-icon">
                                            <IncomeIcon size={18} />
                                        </span>
                                        <div className="bills-row-text">
                                            <span className="bills-name">{row.description || 'Salary'}</span>
                                            <span className="bills-sub">Salary, money in</span>
                                        </div>
                                        <span className="bills-amount bills-in">+ {formatMYR(row.amount)}</span>
                                    </div>
                                </li>
                            ))}
                            {day.bills.map((bill) => (
                                <BillRow
                                    key={billKey(bill)}
                                    bill={bill}
                                    canLog={canLog(bill, data)}
                                    result={results[billKey(bill)]}
                                    onResult={onResult}
                                />
                            ))}
                            {day.payments.map((card) => (
                                <CardPaymentRow key={`pay-${card.accountId}-${card.period}`} card={card} />
                            ))}
                            {day.statements.map((card) => (
                                <li key={`card-${card.accountId}`} className="bills-row bills-row--card">
                                    <div className="bills-row-main">
                                        <span className="bills-row-icon">
                                            <CardIcon size={18} />
                                        </span>
                                        <div className="bills-row-text">
                                            <span className="bills-name">
                                                {card.name} statement {card.status === 'open' ? 'closes' : 'closed'}
                                            </span>
                                            <span className="bills-sub">
                                                {shortDate(card.periodStart)} to {shortDate(card.closeDate)}
                                                {isCardToPay(card) &&
                                                    card.status !== 'open' &&
                                                    (card.dueDate ? `, pay by ${shortDate(card.dueDate)}` : `, ${formatMYR(card.left)} to pay`)}
                                            </span>
                                        </div>
                                        <div className="bills-row-money">
                                            <span className="bills-amount">{formatMYR(card.amount)}</span>
                                            <span className="bills-sub">{card.status === 'open' ? 'spent so far' : 'spent'}</span>
                                        </div>
                                    </div>
                                    {card.status !== 'open' && (
                                        <a className="bills-manage" href={`#accounts/${card.accountId}.${card.period}`}>
                                            {isCardToPay(card) ? 'Check and pay' : 'See statement'}
                                        </a>
                                    )}
                                </li>
                            ))}
                        </ul>
                        {showUpTo && (
                            <p className="bills-sub bills-upto">
                                {plural(upTo.length, 'bill')} to pay by this date, {formatMYR(sumBills(upTo))} in total
                            </p>
                        )}
                    </li>
                );
                return dividerBefore === day.date ? [todayLine, node] : [node];
            })}
            {dividerBefore === 'end' && todayLine}
        </ol>
    );
}
