import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type KeyboardEvent,
    type ReactNode,
} from 'react';

import type { ExpenseTransaction } from '../api';
import { fetchExpenseOverview, fetchExpenseTransactions, fetchIncomeTransactions } from '../api';
import ExpenseRecordModal from '../components/ExpenseRecordModal';
import IncomeRecordModal from '../components/IncomeRecordModal';
import { todayInKL } from '../utils/dateRange';
import { currentMonthInKL, shiftMonth } from './useMonth';
import { usePaymentAccounts } from './usePaymentAccounts';
import { useRefreshControl } from './useRefreshSignal';
import '../add-menu.css';

export type AddKind = 'expense' | 'income' | 'transfer';

/** What a new record starts with. */
export interface AddPrefill {
    amount?: string;
    description?: string;
    category?: string;
    paymentMethod?: string;
}

interface AddRecord {
    /** Opens the form for a new record, dated today unless `date` is given. */
    openAdd: (kind: AddKind, date?: string, prefill?: AddPrefill) => void;
}

const AddRecordContext = createContext<AddRecord | null>(null);

const SAVED_MESSAGE_MS = 3000;

/** Lets any page open the add forms. Every page reloads its data once a record is saved. */
export function AddRecordProvider({ children }: { children: ReactNode }) {
    const { requestRefresh } = useRefreshControl();
    const { refresh: refreshAccounts } = usePaymentAccounts();
    const [open, setOpen] = useState<{ kind: AddKind; date: string; prefill?: AddPrefill } | null>(null);
    const [saved, setSaved] = useState(false);
    const openerRef = useRef<HTMLElement | null>(null);

    const openAdd = useCallback((kind: AddKind, date?: string, prefill?: AddPrefill) => {
        openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setSaved(false);
        setOpen({ kind, date: date ?? todayInKL(), prefill });
    }, []);
    const value = useMemo(() => ({ openAdd }), [openAdd]);

    const close = () => {
        setOpen(null);
        openerRef.current?.focus({ preventScroll: true });
    };

    const handleSaved = () => {
        setSaved(true);
        requestRefresh();
        void refreshAccounts();
    };

    useEffect(() => {
        if (!saved) return;
        const timer = setTimeout(() => setSaved(false), SAVED_MESSAGE_MS);
        return () => clearTimeout(timer);
    }, [saved]);

    return (
        <AddRecordContext.Provider value={value}>
            {children}
            {open && (
                <AddRecordForm
                    kind={open.kind}
                    date={open.date}
                    prefill={open.prefill}
                    onClose={close}
                    onSaved={handleSaved}
                />
            )}
            <div className="add-status" role="status">
                {saved && <span className="add-saved">Saved</span>}
            </div>
        </AddRecordContext.Provider>
    );
}

export function useAddRecord(): AddRecord {
    const value = useContext(AddRecordContext);
    if (!value) throw new Error('useAddRecord needs an AddRecordProvider');
    return value;
}

interface FormProps {
    kind: AddKind;
    date: string;
    prefill?: AddPrefill;
    onClose: () => void;
    onSaved: () => void;
}

/** The form itself opens at once; the category and expense lists fill in when they arrive. */
function AddRecordForm({ kind, date, prefill, onClose, onSaved }: FormProps) {
    const dialogRef = useRef<HTMLDivElement>(null);
    const [variableCategories, setVariableCategories] = useState<string[]>([]);
    const [recentExpenses, setRecentExpenses] = useState<ExpenseTransaction[]>([]);
    const [incomeCategories, setIncomeCategories] = useState<string[]>([]);
    const expenseCategories = useMemo(() => recentExpenses.map((e) => e.category), [recentExpenses]);

    useEffect(() => {
        dialogRef.current?.focus({ preventScroll: true });
    }, []);

    useEffect(() => {
        if (kind === 'transfer') return;
        let cancelled = false;
        const month = currentMonthInKL();
        const months = [month, shiftMonth(month, -1)];
        // These lists only add choices, so a failed request leaves the form usable without them.
        const ignore = () => {};

        Promise.all(months.map((m) => fetchExpenseTransactions(m)))
            .then((results) => {
                if (cancelled) return;
                const byId = new Map(results.flatMap((res) => res.entries).map((e) => [e.id, e]));
                setRecentExpenses(
                    [...byId.values()].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
                );
            })
            .catch(ignore);

        if (kind === 'expense') {
            fetchExpenseOverview(month)
                .then((res) => {
                    if (!cancelled) setVariableCategories(res.variable.map((v) => v.category));
                })
                .catch(ignore);
        } else {
            Promise.all(months.map((m) => fetchIncomeTransactions(m)))
                .then((results) => {
                    if (!cancelled) setIncomeCategories(results.flatMap((res) => res.entries).map((e) => e.category));
                })
                .catch(ignore);
        }
        return () => {
            cancelled = true;
        };
    }, [kind]);

    // Tab stays inside the form while it covers the page.
    const keepFocusInside = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key !== 'Tab') return;
        const fields = e.currentTarget.querySelectorAll<HTMLElement>(
            'input:not(:disabled), select:not(:disabled), button:not(:disabled)'
        );
        if (fields.length === 0) return;
        const first = fields[0];
        const last = fields[fields.length - 1];
        const current = document.activeElement;
        if (e.shiftKey && (current === first || current === e.currentTarget)) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && current === last) {
            e.preventDefault();
            first.focus();
        }
    };

    return (
        <div
            ref={dialogRef}
            className="add-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Add a record"
            tabIndex={-1}
            onKeyDown={keepFocusInside}
        >
            {kind === 'expense' ? (
                <ExpenseRecordModal
                    entry={null}
                    defaultDate={date}
                    prefill={prefill}
                    variableCategories={variableCategories}
                    usedCategories={expenseCategories}
                    onClose={onClose}
                    onSaved={onSaved}
                />
            ) : (
                <IncomeRecordModal
                    entry={null}
                    kind={kind}
                    defaultDate={date}
                    prefill={prefill}
                    defaultCategory={prefill?.category ?? 'Salary'}
                    usedCategories={incomeCategories}
                    recentExpenses={recentExpenses}
                    onClose={onClose}
                    onSaved={onSaved}
                />
            )}
        </div>
    );
}
