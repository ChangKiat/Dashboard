import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { useAddRecord, type AddKind } from '../hooks/useAddRecord';
import { DumbbellIcon, IncomeIcon, PlusIcon, RepeatIcon, ShoppingBagIcon } from './icons';
import '../add-menu.css';

const CHOICES: { kind: AddKind; label: string; hint: string; icon: ReactNode }[] = [
    { kind: 'expense', label: 'Expense', hint: 'Money you spent', icon: <ShoppingBagIcon /> },
    { kind: 'income', label: 'Income', hint: 'Salary, cashback, claims', icon: <IncomeIcon /> },
    { kind: 'transfer', label: 'Transfer', hint: 'Between your own accounts', icon: <RepeatIcon /> },
    { kind: 'workout', label: 'Workout', hint: 'What you did at the gym', icon: <DumbbellIcon /> },
];

/** The Add button and what it opens. */
export default function AddMenu() {
    const { openAdd } = useAddRecord();
    const menuId = useId();
    const wrapRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
    /** The choice focused as the menu opens, or null while it is closed. */
    const [openAt, setOpenAt] = useState<number | null>(null);
    const open = openAt !== null;

    useEffect(() => {
        if (openAt === null) return;
        itemRefs.current[openAt]?.focus();
        const closeOutside = (e: PointerEvent) => {
            if (!wrapRef.current?.contains(e.target as Node)) setOpenAt(null);
        };
        document.addEventListener('pointerdown', closeOutside);
        return () => document.removeEventListener('pointerdown', closeOutside);
    }, [openAt]);

    const closeToButton = () => {
        buttonRef.current?.focus();
        setOpenAt(null);
    };

    const handleButtonKey = (e: KeyboardEvent) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        setOpenAt(e.key === 'ArrowDown' ? 0 : CHOICES.length - 1);
    };

    const handleMenuKey = (e: KeyboardEvent) => {
        const last = CHOICES.length - 1;
        const at = itemRefs.current.findIndex((item) => item === document.activeElement);
        const next = {
            ArrowDown: at === last ? 0 : at + 1,
            ArrowUp: at <= 0 ? last : at - 1,
            Home: 0,
            End: last,
        }[e.key];
        if (next !== undefined) {
            e.preventDefault();
            itemRefs.current[next]?.focus();
        } else if (e.key === 'Escape') {
            e.preventDefault();
            closeToButton();
        } else if (e.key === 'Tab') {
            // Not prevented: Tab then moves on from the button.
            closeToButton();
        }
    };

    return (
        <div className="add-menu-wrap" ref={wrapRef}>
            <button
                ref={buttonRef}
                type="button"
                className="add-button"
                aria-label="Add"
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={open ? menuId : undefined}
                onClick={() => setOpenAt(open ? null : 0)}
                onKeyDown={handleButtonKey}
            >
                <PlusIcon />
                <span className="add-button-text">Add</span>
            </button>
            {open && (
                <div id={menuId} className="add-menu" role="menu" aria-label="Add" onKeyDown={handleMenuKey}>
                    {CHOICES.map((choice, i) => (
                        <button
                            key={choice.kind}
                            ref={(el) => {
                                itemRefs.current[i] = el;
                            }}
                            type="button"
                            role="menuitem"
                            tabIndex={-1}
                            className="add-choice"
                            onClick={() => {
                                closeToButton();
                                openAdd(choice.kind);
                            }}
                        >
                            <span className={`add-choice-icon add-choice-icon--${choice.kind}`}>{choice.icon}</span>
                            <span className="add-choice-text">
                                <span className="add-choice-label">{choice.label}</span>
                                <span className="add-choice-hint">{choice.hint}</span>
                            </span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
