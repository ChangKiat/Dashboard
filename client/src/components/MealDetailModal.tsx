import { useState } from 'react';

import type { MealEntry } from '../api';
import { formatCell } from '../utils/tableFormat';
import ConfirmDialog from './ConfirmDialog';
import DetailModal from './DetailModal';

interface Props {
    entry: MealEntry;
    onClose: () => void;
    onEdit: () => void;
    onDelete: () => void;
}

function DetailField({ label, value }: { label: string; value: string }) {
    return (
        <div className="detail-field">
            <dt>{label}</dt>
            <dd>{value}</dd>
        </div>
    );
}

export default function MealDetailModal({ entry, onClose, onEdit, onDelete }: Props) {
    const [confirmOpen, setConfirmOpen] = useState(false);

    return (
        <>
            <DetailModal title={entry.description} open onClose={onClose}>
                <dl className="detail-field-list">
                    <DetailField label="Date" value={entry.date} />
                    <DetailField label="Meal type" value={formatCell(entry.mealType)} />
                    <DetailField label="Description" value={entry.description} />
                    <DetailField label="Protein (g)" value={formatCell(entry.proteinG)} />
                    <DetailField label="Carbs (g)" value={formatCell(entry.carbsG)} />
                    <DetailField label="Fat (g)" value={formatCell(entry.fatG)} />
                    <DetailField label="Calories" value={formatCell(entry.calories)} />
                </dl>
                <div className="record-modal-actions">
                    <button type="button" className="btn-secondary" onClick={onClose}>
                        Close
                    </button>
                    <button
                        type="button"
                        className="btn-link btn-danger-link"
                        onClick={() => setConfirmOpen(true)}
                    >
                        Delete
                    </button>
                    <button type="button" className="btn-primary" onClick={onEdit}>
                        Edit
                    </button>
                </div>
            </DetailModal>
            <ConfirmDialog
                open={confirmOpen}
                title="Delete meal?"
                message={`"${entry.description}" will be permanently removed. This can't be undone.`}
                onConfirm={() => {
                    setConfirmOpen(false);
                    onDelete();
                }}
                onCancel={() => setConfirmOpen(false)}
            />
        </>
    );
}
