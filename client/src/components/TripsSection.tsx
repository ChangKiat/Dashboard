import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    deleteExpenseTransaction,
    deleteTrip,
    fetchExpenseOverview,
    fetchExpenseTransactions,
    fetchTrips,
    fetchTripSummary,
    unlinkTripExpense,
    type ExpenseTransaction,
    type TripSummary,
    type TripWithTotals,
} from '../api';
import { useAmountVisibility, useFormatMYR } from '../hooks/useAmountVisibility';
import { currentMonthInKL } from '../hooks/useMonth';
import { usePaymentAccounts } from '../hooks/usePaymentAccounts';
import { useRefreshSignal } from '../hooks/useRefreshSignal';
import { hashDetail } from '../hooks/useSectionTab';
import { tripReport } from '../utils/dashboardReports';
import { todayInKL } from '../utils/dateRange';
import { firstTrip, foreignText, sortTrips, tripBadge, tripDatesText } from '../utils/tripLog';
import { plural } from './bills/billsFormat';
import ConfirmDialog from './ConfirmDialog';
import ExpenseRecordModal from './ExpenseRecordModal';
import ExportPdfButton from './ExportPdfButton';
import ExchangeForm from './trips/ExchangeForm';
import PaidBackForm from './trips/PaidBackForm';
import PickForm from './trips/PickForm';
import SpendForm from './trips/SpendForm';
import TripCard from './trips/TripCard';
import TripCosts from './trips/TripCosts';
import TripDays from './trips/TripDays';
import TripEntryDetails from './trips/TripEntryDetails';
import TripForm from './trips/TripForm';
import '../records.css';
import '../trips.css';

type Form = 'new' | 'edit' | 'spend' | 'exchange' | 'pick' | 'paidBack';

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

