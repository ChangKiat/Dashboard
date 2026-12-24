import { useEffect, useId, useRef, useState } from 'react';
import {
    deleteWorkout,
    fetchWorkoutForm,
    saveWorkout,
    type Workout,
    type WorkoutExercise,
    type WorkoutFormChoices,
} from '../../api';
import { todayInKL } from '../../utils/dateRange';
import { parseNumber, parseWeights, workDone } from '../../utils/workoutText';
import { shortDate } from '../bills/billsFormat';
import ConfirmDialog from '../ConfirmDialog';
import { CloseIcon } from '../icons';
import '../../workouts.css';

interface Row {
    key: string;
    id?: number;
    exercise: string;
    kg: string;
    sets: string;
    reps: string;
    minutes: string;
    calories: string;
    notes: string;
    /** Minutes, calories and note are shown. */
    more: boolean;
}

const emptyRow = (): Row => ({
    key: crypto.randomUUID(), exercise: '', kg: '', sets: '', reps: '', minutes: '', calories: '', notes: '', more: false,
});

const asText = (value: number | null) => (value === null ? '' : String(value));

/** The row for a saved exercise. A copy is a new exercise: it leaves out what belonged to that day. */
function rowOf(exercise: WorkoutExercise, copy: boolean): Row {
    return {
        key: crypto.randomUUID(),
        id: copy ? undefined : exercise.id,
        exercise: exercise.exercise,
        kg: exercise.weightsKg ?? asText(exercise.weightKg),
        sets: asText(exercise.sets),
        reps: asText(exercise.reps),
        minutes: asText(exercise.durationMin),
        calories: copy ? '' : asText(exercise.caloriesBurned),
        notes: copy ? '' : (exercise.notes ?? ''),
        more: exercise.durationMin !== null,
    };
}

const isBlank = (row: Row) => ![row.exercise, row.kg, row.sets, row.reps, row.minutes, row.calories, row.notes].some((value) => value.trim());

/** A number, null when empty, or a message that starts with the exercise's name. */
function numberIn(text: string, problem: string, whole: boolean): number | null {
    const value = parseNumber(text);
    if (value === null) return null;
    if (!Number.isFinite(value) || value < 0 || (whole && !Number.isInteger(value))) throw new Error(problem);
    return value || null;
}

function toSave(row: Row) {
    const exercise = row.exercise.trim();
    if (!exercise) throw new Error('One exercise has no name. Give it a name, or remove it.');
    const weights = parseWeights(row.kg);
    if (!weights) throw new Error(`${exercise}: type the kg like 20, or 10/20/30 for one weight per set.`);
    const sets = numberIn(row.sets, `${exercise}: sets must be a whole number, like 3.`, true);
    if (weights.length > 1 && sets && sets !== weights.length) {
        throw new Error(`${exercise}: you typed ${weights.length} weights but ${sets} sets. Type one weight for each set, or change the sets.`);
    }
    return {
        id: row.id,
        exercise,
        weights,
        sets,
        reps: numberIn(row.reps, `${exercise}: reps must be a whole number, like 12.`, true),
        durationMin: numberIn(row.minutes, `${exercise}: minutes must be a number, like 25.`, false),
        caloriesBurned: numberIn(row.calories, `${exercise}: calories must be a number, like 250.`, false),
        notes: row.notes.trim() || null,
    };
}

export interface SavedWorkout {
    date: string;
    /** Its key in the list. */
    key: string;
}

interface Props {
    /** The day of a new workout. */
    date: string;
    /** The workout to change. */
    edit?: Workout;
    /** A workout to do again: a new one that starts from its exercises. */
    again?: Workout;
    onClose: () => void;
    /** With what was saved, or null once deleted. */
    onSaved: (workout: SavedWorkout | null) => void;
}

