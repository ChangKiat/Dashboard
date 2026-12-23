import { useState, type FormEvent } from 'react';
import { saveCardDates, type CardStatementView } from '../../api';
import { currentMonthInKL } from '../../hooks/useMonth';
import { dueDateAfter, statementPeriodToDateRange } from '../../utils/statementPeriod';
import { shortDate } from '../bills/billsFormat';

interface Props {
    accountId: number;
    view: CardStatementView;
    onSaved: (view: CardStatementView) => void;
    /** Missing on a card without a statement day: there is nothing to go back to. */
    onCancel?: () => void;
}

const asDay = (text: string) => (/^([1-9]|[12]\d|3[01])$/.test(text.trim()) ? Number(text) : null);

/** The card's statement day and payment due day. */
export default function StatementDates({ accountId, view, onSaved, onCancel }: Props) {
    const [statementDay, setStatementDay] = useState(view.statementDay ? String(view.statementDay) : '');
    const [dueDay, setDueDay] = useState(view.dueDay ? String(view.dueDay) : '');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const start = asDay(statementDay);
    const due = asDay(dueDay);
    const example = start ? statementPeriodToDateRange(currentMonthInKL(), start) : null;

    async function onSubmit(event: FormEvent) {
        event.preventDefault();
        if (saving) return;
        if (!start || (dueDay.trim() && !due)) {
            setError('Use a day from 1 to 31.');
            return;
        }
        setSaving(true);
        setError(null);
        try {
            onSaved(await saveCardDates(accountId, { statementDay: start, dueDay: due }));
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not save');
            setSaving(false);
        }
    }

    return (
        <form className="stmt-form" onSubmit={onSubmit}>
            <h4>Statement and payment dates</h4>
            <div className="stmt-fields">
                <label>
                    A new statement starts on day
                    <input
                        inputMode="numeric"
                        autoFocus
                        placeholder="e.g. 23"
                        value={statementDay}
                        onChange={(e) => setStatementDay(e.target.value)}
                    />
                </label>
                <label>
                    Payment is due on day
                    <input
                        inputMode="numeric"
                        placeholder="e.g. 11"
                        value={dueDay}
                        onChange={(e) => setDueDay(e.target.value)}
                    />
                </label>
            </div>
            {example && (
                <p className="stmt-soft">
                    For example, {shortDate(example.start)} to {shortDate(example.end)}
                    {due ? `, pay by ${shortDate(dueDateAfter(example.end, due))}` : ''}. Compare it with a statement
                    from your bank.
                </p>
            )}
            {error && (
                <p className="error" role="alert">
                    {error}
                </p>
            )}
            <div className="stmt-actions">
                <button type="submit" className="btn-primary" disabled={saving}>
                    {saving ? 'Saving…' : 'Save dates'}
                </button>
                {onCancel && (
                    <button type="button" className="btn-secondary" onClick={onCancel} disabled={saving}>
                        Cancel
                    </button>
                )}
            </div>
        </form>
    );
}
