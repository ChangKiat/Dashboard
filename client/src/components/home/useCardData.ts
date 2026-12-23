import { useCallback, useEffect, useRef, useState } from 'react';
import { todayInKL } from '../../utils/dateRange';

export interface CardData<T> {
    /** null until the first load works. A failed refresh keeps the last data. */
    data: T | null;
    error: string | null;
    /** Resolves to whether the load worked; never rejects. */
    reload: () => Promise<boolean>;
}

/** Loads one source for the Home cards. `load` must be stable: a new one starts over with no data. */
export function useCardData<T>(load: () => Promise<T>): CardData<T> {
    const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null });
    // Only the latest request may write, so a slow older one (or one after unmount) is ignored.
    const latest = useRef(0);

    const reload = useCallback(async () => {
        const request = ++latest.current;
        // With nothing to show yet, trying again goes back to the loading state.
        setState((s) => (s.data === null && s.error !== null ? { data: null, error: null } : s));
        try {
            const data = await load();
            if (request === latest.current) setState({ data, error: null });
            return true;
        } catch (err) {
            const error = err instanceof Error ? err.message : 'Failed to load';
            if (request === latest.current) setState((s) => ({ ...s, error }));
            return false;
        }
    }, [load]);

    useEffect(() => {
        setState({ data: null, error: null });
        void reload();
        return () => {
            latest.current += 1;
        };
    }, [reload]);

    return { ...state, reload };
}

/** Today in Kuala Lumpur, kept right when the page stays open past midnight. */
export function useToday(): string {
    const [today, setToday] = useState(todayInKL);
    useEffect(() => {
        const check = () => setToday(todayInKL());
        const timer = setInterval(check, 60_000);
        document.addEventListener('visibilitychange', check);
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', check);
        };
    }, []);
    return today;
}
