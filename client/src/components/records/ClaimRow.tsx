import type { TaxReliefClaim } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import type { ClaimCount } from '../../utils/taxLog';
import { plural } from '../bills/billsFormat';
import { ChevronRightIcon } from '../icons';
import { longDate } from './recordsFormat';

interface Props {
    claim: TaxReliefClaim;
    count: ClaimCount;
    missingReceipt: boolean;
    /** Left out where the page already says it. */
    category?: string;
    onOpen: () => void;
}

/** One claim to press for its details. */
export default function ClaimRow({ claim, count, missingReceipt, category, onOpen }: Props) {
    const money = useFormatMYR();
    return (
        <li>
            <button type="button" id={`claim-${claim.id}`} className="rec-row" onClick={onOpen}>
                <span className="rec-row-text">
                    <strong>{claim.description}</strong>
                    <span className="rec-soft">
                        {[longDate(claim.date), category, claim.receipts.length > 0 && plural(claim.receipts.length, 'receipt')].filter(Boolean).join(' · ')}
                    </span>
                    {claim.notes && <span className="rec-soft rec-cut">{claim.notes}</span>}
                    {missingReceipt && <span className="rec-badge">Receipt missing</span>}
                </span>
                <span className="rec-row-end">
                    <strong>{money(claim.amount)}</strong>
                    {count.counts < claim.amount && <span className="rec-soft">{money(count.counts)} counts</span>}
                </span>
                <ChevronRightIcon size={16} />
            </button>
        </li>
    );
}
