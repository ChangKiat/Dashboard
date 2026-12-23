import { useCallback, useEffect, useRef, useState } from 'react';
import {
    checkStatementEntry,
    confirmRecurringCharge,
    deleteIncomeTransaction,
    fetchCardStatement,
    ignoreStatementLine,
    moveStatementEntry,
    updateExpenseTransaction,
    updateIncomeTransaction,
    type CardStatementView,
    type PaymentAccount,
    type StatementDetail,
    type StatementEntry,
    type StatementPayment,
} from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import { shiftMonth } from '../../hooks/useMonth';
import { relativeDay, shortDate } from '../bills/billsFormat';
import ConfirmDialog from '../ConfirmDialog';
import StatementDates from './StatementDates';
import StatementFixes, { type StatementActions } from './StatementFixes';
import { countOf } from './statementFormat';
import StatementMatchForm from './StatementMatchForm';
import StatementPay from './StatementPay';
import '../../statement.css';

interface Props {
    account: PaymentAccount;
    /** Opens this statement instead of the latest closed one. */
    initialPeriod?: string;
    /** Balances changed: a payment or an amount was saved. */
    onChanged: () => void;
}

type OpenForm = 'pay' | 'match' | 'dates' | null;

function statusText(s: StatementDetail, today: string) {
    if (s.status === 'open') return `Open until ${shortDate(s.closeDate)}`;
    if (s.status === 'late') return `Late, was due ${shortDate(s.dueDate!)}`;
    if (s.status === 'due') return s.dueDate ? `Due ${relativeDay(s.dueDate, today)}` : 'To pay';
    if (s.status === 'past') return 'Not fully paid';
    return s.paid > 0 ? 'Paid' : 'Nothing to pay';
}

