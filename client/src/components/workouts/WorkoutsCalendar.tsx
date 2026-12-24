import type { Workout } from '../../api';
import { useAddRecord } from '../../hooks/useAddRecord';
import { getCalendarCells } from '../../utils/dateRange';
import { niceDate } from '../bills/billsFormat';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface Props {
    month: string;
    today: string;
    workouts: Workout[];
    picked: string | null;
    onPick: (date: string) => void;
}

/** The month's days: a trained day opens its workout, any other day up to today logs one. */
export default function WorkoutsCalendar({ month, today, workouts, picked, onPick }: Props) {
    const { openAdd } = useAddRecord();
    const titles = new Map<string, string[]>();
    for (const { date, title } of workouts) titles.set(date, [...(titles.get(date) ?? []), title]);

    return (
        <div className="card wk-card">
            <h3>Days you trained</h3>
            <div className="wk-calendar" role="group" aria-label="Days of the month">
                {WEEKDAYS.map((day) => (
                    <span key={day} className="wk-weekday" aria-hidden="true">
                        {day}
                    </span>
                ))}
                {getCalendarCells(month).map((date, i) => {
                    if (!date) return <span key={`blank-${i}`} />;
                    const done = titles.get(date);
                    const label = `${niceDate(date)}: ${done ? done.join(', ') : 'log a workout'}`;
                    return (
                        <button
                            key={date}
                            type="button"
                            className={`wk-day${done ? ' wk-day--done' : ''}${date === today ? ' wk-day--today' : ''}`}
                            aria-label={label}
                            aria-current={date === today ? 'date' : undefined}
                            aria-pressed={done ? date === picked : undefined}
                            title={label}
                            disabled={date > today}
                            onClick={() => (done ? onPick(date) : openAdd('workout', date))}
                        >
                            {Number(date.slice(8))}
                        </button>
                    );
                })}
            </div>
            <p className="wk-soft">Press a coloured day to see the workout, or an empty day to log one.</p>
        </div>
    );
}