/** Logs a whole workout, or changes one. */
export default function WorkoutForm({ date: firstDate, edit, again, onClose, onSaved }: Props) {
    const from = edit ?? again;
    const listId = useId();
    const [date, setDate] = useState(edit?.date ?? firstDate);
    const [label, setLabel] = useState(from?.label ?? '');
    const [rows, setRows] = useState<Row[]>(() => from?.exercises.map((exercise) => rowOf(exercise, !edit)) ?? [emptyRow()]);
    /** Typed in since the rows were last filled in. */
    const [touched, setTouched] = useState(false);
    const [filledFrom, setFilledFrom] = useState(again?.date ?? null);
    const [choices, setChoices] = useState<WorkoutFormChoices | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [asking, setAsking] = useState<'delete' | 'leave' | null>(null);
    // One id for every try, so a second try after a lost answer does not save the workout twice.
    const [sessionId] = useState(() => crypto.randomUUID());
    const savingRef = useRef(false);
    const errorRef = useRef<HTMLParagraphElement>(null);
    const newRowRef = useRef<string | null>(null);
    const addRowRef = useRef<HTMLButtonElement>(null);
    // Kept apart from `touched`: another date changes nothing about where the rows came from.
    const unsaved = touched || date !== (edit?.date ?? firstDate);

    useEffect(() => {
        let cancelled = false;
        // Only adds suggestions, so the form still works without them.
        fetchWorkoutForm().then((res) => !cancelled && setChoices(res), () => {});
        return () => {
            cancelled = true;
        };
    }, []);

    // The button that was pressed went grey while saving, which drops the keyboard's place in the form.
    useEffect(() => {
        if (error && !saving) errorRef.current?.focus();
    }, [error, saving]);

    const change = (key: string, patch: Partial<Row>) => {
        setTouched(true);
        setRows((all) => all.map((row) => (row.key === key ? { ...row, ...patch } : row)));
    };

    const changeKg = (key: string, kg: string) => {
        const weights = parseWeights(kg);
        change(key, { kg, ...(weights && weights.length > 1 && { sets: String(weights.length) }) });
    };

    const typeOf = (name: string) => choices?.types.find((type) => type.name.toLowerCase() === name.trim().toLowerCase());
    const type = edit ? undefined : typeOf(label);

    const fillFrom = (chosen: WorkoutFormChoices['types'][number]) => {
        setRows(chosen.exercises.map((exercise) => rowOf(exercise, true)));
        setFilledFrom(chosen.date);
        setTouched(false);
    };

    const pickType = (chosen: WorkoutFormChoices['types'][number]) => {
        setLabel(chosen.name);
        // What was typed stays; the button under the names fills in over it.
        if (!touched) fillFrom(chosen);
    };

    const addRow = () => {
        const row = emptyRow();
        newRowRef.current = row.key;
        setTouched(true);
        setRows((all) => [...all, row]);
    };

    const removeRow = (key: string) => {
        setTouched(true);
        setRows((all) => (all.length === 1 ? [emptyRow()] : all.filter((row) => row.key !== key)));
        // The pressed button is gone; the keyboard goes on from the next one down.
        addRowRef.current?.focus({ preventScroll: true });
    };

    const lastTime = (row: Row) => {
        const name = row.exercise.trim().toLowerCase();
        const last = name ? choices?.exercises.find((entry) => entry.spellings.includes(name))?.last : undefined;
        if (!last || (date && last.date > date) || edit?.exercises.some((exercise) => exercise.id === last.id)) return null;
        const work = workDone(last);
        return work ? `Last time ${work}, ${shortDate(last.date)}` : null;
    };

    async function run(work: () => Promise<SavedWorkout | null>) {
        if (savingRef.current) return;
        savingRef.current = true;
        setSaving(true);
        setError(null);
        try {
            onSaved(await work());
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not save. Please try again.');
            savingRef.current = false;
            setSaving(false);
        }
    }

    const save = () => run(async () => {
        const exercises = rows.filter((row) => !isBlank(row)).map(toSave);
        if (exercises.length === 0) throw new Error('Add at least one exercise.');
        if (!date) throw new Error('Choose a date.');
        const { key } = await saveWorkout({ date, label: label.trim() || null, sessionId, ids: edit?.exercises.map((e) => e.id) ?? [], version: edit?.version ?? null, exercises });
        return { date, key };
    });

    const remove = () => {
        setAsking(null);
        void run(async () => {
            await deleteWorkout(edit!.exercises.map((exercise) => exercise.id));
            return null;
        });
    };

    return (
        <>
            <div className="record-modal-backdrop">
                <form
                    className="record-modal wk-form"
                    noValidate
                    onKeyDown={(e) => {
                        // Enter in a field, or Go on a phone keyboard, must not save a half-typed workout.
                        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault();
                    }}
                    onSubmit={(e) => {
                        e.preventDefault();
                        void save();
                    }}
                >
                    <h4>{edit ? 'Edit workout' : 'Log a workout'}</h4>
                    <div className="wk-form-scroll">
                        <fieldset className="wk-form-body" disabled={saving}>
                            {!edit && choices && choices.types.length > 0 && (
                                <div className="wk-chips" role="group" aria-label="Your workouts">
                                    {choices.types.map((entry) => (
                                        <button
                                            key={entry.name}
                                            type="button"
                                            className="wk-chip"
                                            aria-pressed={entry === type}
                                            onClick={() => pickType(entry)}
                                        >
                                            {entry.name}
                                        </button>
                                    ))}
                                </div>
                            )}
                            <div className="wk-form-top">
                                <label className="form-field">
                                    <span>Name</span>
                                    <input
                                        type="text"
                                        value={label}
                                        maxLength={80}
                                        placeholder="Leg day (you can leave it empty)"
                                        onChange={(e) => {
                                            setLabel(e.target.value);
                                            setTouched(true);
                                        }}
                                    />
                                </label>
                                <label className="form-field">
                                    <span>Date</span>
                                    <input
                                        type="date"
                                        value={date}
                                        max={todayInKL()}
                                        onChange={(e) => {
                                            setDate(e.target.value);
                                        }}
                                    />
                                </label>
                            </div>
                            {filledFrom && !touched && (
                                <p className="wk-soft" role="status">
                                    Filled in from {shortDate(filledFrom)}. Change what is different today.
                                </p>
                            )}
                            {type && touched && (
                                <button type="button" className="wk-text-button" onClick={() => fillFrom(type)}>
                                    Replace the list with your last {type.name}, {shortDate(type.date)}
                                </button>
                            )}

                            <datalist id={listId}>
                                {choices?.exercises.map((entry) => <option key={entry.name} value={entry.name} />)}
                            </datalist>
                            <ul className="wk-rows">
                                {rows.map((row, i) => {
                                    const name = row.exercise.trim() || `exercise ${i + 1}`;
                                    const hint = lastTime(row);
                                    const field = (key: 'kg' | 'sets' | 'reps' | 'minutes' | 'calories', text: string, placeholder?: string) => (
                                        <label className="wk-field">
                                            <span>{text}</span>
                                            <input
                                                type="text"
                                                // Weights need "/", which number keypads leave out.
                                                inputMode={key === 'kg' ? 'text' : 'decimal'}
                                                autoComplete="off"
                                                value={row[key]}
                                                placeholder={placeholder}
                                                aria-label={`${text}, ${name}`}
                                                onChange={(e) => (key === 'kg' ? changeKg(row.key, e.target.value) : change(row.key, { [key]: e.target.value }))}
                                            />
                                        </label>
                                    );
                                    return (
                                        <li key={row.key} className="wk-row">
                                            <label className="wk-field wk-row-name">
                                                <span>Exercise</span>
                                                <input
                                                    type="text"
                                                    list={listId}
                                                    autoComplete="off"
                                                    maxLength={120}
                                                    value={row.exercise}
                                                    autoFocus={row.key === newRowRef.current}
                                                    aria-label={`Exercise ${i + 1}`}
                                                    onChange={(e) => change(row.key, { exercise: e.target.value })}
                                                />
                                            </label>
                                            {field('kg', 'kg')}
                                            {field('sets', 'Sets')}
                                            {field('reps', 'Reps')}
                                            <button type="button" className="wk-icon-button" aria-label={`Remove ${name}`} onClick={() => removeRow(row.key)}>
                                                <CloseIcon size={18} />
                                            </button>
                                            <div className="wk-row-under">
                                                <span className="wk-soft">{hint}</span>
                                                <button
                                                    type="button"
                                                    className="wk-text-button"
                                                    aria-expanded={row.more}
                                                    aria-label={`${row.more ? 'Less' : 'Time or note'}, ${name}`}
                                                    onClick={() => setRows((all) => all.map((r) => (r.key === row.key ? { ...r, more: !r.more } : r)))}
                                                >
                                                    {row.more ? 'Less' : 'Time or note'}
                                                </button>
                                            </div>
                                            {row.more && (
                                                <div className="wk-row-more">
                                                    {field('minutes', 'Minutes')}
                                                    {field('calories', 'Calories', 'We estimate it')}
                                                    <label className="wk-field">
                                                        <span>Note</span>
                                                        <input
                                                            type="text"
                                                            maxLength={1000}
                                                            value={row.notes}
                                                            aria-label={`Note, ${name}`}
                                                            onChange={(e) => change(row.key, { notes: e.target.value })}
                                                        />
                                                    </label>
                                                </div>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                            <button ref={addRowRef} type="button" className="btn-secondary" onClick={addRow}>
                                + Add exercise
                            </button>
                            <p className="wk-soft">
                                Only the name is needed. A different weight for each set? Type 10/20/30. Help from the machine? Type it with a minus, like -40.
                            </p>
                        </fieldset>
                    </div>
                    {error && (
                        <p ref={errorRef} className="error" role="alert" tabIndex={-1}>
                            {error}
                        </p>
                    )}
                    <div className="record-modal-actions">
                        {edit && (
                            <button type="button" className="btn-secondary wk-delete" disabled={saving} onClick={() => setAsking('delete')}>
                                Delete
                            </button>
                        )}
                        <button type="button" className="btn-secondary" disabled={saving} onClick={() => (unsaved ? setAsking('leave') : onClose())}>
                            Cancel
                        </button>
                        <button type="submit" className="btn-primary" disabled={saving}>
                            {saving ? 'Saving…' : 'Save'}
                        </button>
                    </div>
                </form>
            </div>
            <ConfirmDialog
                open={asking === 'delete'}
                title="Delete this workout?"
                message={`${edit?.title} on ${edit ? shortDate(edit.date) : ''} and all its exercises will be deleted. This can't be undone.`}
                onConfirm={remove}
                onCancel={() => setAsking(null)}
            />
            <ConfirmDialog
                open={asking === 'leave'}
                title="Leave without saving?"
                message="What you typed here will be lost."
                confirmLabel="Leave"
                cancelLabel="Keep typing"
                onConfirm={onClose}
                onCancel={() => setAsking(null)}
            />
        </>
    );
}
