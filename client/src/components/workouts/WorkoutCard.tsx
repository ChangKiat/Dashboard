import type { Workout, WorkoutExercise } from '../../api';
import { useAddRecord } from '../../hooks/useAddRecord';
import { changeSince, workDone } from '../../utils/workoutText';
import { plural, shortDate, weekday } from '../bills/billsFormat';
import { ChevronRightIcon, TrophyIcon } from '../icons';
import '../../workouts.css';

function ExerciseRow({ exercise, onLift }: { exercise: WorkoutExercise; onLift?: (lift: string) => void }) {
    const change = changeSince(exercise);
    const canShow = onLift && exercise.value !== null;
    return (
        <li className="wk-exercise">
            <span className="wk-exercise-name">
                {canShow ? (
                    <button type="button" className="wk-text-button" title="See progress" onClick={() => onLift(exercise.lift)}>
                        {exercise.exercise}
                    </button>
                ) : (
                    exercise.exercise
                )}
                {exercise.supersetGroup != null && <span className="wk-soft"> · Superset {exercise.supersetGroup}</span>}
            </span>
            <span className="wk-exercise-work">
                <strong>{workDone(exercise) || 'Done'}</strong>
                {exercise.record ? (
                    <span className="wk-badge">
                        <TrophyIcon size={14} /> New best
                    </span>
                ) : (
                    change && <span className="wk-soft">{change}</span>
                )}
            </span>
            {exercise.notes && <span className="wk-soft wk-exercise-note">{exercise.notes}</span>}
        </li>
    );
}

interface Props {
    workout: Workout;
    open: boolean;
    onToggle: () => void;
    /** Shows a lift's progress. */
    onLift?: (lift: string) => void;
    /** Leaves out the date where the page already says it. */
    hideDate?: boolean;
}

/** One workout: a line to press, and its exercises under it. */
export default function WorkoutCard({ workout, open, onToggle, onLift, hideDate = false }: Props) {
    const { openWorkout } = useAddRecord();
    const { exercises } = workout;
    const bests = exercises.filter((exercise) => exercise.record).length;
    const names = exercises.map((exercise) => exercise.exercise);
    const bodyId = `workout-${exercises[0].id}`;
    const only = exercises.length === 1;

    return (
        <li className="wk-workout" data-date={workout.date} data-key={workout.key}>
            <h4>
                <button type="button" className="wk-head" aria-expanded={open} aria-controls={open ? bodyId : undefined} onClick={onToggle}>
                    {!hideDate && (
                        <span className="wk-date">
                            <span>{weekday(workout.date)}</span> <strong>{shortDate(workout.date)}</strong>
                        </span>
                    )}
                    <span className="wk-head-text">
                        <strong>{workout.title}</strong>
                        <span className="wk-soft">
                            {only ? workDone(exercises[0]) || '1 exercise' : plural(exercises.length, 'exercise')}
                            {bests > 0 && ` · ${plural(bests, 'new best')}`}
                        </span>
                        {!open && !only && <span className="wk-soft wk-names">{names.join(', ')}</span>}
                    </span>
                    <span className={`wk-arrow${open ? ' wk-arrow--open' : ''}`} aria-hidden="true">
                        <ChevronRightIcon size={18} />
                    </span>
                </button>
            </h4>
            {open && (
                <div id={bodyId} className="wk-body">
                    <ul className="wk-exercises">
                        {exercises.map((exercise) => (
                            <ExerciseRow key={exercise.id} exercise={exercise} onLift={onLift} />
                        ))}
                    </ul>
                    <div className="wk-actions">
                        <button type="button" className="btn-secondary" onClick={() => openWorkout({ again: workout })}>
                            Do this again
                        </button>
                        <button type="button" className="btn-secondary" onClick={() => openWorkout({ edit: workout })}>
                            Edit
                        </button>
                    </div>
                </div>
            )}
        </li>
    );
}
