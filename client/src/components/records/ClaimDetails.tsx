import type { TaxReliefCategory, TaxReliefClaim, TaxReliefReceipt } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import type { ClaimCount } from '../../utils/taxLog';
import DetailModal from '../DetailModal';
import Facts from './Facts';
import ReceiptItem from './ReceiptItem';
import { longDate } from './recordsFormat';

interface Props {
    claim: TaxReliefClaim;
    category: TaxReliefCategory | undefined;
    count: ClaimCount;
    busy: boolean;
    error: string | null;
    onClose: () => void;
    onEdit: () => void;
    onDelete: () => void;
    onAddReceipt: () => void;
    onRemoveReceipt: (receipt: TaxReliefReceipt) => void;
}

/** Everything saved about one claim, and how much of it counts. */
export default function ClaimDetails({ claim, category, count, busy, error, onClose, onEdit, onDelete, onAddReceipt, onRemoveReceipt }: Props) {
    const money = useFormatMYR();
    const limit = category?.limit ?? null;

    let why = 'No fixed limit is set for this relief. Check the rule below.';
    if (limit !== null) {
        const max = money(limit);
        if (count.counts === claim.amount) why = `All of it fits in the ${max} limit for the year.`;
        else if (count.counts === 0) why = `Earlier claims already used the ${max} limit for the year.`;
        else if (count.usedBefore === 0) why = `The limit for the year is ${max}.`;
        else why = `Earlier claims already used ${money(count.usedBefore)} of the ${max} limit for the year.`;
    }

    return (
        <DetailModal title={claim.description} open onClose={onClose} className="rec-dialog">
            <Facts
                facts={[
                    { label: 'Amount', value: <strong className="rec-big">{money(claim.amount)}</strong> },
                    { label: 'Counts as relief', value: <strong>{money(count.counts)}</strong>, note: why },
                    { label: 'Date', value: longDate(claim.date) },
                    { label: 'Category', value: category?.label ?? claim.category, note: category?.hint },
                    claim.notes !== null && { label: 'Notes', value: claim.notes },
                ]}
            />

            <section aria-labelledby="rec-receipts-title">
                <h5 id="rec-receipts-title" className="rec-subtitle">
                    Receipts
                </h5>
                {claim.receipts.length > 0 ? (
                    <ul className="rec-list">
                        {claim.receipts.map((receipt) => (
                            <ReceiptItem key={receipt.id} receipt={receipt} disabled={busy} onRemove={() => onRemoveReceipt(receipt)} />
                        ))}
                    </ul>
                ) : (
                    <p className="rec-soft">
                        {category?.receipt === false ? 'This relief needs no receipt.' : 'No receipt yet. Add it before you file your tax.'}
                    </p>
                )}
                <button type="button" className="btn-secondary" disabled={busy} onClick={onAddReceipt}>
                    {busy ? 'Working…' : '+ Add receipt'}
                </button>
            </section>

            {error && (
                <p className="error" role="alert">
                    {error}
                </p>
            )}
            <div className="record-modal-actions">
                <button type="button" className="btn-link btn-danger-link rec-delete" disabled={busy} onClick={onDelete}>
                    Delete claim
                </button>
                <button type="button" className="btn-primary" disabled={busy} onClick={onEdit}>
                    Edit
                </button>
            </div>
        </DetailModal>
    );
}
