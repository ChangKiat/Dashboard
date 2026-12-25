import { useState } from 'react';
import { createExpenseTransaction, type TripSummary } from '../../api';
import ExpenseCategorySelect from '../ExpenseCategorySelect';
import PaymentMethodSelect from '../PaymentMethodSelect';
import TripFormShell from './TripFormShell';

type PaidBy = 'ringgit' | 'fund' | 'card';

interface Props {
    summary: TripSummary;
    foreign: (amount: number) => string;
    defaultDate: string;
    categories: string[];
    onClose: () => void;
    onSaved: () => Promise<void>;
}

/** Something bought for the trip: in RM, with the exchanged cash, or by card in the trip's currency. */
export default function SpendForm({ summary, foreign, defaultDate, categories, onClose, onSaved }: Props) {
    const { id: tripId, tripCurrency } = summary.trip;
    const abroad = tripCurrency !== 'MYR';
    const hasCash = summary.latestExchangeRate !== null;
    const [paidBy, setPaidBy] = useState<PaidBy>(abroad ? (hasCash && summary.fundRemaining > 0 ? 'fund' : 'card') : 'ringgit');
    const [description, setDescription] = useState('');
    const [amount, setAmount] = useState('');
    const [fxAmount, setFxAmount] = useState('');
    const [date, setDate] = useState(defaultDate);
    const [category, setCategory] = useState('');
    const [account, setAccount] = useState('');

    function choose(next: PaidBy) {
        setPaidBy(next);
        // The two lists of accounts are not the same.
        setAccount('');
    }

    function check() {
        if (!description.trim()) return 'Say what it was for.';
        if (paidBy !== 'ringgit' && !(parseFloat(fxAmount) > 0)) return `Enter the ${tripCurrency} amount.`;
        if (paidBy !== 'fund' && !(parseFloat(amount) > 0)) return 'Enter the RM amount.';
        if (!date) return 'Pick the date.';
        if (!category) return 'Pick a category.';
        if (paidBy === 'card' && !account) return 'Pick the card you used.';
        return null;
    }

    async function save() {
        const base = { date, category, description: description.trim(), tripId };
        if (paidBy === 'ringgit') {
            await createExpenseTransaction({ ...base, amount: parseFloat(amount), paymentMethod: account || null });
        } else {
            await createExpenseTransaction({
                ...base,
                tripLeg: paidBy,
                fxAmount: parseFloat(fxAmount),
                fxCurrency: tripCurrency,
                ...(paidBy === 'card' ? { amount: parseFloat(amount), paymentMethod: account } : {}),
            });
        }
        await onSaved();
    }

    return (
        <TripFormShell title={`Add spending: ${summary.trip.name}`} check={check} save={save} onClose={onClose}>
            {abroad && (
                <label className="form-field">
                    <span>How did you pay?</span>
                    <select value={paidBy} onChange={(e) => choose(e.target.value as PaidBy)}>
                        <option value="fund" disabled={!hasCash}>
                            {hasCash ? `Exchanged cash (${foreign(summary.fundRemaining)} left)` : 'Exchanged cash (add the exchange first)'}
                        </option>
                        <option value="card">Credit card, price in {tripCurrency}</option>
                        <option value="ringgit">In RM, like a flight or hotel booking</option>
                    </select>
                </label>
            )}
            <label className="form-field">
                <span>What for</span>
                <input autoFocus value={description} placeholder="e.g. Dinner by the beach" onChange={(e) => setDescription(e.target.value)} />
            </label>
            <div className="trip-form-pair">
                {paidBy !== 'ringgit' && (
                    <label className="form-field">
                        <span>Amount ({tripCurrency})</span>
                        <input type="number" inputMode="decimal" min="0.01" step="0.01" value={fxAmount} onChange={(e) => setFxAmount(e.target.value)} />
                    </label>
                )}
                {paidBy !== 'fund' && (
                    <label className="form-field">
                        <span>{paidBy === 'card' ? 'Charged (RM)' : 'Amount (RM)'}</span>
                        <input type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
                    </label>
                )}
                <label className="form-field">
                    <span>Date</span>
                    <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
                <div className="form-field">
                    <label htmlFor="trip-spend-category">Category</label>
                    <ExpenseCategorySelect id="trip-spend-category" value={category} variableCategories={categories} onChange={setCategory} />
                </div>
            </div>
            {paidBy !== 'fund' && (
                <div className="form-field">
                    <label htmlFor="trip-spend-account">{paidBy === 'card' ? 'Card' : 'Paid with (optional)'}</label>
                    <PaymentMethodSelect
                        key={paidBy}
                        id="trip-spend-account"
                        value={account}
                        onChange={setAccount}
                        excludeTypes={paidBy === 'card' ? ['account', 'investment'] : ['investment']}
                    />
                </div>
            )}
        </TripFormShell>
    );
}
