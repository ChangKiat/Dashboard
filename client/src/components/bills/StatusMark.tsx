import type { BillStatus } from '../../api';
import { STATUS_LABELS } from './billsFormat';

/** One shape per state, so the states can be told apart without their colours. */
export default function StatusMark({ status, size = 16 }: { status: BillStatus; size?: number }) {
    return (
        <svg
            className={`bills-mark bills-mark--${status}`}
            width={size}
            height={size}
            viewBox="0 0 20 20"
            aria-hidden="true"
            focusable="false"
        >
            {status === 'paid' && (
                <>
                    <circle className="bills-mark-shape" cx="10" cy="10" r="9" />
                    <path className="bills-mark-cut" d="m5.8 10.4 2.9 2.9 5.6-6" />
                </>
            )}
            {status === 'due' && <circle className="bills-mark-ring" cx="10" cy="10" r="7.5" />}
            {status === 'missing' && (
                <>
                    <path className="bills-mark-shape" d="M10 1.2 19.4 18.4H.6z" />
                    <path className="bills-mark-cut" d="M10 7.4v5M10 15.4v.1" />
                </>
            )}
            {status === 'confirm' && (
                <>
                    <rect className="bills-mark-shape" x="1" y="1" width="18" height="18" rx="4" />
                    <path className="bills-mark-cut" d="M7.3 7.6a2.8 2.8 0 1 1 3.9 2.6c-.8.4-1.2.9-1.2 1.8M10 15v.1" />
                </>
            )}
        </svg>
    );
}

export function StatusChip({ status, label }: { status: BillStatus; label?: string }) {
    return (
        <span className={`bills-chip bills-chip--${status}`}>
            <StatusMark status={status} size={14} />
            {label ?? (status === 'missing' ? 'Not logged' : STATUS_LABELS[status])}
        </span>
    );
}
