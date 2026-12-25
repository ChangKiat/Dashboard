import { useState } from 'react';
import { taxReliefReceiptUrl, type TaxReliefReceipt } from '../../api';
import { fileSize } from './recordsFormat';

interface Props {
    receipt: TaxReliefReceipt;
    disabled: boolean;
    onRemove: () => void;
}

/** One receipt file. It loads only when asked for: a scan can be several MB. */
export default function ReceiptItem({ receipt, disabled, onRemove }: Props) {
    const [shown, setShown] = useState(false);
    const [broken, setBroken] = useState(false);
    const isImage = receipt.mimeType.startsWith('image/');
    const canShow = isImage || navigator.pdfViewerEnabled;
    const url = taxReliefReceiptUrl(receipt.id);
    const { fileName } = receipt;

    return (
        <li className="rec-receipt">
            <span className="rec-receipt-name">
                {fileName} <span className="rec-soft">{fileSize(receipt.sizeBytes)}</span>
            </span>
            <span className="rec-actions">
                {canShow && (
                    <button type="button" className="rec-link" aria-expanded={shown} aria-label={`${shown ? 'Hide' : 'Show'} ${fileName}`} onClick={() => setShown(!shown)}>
                        {shown ? 'Hide' : 'Show'}
                    </button>
                )}
                <a className="rec-link" href={url} target="_blank" rel="noreferrer" aria-label={`Open ${fileName} in a new tab`}>
                    Open
                </a>
                <a className="rec-link" href={taxReliefReceiptUrl(receipt.id, true)} aria-label={`Download ${fileName}`}>
                    Download
                </a>
                <button type="button" className="rec-link rec-link--danger" disabled={disabled} aria-label={`Remove ${fileName}`} onClick={onRemove}>
                    Remove
                </button>
            </span>
            {shown &&
                (broken ? (
                    <p className="rec-soft">This browser can&apos;t show this file here. Download it instead.</p>
                ) : isImage ? (
                    <img className="rec-preview" src={url} alt={fileName} onError={() => setBroken(true)} />
                ) : (
                    <iframe className="rec-preview rec-preview--pdf" src={`${url}#navpanes=0&view=FitH`} title={fileName} />
                ))}
        </li>
    );
}
