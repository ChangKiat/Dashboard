import { useMemo, useState, type FormEvent } from 'react';
import { saveCardStatement, type CardStatementView, type StatementDetail, type StatementLine } from '../../api';
import { useAmountVisibility, useFormatMYR } from '../../hooks/useAmountVisibility';
import { parseStatementText } from '../../utils/statementText';
import { countOf, parseMoney } from './statementFormat';

interface Props {
    statement: StatementDetail;
    onSaved: (view: CardStatementView) => void;
    onCancel: () => void;
}

/** Paste the statement's lines and its total, or only type the total. */
export default function StatementMatchForm({ statement, onSaved, onCancel }: Props) {
    const formatMYR = useFormatMYR();
    const { hidden } = useAmountVisibility();
    const [text, setText] = useState('');
    // Null until typed in, so the total found in the pasted text can fill it.
    const [typedTotal, setTypedTotal] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const parsed = useMemo(() => parseStatementText(text, statement.closeDate), [text, statement.closeDate]);
    const saved = statement.bankTotal != null && !hidden ? statement.bankTotal.toFixed(2) : '';
    const total = typedTotal ?? (parsed.total != null ? parsed.total.toFixed(2) : saved);

    /** A line ignored before stays ignored when the statement is pasted again. */
    const keepIgnored = (line: StatementLine): StatementLine =>
        statement.lines.some(
            (old) =>
                old.ignored && old.date === line.date && old.amount === line.amount && old.description === line.description
        )
            ? { ...line, ignored: true }
            : line;

    async function onSubmit(event: FormEvent) {
        event.preventDefault();
        if (saving) return;
        const pasted = text.trim() !== '';
        if (pasted && parsed.lines.length === 0) {
            return setError('No lines could be read. Each one needs a date like 04 Dec, a description and an amount like 96.40.');
        }
        const value = total.trim() ? parseMoney(total) : null;
        if (total.trim() && value === null) return setError('The total should be an amount, like 1,250.40');
        // With amounts hidden the box starts empty, so empty only clears the total when it was typed in.
        const keepTotal = !total.trim() && typedTotal === null;
        if (!pasted && keepTotal) return setError('Paste the lines, or type the total.');
        setSaving(true);
        setError(null);
        try {
            onSaved(
                await saveCardStatement(statement.accountId, statement.period, {
                    ...(pasted && { lines: parsed.lines.map(keepIgnored) }),
                    ...(!keepTotal && { bankTotal: value }),
                })
            );
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not save');
            setSaving(false);
        }
    }

    const charges = parsed.lines.filter((line) => line.amount > 0);
    return (
        <form className="stmt-form" onSubmit={onSubmit}>
            <h4>Match with the bank’s statement</h4>
            <p className="stmt-soft">
                Open the statement PDF from your bank, select the list of transactions, copy it and paste it here. It is
                saved in your own dashboard only.
                {statement.lines.length > 0 &&
                    ' This replaces the lines you pasted before, so paste all the pages again.'}
            </p>
            <label>
                Statement lines
                <textarea
                    autoFocus
                    rows={7}
                    spellCheck={false}
                    placeholder={'04 DEC  GRAB RIDES KUALA LUMPUR  12.50\n06 DEC  LOTUS KLANG  88.20\n10 DEC  CASHBACK  5.00 CR'}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                />
            </label>
            {text.trim() !== '' && (
                <div className="stmt-read" role="status">
                    <strong>{countOf(parsed.lines.length, 'line')} read</strong>
                    {parsed.lines.length > 0 &&
                        `: ${countOf(charges.length, 'charge')} of ${formatMYR(
                            charges.reduce((sum, line) => sum + line.amount, 0)
                        )}, ${countOf(parsed.lines.length - charges.length, 'line')} of money in`}
                    {parsed.skipped.length > 0 && (
                        <details>
                            <summary>{countOf(parsed.skipped.length, 'line')} could not be read</summary>
                            <ul>
                                {parsed.skipped.slice(0, 20).map((row, index) => (
                                    <li key={index}>{hidden ? row.replace(/\d/g, '•') : row}</li>
                                ))}
                            </ul>
                        </details>
                    )}
                </div>
            )}
            <label className="stmt-total">
                Total on the statement (RM)
                <input
                    inputMode="decimal"
                    placeholder={hidden && statement.bankTotal != null ? 'Hidden, stays the same' : 'e.g. 1250.40'}
                    value={total}
                    onChange={(e) => setTypedTotal(e.target.value)}
                />
            </label>
            {error && (
                <p className="error" role="alert">
                    {error}
                </p>
            )}
            <div className="stmt-actions">
                <button type="submit" className="btn-primary" disabled={saving}>
                    {saving ? 'Saving…' : text.trim() ? 'Match' : 'Save total'}
                </button>
                <button type="button" className="btn-secondary" onClick={onCancel} disabled={saving}>
                    Cancel
                </button>
            </div>
        </form>
    );
}
