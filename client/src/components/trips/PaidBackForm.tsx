import { useState } from 'react';
import { createIncomeTransaction, type TripExpense } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import PaymentMethodSelect from '../PaymentMethodSelect';
import TripFormShell from './TripFormShell';

interface Props {
    row: TripExpense;
    today: string;
    onClose: () => void;
    onSaved: () => Promise<void>;
}

/** Money someone gave back for one entry. Saved as a transfer to you that is tied to it. */
export default function PaidBackForm({ row, today, onClose, onSaved }: Props) {
    const money = useFormatMYR();
    const [person, setPerson] = useState('');
    const [amount, setAmount] = useState('');
    const [account, setAccount] = useState('');
    const [date, setDate] = useState(today);

    function check() {
        const value = parseFloat(amount);
        if (!person.trim()) return 'Say who paid you back.';
        if (!(value > 0)) return 'Enter how much you got back.';
        if (value > Math.round(row.netAmount * 100) / 100) return `That is more than your cost of ${money(row.netAmount)}.`;
        if (!account) return 'Pick where the money went.';
        if (!date) return 'Pick the date.';
        return null;
    }

    async function save() {
        await createIncomeTransaction({
            date,
            amount: parseFloat(amount),
            category: 'Transfer',
            description: `Reimbursement from ${person.trim()}`,
            source: person.trim(),
            expenseId: row.id,
            paymentMethod: account,
        });
        await onSaved();
    }

    return (
        <TripFormShell title={`Paid back for: ${row.description}`} check={check} save={save} onClose={onClose}>
            <label className="form-field">
                <span>Who paid you back</span>
                <input autoFocus value={person} onChange={(e) => setPerson(e.target.value)} />
            </label>
            <div className="trip-form-pair">
                <label className="form-field">
                    <span>Amount (RM)</span>
                    <input type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
                    <span className="muted form-hint">Up to {money(row.netAmount)}</span>
                </label>
                <label className="form-field">
                    <span>Date</span>
                    <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
            </div>
            <div className="form-field">
                <label htmlFor="trip-paid-back-account">Received into</label>
                <PaymentMethodSelect id="trip-paid-back-account" value={account} onChange={setAccount} />
            </div>
        </TripFormShell>
    );
}
