import type { ReactNode } from 'react';
import type { MatchedLine, StatementDetail, StatementEntry } from '../../api';
import { useAddRecord } from '../../hooks/useAddRecord';
import { useAmountVisibility, useFormatMYR } from '../../hooks/useAmountVisibility';
import { shortDate } from '../bills/billsFormat';
import { sentenceCase } from './statementFormat';

export interface StatementActions {
    busy: boolean;
    onIgnore: (index: number, ignored: boolean) => void;
    onCheck: (key: string, checked: boolean) => void;
    onMove: (key: string, moveTo: string | null) => void;
    onMoveOn: (key: string) => void;
    onUseBankAmount: (entry: StatementEntry, amount: number) => void;
}

/** Lines the user has something to do about. */
export function needsLook(line: MatchedLine) {
    return ['missing', 'elsewhere', 'amount'].includes(line.state) || (line.state === 'payment' && line.key === null);
}

function Fix({ tag, title, sub, children }: { tag: string; title: string; sub: string; children: ReactNode }) {
    return (
        <li className="stmt-fix">
            <div className="stmt-row-text">
                <span className="stmt-tag">{tag}</span>
                <strong>{title}</strong>
                <span className="stmt-soft">{sub}</span>
            </div>
            <div className="stmt-actions">{children}</div>
        </li>
    );
}

/** What the bank's lines and the logged entries do not agree on, each with a way to settle it. */
export default function StatementFixes({
    statement,
    unmatched,
    actions,
}: {
    statement: StatementDetail;
    /** Entries no line was found for, and that were not ticked. */
    unmatched: StatementEntry[];
    actions: StatementActions;
}) {
    const formatMYR = useFormatMYR();
    const { hidden } = useAmountVisibility();
    const { openAdd } = useAddRecord();
    const { busy, onIgnore, onCheck, onMove, onMoveOn, onUseBankAmount } = actions;
    // Money in is named, so it is not read as a purchase.
    const money = (amount: number) => `${formatMYR(Math.abs(amount))}${amount < 0 ? ' coming in' : ''}`;

    function add(line: MatchedLine) {
        const description = sentenceCase(line.description);
        // Not shown while amounts are hidden, so it has to be typed then.
        const amount = hidden ? '' : Math.abs(line.amount).toFixed(2);
        const prefill = { amount, description, paymentMethod: statement.name };
        if (line.state === 'payment') openAdd('transfer', line.date, { ...prefill, description: `Payment to ${statement.name}` });
        else if (line.amount > 0) openAdd('expense', line.date, prefill);
        else openAdd('income', line.date, { ...prefill, category: /cash ?back|rebate/i.test(description) ? 'Cashback' : 'Other' });
    }

    const lineFixes = statement.lines.map((line, index) => {
        const ignore = (
            <button type="button" className="stmt-btn" disabled={busy} onClick={() => onIgnore(index, true)}>
                Ignore
            </button>
        );
        if (line.state === 'missing' || (line.state === 'payment' && line.key === null)) {
            return (
                <Fix
                    key={index}
                    tag={line.state === 'payment' ? 'Card payment not logged here' : 'Not logged here'}
                    title={line.description}
                    sub={`${shortDate(line.date)}, ${money(line.amount)}`}
                >
                    <button type="button" className="stmt-btn stmt-btn--main" disabled={busy} onClick={() => add(line)}>
                        Add it
                    </button>
                    {ignore}
                </Fix>
            );
        }
        if (line.state === 'elsewhere') {
            const entry = statement.elsewhere.find((e) => e.key === line.key);
            if (!entry) return null;
            return (
                <Fix
                    key={index}
                    tag="On another statement here"
                    title={entry.description}
                    sub={`You logged it on ${shortDate(entry.date)}, ${money(entry.amount)}. The bank has it on this statement.`}
                >
                    <button
                        type="button"
                        className="stmt-btn stmt-btn--main"
                        disabled={busy}
                        onClick={() => onMove(entry.key, statement.period)}
                    >
                        Move it here
                    </button>
                    {ignore}
                </Fix>
            );
        }
        if (line.state === 'amount') {
            const entry = statement.entries.find((e) => e.key === line.key);
            if (!entry) return null;
            return (
                <Fix
                    key={index}
                    tag="Amount differs"
                    title={entry.description}
                    sub={`You logged ${money(entry.amount)}, the bank says ${money(line.amount)} for ${line.description}, ${shortDate(line.date)}`}
                >
                    {entry.type !== 'transfer_out' && (
                        <button
                            type="button"
                            className="stmt-btn stmt-btn--main"
                            disabled={busy}
                            onClick={() => onUseBankAmount(entry, Math.abs(line.amount))}
                        >
                            Use {formatMYR(Math.abs(line.amount))}
                        </button>
                    )}
                    <button type="button" className="stmt-btn" disabled={busy} onClick={() => add(line)}>
                        Not the same, add it
                    </button>
                    {ignore}
                </Fix>
            );
        }
        return null;
    });

    return (
        <ul className="stmt-fixes">
            {lineFixes}
            {unmatched.map((entry) => (
                <Fix
                    key={entry.key}
                    tag="Not on the bank’s list"
                    title={entry.description}
                    sub={`${shortDate(entry.date)}, ${money(entry.amount)}. The bank may put it on the next statement.`}
                >
                    <button type="button" className="stmt-btn" disabled={busy} onClick={() => onMoveOn(entry.key)}>
                        Move to next
                    </button>
                    <button type="button" className="stmt-btn" disabled={busy} onClick={() => onCheck(entry.key, true)}>
                        It is fine
                    </button>
                </Fix>
            ))}
        </ul>
    );
}
