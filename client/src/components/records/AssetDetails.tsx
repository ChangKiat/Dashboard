import { assetImageUrl, type Asset } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import DetailModal from '../DetailModal';
import { BoxIcon } from '../icons';
import Facts from './Facts';
import { longDate } from './recordsFormat';

interface Props {
    asset: Asset;
    status: string;
    /** "1 yr 2 mo"; null when it is no longer owned. */
    ownedFor: string | null;
    monthsOwned: number;
    onClose: () => void;
    onEdit: () => void;
}

/** Everything saved about one thing you own. */
export default function AssetDetails({ asset, status, ownedFor, monthsOwned, onClose, onEdit }: Props) {
    const money = useFormatMYR();
    const { purchaseValue, currentValue } = asset;
    const change = currentValue === null ? 0 : currentValue - purchaseValue;
    return (
        <DetailModal title={asset.name} open onClose={onClose} className="rec-dialog">
            <span className="asset-card-picture rec-picture">
                {asset.imageVersion ? <img src={assetImageUrl(asset)} alt="" /> : <BoxIcon size={48} />}
            </span>
            <Facts
                facts={[
                    { label: 'Paid', value: <strong className="rec-big">{money(purchaseValue)}</strong> },
                    currentValue !== null && {
                        label: 'Worth now',
                        value: <strong>{money(currentValue)}</strong>,
                        note: change !== 0 && `${money(Math.abs(change))} ${change < 0 ? 'less' : 'more'} than you paid`,
                    },
                    { label: 'Bought', value: longDate(asset.purchaseDate) },
                    ownedFor !== null && { label: 'Owned for', value: ownedFor },
                    ownedFor !== null &&
                        monthsOwned > 0 && {
                            label: 'Cost per month',
                            value: money(purchaseValue / monthsOwned),
                            note: 'The price you paid, shared over the months so far. It drops the longer you keep it.',
                        },
                    { label: 'Category', value: asset.category },
                    asset.status !== 'active' && { label: 'Status', value: status },
                    asset.notes !== null && { label: 'Notes', value: asset.notes },
                ]}
            />
            {asset.category === 'Car' && (
                <a className="rec-link" href="#car">
                    See the car&apos;s service history
                </a>
            )}
            <div className="record-modal-actions">
                <button type="button" className="btn-primary" onClick={onEdit}>
                    Edit
                </button>
            </div>
        </DetailModal>
    );
}
