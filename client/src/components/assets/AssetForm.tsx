import { useRef, useState, type FormEvent } from 'react';
import { assetImageUrl, deleteAsset, saveAsset, uploadAssetImage, type Asset, type AssetFields, type AssetStatus } from '../../api';
import { useReturnFocus } from '../../hooks/useReturnFocus';
import { todayInKL } from '../../utils/dateRange';
import AssetPhotoPicker, { type PictureState } from '../AssetPhotoPicker';
import ConfirmDialog from '../ConfirmDialog';
import RecordModal from '../RecordModal';

export const CATEGORIES = ['Computer', 'Accessory', 'Phone & tablet', 'Car', 'Appliance', 'Furniture', 'Other'];
export const STATUS_LABELS: Record<AssetStatus, string> = { active: 'Still have it', sold: 'Sold', broken: 'Broken' };

export default function AssetForm({ asset, initialCategory, onClose, onSaved }: {
    asset?: Asset;
    initialCategory: string;
    onClose: () => void;
    /** Gone is true after a delete. */
    onSaved: (gone?: boolean) => Promise<void>;
}) {
    useReturnFocus();
    const [name, setName] = useState(asset?.name ?? '');
    const [category, setCategory] = useState(asset?.category ?? initialCategory);
    const [status, setStatus] = useState<AssetStatus>(asset?.status ?? 'active');
    const [purchaseDate, setPurchaseDate] = useState(asset?.purchaseDate ?? todayInKL());
    const [purchaseValue, setPurchaseValue] = useState(asset?.purchaseValue.toString() ?? '');
    const [currentValue, setCurrentValue] = useState(asset?.currentValue?.toString() ?? '');
    const [notes, setNotes] = useState(asset?.notes ?? '');
    const [picture, setPicture] = useState<PictureState>({ pending: false, image: null });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [confirmDelete, setConfirmDelete] = useState(false);
    /** Set once a new asset exists, so saving again after a failed picture upload does not add it twice. */
    const savedId = useRef<number | null>(asset?.id ?? null);
    /** The item is saved, but its new picture is not. */
    const partlySaved = useRef(false);

    async function save() {
        if (busy) return;
        const bought = Number(purchaseValue);
        const worth = currentValue.trim() ? Number(currentValue) : null;
        if (!name.trim()) return setError('Enter a name.');
        if (!purchaseDate) return setError('Pick the day you bought it.');
        if (!purchaseValue.trim() || !Number.isFinite(bought) || bought < 0) return setError('Enter the price you paid.');
        if (worth != null && (!Number.isFinite(worth) || worth < 0)) return setError('What it is worth now cannot be below zero.');
        if (picture.pending) return setError('Press “Cut out item” or “Use photo as is”, or discard the new photo.');
        setBusy(true);
        setError(null);
        const fields: AssetFields = {
            name: name.trim(), category, status, purchaseDate, purchaseValue: bought,
            currentValue: worth, notes: notes.trim() || null,
        };
        try {
            savedId.current = (await saveAsset(savedId.current, fields)).id;
            partlySaved.current = true;
            if (picture.image) await uploadAssetImage(savedId.current, picture.image);
            await onSaved();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not save this item.');
        } finally {
            setBusy(false);
        }
    }

    function cancel() {
        if (!partlySaved.current) return onClose();
        // The list still has to get the saved item: show that it is busy.
        setBusy(true);
        setError(null);
        void onSaved();
    }

    async function remove() {
        setConfirmDelete(false);
        if (savedId.current == null) return;
        setBusy(true);
        setError(null);
        try {
            await deleteAsset(savedId.current);
            await onSaved(true);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not delete this item.');
        } finally {
            setBusy(false);
        }
    }

    function submit(event: FormEvent) {
        event.preventDefault();
        void save();
    }

    return <>
        <RecordModal className="asset-modal" title={asset ? 'Edit item' : 'Add item'} open saving={busy}
            error={error} onSave={() => void save()}
            onClose={cancel}>
            <form className="asset-form" onSubmit={submit} noValidate>
                <AssetPhotoPicker disabled={busy} onChange={setPicture}
                    currentImageUrl={asset?.imageVersion ? assetImageUrl(asset) : null} />
                <div className="asset-fields">
                    <label className="form-field asset-field-wide"><span>Name</span>
                        <input autoFocus maxLength={200} placeholder="e.g. Work laptop" value={name} disabled={busy}
                            onChange={(e) => setName(e.target.value)} /></label>
                    <label className="form-field"><span>Category</span>
                        <select value={category} disabled={busy} onChange={(e) => setCategory(e.target.value)}>
                            {CATEGORIES.map((option) => <option key={option}>{option}</option>)}
                        </select></label>
                    <label className="form-field"><span>Bought on</span>
                        <input type="date" value={purchaseDate} disabled={busy} onChange={(e) => setPurchaseDate(e.target.value)} /></label>
                    <label className="form-field"><span>Price paid (RM)</span>
                        <input type="number" inputMode="decimal" min="0" step="0.01" value={purchaseValue} disabled={busy}
                            onChange={(e) => setPurchaseValue(e.target.value)} /></label>
                    <label className="form-field"><span>Worth now (RM)</span>
                        <input type="number" placeholder="Optional" inputMode="decimal" min="0" step="0.01" value={currentValue} disabled={busy}
                            onChange={(e) => setCurrentValue(e.target.value)} /></label>
                    <label className="form-field"><span>Status</span>
                        <select value={status} disabled={busy} onChange={(e) => setStatus(e.target.value as AssetStatus)}>
                            {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select></label>
                    <label className="form-field asset-field-wide"><span>Notes (optional)</span>
                        <textarea maxLength={2000} placeholder="Model, serial number, warranty…" value={notes} disabled={busy}
                            onChange={(e) => setNotes(e.target.value)} /></label>
                </div>
                {asset && <button type="button" className="btn-link btn-danger-link asset-delete" disabled={busy}
                    onClick={() => setConfirmDelete(true)}>Delete item</button>}
                {/* Lets Enter save from any field. */}
                <button type="submit" hidden />
            </form>
        </RecordModal>
        <ConfirmDialog open={confirmDelete} title="Delete item?"
            message={asset ? `“${asset.name}” and its picture will be permanently removed.` : ''}
            onConfirm={() => void remove()} onCancel={() => setConfirmDelete(false)} />
    </>;
}
