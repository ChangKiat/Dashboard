import { useEffect, useMemo, useState } from 'react';

import type { ExpenseTransaction, IncomeTransaction } from '../api';
import { createIncomeTransaction, updateIncomeTransaction } from '../api';
import type { AddPrefill } from '../hooks/useAddRecord';
import { useFormatMYR } from '../hooks/useAmountVisibility';
import { buildIncomeCategoryOptions } from '../utils/incomeCategories';
import IncomeCategorySelect from './IncomeCategorySelect';
import PaymentMethodSelect from './PaymentMethodSelect';
import RecordModal from './RecordModal';

const ACCOUNT_TRANSFER = 'Account transfer';

function roundMoney(value: number): number {
    return Math.round(value * 100) / 100;
}

function isTngAccount(name: string): boolean {
    const n = name.trim().toLowerCase();
    return n === 'tng' || (n.includes('touch') && n.includes('go'));
}

function isShellCard(name: string): boolean {
    return name.trim().toLowerCase().includes('shell');
}

function isShellToTng(from: string, to: string): boolean {
    return isShellCard(from) && isTngAccount(to);
}

function suggestTransferFee(amount: number, from: string, to: string): number {
    if (!isShellToTng(from, to) || !Number.isFinite(amount) || amount <= 0) return 0;
    return roundMoney(amount * 0.01);
}

function formatFeeFieldValue(fee: number): string {
    return fee.toFixed(2);
}

function parseFeeInput(value: string): number | null {
    if (!value.trim()) return 0;
    const n = parseFloat(value);
    if (!Number.isFinite(n) || n < 0) return null;
    return roundMoney(n);
}

function expenseMatchesQuery(exp: ExpenseTransaction, query: string): boolean {
    if (String(exp.id).includes(query)) return true;
    if (exp.description.toLowerCase().includes(query)) return true;
    if (exp.date.includes(query)) return true;
    if (String(exp.amount).includes(query)) return true;
    if (exp.amount.toFixed(2).includes(query)) return true;
    return false;
}

/** `any` offers every category; `income` leaves out own-account transfers; `transfer` is only those. */
export type IncomeFormKind = 'any' | 'income' | 'transfer';

interface Props {
    /** The record to edit, or null to add one on `defaultDate`. */
    entry: IncomeTransaction | null;
    kind?: IncomeFormKind;
    defaultDate?: string;
    /** What a new record starts with. */
    prefill?: AddPrefill;
    defaultCategory?: string;
    /** Categories already in use, offered in the category picker. */
    usedCategories?: string[];
    /** Offered when linking a paid-back amount to the expense it was for. */
    recentExpenses?: ExpenseTransaction[];
    onClose: () => void;
    /** Called once the record is saved and the modal has closed. */
    onSaved: () => void;
}

