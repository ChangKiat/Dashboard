import { useMemo, useState } from 'react';

import type { ExpenseTransaction, IncomeTransaction } from '../api';
import { deleteIncomeTransaction } from '../api';
import { usePagination } from '../hooks/usePagination';
import { formatIncomeAccountFlow } from '../utils/incomeAccounts';
import IncomeRecordModal from './IncomeRecordModal';
import RowActions from './RowActions';
import TablePagination from './TablePagination';

const DAY_PAGE_SIZE = 5;
const MONTH_PAGE_SIZE = 10;

function formatTransferFeeLabel(entry: IncomeTransaction, formatAmount: (amount: number) => string): string | null {
    const fee = entry.transferFee ?? 0;
    if (fee <= 0) return null;
    return `(+${formatAmount(fee)} fee)`;
}

function incomeEntryMatchesQuery(entry: IncomeTransaction, query: string): boolean {
    if (entry.description.toLowerCase().includes(query)) return true;
    if (entry.category.toLowerCase().includes(query)) return true;
    if (entry.source?.toLowerCase().includes(query)) return true;
    if (entry.paymentMethod?.toLowerCase().includes(query)) return true;
    if (entry.fromPaymentMethod?.toLowerCase().includes(query)) return true;
    if (String(entry.amount).includes(query)) return true;
    if (entry.amount.toFixed(2).includes(query)) return true;
    return false;
}

type TableVariant = 'day' | 'month';

interface Props {
    entries: IncomeTransaction[];
    recentExpenses?: ExpenseTransaction[];
    formatAmount: (amount: number) => string;
    onChanged: () => void;
    defaultDate?: string;
    variant?: TableVariant;
    month?: string;
    searchQuery?: string;
}

export default function IncomeTransactionsTable({
    entries,
    recentExpenses = [],
    formatAmount,
    onChanged,
    defaultDate,
    variant = defaultDate != null ? 'day' : 'month',
    month,
    searchQuery = '',
}: Props) {
    /** The open Add / Edit form: `entry` is null when adding. */
    const [modal, setModal] = useState<{ entry: IncomeTransaction | null } | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const pageSize = variant === 'month' ? MONTH_PAGE_SIZE : DAY_PAGE_SIZE;

    const filteredEntries = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return entries;
        return entries.filter((entry) => incomeEntryMatchesQuery(entry, q));
    }, [entries, searchQuery]);

    const { page, setPage, pageItems, totalPages, totalItems } = usePagination(filteredEntries, {
        pageSize,
    });

    const handleDelete = async (entry: IncomeTransaction) => {
        setActionError(null);
        try {
            await deleteIncomeTransaction(entry.id);
            onChanged();
        } catch (err) {
            setActionError(err instanceof Error ? err.message : 'Failed to delete');
        }
    };

    const showToolbar = variant === 'month' || defaultDate != null;
    const emptyMessage =
        variant === 'month' ? 'No income logged this month.' : 'No income logged this day.';

    const renderAccountFlow = (entry: IncomeTransaction) => {
        const flow = formatIncomeAccountFlow(entry.paymentMethod, entry.fromPaymentMethod);
        if (!flow) return null;
        return <span className="income-entry-accounts">{flow}</span>;
    };

    return (
        <>
            {showToolbar && (
                <div className="section-header-row">
                    <button type="button" className="btn-add" onClick={() => setModal({ entry: null })}>
                        + Add
                    </button>
                </div>
            )}
            {actionError && <p className="error">{actionError}</p>}
            {entries.length === 0 ? (
                <p className="muted">{emptyMessage}</p>
            ) : (
                <>
                    {filteredEntries.length === 0 && (
                        <p className="muted">No income matches your search.</p>
                    )}
                    <ul
                        className={
                            variant === 'month'
                                ? 'day-entry-list income-transactions-list'
                                : 'day-entry-list'
                        }
                    >
                        {pageItems.map((entry) => (
                            <li key={entry.id} className="day-entry-card">
                                <div className="day-entry-main">
                                    <span className="day-entry-title">{entry.description}</span>
                                    {variant === 'month' ? (
                                        <div className="income-entry-meta">
                                            <span className="income-entry-date">{entry.date}</span>
                                            <span>{entry.category}</span>
                                            {entry.source ? <span>{entry.source}</span> : null}
                                            {renderAccountFlow(entry)}
                                            <span className="income-entry-amount">
                                                {formatAmount(entry.amount)}
                                                {formatTransferFeeLabel(entry, formatAmount)
                                                    ? ` ${formatTransferFeeLabel(entry, formatAmount)}`
                                                    : ''}
                                            </span>
                                            {entry.expenseId != null ? (
                                                <span>expense #{entry.expenseId}</span>
                                            ) : null}
                                        </div>
                                    ) : (
                                        <span className="day-entry-sub">
                                            {entry.category}
                                            {entry.source ? ` · ${entry.source}` : ''}
                                            {formatIncomeAccountFlow(
                                                entry.paymentMethod,
                                                entry.fromPaymentMethod
                                            )
                                                ? ` · ${formatIncomeAccountFlow(entry.paymentMethod, entry.fromPaymentMethod)}`
                                                : ''}{' '}
                                            · {formatAmount(entry.amount)}
                                            {formatTransferFeeLabel(entry, formatAmount)
                                                ? ` ${formatTransferFeeLabel(entry, formatAmount)}`
                                                : ''}
                                            {entry.expenseId != null
                                                ? ` · expense #${entry.expenseId}`
                                                : ''}
                                        </span>
                                    )}
                                </div>
                                <RowActions
                                    onEdit={() => setModal({ entry })}
                                    onDelete={() => handleDelete(entry)}
                                    deleteLabel="this income"
                                />
                            </li>
                        ))}
                    </ul>
                    {totalPages > 1 && (
                        <TablePagination
                            page={page}
                            totalPages={totalPages}
                            totalItems={totalItems}
                            onPageChange={setPage}
                        />
                    )}
                </>
            )}
            {modal && (
                <IncomeRecordModal
                    entry={modal.entry}
                    defaultDate={defaultDate ?? (month ? `${month}-01` : '')}
                    usedCategories={entries.map((e) => e.category)}
                    recentExpenses={recentExpenses}
                    onClose={() => setModal(null)}
                    onSaved={onChanged}
                />
            )}
        </>
    );
}
