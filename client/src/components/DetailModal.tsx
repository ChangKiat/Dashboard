import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';

import { keepFocusInside } from '../utils/keepFocusInside';

interface Props {
    title: string;
    open: boolean;
    onClose: () => void;
    className?: string;
    children: ReactNode;
}

export default function DetailModal({ title, open, onClose, className, children }: Props) {
    const titleId = useId();
    const dialogRef = useRef<HTMLDivElement>(null);

    // Before the next form takes the focus, so that this does not take it back from there.
    useLayoutEffect(() => {
        if (!open) return;
        const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        dialogRef.current?.focus({ preventScroll: true });
        return () => opener?.focus({ preventScroll: true });
    }, [open]);

    // A button that is switched off or removed drops the focus: keep it in the dialog.
    useEffect(() => {
        if (open && document.activeElement === document.body && !document.querySelector('[role="alertdialog"]')) {
            dialogRef.current?.focus({ preventScroll: true });
        }
    });

    useEffect(() => {
        if (!open) return;
        const onKeyDown = (e: KeyboardEvent) => {
            // A question over the details closes first.
            if (e.key === 'Escape' && !document.querySelector('[role="alertdialog"]')) onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [open, onClose]);

    if (!open) return null;

    const modalClass = ['record-modal', 'detail-modal', className].filter(Boolean).join(' ');

    return (
        <div className="record-modal-backdrop" onClick={(e) => e.stopPropagation()}>
            <div
                ref={dialogRef}
                className={modalClass}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
                onKeyDown={keepFocusInside}
            >
                <div className="detail-modal-header">
                    <h4 id={titleId}>{title}</h4>
                    <button type="button" className="detail-modal-close" onClick={onClose} aria-label="Close">
                        ×
                    </button>
                </div>
                <div className="detail-modal-body">{children}</div>
            </div>
        </div>
    );
}
