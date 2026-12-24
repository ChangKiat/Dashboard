import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchSyncStatus, fetchWorkoutOverview, type WorkoutOverview } from '../api';
import { useRefreshSignal } from './useRefreshSignal';
import { useSmartRefresh } from './useSmartRefresh';

/** A month of workouts. While another month loads, `data` is still the one shown before. */
export function useWorkouts(month: string) {
    const [data, setData] = useState<WorkoutOverview | null>(null);
    const [error, setError] = useState<string | null>(null);
    const fingerprintRef = useRef<string | null>(null);
    const latestRef = useRef(0);

    const load = useCallback(async () => {
        const request = ++latestRef.current;
        const isLatest = () => request === latestRef.current;
        try {
            const next = await fetchWorkoutOverview(month);
            if (!isLatest()) return;
            setData(next);
            setError(null);
        } catch (err) {
            if (isLatest()) setError(err instanceof Error ? err.message : 'Failed to load');
            return;
        }
        // '' makes the next check load again.
        const fingerprint = await fetchSyncStatus(month, 'health').then((status) => status.fingerprint, () => '');
        if (isLatest()) fingerprintRef.current = fingerprint;
    }, [month]);

    useEffect(() => {
        fingerprintRef.current = null;
        setError(null);
        void load();
        return () => {
            latestRef.current += 1;
        };
    }, [load]);

    useSmartRefresh({ month, scope: 'health', fingerprintRef, onStale: load });
    useRefreshSignal(load);

    return { data, error, current: data?.month === month, reload: load };
}
