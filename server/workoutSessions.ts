import { createHash } from 'node:crypto';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { requireDb } from '../agent/db/client';
import { currentUserId, ownedBy } from '../agent/db/owner';
import { bodyWeightLogs, workouts } from '../agent/db/schema';
import { resolveWorkoutBurn, type BurnEstimate } from '../agent/services/burnCalculator';
import { getWorkoutHistory, type WorkoutExerciseRecord } from '../agent/services/gymService';
import { getOrCreateUserSettings } from '../agent/services/nutritionService';

/** A problem to tell the user about, in their words. */
export class WorkoutError extends Error {}

/** What a lift is measured in. "help" is a machine's assistance in kg, where less is better. */
export type LiftUnit = 'kg' | 'help' | 'min' | 'reps';

export interface LiftPoint {
    date: string;
    value: number;
    /** Better than every day before it. Never true for the first day. */
    record: boolean;
}

export interface Lift {
    key: string;
    name: string;
    unit: LiftUnit;
    /** Whether a figure can beat another. Not for a run or a climb: more minutes over a distance is not better. */
    judged: boolean;
    /** Days it was done, with or without a figure. */
    days: number;
    /** The first of those days. */
    since: string;
    best: LiftPoint;
    last: LiftPoint;
    /** One point a day, oldest first. */
    points: LiftPoint[];
}

export interface WorkoutExercise extends Omit<WorkoutExerciseRecord, 'weightsKgText' | 'date' | 'sessionId' | 'sessionLabel'> {
    weightsKg: string | null;
    lift: string;
    unit: LiftUnit | null;
    value: number | null;
    /** The same lift's figure the day before this one. */
    previous: number | null;
    record: boolean;
}

export interface Workout {
    key: string;
    date: string;
    /** The name the user gave it, if any. */
    label: string | null;
    title: string;
    /** Changes whenever anything in the workout does. */
    version: string;
    exercises: WorkoutExercise[];
}

export interface LiftRecord {
    lift: string;
    name: string;
    unit: LiftUnit;
    value: number;
    was: number;
    date: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** "Lateral raises" and "lateral-raise" are one name. */
function nameKey(name: string): string {
    return name
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .map((word) => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word))
        .join('');
}

type Weighed = Pick<WorkoutExerciseRecord, 'exercise' | 'weightKg' | 'weightsKgText'>;

const weightsOf = (row: Weighed) => row.weightsKgText?.split('/').map(Number) ?? (row.weightKg === null ? [] : [row.weightKg]);

/** Said in the name, or typed with a minus. "-40/-20/0" is a last set without help. */
function isAssisted(row: Weighed): boolean {
    const weights = weightsOf(row);
    return /\bassist(ed|ance)?\b/i.test(row.exercise) || (weights.some((kg) => kg < 0) && weights.every((kg) => kg <= 0));
}

/** The same lift under its different spellings. Assisted lifts are their own: 40 kg of help is not a 40 kg lift. */
export function liftKey(row: Weighed): string {
    if (!isAssisted(row)) return nameKey(row.exercise);
    return `${nameKey(row.exercise.replace(/\bassist(ed|ance)?\b/gi, ' '))}+help`;
}

function weightOf(row: WorkoutExerciseRecord): number | null {
    const weights = weightsOf(row).filter((n) => Number.isFinite(n) && n !== 0);
    if (weights.length === 0) return null;
    return isAssisted(row) ? Math.min(...weights.map(Math.abs)) : Math.max(...weights);
}

function valueIn(row: WorkoutExerciseRecord, unit: LiftUnit): number | null {
    if (unit === 'min') return row.durationMin || null;
    if (unit === 'reps') return row.reps || null;
    return weightOf(row);
}

const isBetter = (unit: LiftUnit, a: number, b: number) => (unit === 'help' ? a < b : a > b);

