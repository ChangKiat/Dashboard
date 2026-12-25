import { useEffect, useState, type ReactNode } from 'react';
import RecordModal from '../RecordModal';

interface Props {
    title: string;
    saveLabel?: string;
    className?: string;
    /** Returns what is wrong, or null to go on and save. */
    check: () => string | null;
    save: () => Promise<void>;
    onClose: () => void;
    children: ReactNode;
}

/** One form over the page. Whatever goes wrong is said in the form, and what was typed stays. */
export default function TripFormShell({ title, saveLabel, className, check, save, onClose, children }: Props) {
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Back to the button that opened the form, unless something else took over.
    const [opener] = useState(() => document.activeElement);
    useEffect(
        () => () => {
            requestAnimationFrame(() => {
                if (opener instanceof HTMLElement && opener.isConnected && document.activeElement === document.body) opener.focus({ preventScroll: true });
            });
        },
        [opener]
    );

    async function submit() {
        if (saving) return;
        const problem = check();
        setError(problem);
        if (problem) return;
        setSaving(true);
        try {
            await save();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not save. Please try again.');
            setSaving(false);
        }
    }

    return (
        <RecordModal className={`trip-form ${className ?? ''}`} title={title} open saving={saving} error={error} saveLabel={saveLabel} onClose={onClose} onSave={() => void submit()}>
            <form
                noValidate
                onSubmit={(e) => {
                    e.preventDefault();
                    void submit();
                }}
            >
                {children}
                {/* Lets Enter save from any field. */}
                <button type="submit" hidden />
            </form>
        </RecordModal>
    );
}
