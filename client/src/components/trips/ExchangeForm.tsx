import { useState } from 'react';
import { createExpenseTransaction, type Trip } from '../../api';
import { rateText } from '../../utils/tripLog';
import PaymentMethodSelect from '../PaymentMethodSelect';
import TripFormShell from './TripFormShell';

interface Props {
    trip: Trip;
    defaultDate: string;
    onClose: () => void;
    onSaved: () => Promise<void>;
}

/** Ringgit changed into the trip's currency. */
export default function ExchangeForm({ trip, defaultDate, onClose, onSaved }: Props) {
    const [myr, setMyr] = useState('');
    const [foreign, setForeign] = useState('');
    const [account, setAccount] = useState('');
    const [date, setDate] = useState(defaultDate);
    const paid = parseFloat(myr);
    const got = parseFloat(foreign);

    function check() {
        if (!(paid > 0)) return 'Enter how much RM you paid.';
        if (!(got > 0)) return `Enter how much ${trip.tripCurrency} you got.`;
        if (!account) return 'Pick where the RM came from.';
        if (!date) return 'Pick the date.';
        return null;
    }

    async function save() {
        await createExpenseTransaction({
            date,
            amount: paid,
            category: 'Travel',
            description: `Currency exchange (${trip.tripCurrency})`,
            paymentMethod: account,
            tripId: trip.id,
            tripLeg: 'exchange',
            fxAmount: got,
            fxCurrency: trip.tripCurrency,
        });
        await onSaved();
    }

    return (
        <TripFormShell title={`Exchange money: ${trip.name}`} check={check} save={save} onClose={onClose}>
            <div className="trip-form-pair">
                <label className="form-field">
                    <span>You paid (RM)</span>
                    <input autoFocus type="number" inputMode="decimal" min="0.01" step="0.01" value={myr} onChange={(e) => setMyr(e.target.value)} />
                </label>
                <label className="form-field">
                    <span>You got ({trip.tripCurrency})</span>
                    <input type="number" inputMode="decimal" min="0.01" step="0.01" value={foreign} onChange={(e) => setForeign(e.target.value)} />
                </label>
                <div className="form-field">
                    <label htmlFor="trip-exchange-account">Paid from</label>
                    <PaymentMethodSelect id="trip-exchange-account" value={account} onChange={setAccount} excludeTypes={['credit', 'investment']} />
                </div>
                <label className="form-field">
                    <span>Date</span>
                    <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
            </div>
            <p className="rec-soft">{paid > 0 && got > 0 ? `Your rate: ${rateText(paid, got, trip.tripCurrency)}` : 'The rate is worked out for you.'}</p>
        </TripFormShell>
    );
}
