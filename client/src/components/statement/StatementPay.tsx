import { useState, type FormEvent } from 'react';
import { payCardStatement, type CardStatementView, type StatementDetail } from '../../api';
import { useAmountVisibility, useFormatMYR } from '../../hooks/useAmountVisibility';
import PaymentMethodSelect from '../PaymentMethodSelect';
import { parseMoney } from './statementFormat';

interface Props {
    statement: StatementDetail;
    today: string;
    /** The account that paid this card last time. */
    usualAccount: string;
    onPaid: (view: CardStatementView) => void;
    onCancel: () => void;
}

/** Records that the statement was paid; the money itself moves in the bank's own app. */
export default function StatementPay({ statement, today, usualAccount, onPaid, onCancel }: Props) {
    const formatMYR = useFormatMYR();
    const { hidden } = useAmountVisibility();
    const { left } = statement;
    const [amount, setAmount] = useState(hidden || left === 0 ? '' : left.toFixed(2));
    const [from, setFrom] = useState(usualAccount);
    const [date, setDate] = useState(statement.status === 'past' ? (statement.dueDate ?? '') : today);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function onSubmit(event: FormEvent) {
        event.preventDefault();
        if (saving) return;
        const value = hidden && !amount.trim() ? left : parseMoney(amount);
        if (!value || value < 0) return setError('Enter the amount you paid, like 250.00');
        if (!from) return setError('Pick the account you paid from');
        if (!date) return setError('Enter the payment date');
        setSaving(true);
        setError(null);
        try {
            onPaid(await payCardStatement(statement.accountId, { period: statement.period, date, amount: value, from }));
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not save');
            setSaving(false);
        }
    }

    return (
        <form className="stmt-form" onSubmit={onSubmit}>
            <h4>{statement.status === 'past' ? 'Log an old payment' : `Pay ${statement.name}`}</h4>
            <div className="stmt-fields">
                <label>
                    Amount (RM)
                    <input
                        inputMode="decimal"
                        autoFocus
                        placeholder={hidden && left > 0 ? 'Empty: all that is left' : '0.00'}
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                    />
                </label>
                <label htmlFor="stmt-pay-from">
                    Paid from
                    <PaymentMethodSelect
                        id="stmt-pay-from"
                        value={from}
                        onChange={setFrom}
                        excludeTypes={['investment']}
                    />
                </label>
                <label>
                    Payment date
                    <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                </label>
            </div>
            <p className="stmt-soft">
                {statement.status === 'past' &&
                    'For a payment you made back then and did not log. To pay what is left now, use the latest statement. '}
                {left > 0 && statement.status !== 'past' && `${formatMYR(left)} is left to pay. `}This only records the payment here. Pay the bank in
                its own app.
            </p>
            {error && (
                <p className="error" role="alert">
                    {error}
                </p>
            )}
            <div className="stmt-actions">
                <button type="submit" className="btn-primary" disabled={saving}>
                    {saving ? 'Saving…' : 'Record payment'}
                </button>
                <button type="button" className="btn-secondary" onClick={onCancel} disabled={saving}>
                    Cancel
                </button>
            </div>
        </form>
    );
}
