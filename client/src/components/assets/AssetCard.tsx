import { assetImageUrl, type Asset } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import { BoxIcon } from '../icons';

interface Props {
    asset: Asset;
    /** "Owned 4 yr" or "Sold" */
    note: string;
    onOpen: () => void;
}

export default function AssetCard({ asset, note, onOpen }: Props) {
    const money = useFormatMYR();
    return (
        <button type="button" id={`asset-${asset.id}`} className={asset.status === 'active' ? 'asset-card' : 'asset-card asset-card--past'} onClick={onOpen}>
            <span className="asset-card-picture">{asset.imageVersion ? <img src={assetImageUrl(asset)} alt="" /> : <BoxIcon size={48} />}</span>
            <span className="asset-card-name">{asset.name}</span>
            <span className="asset-card-foot">
                <strong>{money(asset.purchaseValue)}</strong>
                <span className="rec-soft">{note}</span>
            </span>
        </button>
    );
}
