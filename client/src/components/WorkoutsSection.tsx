import { useEffect, useRef, useState } from 'react';
import type { WorkoutOverview } from '../api';
import { useAddRecord } from '../hooks/useAddRecord';
import { loadHealthReport } from '../hooks/useHealthData';
import { currentMonthInKL, formatMonthLabel, shiftMonth, useMonth } from '../hooks/useMonth';
import { hashDetail } from '../hooks/useSectionTab';
import { useWorkouts } from '../hooks/useWorkouts';
import { workoutReport } from '../utils/dashboardReports';
import { figure } from '../utils/workoutText';
import { relativeDay, shortDate } from './bills/billsFormat';
import ExportPdfButton from './ExportPdfButton';
import { CalendarCheckIcon, DumbbellIcon, TrophyIcon } from './icons';
import MonthPicker from './MonthPicker';
import SummaryCard from './SummaryCard';
import LiftProgress from './workouts/LiftProgress';
import WorkoutCard from './workouts/WorkoutCard';
import WorkoutsCalendar from './workouts/WorkoutsCalendar';
import '../workouts.css';

/** "2026-12" or "2026-12-09" in the address. */
function linked() {
    const detail = hashDetail() ?? '';
    return {
        month: /^\d{4}-(0[1-9]|1[0-2])/.test(detail) ? detail.slice(0, 7) : undefined,
        day: /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(detail) ? detail : null,
    };
}

interface GoTo {
    date: string;
    /** One workout of the day; the first when left out. */
    key?: string;
    /** The data from before a save, which does not have it yet. */
    notIn?: WorkoutOverview | null;
}

/** What you trained, day by day, and how each lift is going. */
export default function WorkoutsSection() {
    const { month, setMonth } = useMonth(linked().month);
    const { openAdd, savedWorkout } = useAddRecord();
    const { data, error, current, reload } = useWorkouts(month);
    const [lift, setLift] = useState<string | null>(null);
    /** The day picked, and the one still to be brought into view. */
    const [day, setDay] = useState<string | null>(() => linked().day);
    const [goTo, setGoTo] = useState<GoTo | null>(() => (day ? { date: day } : null));
    /** Workouts opened or closed by hand; the rest follow the picked day. */
    const [toggled, setToggled] = useState<Record<string, boolean>>({});
    const listRef = useRef<HTMLUListElement>(null);

    const openDay = (date: string, saved?: Omit<GoTo, 'date'>) => {
        setGoTo({ date, ...saved });
        setToggled({});
        setDay(date);
        setMonth(date.slice(0, 7));
    };

    // The day's workout is only there once its month has loaded.
    useEffect(() => {
        if (!current || !goTo || goTo.notIn === data) return;
        const row = listRef.current?.querySelector(goTo.key ? `[data-key="${goTo.key}"]` : `[data-date="${goTo.date}"]`);
        if (!row) return;
        setGoTo(null);
        row.scrollIntoView({ block: 'center' });
        row.querySelector('button')?.focus({ preventScroll: true });
    }, [current, data, goTo]);

    // A workout just saved is the one to show, whatever month it is in.
    const shownSaveRef = useRef(savedWorkout);
    useEffect(() => {
        if (!savedWorkout || savedWorkout === shownSaveRef.current) return;
        shownSaveRef.current = savedWorkout;
        openDay(savedWorkout.date, { key: savedWorkout.key, notIn: data });
    });

    const showLift = (key: string) => {
        setLift(key);
        document.getElementById('lift-progress')?.scrollIntoView({ block: 'nearest' });
    };

    const changeMonth = (next: string) => {
        setDay(null);
        setGoTo(null);
        setMonth(next);
    };

    const toolbar = (
        <div className="page-toolbar">
            <div className="page-toolbar-group">
                <MonthPicker month={month} onChange={changeMonth} />
                <button type="button" className="btn-primary wk-add" onClick={() => openAdd('workout')}>
                    + Workout
                </button>
            </div>
            <ExportPdfButton
                label="Export meals & workouts PDF"
                build={async () => {
                    const { data: report, stats } = await loadHealthReport(month);
                    return workoutReport(report, stats);
                }}
            />
        </div>
    );

    const problem = error && (
        <p className="error" role="alert">
            {error}{' '}
            <button type="button" className="wk-text-button" onClick={() => void reload()}>
                Try again
            </button>
        </p>
    );

    if (!data) {
        return (
            <section className="panel">
                {toolbar}
                {problem || <p className="muted">Loading workouts…</p>}
            </section>
        );
    }

    const { workouts, records, last, today, countBefore, lifts } = data;
    const running = data.month === currentMonthInKL();
    const before = `${formatMonthLabel(shiftMonth(data.month, -1)).split(' ')[0]}${running ? ' by this day' : ''}`;
    // Until a day is picked, the latest workout is the open one.
    const openDate = day ?? workouts[0]?.date;

    return (
        <section className="panel wk">
            {toolbar}
            {problem}
            <div className={`wk-page${current ? '' : ' wk-page--waiting'}`} aria-busy={!current}>
                <div className="wk-figures">
                    <SummaryCard
                        tone="spend"
                        icon={<DumbbellIcon size={26} />}
                        label="Workouts"
                        value={String(workouts.length)}
                        sub={`${countBefore} in ${before}`}
                    />
                    <SummaryCard
                        tone="income"
                        icon={<TrophyIcon size={26} />}
                        label="New bests"
                        value={String(records.length)}
                        sub={records[0] ? `Latest: ${records[0].name}` : 'When you beat an old best, it counts here'}
                    />
                    <SummaryCard
                        tone="net"
                        icon={<CalendarCheckIcon size={26} />}
                        label="Last workout"
                        value={last ? relativeDay(last.date, today).replace(/^./, (c) => c.toUpperCase()) : 'None'}
                        sub={last ? `${last.title}, ${shortDate(last.date)}` : 'Log your first one'}
                    />
                </div>

                <div className="wk-columns">
                    <div className="wk-column">
                        <div className="card wk-card">
                            <h3>Workouts</h3>
                            {workouts.length === 0 ? (
                                <p className="wk-soft">No workouts logged in {formatMonthLabel(data.month)}.</p>
                            ) : (
                                <ul className="wk-list" ref={listRef}>
                                    {workouts.map((workout) => {
                                        const open = toggled[workout.key] ?? workout.date === openDate;
                                        return (
                                            <WorkoutCard
                                                key={workout.key}
                                                workout={workout}
                                                open={open}
                                                onToggle={() => setToggled((all) => ({ ...all, [workout.key]: !open }))}
                                                onLift={showLift}
                                            />
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    </div>
                    <div className="wk-column">
                        <WorkoutsCalendar month={data.month} today={today} workouts={workouts} picked={day} onPick={openDay} />
                        <LiftProgress lifts={lifts} today={today} picked={lift} onPick={setLift} onOpenDay={openDay} />
                        {records.length > 0 && (
                            <div className="card wk-card">
                                <h3>New bests in {formatMonthLabel(data.month)}</h3>
                                <ul className="wk-days">
                                    {records.map((record) => (
                                        <li key={record.lift}>
                                            <button type="button" onClick={() => showLift(record.lift)}>
                                                <span>
                                                    {record.name}
                                                    <span className="wk-soft wk-block">
                                                        {shortDate(record.date)} · was {figure(record.unit, record.was)}
                                                    </span>
                                                </span>
                                                <strong>{figure(record.unit, record.value)}</strong>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
}
