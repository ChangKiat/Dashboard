import { useEffect, useState } from 'react';

/** For a form over the page: when it closes, focus goes back to the button that opened it, unless something else took it. */
export function useReturnFocus() {
    const [opener] = useState(() => document.activeElement);
    useEffect(
        () => () => {
            requestAnimationFrame(() => {
                if (opener instanceof HTMLElement && opener.isConnected && document.activeElement === document.body) opener.focus({ preventScroll: true });
            });
        },
        [opener]
    );
}
