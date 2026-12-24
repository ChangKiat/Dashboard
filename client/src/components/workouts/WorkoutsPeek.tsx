import { useState } from 'react';
import { useAddRecord } from '../../hooks/useAddRecord';
import { useWorkouts } from '../../hooks/useWorkouts';
import { formatMonthLabel } from '../../hooks/useMonth';
import { relativeDay } from '../bills/billsFormat';
import WorkoutCard from './WorkoutCard';
import '../../workouts.css';

const LATEST = 3;

interface Props {
    month: string;
    /** Only this day's workouts, instead of the month's latest. */
    date?: string;
}

/** Workouts on the other Health pages. */
export default function WorkoutsPeek({ month, date }: Props) {
    const { openAdd } = useAddRecord();
    const { data, error, current, reload } = useWorkouts(month);
    const [toggled, setToggled] = useState<Record<string, boolean>>({});

    const shown = current && data ? data.workouts.filter((workout) => !date || workout.date === date) : null;
    const list = date ? shown : shown?.slice(0, LATEST);

    const isNow = (today: string) => (date ? date === today : month === today.slice(0, 7));
    const emptyText = (today: string) => {
        if (!date) return isNow(today) ? 'No workouts this month yet.' : `No workouts logged in ${formatMonthLabel(month)}.`;
        if (date > today) return 'This day is still to come.';
        return isNow(today) ? 'No workout logged today yet.' : 'Rest day, or not logged.';
    };

    return (
        <div className={date ? 'wk-peek' : 'card wk-card wk-peek'}>
            <div className="wk-title">
                <h3>{date ? 'Workout' : 'Latest workouts'}</h3>
                <button type="button" className="btn-primary" disabled={!data || (date !== undefined && date > data.today)} onClick={() => openAdd('workout', date)}>
                    + Workout
                </button>
            </div>
            {error && (
                <p className="error" role="alert">
                    {error}{' '}
                    <button type="button" className="wk-text-button" onClick={() => void reload()}>
                        Try again
                    </button>
                </p>
            )}
            {!list && !error && <p className="wk-soft">Loading workouts…</p>}
            {data && list?.length === 0 && (
                <p className="wk-soft">
                    {emptyText(data.today)}
                    {isNow(data.today) && data.last && ` Your last one was ${data.last.title}, ${relativeDay(data.last.date, data.today)}.`}
                </p>
            )}
            {list && list.length > 0 && (
                <ul className="wk-list">
                    {list.map((workout) => {
                        const open = toggled[workout.key] ?? date !== undefined;
                        return (
                            <WorkoutCard
                                key={workout.key}
                                workout={workout}
                                open={open}
                                hideDate={date !== undefined}
                                onToggle={() => setToggled((all) => ({ ...all, [workout.key]: !open }))}
                            />
                        );
                    })}
                </ul>
            )}
            {!date && (
                <a className="wk-link" href="#workouts">
                    All workouts and progress
                </a>
            )}
        </div>
    );
}
