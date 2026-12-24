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

import type { ExpenseTransaction, Workout } from '../api';
import { fetchExpenseOverview, fetchExpenseTransactions, fetchIncomeTransactions } from '../api';
import { shortDate } from '../components/bills/billsFormat';
import ExpenseRecordModal from '../components/ExpenseRecordModal';
import IncomeRecordModal from '../components/IncomeRecordModal';
import WorkoutForm, { type SavedWorkout } from '../components/workouts/WorkoutForm';
import { todayInKL } from '../utils/dateRange';
import { currentMonthInKL, shiftMonth } from './useMonth';
import { usePaymentAccounts } from './usePaymentAccounts';
import { useRefreshControl } from './useRefreshSignal';
import '../add-menu.css';

type MoneyKind = 'expense' | 'income' | 'transfer';
export type AddKind = MoneyKind | 'workout';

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
    /** Opens a workout to change it, or as the start of a new one today. */
    openWorkout: (from: { edit: Workout } | { again: Workout }) => void;
    /** The workout saved last, a new object each time. */
    savedWorkout: SavedWorkout | null;
}

interface OpenForm {
    kind: AddKind;
    date: string;
    prefill?: AddPrefill;
    edit?: Workout;
    again?: Workout;
}

const AddRecordContext = createContext<AddRecord | null>(null);

const SAVED_MESSAGE_MS = 3000;

/** Lets any page open the add forms. Every page reloads its data once a record is saved. */
export function AddRecordProvider({ children }: { children: ReactNode }) {
    const { requestRefresh } = useRefreshControl();
    const { refresh: refreshAccounts } = usePaymentAccounts();
    const [open, setOpen] = useState<OpenForm | null>(null);
    /** What just happened, shown for a moment. */
    const [message, setMessage] = useState<string | null>(null);
    const openerRef = useRef<HTMLElement | null>(null);

    const show = useCallback((form: OpenForm) => {
        openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setMessage(null);
        setOpen(form);
    }, []);
    const openAdd = useCallback(
        (kind: AddKind, date?: string, prefill?: AddPrefill) => show({ kind, date: date ?? todayInKL(), prefill }),
        [show]
    );
    const openWorkout = useCallback(
        (from: { edit: Workout } | { again: Workout }) => show({ kind: 'workout', date: todayInKL(), ...from }),
        [show]
    );
    const [savedWorkout, setSavedWorkout] = useState<SavedWorkout | null>(null);
    const value = useMemo(() => ({ openAdd, openWorkout, savedWorkout }), [openAdd, openWorkout, savedWorkout]);

    const close = () => {
        setOpen(null);
        openerRef.current?.focus({ preventScroll: true });
    };

    const handleSaved = (text: string) => {
        setMessage(text);
        requestRefresh();
    };
    const handleWorkoutSaved = (workout: SavedWorkout | null) => {
        handleSaved(workout ? `Saved for ${shortDate(workout.date)}` : 'Deleted');
        if (workout) setSavedWorkout(workout);
    };
    const handleMoneySaved = () => {
        handleSaved('Saved');
        void refreshAccounts();
    };

    useEffect(() => {
        if (!message) return;
        const timer = setTimeout(() => setMessage(null), SAVED_MESSAGE_MS);
        return () => clearTimeout(timer);
    }, [message]);

    return (
        <AddRecordContext.Provider value={value}>
            {children}
            {open && (
                <AddDialog label={open.edit ? 'Edit workout' : 'Add a record'}>
                    {open.kind === 'workout' ? (
                        <WorkoutForm date={open.date} edit={open.edit} again={open.again} onClose={close} onSaved={handleWorkoutSaved} />
                    ) : (
                        <AddRecordForm
                            kind={open.kind}
                            date={open.date}
                            prefill={open.prefill}
                            onClose={close}
                            onSaved={handleMoneySaved}
                        />
                    )}
                </AddDialog>
            )}
            <div className="add-status" role="status">
                {message && <span className="add-saved">{message}</span>}
            </div>
        </AddRecordContext.Provider>
    );
}

export function useAddRecord(): AddRecord {
    const value = useContext(AddRecordContext);
    if (!value) throw new Error('useAddRecord needs an AddRecordProvider');
    return value;
}

/** Covers the page while a form is open. */
function AddDialog({ label, children }: { label: string; children: ReactNode }) {
    const dialogRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        dialogRef.current?.focus({ preventScroll: true });
    }, []);

    // Tab stays inside the form while it covers the page.
    const keepFocusInside = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key !== 'Tab') return;
        // A question over the form keeps it to itself.
        const area = e.currentTarget.querySelector('[role="alertdialog"]') ?? e.currentTarget;
        const fields = area.querySelectorAll<HTMLElement>(
            'input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled)'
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
            aria-label={label}
            tabIndex={-1}
            onKeyDown={keepFocusInside}
        >
            {children}
        </div>
    );
}

interface FormProps {
    kind: MoneyKind;
    date: string;
    prefill?: AddPrefill;
    onClose: () => void;
    onSaved: () => void;
}

/** The form itself opens at once; the category and expense lists fill in when they arrive. */
function AddRecordForm({ kind, date, prefill, onClose, onSaved }: FormProps) {
    const [variableCategories, setVariableCategories] = useState<string[]>([]);
    const [recentExpenses, setRecentExpenses] = useState<ExpenseTransaction[]>([]);
    const [incomeCategories, setIncomeCategories] = useState<string[]>([]);
    const expenseCategories = useMemo(() => recentExpenses.map((e) => e.category), [recentExpenses]);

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

    return kind === 'expense' ? (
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
    );
}