function unitOf(rows: WorkoutExerciseRecord[]): LiftUnit | null {
    const timed = rows.filter((row) => row.durationMin).length;
    const weighted = rows.filter((row) => weightOf(row) !== null).length;
    // One treadmill day with a weight vest must not hide all the timed ones.
    if (weighted > 0 && weighted >= timed) return isAssisted(rows[0]) ? 'help' : 'kg';
    if (timed > 0) return 'min';
    return rows.some((row) => row.reps) ? 'reps' : null;
}

/** Every lift that has a figure, the ones done most often first. */
export function buildLifts(history: WorkoutExerciseRecord[]): Lift[] {
    const groups = new Map<string, WorkoutExerciseRecord[]>();
    for (const row of [...history].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)) {
        const key = liftKey(row);
        groups.set(key, [...(groups.get(key) ?? []), row]);
    }

    const lifts: Lift[] = [];
    for (const [key, rows] of groups) {
        const unit = unitOf(rows);
        if (!unit) continue;
        const byDate = new Map<string, number>();
        for (const row of rows) {
            const value = valueIn(row, unit);
            const sameDay = byDate.get(row.date);
            if (value !== null && (sameDay === undefined || isBetter(unit, value, sameDay))) byDate.set(row.date, value);
        }
        const judged = unit !== 'min' || !rows.some((row) => /\d\s*(km|kilomet|mi\b|miles?\b)/i.test(row.notes ?? ''));
        let best: LiftPoint | null = null;
        const points = [...byDate].map(([date, value]) => {
            const better = best !== null && isBetter(unit, value, best.value);
            const point = { date, value, record: judged && better };
            if (!best || better) best = point;
            return point;
        });
        const latest = rows[rows.length - 1].exercise;
        lifts.push({
            key,
            name: unit === 'help' && !/assist/i.test(latest) ? `${latest} (assisted)` : latest,
            unit,
            judged,
            since: rows[0].date,
            days: new Set(rows.map((row) => row.date)).size,
            best: best!,
            last: points[points.length - 1],
            points,
        });
    }
    return lifts.sort((a, b) => b.days - a.days || b.last.date.localeCompare(a.last.date));
}

/** The date is in the key: a session whose rows were once moved apart shows on each of its days. */
const workoutKey = (row: Pick<WorkoutExerciseRecord, 'date' | 'sessionId'>) => `${row.date}|${row.sessionId ?? ''}`;

export function countWorkoutsByDate(history: WorkoutExerciseRecord[]): Map<string, number> {
    const counts = new Map<string, number>();
    for (const key of new Set(history.map(workoutKey))) {
        const date = key.slice(0, 10);
        counts.set(date, (counts.get(date) ?? 0) + 1);
    }
    return counts;
}

type VersionedRow = Pick<WorkoutExerciseRecord, 'id' | 'date' | 'exercise' | 'sets' | 'reps' | 'durationMin' | 'notes' | 'caloriesBurned' | 'sessionLabel' | 'weightKg'> & {
    weightsKg: string | null;
};

function versionOf(rows: VersionedRow[]): string {
    const values = [...rows]
        .sort((a, b) => a.id - b.id)
        .map((r) => [r.id, r.date, r.exercise, r.sets, r.reps, r.weightKg, r.weightsKg, r.durationMin, r.notes, r.caloriesBurned, r.sessionLabel]);
    return createHash('sha1').update(JSON.stringify(values)).digest('hex');
}

