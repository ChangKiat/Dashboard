import type { KeyboardEvent } from 'react';

/** Tab stays inside the dialog while it covers the page. A question over it keeps Tab to itself. */
export function keepFocusInside(e: KeyboardEvent<HTMLElement>) {
    if (e.key !== 'Tab' || e.defaultPrevented) return;
    const area = e.currentTarget.querySelector('[role="alertdialog"]') ?? e.currentTarget;
    const fields = area.querySelectorAll<HTMLElement>(
        'a[href], input:not(:disabled):not([hidden]), select:not(:disabled), textarea:not(:disabled), button:not(:disabled)'
    );
    if (fields.length === 0) return;
    const first = fields[0];
    const last = fields[fields.length - 1];
    const current = document.activeElement;
    if (e.shiftKey && (current === first || current === e.currentTarget)) {
        e.preventDefault();
        last.focus();
    } else if (!e.shiftKey && current === last) {
        e.preventDefault();
        first.focus();
    }
}
