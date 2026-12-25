import type { TripExpense } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import { rateText } from '../../utils/tripLog';
import { niceDate } from '../bills/billsFormat';
import DetailModal from '../DetailModal';
import Facts from '../records/Facts';

interface Props {
    row: TripExpense;
    tripCurrency: string;
    foreign: (amount: number, currency?: string | null) => string;
    busy: boolean;
    error: string | null;
    onClose: () => void;
    onPaidBack: () => void;
    /** Left out for cash, card and exchange entries, which cannot be changed. */
    onEdit?: () => void;
    onRemove: () => void;
}

/** Everything about one entry of a trip. */
export default function TripEntryDetails({ row, tripCurrency, foreign, busy, error, onClose, onPaidBack, onEdit, onRemove }: Props) {
    const money = useFormatMYR();
    const isExchange = row.tripLeg === 'exchange';
    const isCash = row.tripLeg === 'fund';
    return (
        <DetailModal title={row.description} open onClose={onClose} className="rec-dialog">
            <Facts
                facts={[
                    {
                        label: isExchange ? 'You paid' : 'Cost to you',
                        value: <strong className="rec-big">{money(row.netAmount)}</strong>,
                        note: isExchange
                            ? 'This is not counted as spent. What you buy with the cash is.'
                            : isCash && 'Worked out with your exchange rate.',
                    },
                    row.reimbursed > 0 && { label: 'Full price', value: money(row.amount) },
                    row.reimbursed > 0 && { label: 'Paid back', value: money(row.reimbursed) },
                    row.fxAmount !== null && {
                        label: isExchange ? 'You got' : `In ${row.fxCurrency ?? tripCurrency}`,
                        value: foreign(row.fxAmount, row.fxCurrency),
                        note: row.amount > 0 && row.fxAmount > 0 && rateText(row.amount, row.fxAmount, row.fxCurrency ?? tripCurrency),
                    },
                    { label: 'Date', value: `${niceDate(row.date)} ${row.date.slice(0, 4)}` },
                    { label: 'Category', value: row.category },
                    { label: 'Paid with', value: isCash ? 'Exchanged cash' : (row.paymentMethod ?? 'Not set') },
                ]}
            />
            {error && (
                <p className="error" role="alert">
                    {error}
                </p>
            )}
            {!isExchange && row.netAmount >= 0.01 && (
                <button type="button" className="btn-secondary" disabled={busy} onClick={onPaidBack}>
                    Someone paid me back
                </button>
            )}
            <div className="record-modal-actions">
                <button type="button" className="btn-link btn-danger-link rec-delete" disabled={busy} onClick={onRemove}>
                    {row.tripLeg === null ? 'Take out of trip' : 'Delete'}
                </button>
                {onEdit && (
                    <button type="button" className="btn-primary" disabled={busy} onClick={onEdit}>
                        Edit
                    </button>
                )}
            </div>
        </DetailModal>
    );
}