/** Newest first. Exercises logged one by one on a day, outside any session, are that day's workout. */
export function buildWorkouts(history: WorkoutExerciseRecord[], lifts: Lift[]): Workout[] {
    const byKey = new Map(lifts.map((lift) => [lift.key, lift]));
    const groups = new Map<string, WorkoutExerciseRecord[]>();
    for (const row of [...history].sort((a, b) => a.id - b.id)) {
        const key = workoutKey(row);
        groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    return [...groups]
        .map(([key, rows]): Workout => {
            const label = rows.find((row) => row.sessionLabel)?.sessionLabel ?? null;
            return {
                key,
                date: rows[0].date,
                label,
                title: label ?? (rows.length === 1 ? rows[0].exercise : 'Workout'),
                version: versionOf(rows.map((row) => ({ ...row, weightsKg: row.weightsKgText }))),
                exercises: rows.map((row) => {
                    const { weightsKgText, date, sessionId: _s, sessionLabel: _l, ...fields } = row;
                    const lift = byKey.get(liftKey(row));
                    const value = lift ? valueIn(row, lift.unit) : null;
                    const at = lift ? lift.points.findIndex((point) => point.date === date) : -1;
                    return {
                        ...fields,
                        weightsKg: weightsKgText,
                        lift: liftKey(row),
                        unit: lift?.unit ?? null,
                        value,
                        previous: value !== null && at > 0 ? lift!.points[at - 1].value : null,
                        record: value !== null && at > 0 && lift!.points[at].record && lift!.points[at].value === value,
                    };
                }),
            };
        })
        .sort((a, b) => b.date.localeCompare(a.date) || b.exercises[0].id - a.exercises[0].id);
}

/** Lifts that beat their old best in the month, latest first. */
export function monthRecords(lifts: Lift[], month: string): LiftRecord[] {
    return lifts
        .flatMap((lift): LiftRecord[] => {
            const first = lift.points.findIndex((point) => point.record && point.date.startsWith(`${month}-`));
            if (first < 0) return [];
            const before = lift.points.slice(0, first);
            const was = before.reduce((best, point) => (isBetter(lift.unit, point.value, best) ? point.value : best), before[0].value);
            const record = lift.points.filter((point) => point.record && point.date.startsWith(`${month}-`)).pop()!;
            return [{ lift: lift.key, name: lift.name, unit: lift.unit, value: record.value, was, date: record.date }];
        })
        .sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
}

/** The month before, up to the same day of the month while this month is still running. */
function countBefore(all: Workout[], month: string, today: string): number {
    const [year, monthNumber] = month.split('-').map(Number);
    const before = new Date(Date.UTC(year, monthNumber - 2, 1)).toISOString().slice(0, 7);
    const until = month === today.slice(0, 7) ? today.slice(8) : '31';
    return all.filter((workout) => workout.date.startsWith(`${before}-`) && workout.date.slice(8) <= until).length;
}

export async function getWorkoutOverview(month: string, today: string) {
    const history = await getWorkoutHistory();
    const lifts = buildLifts(history);
    const all = buildWorkouts(history, lifts);
    return {
        month,
        today,
        workouts: all.filter((workout) => workout.date.startsWith(`${month}-`)),
        countBefore: countBefore(all, month, today),
        last: all[0] ? { date: all[0].date, title: all[0].title } : null,
        records: monthRecords(lifts, month),
        lifts,
    };
}

const MAX_TYPES = 8;

/** What the form offers: your kinds of workout, each with its latest exercises, and every exercise you have done. */
export function buildFormChoices(history: WorkoutExerciseRecord[]) {
    const all = buildWorkouts(history, buildLifts(history));
    const types = new Map<string, { name: string; date: string; exercises: WorkoutExercise[] }>();
    const exercises = new Map<string, { name: string; spellings: Set<string>; last: WorkoutExercise & { date: string } }>();
    for (const workout of all) {
        if (workout.label && !types.has(nameKey(workout.label))) {
            types.set(nameKey(workout.label), { name: workout.label, date: workout.date, exercises: workout.exercises });
        }
        for (const exercise of workout.exercises) {
            const known = exercises.get(exercise.lift);
            if (known) known.spellings.add(exercise.exercise.toLowerCase());
            else {
                exercises.set(exercise.lift, {
                    name: exercise.exercise,
                    spellings: new Set([exercise.exercise.toLowerCase()]),
                    last: { ...exercise, date: workout.date },
                });
            }
        }
    }
    return {
        types: [...types.values()].slice(0, MAX_TYPES),
        exercises: [...exercises.values()].map((entry) => ({ ...entry, spellings: [...entry.spellings] })),
    };
}

export async function getWorkoutForm() {
    return buildFormChoices(await getWorkoutHistory());
}

export interface ExerciseInput {
    /** The row being changed; absent for a new one. */
    id?: number;
    exercise: string;
    sets: number | null;
    reps: number | null;
    /** One weight, or one per set. */
    weights: number[];
    durationMin: number | null;
    caloriesBurned: number | null;
    notes: string | null;
}

export interface WorkoutInput {
    date: string;
    label: string | null;
    /** Used for a new workout. The same id sent again replaces what the first try saved. */
    sessionId: string;
    /** The rows of the workout being changed, all of them; empty for a new one. */
    ids: number[];
    /** The version the changes were made on; null for a new workout. */
    version: string | null;
    exercises: ExerciseInput[];
}

/** Without sets and reps, a lift counts as this much work. The bot's 45 minutes for each exercise is far too long. */
const USUAL_SETS = 3;
const USUAL_REPS = 10;

export function burnFor(input: ExerciseInput, bodyWeightKg: number | null): BurnEstimate | null {
    return resolveWorkoutBurn(
        {
            exercise: input.exercise,
            durationMin: input.durationMin,
            sets: (input.weights.length > 1 ? input.weights.length : input.sets) || USUAL_SETS,
            reps: input.reps || USUAL_REPS,
            topWeightKg: input.weights.at(-1),
            caloriesBurned: input.caloriesBurned,
        },
        bodyWeightKg
    );
}

type Tx = Parameters<Parameters<ReturnType<typeof requireDb>['transaction']>[0]>[0];

const CHANGED = 'This workout has changed since you opened it, maybe by your last save. Close it and open it again.';

/** The rows to change, held until the end of the change. Fails when they are no longer the whole workout. */
async function lockWorkout(tx: Tx, ids: number[]) {
    const rows = await tx.select().from(workouts).where(and(ownedBy(workouts), inArray(workouts.id, ids))).for('update');
    const first = rows[0];
    if (!first || rows.length !== ids.length) throw new WorkoutError(CHANGED);
    if (rows.some((row) => row.sessionId !== first.sessionId || row.date !== first.date)) throw new WorkoutError(CHANGED);
    const whole = await tx
        .select({ id: workouts.id })
        .from(workouts)
        .where(
            and(
                ownedBy(workouts),
                eq(workouts.date, first.date),
                first.sessionId === null ? isNull(workouts.sessionId) : eq(workouts.sessionId, first.sessionId)
            )
        );
    if (whole.length !== ids.length) throw new WorkoutError(CHANGED);
    return rows;
}

const numberOf = (value: string | null) => (value === null ? null : Number(value));

function inputOf(row: typeof workouts.$inferSelect): ExerciseInput {
    const weights = row.weightsKg?.split('/').map(Number) ?? (row.weightKg === null ? [] : [Number(row.weightKg)]);
    return { ...row, weights, durationMin: numberOf(row.durationMin), caloriesBurned: null };
}

/**
 * The burn to save for a changed exercise, or null to leave the saved one alone. Typed calories stay as typed.
 * An estimate is made again when what it was made from changes. It is known by its figure, so `weights` holds
 * every body weight it may have been made with, the one to use now first.
 */
export function changedBurn(before: typeof workouts.$inferSelect, input: ExerciseInput, weights: (number | null)[]) {
    const [bodyWeightKg] = weights;
    const saved = numberOf(before.caloriesBurned);
    if (saved !== input.caloriesBurned) return burnFor(input, bodyWeightKg);

    const old = inputOf(before);
    const figures = (e: ExerciseInput) => JSON.stringify([e.exercise, e.weights, e.durationMin, e.reps, e.weights.length > 1 ? null : e.sets]);
    if (figures(old) === figures(input)) return null;
    // The bot's own estimates are made without the usual sets and reps.
    const estimates = weights.flatMap((kg) => [burnFor(old, kg), resolveWorkoutBurn({ ...old, topWeightKg: old.weights.at(-1) }, kg)]);
    const wasEstimate = saved === null || estimates.some((burn) => burn?.caloriesBurned === saved);
    return wasEstimate ? burnFor({ ...input, caloriesBurned: null }, bodyWeightKg) : null;
}

/** Body weights known since the day before `date`: the last one until then, and all later ones. */
async function bodyWeightsSince(date: string): Promise<number[]> {
    const logs = await requireDb()
        .select({ date: bodyWeightLogs.date, kg: bodyWeightLogs.weightKg })
        .from(bodyWeightLogs)
        .where(ownedBy(bodyWeightLogs))
        .orderBy(bodyWeightLogs.date);
    const before = logs.filter((log) => log.date < date).length;
    return logs.slice(Math.max(before - 1, 0)).map((log) => Number(log.kg));
}

/** Changes already saved and the workout they made, so a second try after a lost answer is not taken for a stale one. */
const savedChanges = new Map<string, string>();
const MAX_SAVED_CHANGES = 200;

const text = (n: number | null | undefined) => (n == null ? null : String(round2(n)));

/** Saves a whole workout in one go: all of it, or nothing. Gives the key it is listed under. */
export async function saveWorkout(input: WorkoutInput): Promise<string> {
    const change = JSON.stringify([currentUserId(), input]);
    const savedBefore = input.ids.length > 0 && savedChanges.get(change);
    if (savedBefore) return savedBefore;

    const { bodyWeightKg } = await getOrCreateUserSettings();
    const key = await requireDb().transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${input.sessionId}))`);
        const old = input.ids.length > 0 ? await lockWorkout(tx, input.ids) : [];
        if (old.length > 0) {
            const current = versionOf(
                old.map((row) => ({
                    ...row,
                    weightKg: numberOf(row.weightKg),
                    durationMin: numberOf(row.durationMin),
                    caloriesBurned: numberOf(row.caloriesBurned),
                }))
            );
            if (current !== input.version) throw new WorkoutError(CHANGED);
        }
        if (old.length === 0) {
            await tx.delete(workouts).where(and(ownedBy(workouts), eq(workouts.sessionId, input.sessionId)));
        }
        const weights = [bodyWeightKg, ...(old[0] ? await bodyWeightsSince(old[0].date) : [])];
        const oldById = new Map(old.map((row) => [row.id, row]));
        const session = { sessionId: old[0]?.sessionId ?? input.sessionId, sessionLabel: input.label, date: input.date };

        const kept = new Set<number>();
        for (const exercise of input.exercises) {
            const before = exercise.id === undefined ? undefined : oldById.get(exercise.id);
            if (exercise.id !== undefined && (!before || kept.has(exercise.id))) throw new WorkoutError(CHANGED);

            const burn = before ? changedBurn(before, exercise, weights) : burnFor(exercise, bodyWeightKg);
            // Calories taken out, and no body weight to estimate from: none.
            const cleared = !burn && exercise.caloriesBurned === null;
            const row = {
                ...session,
                exercise: exercise.exercise,
                sets: exercise.weights.length > 1 ? exercise.weights.length : exercise.sets,
                reps: exercise.reps,
                weightKg: text(exercise.weights.at(-1)),
                weightsKg: exercise.weights.length > 1 ? exercise.weights.map(round2).join('/') : null,
                durationMin: text(exercise.durationMin),
                notes: exercise.notes,
                ...((burn || cleared) && { caloriesBurned: text(burn?.caloriesBurned), fatBurnedG: text(burn?.fatBurnG) }),
            };
            if (before) {
                kept.add(before.id);
                await tx.update(workouts).set(row).where(and(ownedBy(workouts), eq(workouts.id, before.id)));
            } else {
                await tx.insert(workouts).values({ ...row, userId: currentUserId() });
            }
        }
        const gone = input.ids.filter((id) => !kept.has(id));
        if (gone.length > 0) await tx.delete(workouts).where(and(ownedBy(workouts), inArray(workouts.id, gone)));
        return workoutKey(session);
    });
    if (savedChanges.size >= MAX_SAVED_CHANGES) savedChanges.clear();
    savedChanges.set(change, key);
    return key;
}

export async function removeWorkout(ids: number[]): Promise<void> {
    await requireDb().transaction(async (tx) => {
        await lockWorkout(tx, ids);
        await tx.delete(workouts).where(and(ownedBy(workouts), inArray(workouts.id, ids)));
    });
}