export default function TripsSection() {
    const money = useFormatMYR();
    const { hidden } = useAmountVisibility();
    const { refresh: refreshAccounts } = usePaymentAccounts();
    const today = todayInKL();

    const [trips, setTrips] = useState<TripWithTotals[] | null>(null);
    const [selectedId, setSelectedId] = useState<number | null>(() => Number(hashDetail()) || null);
    const [summary, setSummary] = useState<TripSummary | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [category, setCategory] = useState<string | null>(null);
    const [entryId, setEntryId] = useState<number | null>(null);
    const [form, setForm] = useState<Form | null>(null);
    /** The normal expense being edited. */
    const [editing, setEditing] = useState<ExpenseTransaction | null>(null);
    const [asking, setAsking] = useState<'trip' | 'entry' | null>(null);
    const [busy, setBusy] = useState(false);
    const [entryError, setEntryError] = useState<string | null>(null);
    const [salary, setSalary] = useState<number | null>(null);
    const [variableCategories, setVariableCategories] = useState<string[]>([]);
    const request = useRef(0);

    /** Loads the list and one trip together, so that their totals always agree. False when it failed. */
    const load = useCallback(async (wanted: number | null): Promise<boolean> => {
        const token = ++request.current;
        try {
            const sorted = sortTrips((await fetchTrips()).entries);
            const id = (sorted.find((trip) => trip.id === wanted) ?? firstTrip(sorted, todayInKL()))?.id ?? null;
            const next = id === null ? null : await fetchTripSummary(id);
            if (token !== request.current) return true;
            setTrips(sorted);
            setSelectedId(id);
            // Sums of cents leave tiny leftovers: used-up cash has to be exactly 0.
            setSummary(next && { ...next, fundRemaining: Math.round(next.fundRemaining * 100) / 100 || 0 });
            // Its last entry may be gone.
            setCategory((now) => (next?.expenses.some((row) => row.category === now && row.tripLeg !== 'exchange') ? now : null));
            setError(null);
            return true;
        } catch (err) {
            if (token !== request.current) return true;
            setError(message(err, 'Could not load your trips.'));
            return false;
        }
    }, []);

    useEffect(() => {
        void load(Number(hashDetail()) || null);
        return () => {
            request.current++;
        };
    }, [load]);
    useRefreshSignal(() => load(selectedId));

    useEffect(() => {
        fetchExpenseOverview(currentMonthInKL())
            .then((overview) => {
                setVariableCategories(overview.variable.map((row) => row.category));
                setSalary(overview.salaryAfterTax);
            })
            .catch(() => {
                // Trips work without the budget categories and the salary.
            });
    }, []);

    // In the address, so that a reload opens the same trip. This does not count as another page.
    useEffect(() => {
        if (trips && selectedId !== null && hashDetail() !== String(selectedId)) window.history.replaceState(null, '', `#trips/${selectedId}`);
    }, [trips, selectedId]);

    // On a phone the trips are in a row to swipe: bring the open one into sight.
    useEffect(() => {
        const card = document.getElementById(`trip-${selectedId}`);
        const row = card?.parentElement;
        if (trips && card && row) row.scrollTo({ left: card.offsetLeft - row.offsetLeft - (row.clientWidth - card.offsetWidth) / 2 });
    }, [trips, selectedId]);

    const categories = useMemo(() => [...new Set([...variableCategories, 'Travel'])], [variableCategories]);

    const open = summary && summary.trip.id === selectedId ? summary : null;
    const entry = open?.expenses.find((row) => row.id === entryId);

    const foreign = (amount: number, currency?: string | null) => {
        const code = currency || open?.trip.tripCurrency || '';
        return hidden ? `${code} ••••••` : foreignText(amount, code);
    };

    /** A workday is 1/260 of a year's take-home pay (52 weeks of 5 days). */
    const workdays = (amount: number) => {
        if (!salary || salary <= 0 || amount <= 0) return null;
        if (hidden) return '•• workdays';
        const days = amount / ((salary * 12) / 260);
        return `${days < 10 ? days.toFixed(1) : Math.round(days).toLocaleString('en-MY')} workdays`;
    };

    function select(id: number) {
        if (id === selectedId) return;
        setSelectedId(id);
        setCategory(null);
        setEntryId(null);
        void load(id);
    }

    function showCategory(next: string | null) {
        setCategory(next);
        if (next === null) return;
        // On a phone the day list is above the categories: bring it back into sight.
        requestAnimationFrame(() => {
            const title = document.getElementById('trip-days-title');
            if (title && title.getBoundingClientRect().top < 0) title.scrollIntoView({ block: 'start' });
        });
    }

    async function changed(id = selectedId) {
        setSelectedId(id);
        const [loaded] = await Promise.all([load(id), refreshAccounts().catch(() => undefined)]);
        if (loaded) return;
        // The old figures would look as if nothing was saved, and invite saving it twice.
        setEntryId(null);
        setError('Saved, but the page could not be updated.');
    }

    async function saved(id = selectedId) {
        await changed(id);
        setForm(null);
    }

    function closeEntry() {
        setEntryId(null);
        setEntryError(null);
        // After a form the page has lost its place.
        requestAnimationFrame(() => document.getElementById(`trip-entry-${entryId}`)?.focus({ preventScroll: true }));
    }

    async function editEntry() {
        if (!entry) return;
        setBusy(true);
        setEntryError(null);
        try {
            const { entries } = await fetchExpenseTransactions(entry.date.slice(0, 7), { start: entry.date, end: entry.date });
            const found = entries.find((row) => row.id === entry.id);
            if (found) setEditing(found);
            else setEntryError('This expense was changed or deleted. Refresh the page.');
        } catch (err) {
            setEntryError(message(err, 'Could not open this expense.'));
        } finally {
            setBusy(false);
        }
    }

    async function removeEntry() {
        setAsking(null);
        if (!entry || !open) return;
        setBusy(true);
        setEntryError(null);
        try {
            if (entry.tripLeg === null) await unlinkTripExpense(open.trip.id, entry.id);
            else await deleteExpenseTransaction(entry.id);
            setEntryId(null);
            await changed();
        } catch (err) {
            setEntryError(message(err, 'Could not remove this entry.'));
        } finally {
            setBusy(false);
        }
    }

    async function removeTrip() {
        setAsking(null);
        if (!open) return;
        setForm(null);
        try {
            await deleteTrip(open.trip.id);
            setCategory(null);
            await changed(null);
        } catch (err) {
            setError(message(err, 'Could not delete the trip.'));
        }
    }

    if (!trips) {
        return (
            <section className="panel">
                {error ? (
                    <p className="error" role="alert">
                        {error}{' '}
                        <button type="button" className="btn-link" onClick={() => void load(selectedId)}>
                            Try again
                        </button>
                    </p>
                ) : (
                    <p className="muted">Loading trips…</p>
                )}
            </section>
        );
    }

    const total = trips.reduce((sum, trip) => sum + trip.spentMyr, 0);
    const hasForeignEntries = open?.expenses.some((row) => row.tripLeg !== null) ?? false;
    const abroad = open !== null && open.trip.tripCurrency !== 'MYR';
    // New entries start on today, or on the last day of a trip that is over.
    const lastDay = open?.trip.endDate;
    const entryDate = lastDay && lastDay < today ? lastDay : today;

    return (
        <section className="panel trips">
            <div className="trips-top">
                <p className="trips-sum">
                    {trips.length > 0 && (
                        <>
                            <strong>{plural(trips.length, 'trip')}</strong> · {money(total)} in all
                            {workdays(total) && ` · ${workdays(total)} of pay`}
                        </>
                    )}
                </p>
                <button type="button" className="btn-primary" onClick={() => setForm('new')}>
                    + New trip
                </button>
            </div>

            {error && (
                <p className="error" role="alert">
                    {error}{' '}
                    <button type="button" className="btn-link" onClick={() => void load(selectedId)}>
                        Try again
                    </button>
                </p>
            )}

            {trips.length === 0 ? (
                <div className="card trips-empty">
                    <p>No trips yet. Make one to see what it costs, day by day.</p>
                </div>
            ) : (
                <div className="trip-cards" role="group" aria-label="Your trips">
                    {trips.map((trip) => (
                        <TripCard key={trip.id} trip={trip} today={today} active={trip.id === selectedId} onOpen={() => select(trip.id)} />
                    ))}
                </div>
            )}

            {trips.length > 0 && !open && !error && <p className="muted trips-loading">Loading…</p>}
            {open && (
                <section className="trip-open" aria-labelledby="trip-title">
                    <div className="card trip-head">
                        <div className="trip-head-text">
                            <h2 id="trip-title">{open.trip.name}</h2>
                            <p className="rec-soft">
                                {[tripDatesText(open.trip), tripBadge(open.trip, today), abroad && open.trip.tripCurrency].filter(Boolean).join(' · ')}
                            </p>
                            {open.trip.notes && <p className="rec-soft">{open.trip.notes}</p>}
                        </div>
                        <dl className="trip-figures">
                            <div>
                                <dt>Total spent</dt>
                                <dd className="trip-total">{money(open.spentMyr)}</dd>
                            </div>
                            {open.days !== null && open.days > 1 && open.spentMyr > 0 && (
                                <div>
                                    <dt>A day, over {open.days} days</dt>
                                    <dd>{money(open.spentMyr / open.days)}</dd>
                                </div>
                            )}
                            {workdays(open.spentMyr) && (
                                <div>
                                    <dt>Of your pay</dt>
                                    <dd>{workdays(open.spentMyr)}</dd>
                                </div>
                            )}
                            {open.fundReceived > 0 && (
                                <div>
                                    <dt>{open.fundRemaining < 0 ? 'Cash over-used' : 'Cash left'}</dt>
                                    <dd>{foreign(Math.abs(open.fundRemaining))}</dd>
                                </div>
                            )}
                        </dl>
                        <div className="trip-actions">
                            <button type="button" className="btn-primary" onClick={() => setForm('spend')}>
                                + Add spending
                            </button>
                            <button type="button" className="btn-secondary" onClick={() => setForm('pick')}>
                                Pick from my expenses
                            </button>
                            {abroad && (
                                <button type="button" className="btn-secondary" onClick={() => setForm('exchange')}>
                                    Exchange money
                                </button>
                            )}
                            <span className="trip-actions-more">
                                <button type="button" className="btn-secondary" onClick={() => setForm('edit')}>
                                    Edit trip
                                </button>
                                <ExportPdfButton sensitive build={() => tripReport(open, money)} />
                            </span>
                        </div>
                    </div>

                    <div className="trip-columns">
                        <TripDays key={`${open.trip.id}/${category}`} summary={open} foreign={foreign} category={category} onShowAll={() => setCategory(null)} onOpen={(row) => setEntryId(row.id)} />
                        <TripCosts summary={open} foreign={foreign} category={category} onCategory={showCategory} />
                    </div>
                </section>
            )}

            {entry && open && !form && !editing && (
                <TripEntryDetails
                    row={entry}
                    tripCurrency={open.trip.tripCurrency}
                    foreign={foreign}
                    busy={busy}
                    error={entryError}
                    onClose={closeEntry}
                    onPaidBack={() => {
                        setEntryError(null);
                        setForm('paidBack');
                    }}
                    onEdit={entry.tripLeg === null ? () => void editEntry() : undefined}
                    onRemove={() => setAsking('entry')}
                />
            )}
            {editing && (
                <ExpenseRecordModal
                    entry={editing}
                    variableCategories={categories}
                    usedCategories={open?.expenses.map((row) => row.category) ?? []}
                    onClose={() => setEditing(null)}
                    onSaved={() => void changed()}
                />
            )}
            {form === 'new' && (
                <TripForm
                    trip={null}
                    currencyLocked={false}
                    onClose={() => setForm(null)}
                    onSaved={(id) => {
                        setCategory(null);
                        return saved(id);
                    }}
                />
            )}
            {open && form === 'edit' && (
                <TripForm trip={open.trip} currencyLocked={hasForeignEntries} onClose={() => setForm(null)} onSaved={() => saved()} onDelete={() => setAsking('trip')} />
            )}
            {open && form === 'spend' && (
                <SpendForm summary={open} foreign={foreign} defaultDate={entryDate} categories={categories} onClose={() => setForm(null)} onSaved={() => saved()} />
            )}
            {open && form === 'exchange' && <ExchangeForm trip={open.trip} defaultDate={entryDate} onClose={() => setForm(null)} onSaved={() => saved()} />}
            {open && form === 'pick' && <PickForm trip={open.trip} onClose={() => setForm(null)} onSaved={() => saved()} />}
            {entry && form === 'paidBack' && <PaidBackForm row={entry} today={today} onClose={() => setForm(null)} onSaved={() => saved()} />}

            <ConfirmDialog
                open={asking === 'trip'}
                title={hasForeignEntries ? 'This trip can’t be deleted yet' : 'Delete trip?'}
                message={
                    hasForeignEntries
                        ? 'First delete its exchange, cash and card entries: press each one under Day by day, then Delete.'
                        : `"${open?.trip.name}" will be deleted. Its expenses stay in Money.`
                }
                confirmLabel={hasForeignEntries ? 'OK' : 'Delete'}
                onConfirm={() => (hasForeignEntries ? setAsking(null) : void removeTrip())}
                onCancel={() => setAsking(null)}
            />
            <ConfirmDialog
                open={asking === 'entry'}
                title={entry?.tripLeg === null ? 'Take out of trip?' : 'Delete entry?'}
                message={
                    entry?.tripLeg === null
                        ? `"${entry.description}" stays in Money. It just no longer counts for this trip.`
                        : `"${entry?.description}" will be permanently removed, and your account balances change with it.`
                }
                confirmLabel={entry?.tripLeg === null ? 'Take out' : 'Delete'}
                onConfirm={() => void removeEntry()}
                onCancel={() => setAsking(null)}
            />
        </section>
    );
}
