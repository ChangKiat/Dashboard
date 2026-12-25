import { useState } from 'react';
import { createTrip, updateTrip, type Trip } from '../../api';
import TripFormShell from './TripFormShell';

const CURRENCIES = ['MYR', 'SGD', 'THB', 'IDR', 'VND', 'JPY', 'KRW', 'TWD', 'HKD', 'CNY', 'PHP', 'AUD', 'USD', 'EUR', 'GBP'];

interface Props {
    /** The trip to change, or null for a new one. */
    trip: Trip | null;
    /** Entries in the trip's currency are saved: the currency has to stay. */
    currencyLocked: boolean;
    onClose: () => void;
    onSaved: (id: number) => Promise<void>;
    onDelete?: () => void;
}

export default function TripForm({ trip, currencyLocked, onClose, onSaved, onDelete }: Props) {
    const [name, setName] = useState(trip?.name ?? '');
    const [currency, setCurrency] = useState(trip?.tripCurrency ?? 'MYR');
    const [startDate, setStartDate] = useState(trip?.startDate ?? '');
    const [endDate, setEndDate] = useState(trip?.endDate ?? '');
    const [notes, setNotes] = useState(trip?.notes ?? '');

    function check() {
        if (!name.trim()) return 'Give the trip a name.';
        if (!/^[A-Z]{3}$/.test(currency)) return 'The currency is 3 letters, like MYR or THB.';
        if (startDate && endDate && endDate < startDate) return 'The last day is before the first day.';
        return null;
    }

    async function save() {
        const fields = { name: name.trim(), tripCurrency: currency, startDate: startDate || null, endDate: endDate || null, notes: notes.trim() || null };
        const saved = trip ? await updateTrip(trip.id, fields) : await createTrip(fields);
        await onSaved(saved.trip.id);
    }

    return (
        <TripFormShell title={trip ? 'Edit trip' : 'New trip'} check={check} save={save} onClose={onClose}>
            <label className="form-field">
                <span>Name</span>
                <input autoFocus value={name} placeholder="e.g. Penang weekend" onChange={(e) => setName(e.target.value)} />
            </label>
            <div className="trip-form-pair">
                <label className="form-field">
                    <span>First day</span>
                    <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                </label>
                <label className="form-field">
                    <span>Last day</span>
                    <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                </label>
            </div>
            <label className="form-field">
                <span>Money used there</span>
                <input list="trip-currencies" value={currency} maxLength={3} disabled={currencyLocked} onChange={(e) => setCurrency(e.target.value.toUpperCase())} />
                <datalist id="trip-currencies">
                    {CURRENCIES.map((code) => (
                        <option key={code} value={code} />
                    ))}
                </datalist>
                <span className="muted form-hint">
                    {currencyLocked ? 'This trip already has entries in this currency, so it stays.' : 'Leave MYR for a trip in Malaysia.'}
                </span>
            </label>
            <label className="form-field">
                <span>Notes (optional)</span>
                <input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>
            {onDelete && (
                <button type="button" className="btn-link btn-danger-link trip-delete" onClick={onDelete}>
                    Delete trip
                </button>
            )}
        </TripFormShell>
    );
}
