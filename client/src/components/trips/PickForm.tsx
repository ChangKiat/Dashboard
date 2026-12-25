import { useEffect, useState } from 'react';
import { fetchTripLinkCandidates, linkTripExpenses, type Trip, type TripLinkCandidate } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import { niceDate, plural } from '../bills/billsFormat';
import TripFormShell from './TripFormShell';

interface Props {
    trip: Trip;
    onClose: () => void;
    onSaved: () => Promise<void>;
}

/** Puts expenses that are already logged into the trip. */
export default function PickForm({ trip, onClose, onSaved }: Props) {
    const money = useFormatMYR();
    const [range, setRange] = useState<{ start?: string; end?: string }>({});
    const [found, setFound] = useState<TripLinkCandidate[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    /** Kept when the dates or the search change. */
    const [picked, setPicked] = useState<Map<number, number>>(new Map());

    useEffect(() => {
        let cancelled = false;
        if (range.start && range.end && range.start > range.end) {
            setFound([]);
            setError('The first date is after the last date.');
            return;
        }
        fetchTripLinkCandidates(trip.id, range)
            .then((res) => {
                if (cancelled) return;
                setFound(res.entries);
                setError(null);
                // The server chose the dates: show them.
                setRange((now) => (now.start && now.end ? now : { start: res.start, end: res.end }));
            })
            .catch((err) => {
                if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load your expenses.');
            });
        return () => {
            cancelled = true;
        };
    }, [trip.id, range]);

    const term = query.trim().toLowerCase();
    const rows = (found ?? []).filter((row) => [row.description, row.category, row.paymentMethod].some((value) => value?.toLowerCase().includes(term)));
    const allPicked = rows.length > 0 && rows.every((row) => picked.has(row.id));
    const total = [...picked.values()].reduce((sum, amount) => sum + amount, 0);

    function pick(list: TripLinkCandidate[], on: boolean) {
        setPicked((now) => {
            const next = new Map(now);
            for (const row of list) {
                if (on) next.set(row.id, row.amount);
                else next.delete(row.id);
            }
            return next;
        });
    }

    async function save() {
        await linkTripExpenses(trip.id, [...picked.keys()]);
        await onSaved();
    }

    return (
        <TripFormShell
            title={`Pick expenses for ${trip.name}`}
            className="trip-form--wide"
            saveLabel={picked.size > 0 ? `Add ${picked.size} to trip` : 'Add to trip'}
            check={() => (picked.size === 0 ? 'Tick at least one expense.' : null)}
            save={save}
            onClose={onClose}
        >
            <div className="trip-form-pair">
                <label className="form-field">
                    <span>From</span>
                    <input type="date" value={range.start ?? ''} onChange={(e) => e.target.value && setRange({ ...range, start: e.target.value })} />
                </label>
                <label className="form-field">
                    <span>To</span>
                    <input type="date" value={range.end ?? ''} onChange={(e) => e.target.value && setRange({ ...range, end: e.target.value })} />
                </label>
            </div>
            <label className="form-field">
                <span>Search</span>
                <input type="search" value={query} placeholder="Name, category or card" onChange={(e) => setQuery(e.target.value)} />
            </label>
            {error ? (
                <p className="error" role="alert">
                    {error}
                </p>
            ) : found === null ? (
                <p className="rec-soft">Loading your expenses…</p>
            ) : rows.length === 0 ? (
                <p className="rec-soft">{term ? 'Nothing matches your search.' : 'No expenses to add between these dates. For a flight or hotel you booked early, pick an earlier date.'}</p>
            ) : (
                <>
                    <label className="trip-pick trip-pick--all">
                        <input type="checkbox" checked={allPicked} onChange={() => pick(rows, !allPicked)} />
                        <span className="rec-row-text">Tick all {rows.length} shown</span>
                    </label>
                    <ul className="rec-list trip-pick-list">
                        {rows.map((row) => (
                            <li key={row.id}>
                                <label className="trip-pick">
                                    <input type="checkbox" checked={picked.has(row.id)} onChange={(e) => pick([row], e.target.checked)} />
                                    <span className="rec-row-text">
                                        <strong>{row.description}</strong>
                                        <span className="rec-soft">{[niceDate(row.date), row.category, row.paymentMethod].filter(Boolean).join(' · ')}</span>
                                    </span>
                                    <strong className="rec-row-end">{money(row.amount)}</strong>
                                </label>
                            </li>
                        ))}
                    </ul>
                </>
            )}
            <p className="rec-soft" role="status">
                {picked.size > 0 && `${plural(picked.size, 'expense')} ticked · ${money(total)}`}
            </p>
        </TripFormShell>
    );
}
