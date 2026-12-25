import { useLayoutEffect, useRef, type ReactNode } from 'react';

import { keepFocusInside } from '../utils/keepFocusInside';

interface Props {
    title: string;
    open: boolean;
    saving: boolean;
    error: string | null;
    onClose: () => void;
    onSave: () => void;
    className?: string;
    saveLabel?: string;
    children: ReactNode;
}

export default function RecordModal({
    title,
    open,
    saving,
    error,
    onClose,
    onSave,
    className,
    saveLabel = 'Save',
    children,
}: Props) {
    const modalRef = useRef<HTMLDivElement>(null);

    // Forms without a first field to start in: Tab must not go on in the page behind.
    useLayoutEffect(() => {
        const modal = modalRef.current;
        if (open && modal && !modal.contains(document.activeElement)) modal.focus({ preventScroll: true });
    }, [open]);

    if (!open) return null;

    const modalClass = ['record-modal', className].filter(Boolean).join(' ');

    return (
        <div className="record-modal-backdrop" onClick={(e) => e.stopPropagation()}>
            <div ref={modalRef} className={modalClass} tabIndex={-1} onKeyDown={keepFocusInside}>
                <h4>{title}</h4>
                <div className="record-modal-body">{children}</div>
                {error && <p className="error">{error}</p>}
                <div className="record-modal-actions">
                    <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
                        Cancel
                    </button>
                    <button type="button" className="btn-primary" onClick={onSave} disabled={saving}>
                        {saving ? 'Saving…' : saveLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}
