import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { confirmRecurringCharge, logMissedBill, type BillOccurrence } from '../../api';
import { useAmountVisibility, useFormatMYR } from '../../hooks/useAmountVisibility';
import { useRefreshControl } from '../../hooks/useRefreshSignal';
import CategoryIcon from '../CategoryIcon';
import { billKey, niceDate, type BillResult } from './billsFormat';
import { StatusChip } from './StatusMark';

interface Props {
    bill: BillOccurrence;
    /** The due date is here and nothing will log this bill on its own. */
    canLog: boolean;
    result?: BillResult;
    onResult: (key: string, result: BillResult) => void;
}

export default function BillRow({ bill, canLog, result, onResult }: Props) {
    const formatMYR = useFormatMYR();
    const { hidden } = useAmountVisibility();
    const { requestRefresh } = useRefreshControl();
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [amount, setAmount] = useState('');
    const savingRef = useRef(false);
    const mountedRef = useRef(true);
    const panelRef = useRef<HTMLFormElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const resultRef = useRef<HTMLDivElement>(null);
    const focusResultRef = useRef(false);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
        };
    }, []);

    useEffect(() => {
        if (open) (inputRef.current ?? panelRef.current)?.focus();
    }, [open]);

    useEffect(() => {
        if (!result || !focusResultRef.current) return;
        focusResultRef.current = false;
        resultRef.current?.focus();
    }, [result]);

    // After a save the old status stays until the page reloads, so the result hides the button until then.
    const action =
        bill.status === 'confirm' && bill.expenseId != null && result?.kind !== 'checked'
            ? 'confirm'
            : canLog && !result
              ? 'log'
              : null;
    const estimate = bill.billingPrice != null && bill.status !== 'paid';
    const amountText = `${estimate ? 'about ' : ''}${formatMYR(bill.amount)}`;
    const billing =
        bill.billingPrice &&
        `${bill.billingPrice.currency} ${
            hidden
                ? '••••••'
                : bill.billingPrice.amount.toLocaleString('en-MY', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                  })
        }`;
    const inputId = `bills-amount-${bill.billId}-${bill.date}`;

    function close() {
        if (savingRef.current) return;
        setOpen(false);
        setError(null);
        triggerRef.current?.focus();
    }

    function onKeyDown(event: KeyboardEvent) {
        if (event.key === 'Escape') close();
    }

    async function onSubmit(event: FormEvent) {
        event.preventDefault();
        if (savingRef.current || !action) return;
        const typed = amount.trim();
        if (action === 'confirm' && (!/^\d+(\.\d{1,2})?$/.test(typed) || Number(typed) <= 0)) {
            setError('Enter the amount in RM, like 94.50');
            inputRef.current?.focus();
            return;
        }
        savingRef.current = true;
        setSaving(true);
        setError(null);
        try {
            let done: BillResult;
            if (action === 'confirm') {
                // The charge to confirm is the expense the daily job logged for this bill.
                await confirmRecurringCharge(bill.billId, bill.expenseId!, Number(typed));
                done = { kind: 'checked', warnings: [] };
            } else {
                const { warnings } = await logMissedBill(bill.billId, bill.date);
                done = { kind: 'logged', warnings };
            }
            if (mountedRef.current) {
                focusResultRef.current = true;
                setOpen(false);
                setAmount('');
                onResult(billKey(bill), done);
            }
            requestRefresh();
        } catch (err) {
            if (mountedRef.current) {
                setError(err instanceof Error ? err.message : 'Could not save. Try again.');
                // The pressed button was disabled while saving, which drops the keyboard focus.
                (inputRef.current ?? panelRef.current)?.focus();
            }
            // It may be refused because it is already saved (a lost reply, another tab): show how it stands.
            requestRefresh();
        } finally {
            savingRef.current = false;
            if (mountedRef.current) setSaving(false);
        }
    }

    return (
        <li className="bills-row">
            <div className="bills-row-main">
                <CategoryIcon category={bill.category} size="sm" />
                <div className="bills-row-text">
                    <span className="bills-name">
                        {bill.description}
                        {bill.isLoan && <span className="bills-tag">Loan</span>}
                    </span>
                    <span className="bills-sub">
                        {bill.category}
                        {bill.paymentMethod && ` · from ${bill.paymentMethod}`}
                        {bill.paidDate && bill.paidDate !== bill.date && ` · paid on ${niceDate(bill.paidDate)}`}
                    </span>
                </div>
                <div className="bills-row-money">
                    <span className="bills-amount">{amountText}</span>
                    {billing && <span className="bills-sub">{billing}</span>}
                </div>
            </div>
            <div className="bills-row-foot">
                <StatusChip status={bill.status} />
                {action && (
                    <button
                        ref={triggerRef}
                        type="button"
                        className="btn-secondary bills-btn"
                        aria-expanded={open}
                        aria-label={`${action === 'log' ? 'Log it' : 'Enter amount'}: ${bill.description}, ${niceDate(bill.date)}`}
                        disabled={saving}
                        onClick={() => (open ? close() : setOpen(true))}
                    >
                        {action === 'log' ? 'Log it' : 'Enter amount'}
                    </button>
                )}
            </div>
            {action && open && (
                <form
                    ref={panelRef}
                    className="bills-panel"
                    tabIndex={-1}
                    aria-label={`${action === 'log' ? 'Log' : 'Enter the amount for'} ${bill.description}`}
                    onSubmit={onSubmit}
                    onKeyDown={onKeyDown}
                    noValidate
                >
                    {action === 'log' ? (
                        <p>
                            This saves <strong>{amountText}</strong> as an expense on{' '}
                            <strong>{niceDate(bill.date)}</strong>
                            {bill.paymentMethod ? (
                                <>
                                    , taken from <strong>{bill.paymentMethod}</strong>.
                                </>
                            ) : (
                                '. This bill has no account set.'
                            )}
                        </p>
                    ) : (
                        <>
                            <label htmlFor={inputId}>How much was taken, in RM?</label>
                            <input
                                ref={inputRef}
                                id={inputId}
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                value={amount}
                                readOnly={saving}
                                aria-invalid={error != null}
                                aria-describedby={`${inputId}-help`}
                                onChange={(e) => setAmount(e.target.value)}
                            />
                            <p id={`${inputId}-help`} className="bills-sub">
                                Check your bank or card app. This also becomes the usual amount for this bill.
                            </p>
                        </>
                    )}
                    {error && (
                        <p className="error" role="alert">
                            {error}
                        </p>
                    )}
                    <div className="bills-panel-actions">
                        <button type="submit" className="btn-primary bills-btn" disabled={saving}>
                            {saving ? 'Saving…' : action === 'log' ? 'Yes, log it' : 'Save amount'}
                        </button>
                        <button type="button" className="btn-secondary bills-btn" onClick={close} disabled={saving}>
                            Cancel
                        </button>
                    </div>
                </form>
            )}
            {!action && error && (
                <p className="error" role="alert">
                    {error}
                </p>
            )}
            {result && (
                <div ref={resultRef} className="bills-result" role="status" tabIndex={-1}>
                    <p>{result.kind === 'logged' ? 'Logged.' : 'Amount saved.'}</p>
                    {result.warnings.map((warning) => (
                        <p key={warning} className="bills-warning">
                            Please check: {warning}
                        </p>
                    ))}
                </div>
            )}
        </li>
    );
}