/** One card statement: what was logged, what the bank says, what to fix, and paying it. */
export default function CardStatementPanel({ account, initialPeriod, onChanged }: Props) {
    const formatMYR = useFormatMYR();
    const [view, setView] = useState<CardStatementView | null>(null);
    const [period, setPeriod] = useState(initialPeriod);
    const [form, setForm] = useState<OpenForm>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState('');
    const [removing, setRemoving] = useState<StatementPayment | null>(null);
    const requestRef = useRef(0);

    // Runs again when the account does: after a save here, a record added elsewhere, or Refresh.
    const load = useCallback(async () => {
        const request = ++requestRef.current;
        try {
            const next = await fetchCardStatement(account.id, period);
            if (request !== requestRef.current) return;
            setView(next);
            setError(null);
        } catch (err) {
            if (request === requestRef.current) setError(err instanceof Error ? err.message : 'Could not load the statement');
        }
    }, [account, period]);

    useEffect(() => {
        void load();
        return () => {
            requestRef.current++;
        };
    }, [load]);

    function show(next: CardStatementView) {
        requestRef.current++;
        setView(next);
        setError(null);
        setForm(null);
    }

    /** One change at a time, so two quick presses cannot answer in the wrong order. */
    async function run(change: () => Promise<CardStatementView | void>, done: string, money = false) {
        if (busy) return;
        setBusy(true);
        setError(null);
        setMessage('');
        try {
            const next = await change();
            if (next) show(next);
            setMessage(done);
            if (money) onChanged();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not save');
        } finally {
            setBusy(false);
        }
    }

    function open(next: string) {
        setPeriod(next);
        setForm(null);
        setMessage('');
    }

    if (!view) {
        return (
            <section className="card stmt">
                {error ? (
                    <>
                        <p className="error" role="alert">
                            {error}
                        </p>
                        <button type="button" className="btn-secondary" onClick={() => void load()}>
                            Try again
                        </button>
                    </>
                ) : (
                    <p className="muted">Loading statement…</p>
                )}
            </section>
        );
    }

    const s = view.statement;
    if (!s || view.openPeriod == null || view.firstPeriod == null) {
        return (
            <section className="card stmt">
                <p>Tell me this card’s dates once, and its statements show up here each month.</p>
                <StatementDates
                    accountId={account.id}
                    view={view}
                    onSaved={(next) => {
                        show(next);
                        onChanged();
                    }}
                />
            </section>
        );
    }

    const isOpen = s.status === 'open';
    const matchedKeys = new Set(s.lines.filter((line) => line.state === 'matched').map((line) => line.key));
    const pairedKeys = new Set(s.lines.filter((line) => line.state === 'amount').map((line) => line.key));
    const isDone = (entry: StatementEntry) => entry.checked || matchedKeys.has(entry.key);
    const doneCount = s.entries.filter(isDone).length;
    const hasLines = s.lines.length > 0;
    const unmatched = hasLines ? s.entries.filter((entry) => !isDone(entry) && !pairedKeys.has(entry.key)) : [];
    const lineFixes = s.lines.filter((line) => ['missing', 'elsewhere', 'amount'].includes(line.state)).length;
    const fixCount = lineFixes + unmatched.length;
    const difference = s.bankTotal == null ? null : Math.round((s.bankTotal - s.amount) * 100) / 100;
    const allGood = s.entries.length > 0 && doneCount === s.entries.length && fixCount === 0 && !difference;
    const ignored = s.lines.flatMap((line, index) => (line.state === 'ignored' ? [{ line, index }] : []));

    const actions: StatementActions = {
        busy,
        onIgnore: (index, on) =>
            void run(() => ignoreStatementLine(account.id, s.period, index, on), on ? 'Line ignored' : 'Line is back'),
        onCheck: (key, checked) => void run(() => checkStatementEntry(account.id, s.period, key, checked), ''),
        onMove: (key, moveTo) => void run(() => moveStatementEntry(account.id, s.period, key, moveTo), 'Moved'),
        onMoveOn: (key) =>
            void run(
                () => moveStatementEntry(account.id, s.period, key, shiftMonth(s.period, 1)),
                'Moved to the next statement'
            ),
        onUseBankAmount: (entry, amount) =>
            void run(
                async () => {
                    if (entry.type === 'income') await updateIncomeTransaction(entry.id, { amount });
                    // A foreign charge is confirmed, so its bill learns the price too.
                    else if (entry.confirmBillId != null) await confirmRecurringCharge(entry.confirmBillId, entry.id, amount);
                    else await updateExpenseTransaction(entry.id, { amount });
                },
                'Amount changed',
                true
            ),
    };

    return (
        <section className="card stmt" aria-label={`${account.name} statement`} aria-busy={busy}>
            <div className="stmt-head">
                <button
                    type="button"
                    className="stmt-nav"
                    aria-label="Statement before"
                    disabled={s.period <= view.firstPeriod}
                    onClick={() => open(shiftMonth(s.period, -1))}
                >
                    ‹
                </button>
                <div className="stmt-period">
                    <h4>
                        {shortDate(s.periodStart)} to {shortDate(s.closeDate)}
                    </h4>
                    <span className={`stmt-status stmt-status--${s.status}`}>{statusText(s, view.today)}</span>
                </div>
                <button
                    type="button"
                    className="stmt-nav"
                    aria-label="Statement after"
                    disabled={s.period >= view.openPeriod}
                    onClick={() => open(shiftMonth(s.period, 1))}
                >
                    ›
                </button>
            </div>

            <dl className="stmt-figures">
                <div>
                    <dt>{isOpen ? 'Logged so far' : 'You logged'}</dt>
                    <dd>{formatMYR(s.amount)}</dd>
                </div>
                <div>
                    <dt>Bank’s total</dt>
                    <dd>{s.bankTotal == null ? <span className="stmt-none">Not entered</span> : formatMYR(s.bankTotal)}</dd>
                </div>
                <div>
                    <dt>Pay by</dt>
                    <dd>
                        {s.dueDate ? (
                            shortDate(s.dueDate)
                        ) : (
                            <button type="button" className="stmt-link" onClick={() => setForm('dates')}>
                                Set the date
                            </button>
                        )}
                    </dd>
                </div>
            </dl>

            {s.paid > 0 && s.left > 0 && (
                <p className="stmt-soft">
                    {formatMYR(s.paid)} paid, {formatMYR(s.left)} left.
                </p>
            )}
            {isOpen && (
                <p className="stmt-soft">
                    You can match this one after it closes, when the bank sends the statement.
                </p>
            )}
            {difference !== null && difference !== 0 && (
                <p className="stmt-diff">
                    The bank’s total is <strong>{formatMYR(Math.abs(difference))}</strong>{' '}
                    {difference > 0 ? 'more' : 'less'} than you logged.
                    {fixCount === 0 && ' It may include an amount left from an earlier statement.'}
                </p>
            )}
            {allGood && !isOpen && (
                <p className="stmt-good">
                    <strong>Everything matches.</strong> {countOf(s.entries.length, 'entry', 'entries')} checked.
                </p>
            )}

            {form === null && (
                <div className="stmt-actions">
                    {(s.left > 0 || isOpen) && (
                        <button
                            type="button"
                            className={isOpen ? 'btn-secondary' : 'btn-primary'}
                            disabled={busy}
                            onClick={() => setForm('pay')}
                        >
                            {isOpen ? 'Pay early' : s.paid > 0 ? 'Pay the rest' : `Pay ${formatMYR(s.left)}`}
                        </button>
                    )}
                    {!isOpen && (
                        <button type="button" className="btn-secondary" disabled={busy} onClick={() => setForm('match')}>
                            {hasLines ? 'Paste again' : 'Match with bank statement'}
                        </button>
                    )}
                    <button type="button" className="btn-secondary" disabled={busy} onClick={() => setForm('dates')}>
                        Dates
                    </button>
                </div>
            )}
            {form === 'pay' && (
                <StatementPay
                    statement={s}
                    today={view.today}
                    usualAccount={view.usualAccount ?? ''}
                    onPaid={(next) => {
                        show(next);
                        setMessage('Payment recorded');
                        onChanged();
                    }}
                    onCancel={() => setForm(null)}
                />
            )}
            {form === 'match' && <StatementMatchForm statement={s} onSaved={show} onCancel={() => setForm(null)} />}
            {form === 'dates' && (
                <StatementDates
                    accountId={account.id}
                    view={view}
                    onSaved={(next) => {
                        // The periods can be other ones now.
                        setPeriod(undefined);
                        show(next);
                        setMessage('Dates saved');
                        onChanged();
                    }}
                    onCancel={() => setForm(null)}
                />
            )}

            {error && (
                <p className="error" role="alert">
                    {error}
                </p>
            )}
            <p className="stmt-message" role="status">
                {message}
            </p>

            {fixCount > 0 && (
                <>
                    <h5>{countOf(fixCount, 'thing')} to check</h5>
                    <StatementFixes statement={s} unmatched={unmatched} actions={actions} />
                </>
            )}

            {s.payments.length > 0 && (
                <>
                    <h5>Payments</h5>
                    <ul className="stmt-rows">
                        {s.payments.map((payment) => (
                            <li key={payment.key} className="stmt-row">
                                <details className="stmt-payment">
                                    <summary>
                                        <span className="stmt-row-text">
                                            <strong>Paid {shortDate(payment.date)}</strong>
                                            <span className="stmt-soft">
                                                {payment.from ? `From ${payment.from}` : 'Payment'}. Press to change
                                            </span>
                                        </span>
                                        <span className="stmt-amount stmt-in">{formatMYR(payment.amount)}</span>
                                    </summary>
                                    <div className="stmt-actions">
                                        {payment.moved ? (
                                            <button
                                                type="button"
                                                className="stmt-btn"
                                                disabled={busy}
                                                onClick={() => actions.onMove(payment.key, null)}
                                            >
                                                Put back by its date
                                            </button>
                                        ) : (
                                            <>
                                                <button
                                                    type="button"
                                                    className="stmt-btn"
                                                    disabled={busy}
                                                    onClick={() => actions.onMove(payment.key, shiftMonth(s.period, -1))}
                                                >
                                                    It was for the statement before
                                                </button>
                                                {!isOpen && (
                                                    <button
                                                        type="button"
                                                        className="stmt-btn"
                                                        disabled={busy}
                                                        onClick={() => actions.onMoveOn(payment.key)}
                                                    >
                                                        It was for the one after
                                                    </button>
                                                )}
                                            </>
                                        )}
                                        <button
                                            type="button"
                                            className="stmt-btn stmt-btn--danger"
                                            disabled={busy}
                                            onClick={() => setRemoving(payment)}
                                        >
                                            Delete
                                        </button>
                                    </div>
                                </details>
                            </li>
                        ))}
                    </ul>
                </>
            )}

            <h5>
                {countOf(s.entries.length, 'entry', 'entries')}
                {!isOpen && s.entries.length > 0 && (
                    <span className="stmt-soft"> · {doneCount} checked</span>
                )}
            </h5>
            {s.entries.length === 0 ? (
                <p className="stmt-soft">Nothing was logged on this card in this period.</p>
            ) : (
                <>
                    {!isOpen && !hasLines && doneCount < s.entries.length && (
                        <p className="stmt-soft">
                            Tick each one you find on the bank’s statement, or paste the statement to match them all at
                            once.
                        </p>
                    )}
                    <ul className="stmt-rows">
                        {s.entries.map((entry) => {
                            const matched = matchedKeys.has(entry.key);
                            const text = (
                                <>
                                    <span className="stmt-row-text">
                                        <span>{entry.description}</span>
                                        <span className="stmt-soft">
                                            {shortDate(entry.date)} · {entry.type === 'transfer_out' ? 'Transfer' : entry.category}
                                            {matched && ' · on the bank’s list'}
                                        </span>
                                    </span>
                                    <span className={`stmt-amount${entry.amount < 0 ? ' stmt-in' : ''}`}>
                                        {entry.amount < 0 && '+ '}
                                        {formatMYR(Math.abs(entry.amount))}
                                    </span>
                                </>
                            );
                            return (
                                <li key={entry.key} className={`stmt-row${isDone(entry) && !isOpen ? ' stmt-row--done' : ''}`}>
                                    {isOpen ? (
                                        <div className="stmt-tick">{text}</div>
                                    ) : (
                                        <label className="stmt-tick">
                                            <input
                                                type="checkbox"
                                                checked={isDone(entry)}
                                                disabled={matched}
                                                onChange={(e) => actions.onCheck(entry.key, e.target.checked)}
                                            />
                                            {text}
                                        </label>
                                    )}
                                    {entry.moved && (
                                        <button
                                            type="button"
                                            className="stmt-btn"
                                            disabled={busy}
                                            onClick={() => actions.onMove(entry.key, null)}
                                        >
                                            Moved here, put back
                                        </button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                </>
            )}

            {ignored.length > 0 && (
                <details className="stmt-ignored">
                    <summary>{countOf(ignored.length, 'ignored bank line')}</summary>
                    <ul className="stmt-rows">
                        {ignored.map(({ line, index }) => (
                            <li key={index} className="stmt-row">
                                <div className="stmt-tick">
                                    <span className="stmt-row-text">
                                        <span>{line.description}</span>
                                        <span className="stmt-soft">{shortDate(line.date)}</span>
                                    </span>
                                    <span className="stmt-amount">{formatMYR(Math.abs(line.amount))}</span>
                                </div>
                                <button
                                    type="button"
                                    className="stmt-btn"
                                    disabled={busy}
                                    onClick={() => actions.onIgnore(index, false)}
                                >
                                    Bring back
                                </button>
                            </li>
                        ))}
                    </ul>
                </details>
            )}

            <ConfirmDialog
                open={removing != null}
                title="Delete this payment?"
                message={
                    removing
                        ? `${formatMYR(removing.amount)} paid on ${shortDate(removing.date)} is removed here, and goes back to ${removing.from ?? 'the account it came from'}.`
                        : ''
                }
                onConfirm={() => {
                    const payment = removing;
                    setRemoving(null);
                    if (payment) void run(async () => void (await deleteIncomeTransaction(payment.id)), 'Payment deleted', true);
                }}
                onCancel={() => setRemoving(null)}
            />
        </section>
    );
}
