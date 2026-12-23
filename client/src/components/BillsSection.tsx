import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchBillsTimeline, type BillsTimeline } from '../api';
import { hashDetail, type TabId } from '../hooks/useSectionTab';
import { formatMonthLabel, useMonth } from '../hooks/useMonth';
import { useRefreshSignal } from '../hooks/useRefreshSignal';
import BillsDays from './bills/BillsDays';
import BillsMonth from './bills/BillsMonth';
import BillsSummary from './bills/BillsSummary';
import { canLog, cardPaymentsOf, clockTime, isCardToPay, isToPay, undatedCards, type BillFilter, type BillResult } from './bills/billsFormat';
import MonthPicker from './MonthPicker';
import '../bills.css';

const FILTERS: { id: BillFilter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'topay', label: 'To pay' },
    { id: 'paid', label: 'Paid' },
];

/** Why there is no pay button on bills to come, and what to do about missed ones. */
function autoLogNote(data: BillsTimeline) {
    if (!data.autoLog.enabled) return 'Automatic logging is off. Log each bill here once its due date comes.';
    const notes: string[] = [];
    if (data.bills.some((bill) => bill.status === 'missing' || (bill.status === 'due' && canLog(bill, data)))) {
        notes.push('Some bills were not logged. If you paid them, press Log it.');
    }
    if (data.bills.some((bill) => bill.status === 'due' && !canLog(bill, data))) {
        notes.push(`Bills log themselves on their due date at ${clockTime(data.autoLog.time)}.`);
    }
    return notes.join(' ');
}

/** #bills/2026-11 opens that month. */
function linkedMonth() {
    const detail = hashDetail();
    return detail && /^\d{4}-(0[1-9]|1[0-2])$/.test(detail) ? detail : undefined;
}

export default function BillsSection(_props: { onOpenTab: (tab: TabId) => void }) {
    const { month, setMonth } = useMonth(linkedMonth());
    const [loaded, setLoaded] = useState<BillsTimeline | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [filter, setFilter] = useState<BillFilter>('all');
    const [showCards, setShowCards] = useState(true);
    const [showEarlier, setShowEarlier] = useState(false);
    // A new object on every press, so pressing the same day again scrolls again.
    const [picked, setPicked] = useState<{ date: string } | null>(null);
    const [results, setResults] = useState<Record<string, BillResult>>({});
    const requestRef = useRef(0);

    const load = useCallback(async () => {
        const request = ++requestRef.current;
        setError(null);
        try {
            const next = await fetchBillsTimeline(month);
            if (request === requestRef.current) setLoaded(next);
        } catch (err) {
            if (request === requestRef.current) {
                setError(err instanceof Error ? err.message : 'Something went wrong.');
            }
        }
    }, [month]);

    useEffect(() => {
        void load();
        // A slow answer for a month that was left, or after leaving the page, is dropped.
        return () => {
            requestRef.current++;
        };
    }, [load]);
    useRefreshSignal(load);

    const data = loaded?.month === month ? loaded : null;
    const cardPayments = data && showCards ? cardPaymentsOf(data) : [];
    const undated = data && showCards ? undatedCards(data) : [];

    function changeMonth(next: string) {
        setMonth(next);
        setShowEarlier(false);
        setPicked(null);
        setResults({});
    }

    function changeFilter(next: BillFilter) {
        setFilter(next);
        setPicked(null);
        setResults({});
    }

    function pickDay(date: string) {
        const bills = data?.bills.filter((bill) => bill.date === date) ?? [];
        const cards = cardPayments.filter((card) => card.dueDate === date);
        const inFilter =
            filter === 'topay'
                ? bills.some(isToPay) || cards.some(isCardToPay)
                : bills.some((bill) => !isToPay(bill)) || cards.some((card) => card.left <= 0);
        if (filter !== 'all' && !inFilter) setFilter('all');
        if (data && date < data.today && bills.every((bill) => bill.status === 'paid')) setShowEarlier(true);
        setPicked({ date });
    }

    const onResult = useCallback(
        (key: string, result: BillResult) => setResults((prev) => ({ ...prev, [key]: result })),
        []
    );

    const counts = data && {
        all: data.bills.length + cardPayments.length + undated.length,
        topay: data.bills.filter(isToPay).length + cardPayments.filter(isCardToPay).length + undated.length,
        paid:
            data.bills.filter((bill) => !isToPay(bill)).length +
            cardPayments.filter((card) => card.left <= 0).length,
    };
    const isEmpty = data && data.bills.length + data.statements.length + data.cardPayments.length + data.salary.length === 0;

    return (
        <div className="bills">
            <div className="bills-toolbar">
                <MonthPicker month={month} onChange={changeMonth} />
                <a className="bills-manage" href="#recurring">
                    Manage bills
                </a>
            </div>

            {error && (
                <div className="bills-card bills-error" role="alert">
                    <p>
                        <strong>{data ? 'Could not update your bills.' : 'Could not load your bills.'}</strong> {error}
                    </p>
                    <button type="button" className="btn-secondary bills-btn" onClick={() => void load()}>
                        Try again
                    </button>
                </div>
            )}

            {!data && !error && (
                <div className="bills-loading" role="status">
                    <span className="bills-sub">Loading bills…</span>
                    <span className="bills-ghost" />
                    <span className="bills-ghost bills-ghost--tall" />
                </div>
            )}

            {isEmpty && (
                <div className="bills-card bills-empty">
                    <p>No bills in {formatMonthLabel(month)}.</p>
                    <p className="bills-sub">Add rent, phone or streaming once, and they show up here every month.</p>
                    <a className="bills-manage" href="#recurring">
                        Add a bill
                    </a>
                </div>
            )}

            {data && counts && !isEmpty && (
                <div className="bills-layout">
                    <div className="bills-side">
                        <BillsSummary data={data} />
                        <BillsMonth data={data} showCards={showCards} picked={picked?.date ?? null} onPick={pickDay} />
                    </div>
                    <div className="bills-main">
                        {data.bills.length === 0 ? (
                            <p className="bills-note">
                                No bills this month. <a href="#recurring">Add a bill</a>
                            </p>
                        ) : (
                            data.bills.some(isToPay) && <p className="bills-note">{autoLogNote(data)}</p>
                        )}
                        <div className="bills-filters">
                            <div className="bills-filter-group" role="group" aria-label="Show bills">
                                {FILTERS.map(({ id, label }) => (
                                    <button
                                        key={id}
                                        type="button"
                                        className="bills-filter"
                                        aria-pressed={filter === id}
                                        onClick={() => changeFilter(id)}
                                    >
                                        {label} <span className="bills-count">{counts[id]}</span>
                                    </button>
                                ))}
                            </div>
                            {data.statements.length + data.cardPayments.length > 0 && (
                                <label className="bills-cards-toggle">
                                    <input
                                        type="checkbox"
                                        checked={showCards}
                                        onChange={(e) => setShowCards(e.target.checked)}
                                    />
                                    Cards
                                </label>
                            )}
                        </div>
                        <BillsDays
                            data={data}
                            filter={filter}
                            showCards={showCards}
                            showEarlier={showEarlier}
                            onToggleEarlier={() => setShowEarlier((shown) => !shown)}
                            picked={picked}
                            results={results}
                            onResult={onResult}
                        />
                    </div>
                </div>
            )}
        </div>
    );
}