/** The Add / Edit income form, also used to move money. Render it to open it; it starts from `entry`. */
export default function IncomeRecordModal({
    entry,
    kind: initialKind = 'any',
    defaultDate = '',
    prefill,
    defaultCategory = 'Claim',
    usedCategories = [],
    recentExpenses = [],
    onClose,
    onSaved,
}: Props) {
    const formatAmount = useFormatMYR();
    const [kind, setKind] = useState(initialKind);
    const moving = kind === 'transfer';
    const [form, setForm] = useState(() => ({
        date: entry?.date ?? defaultDate,
        category: entry?.category ?? (initialKind === 'transfer' ? ACCOUNT_TRANSFER : defaultCategory),
        amount: entry ? String(entry.amount) : (prefill?.amount ?? ''),
        description: entry?.description ?? prefill?.description ?? '',
        source: entry?.source ?? '',
        expenseId: entry?.expenseId != null ? String(entry.expenseId) : '',
        paymentMethod: entry?.paymentMethod ?? prefill?.paymentMethod ?? '',
        fromPaymentMethod: entry?.fromPaymentMethod ?? '',
        transferFee:
            entry?.transferFee != null && entry.transferFee > 0 ? formatFeeFieldValue(entry.transferFee) : '',
    }));
    // A saved fee stays as it is unless the person asks for the suggestion.
    const savedTransfer = entry?.category === ACCOUNT_TRANSFER;
    const [feeDirty, setFeeDirty] = useState(savedTransfer);
    const [descriptionDirty, setDescriptionDirty] = useState(entry !== null || prefill?.description != null);
    const [saving, setSaving] = useState(false);
    const [modalError, setModalError] = useState<string | null>(null);
    const [expenseSearchQuery, setExpenseSearchQuery] = useState('');

    const filteredExpenses = useMemo(() => {
        const q = expenseSearchQuery.trim().toLowerCase();
        if (!q) return recentExpenses;
        return recentExpenses.filter((exp) => expenseMatchesQuery(exp, q));
    }, [recentExpenses, expenseSearchQuery]);

    const incomeOnlyCategories = useMemo(
        () => buildIncomeCategoryOptions(usedCategories).filter((c) => c !== ACCOUNT_TRANSFER),
        [usedCategories]
    );

    const handleCategoryChange = (category: string) => {
        setForm((f) => ({
            ...f,
            category,
            expenseId: category === ACCOUNT_TRANSFER ? '' : f.expenseId,
            fromPaymentMethod: category === ACCOUNT_TRANSFER ? f.fromPaymentMethod : '',
        }));
        if (category !== 'Transfer') setExpenseSearchQuery('');
        if (category !== ACCOUNT_TRANSFER) {
            setFeeDirty(false);
            setForm((f) => ({ ...f, transferFee: '' }));
        }
    };

    const switchToMoveMoney = () => {
        setKind('transfer');
        setDescriptionDirty(form.description.trim() !== '');
        // Move money has no source field, so nothing hidden is saved.
        setForm((f) => ({ ...f, category: ACCOUNT_TRANSFER, expenseId: '', source: '' }));
        setModalError(null);
    };

    const isAccountTransfer = form.category === ACCOUNT_TRANSFER;

    // Move money names itself after the two accounts until the person types their own words.
    const suggestedDescription =
        form.fromPaymentMethod && form.paymentMethod
            ? `${form.fromPaymentMethod} to ${form.paymentMethod}`
            : ACCOUNT_TRANSFER;
    const description = moving && !descriptionDirty ? suggestedDescription : form.description;

    const suggestedTransferFee = useMemo(() => {
        if (!isAccountTransfer) return 0;
        const parsedAmount = parseFloat(form.amount);
        return suggestTransferFee(parsedAmount, form.fromPaymentMethod, form.paymentMethod);
    }, [form.amount, form.fromPaymentMethod, form.paymentMethod, isAccountTransfer]);

    const effectiveTransferFee = useMemo(() => {
        if (!isAccountTransfer) return 0;
        if (feeDirty) return parseFeeInput(form.transferFee);
        if (suggestedTransferFee > 0) return suggestedTransferFee;
        return parseFeeInput(form.transferFee);
    }, [feeDirty, form.transferFee, isAccountTransfer, suggestedTransferFee]);

    const transferFromTotal = useMemo(() => {
        if (!isAccountTransfer || effectiveTransferFee == null) return null;
        const parsedAmount = parseFloat(form.amount);
        if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) return null;
        return roundMoney(parsedAmount + effectiveTransferFee);
    }, [effectiveTransferFee, form.amount, isAccountTransfer]);

    useEffect(() => {
        if (!isAccountTransfer || feeDirty) return;
        setForm((f) => ({
            ...f,
            transferFee: suggestedTransferFee > 0 ? formatFeeFieldValue(suggestedTransferFee) : '',
        }));
    }, [feeDirty, isAccountTransfer, suggestedTransferFee]);

    const handleSave = async () => {
        const amount = parseFloat(form.amount);
        if (
            !form.date ||
            !form.category.trim() ||
            !description.trim() ||
            !Number.isFinite(amount) ||
            amount <= 0
        ) {
            setModalError(
                moving
                    ? 'Fill in the date, a description and an amount above zero.'
                    : 'Date, category, description, and a positive amount are required.'
            );
            return;
        }

        const isAccountTransferSave = form.category === ACCOUNT_TRANSFER;
        const paymentMethod = form.paymentMethod.trim() || null;
        const fromPaymentMethod = isAccountTransferSave ? form.fromPaymentMethod.trim() || null : null;

        if (isAccountTransferSave) {
            if (!fromPaymentMethod || !paymentMethod) {
                setModalError(
                    moving
                        ? 'Choose the account the money leaves and the one it goes to.'
                        : 'Account transfer requires both from and to accounts.'
                );
                return;
            }
            if (fromPaymentMethod === paymentMethod) {
                setModalError('From and to accounts must be different.');
                return;
            }
            if (effectiveTransferFee == null) {
                setModalError('Service charge must be zero or more.');
                return;
            }
        }

        let expenseId: number | null | undefined;
        if (form.category === 'Transfer' && form.expenseId.trim()) {
            const parsed = parseInt(form.expenseId.trim(), 10);
            if (!Number.isInteger(parsed) || parsed <= 0) {
                setModalError('Expense id must be a positive integer.');
                return;
            }
            expenseId = parsed;
        } else if (entry && form.category === 'Transfer' && !form.expenseId.trim()) {
            expenseId = null;
        } else if (isAccountTransferSave) {
            expenseId = null;
        }

        const transferFee =
            isAccountTransferSave && effectiveTransferFee != null && effectiveTransferFee > 0
                ? effectiveTransferFee
                : isAccountTransferSave
                  ? 0
                  : undefined;

        setSaving(true);
        setModalError(null);
        try {
            const payload = {
                date: form.date,
                category: form.category.trim(),
                amount,
                description: description.trim(),
                source: form.source.trim() || null,
                paymentMethod,
                fromPaymentMethod,
                ...(transferFee !== undefined ? { transferFee } : {}),
                ...(expenseId !== undefined ? { expenseId } : {}),
            };
            if (entry) {
                await updateIncomeTransaction(entry.id, payload);
            } else {
                await createIncomeTransaction(payload);
            }
            onClose();
            onSaved();
        } catch (err) {
            setModalError(err instanceof Error ? err.message : 'Failed to save');
        } finally {
            setSaving(false);
        }
    };

    // The general form goes back to the suggested charge when the amount or accounts change.
    const resetFee = () => {
        if (!moving && !savedTransfer) setFeeDirty(false);
    };

    const fromAccountField = (
        <div className="form-field">
            <label htmlFor="income-from-account">From account</label>
            <PaymentMethodSelect
                id="income-from-account"
                value={form.fromPaymentMethod}
                onChange={(fromPaymentMethod) => {
                    resetFee();
                    setForm((f) => ({ ...f, fromPaymentMethod }));
                }}
            />
        </div>
    );

    const toAccountField = (
        <div className="form-field">
            <label htmlFor="income-to-account">To account</label>
            <PaymentMethodSelect
                id="income-to-account"
                value={form.paymentMethod}
                onChange={(paymentMethod) => {
                    resetFee();
                    setForm((f) => ({ ...f, paymentMethod }));
                }}
            />
        </div>
    );

    const title = moving ? 'Move money' : entry ? 'Edit income' : 'Add income';

    return (
        <RecordModal
            title={title}
            open
            saving={saving}
            error={modalError}
            onClose={onClose}
            onSave={handleSave}
        >
            <div className="form-field">
                <label htmlFor="income-date">Date</label>
                <input
                    id="income-date"
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                />
            </div>
            {kind === 'any' && (
                <div className="form-field">
                    <label htmlFor="income-category">Category</label>
                    <IncomeCategorySelect
                        id="income-category"
                        value={form.category}
                        usedCategories={usedCategories}
                        onChange={handleCategoryChange}
                    />
                </div>
            )}
            {kind === 'income' && (
                <div className="form-field">
                    <label htmlFor="income-category">Category</label>
                    <select
                        id="income-category"
                        value={form.category}
                        onChange={(e) => handleCategoryChange(e.target.value)}
                    >
                        {incomeOnlyCategories.map((category) => (
                            <option key={category} value={category}>
                                {category}
                            </option>
                        ))}
                    </select>
                    <p className="muted form-hint add-move-hint">
                        Moving money between your own accounts?{' '}
                        <button type="button" className="btn-link" onClick={switchToMoveMoney}>
                            Use Move money
                        </button>
                    </p>
                </div>
            )}
            {moving && fromAccountField}
            {moving && toAccountField}
            <div className="form-field">
                <label htmlFor="income-amount">
                    {moving
                        ? 'Amount received'
                        : isAccountTransfer
                          ? 'Amount received (to account)'
                          : 'Amount'}
                </label>
                <input
                    id="income-amount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.amount}
                    onChange={(e) => {
                        resetFee();
                        setForm((f) => ({ ...f, amount: e.target.value }));
                    }}
                />
            </div>
            {isAccountTransfer && (
                <div className="form-field">
                    <label htmlFor="income-transfer-fee">
                        {moving ? 'Service charge (optional)' : 'Service charge'}
                    </label>
                    {feeDirty && (!moving || suggestedTransferFee > 0) && (
                        <button
                            type="button"
                            className="btn-link"
                            onClick={() => {
                                setFeeDirty(false);
                                setForm((f) => ({ ...f, transferFee: '' }));
                            }}
                        >
                            Reset to suggested
                        </button>
                    )}
                    <input
                        id="income-transfer-fee"
                        type="number"
                        min="0"
                        step="0.01"
                        value={
                            feeDirty
                                ? form.transferFee
                                : suggestedTransferFee > 0
                                  ? formatFeeFieldValue(suggestedTransferFee)
                                  : form.transferFee
                        }
                        onChange={(e) => {
                            setFeeDirty(true);
                            setForm((f) => ({ ...f, transferFee: e.target.value }));
                        }}
                    />
                    {transferFromTotal != null && form.fromPaymentMethod.trim() ? (
                        <p className="muted form-hint">
                            Total from {form.fromPaymentMethod.trim()}: {formatAmount(transferFromTotal)}
                        </p>
                    ) : null}
                </div>
            )}
            <div className="form-field">
                <label htmlFor="income-description">Description</label>
                <input
                    id="income-description"
                    type="text"
                    value={description}
                    onChange={(e) => {
                        setDescriptionDirty(true);
                        setForm((f) => ({ ...f, description: e.target.value }));
                    }}
                />
            </div>
            {!moving && (
                <div className="form-field">
                    <label htmlFor="income-source">Source (optional)</label>
                    <input
                        id="income-source"
                        type="text"
                        placeholder="Person or payer name"
                        value={form.source}
                        onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))}
                    />
                </div>
            )}
            {!moving && isAccountTransfer && fromAccountField}
            {!moving && toAccountField}
            {form.category === 'Transfer' && (
                <div className="form-field">
                    <label htmlFor="income-expense-search">Link to expense (optional)</label>
                    {recentExpenses.length > 0 ? (
                        <div className="expense-link-picker">
                            {form.expenseId ? (
                                <div className="expense-link-selected">
                                    <span>
                                        Linked to expense #{form.expenseId}
                                        {(() => {
                                            const selected = recentExpenses.find(
                                                (exp) => String(exp.id) === form.expenseId
                                            );
                                            return selected
                                                ? ` — ${selected.description} (${selected.date}, ${formatAmount(selected.amount)})`
                                                : '';
                                        })()}
                                    </span>
                                    <button
                                        type="button"
                                        className="btn-link"
                                        onClick={() =>
                                            setForm((f) => ({ ...f, expenseId: '' }))
                                        }
                                    >
                                        Change
                                    </button>
                                </div>
                            ) : (
                                <>
                                    <div className="category-detail-search">
                                        <input
                                            id="income-expense-search"
                                            type="search"
                                            placeholder="Search this or last month by name, amount, date, or id…"
                                            aria-label="Search expenses to link"
                                            value={expenseSearchQuery}
                                            onChange={(e) =>
                                                setExpenseSearchQuery(e.target.value)
                                            }
                                        />
                                    </div>
                                    {filteredExpenses.length === 0 ? (
                                        <p className="muted expense-link-empty">
                                            No expenses match your search.
                                        </p>
                                    ) : (
                                        <ul className="expense-link-list" role="listbox">
                                            {filteredExpenses.map((exp) => (
                                                <li key={exp.id}>
                                                    <button
                                                        type="button"
                                                        role="option"
                                                        aria-selected={false}
                                                        className="expense-link-option"
                                                        onClick={() =>
                                                            setForm((f) => ({
                                                                ...f,
                                                                expenseId: String(exp.id),
                                                            }))
                                                        }
                                                    >
                                                        <span className="expense-link-option-main">
                                                            <span className="expense-link-option-title">
                                                                #{exp.id} — {exp.description}
                                                            </span>
                                                            <span className="expense-link-option-meta">
                                                                {exp.date}
                                                            </span>
                                                        </span>
                                                        <span className="expense-link-option-amount">
                                                            {formatAmount(exp.amount)}
                                                        </span>
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </>
                            )}
                        </div>
                    ) : (
                        <input
                            id="income-expense"
                            type="number"
                            min="1"
                            step="1"
                            placeholder="Expense id"
                            value={form.expenseId}
                            onChange={(e) =>
                                setForm((f) => ({ ...f, expenseId: e.target.value }))
                            }
                        />
                    )}
                </div>
            )}
        </RecordModal>
    );
}
