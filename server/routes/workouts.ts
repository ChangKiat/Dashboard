import { randomUUID } from 'crypto';
import { Router, type Request, type Response } from 'express';
import {
    countWorkoutSessions,
    deleteWorkout,
    deleteWorkoutsBySessionId,
    getWorkoutHistory,
    logWorkout,
    normalizeWeightsKg,
    updateWorkout,
} from '../../agent/services/gymService';
import { enumerateDates, parseDateRange, parseMonth, todayInKL } from '../dateUtils';
import {
    computePersonalRecords,
    countExercises,
    formatWorkoutEntries,
    groupWorkoutsByDate,
} from '../aggregators';
import {
    isNonEmptyString,
    isNonNegativeInteger,
    isValidDate,
    parseIdParam,
} from '../validation';
import {
    countWorkoutsByDate,
    getWorkoutForm,
    getWorkoutOverview,
    removeWorkout,
    saveWorkout,
    WorkoutError,
    type ExerciseInput,
} from '../workoutSessions';

const router = Router();

/** Parse "10/20/30" progressive weights or clear. */
function parseWeightsKgField(value: unknown): {
    weightsKgText: string | null;
    topWeightKg: number | undefined;
    sets: number | undefined;
} | 'invalid' {
    if (value === null || value === '') {
        return { weightsKgText: null, topWeightKg: undefined, sets: undefined };
    }
    if (typeof value !== 'string') return 'invalid';
    const trimmed = value.trim();
    if (!trimmed) {
        return { weightsKgText: null, topWeightKg: undefined, sets: undefined };
    }
    const parts = trimmed.split('/').map((part) => parseFloat(part.trim()));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return 'invalid';
    const positive = parts.filter((n) => n > 0);
    return normalizeWeightsKg(positive.length > 0 ? positive : undefined, undefined, undefined);
}

const MAX_EXERCISES = 60;
const MAX_SETS = 50;

/** Answers with what `run` gives, or with the reason it could not. */
function handle(run: (req: Request) => Promise<unknown>) {
    return async (req: Request, res: Response) => {
        try {
            res.json(await run(req));
        } catch (err) {
            if (err instanceof WorkoutError) return res.status(400).json({ error: err.message });
            console.error(`${req.method} /api/workouts${req.path}`, err);
            res.status(500).json({ error: 'Something went wrong. Please try again.' });
        }
    };
}

/** A number up to `max`, or null when left empty. */
function optionalNumber(value: unknown, what: string, max: number, whole = false): number | null {
    if (value == null) return null;
    const ok = typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= max && (!whole || Number.isInteger(value));
    if (!ok) throw new WorkoutError(`${what} must be a ${whole ? 'whole ' : ''}number from ${whole ? 1 : 'just above 0'} to ${max}`);
    return value;
}

function parseExercise(value: unknown): ExerciseInput {
    const row = (value ?? {}) as Record<string, unknown>;
    if (!isNonEmptyString(row.exercise)) throw new WorkoutError('Every exercise needs a name');
    const name = row.exercise.trim().slice(0, 120);
    const weights = row.weights ?? [];
    if (!Array.isArray(weights) || weights.length > MAX_SETS || !weights.every((kg) => typeof kg === 'number' && Math.abs(kg) <= 1000 && (kg !== 0 || weights.length > 1))) {
        throw new WorkoutError(`${name}: check the kg`);
    }
    if (row.id !== undefined && !(Number.isInteger(row.id) && (row.id as number) > 0)) throw new WorkoutError('Invalid exercise');
    return {
        id: row.id as number | undefined,
        exercise: name,
        sets: optionalNumber(row.sets, `${name}: sets`, 100, true),
        reps: optionalNumber(row.reps, `${name}: reps`, 10_000, true),
        weights,
        durationMin: optionalNumber(row.durationMin, `${name}: minutes`, 1440),
        caloriesBurned: optionalNumber(row.caloriesBurned, `${name}: calories`, 20_000),
        notes: isNonEmptyString(row.notes) ? row.notes.trim().slice(0, 1000) : null,
    };
}

function parseIds(value: unknown): number[] {
    if (!Array.isArray(value) || !value.every((id) => Number.isInteger(id) && id > 0)) throw new WorkoutError('Invalid workout');
    return [...new Set(value as number[])];
}

/** A month of workouts, the month's new bests, and every lift's history. */
router.get('/overview', handle((req) =>
    getWorkoutOverview(parseMonth(req.query.month as string | undefined).month, todayInKL())
));

router.get('/form', handle(() => getWorkoutForm()));

router.put('/session', handle(async (req) => {
    const body = req.body ?? {};
    if (!isValidDate(body.date)) throw new WorkoutError('Choose a date');
    if (body.date > todayInKL()) throw new WorkoutError('That date has not come yet');
    if (typeof body.sessionId !== 'string' || !/^[\w-]{8,64}$/.test(body.sessionId)) throw new WorkoutError('Invalid workout');
    if (!Array.isArray(body.exercises) || body.exercises.length === 0) throw new WorkoutError('Add at least one exercise');
    if (body.exercises.length > MAX_EXERCISES) throw new WorkoutError(`One workout can hold ${MAX_EXERCISES} exercises`);
    const key = await saveWorkout({
        date: body.date,
        label: isNonEmptyString(body.label) ? body.label.trim().slice(0, 80) : null,
        sessionId: body.sessionId,
        ids: parseIds(body.ids ?? []),
        version: typeof body.version === 'string' ? body.version : null,
        exercises: body.exercises.map(parseExercise),
    });
    return { ok: true, key };
}));

router.delete('/session', handle(async (req) => {
    const ids = parseIds(req.body?.ids);
    if (ids.length === 0) throw new WorkoutError('Invalid workout');
    await removeWorkout(ids);
    return { ok: true };
}));

router.get('/daily', async (req, res) => {
    try {
        const { start, end } = parseDateRange(
            req.query.start as string | undefined,
            req.query.end as string | undefined
        );
        const history = await getWorkoutHistory(start, end);
        const grouped = groupWorkoutsByDate(history);
        const workoutsOn = countWorkoutsByDate(history);

        const loadByDate = new Map<string, number>();
        for (const row of history) {
            if (row.reps == null || row.reps <= 0) continue;

            const weights = row.weightsKgText?.split('/').map(Number);
            const setWeight = weights?.every((weight) => Number.isFinite(weight) && weight > 0)
                ? weights.reduce((sum, weight) => sum + weight, 0)
                : (row.sets ?? 0) * (row.weightKg ?? 0);
            if (setWeight > 0) {
                loadByDate.set(row.date, (loadByDate.get(row.date) ?? 0) + setWeight * row.reps);
            }
        }

        const series = enumerateDates(start, end).map((date) => ({
            date,
            sessionCount: workoutsOn.get(date) ?? 0,
            totalSets: grouped[date]?.totalSets ?? 0,
            trainingLoadKg: loadByDate.get(date) ?? null,
            exercises: grouped[date]?.exercises ?? [],
        }));

        const totalSets = history.reduce((sum, row) => sum + (row.sets ?? 0), 0);

        res.json({
            start,
            end,
            series,
            totalSessions: [...workoutsOn.values()].reduce((sum, count) => sum + count, 0),
            totalSets,
        });
    } catch (err) {
        console.error('GET /api/workouts/daily', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.get('/exercises', async (req, res) => {
    try {
        const { start, end } = parseDateRange(
            req.query.start as string | undefined,
            req.query.end as string | undefined
        );
        const history = await getWorkoutHistory(start, end);
        const { top, weightTrend } = countExercises(history);

        const uniqueExercises = new Set(history.map((w) => w.exercise)).size;
        const mostTrained = top[0]?.exercise ?? null;

        res.json({
            start,
            end,
            top,
            weightTrend,
            uniqueExercises,
            mostTrained,
            totalSessions: countWorkoutSessions(history),
        });
    } catch (err) {
        console.error('GET /api/workouts/exercises', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.get('/prs', async (_req, res) => {
    try {
        const history = await getWorkoutHistory();
        const { prs, heaviest } = computePersonalRecords(history);

        res.json({ prs, heaviest });
    } catch (err) {
        console.error('GET /api/workouts/prs', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.get('/history', async (req, res) => {
    try {
        const { start, end } = parseDateRange(
            req.query.start as string | undefined,
            req.query.end as string | undefined
        );
        const history = await getWorkoutHistory(start, end);

        res.json({ start, end, entries: formatWorkoutEntries(history) });
    } catch (err) {
        console.error('GET /api/workouts/history', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.post('/', async (req, res) => {
    try {
        const body = req.body ?? {};
        if (!isValidDate(body.date)) return res.status(400).json({ error: 'Invalid date' });
        if (!isNonEmptyString(body.exercise)) {
            return res.status(400).json({ error: 'Invalid exercise' });
        }
        if (body.sets != null && !isNonNegativeInteger(body.sets)) {
            return res.status(400).json({ error: 'Invalid sets' });
        }
        if (body.reps != null && !isNonNegativeInteger(body.reps)) {
            return res.status(400).json({ error: 'Invalid reps' });
        }
        if (body.weightKg != null && (typeof body.weightKg !== 'number' || body.weightKg < 0)) {
            return res.status(400).json({ error: 'Invalid weight' });
        }
        if (
            body.durationMin != null &&
            (typeof body.durationMin !== 'number' || body.durationMin < 0)
        ) {
            return res.status(400).json({ error: 'Invalid duration' });
        }
        if (
            body.caloriesBurned != null &&
            (typeof body.caloriesBurned !== 'number' || body.caloriesBurned < 0)
        ) {
            return res.status(400).json({ error: 'Invalid calories burned' });
        }
        if (body.fatBurnG != null && (typeof body.fatBurnG !== 'number' || body.fatBurnG < 0)) {
            return res.status(400).json({ error: 'Invalid fat burned' });
        }
        if (
            body.supersetGroup != null &&
            (!Number.isInteger(body.supersetGroup) || body.supersetGroup < 1)
        ) {
            return res.status(400).json({ error: 'Invalid superset group' });
        }

        const progressive = parseWeightsKgField(body.weightsKg);
        if (progressive === 'invalid') {
            return res.status(400).json({ error: 'Invalid progressive weights (use e.g. 10/20/30)' });
        }


        let sessionId: string | null | undefined;
        let sessionLabel: string | null | undefined;
        if (body.sessionId !== undefined) {
            sessionId =
                body.sessionId != null && isNonEmptyString(body.sessionId)
                    ? body.sessionId.trim()
                    : null;
        }
        if (body.sessionLabel !== undefined) {
            sessionLabel =
                body.sessionLabel != null && isNonEmptyString(body.sessionLabel)
                    ? body.sessionLabel.trim()
                    : null;
        }
        if (sessionLabel && !sessionId) {
            sessionId = randomUUID();
        }

        const sets =
            progressive.weightsKgText != null
                ? (progressive.sets ?? body.sets ?? undefined)
                : (body.sets ?? undefined);
        const weightKg =
            progressive.weightsKgText != null
                ? progressive.topWeightKg
                : (body.weightKg ?? undefined);

        await logWorkout(
            body.date,
            body.exercise.trim(),
            sets,
            body.reps ?? undefined,
            weightKg,
            body.durationMin ?? undefined,
            body.notes != null && body.notes !== '' ? String(body.notes) : undefined,
            body.caloriesBurned ?? undefined,
            body.fatBurnG ?? undefined,
            sessionId ?? null,
            sessionLabel ?? null,
            progressive.weightsKgText,
            body.supersetGroup ?? null
        );
        res.json({ ok: true });
    } catch (err) {
        console.error('POST /api/workouts', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.delete('/session/:sessionId', async (req, res) => {
    try {
        const sessionId = req.params.sessionId;
        if (!sessionId || typeof sessionId !== 'string' || !sessionId.trim()) {
            return res.status(400).json({ error: 'Invalid session id' });
        }
        const deleted = await deleteWorkoutsBySessionId(sessionId.trim());
        if (deleted === 0) return res.status(404).json({ error: 'Session not found' });
        res.json({ ok: true });
    } catch (err) {
        console.error('DELETE /api/workouts/session/:sessionId', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.patch('/:id', async (req, res) => {
    try {
        const id = parseIdParam(req.params.id);
        if (!id) return res.status(400).json({ error: 'Invalid id' });

        const body = req.body ?? {};
        const fields: {
            date?: string;
            exercise?: string;
            sets?: number | null;
            reps?: number | null;
            weightKg?: number | null;
            weightsKgText?: string | null;
            durationMin?: number | null;
            notes?: string | null;
            caloriesBurned?: number | null;
            fatBurnG?: number | null;
            sessionId?: string | null;
            sessionLabel?: string | null;
            supersetGroup?: number | null;
        } = {};

        if (body.date != null) {
            if (!isValidDate(body.date)) return res.status(400).json({ error: 'Invalid date' });
            fields.date = body.date;
        }
        if (body.exercise != null) {
            if (!isNonEmptyString(body.exercise)) {
                return res.status(400).json({ error: 'Invalid exercise' });
            }
            fields.exercise = body.exercise.trim();
        }
        if (body.sets !== undefined) {
            if (body.sets !== null && !isNonNegativeInteger(body.sets)) {
                return res.status(400).json({ error: 'Invalid sets' });
            }
            fields.sets = body.sets;
        }
        if (body.reps !== undefined) {
            if (body.reps !== null && !isNonNegativeInteger(body.reps)) {
                return res.status(400).json({ error: 'Invalid reps' });
            }
            fields.reps = body.reps;
        }
        if (body.weightKg !== undefined) {
            if (body.weightKg !== null && (typeof body.weightKg !== 'number' || body.weightKg < 0)) {
                return res.status(400).json({ error: 'Invalid weight' });
            }
            fields.weightKg = body.weightKg;
        }
        if (body.weightsKg !== undefined) {
            const progressive = parseWeightsKgField(body.weightsKg);
            if (progressive === 'invalid') {
                return res.status(400).json({ error: 'Invalid progressive weights (use e.g. 10/20/30)' });
            }
            fields.weightsKgText = progressive.weightsKgText;
            if (progressive.weightsKgText != null) {
                fields.sets = progressive.sets ?? fields.sets ?? null;
                fields.weightKg = progressive.topWeightKg ?? null;
            }
        }
        if (body.durationMin !== undefined) {
            if (body.durationMin !== null && (typeof body.durationMin !== 'number' || body.durationMin < 0)) {
                return res.status(400).json({ error: 'Invalid duration' });
            }
            fields.durationMin = body.durationMin;
        }
        if (body.notes !== undefined) {
            fields.notes = body.notes === null || body.notes === '' ? null : String(body.notes);
        }
        if (body.caloriesBurned !== undefined) {
            if (
                body.caloriesBurned !== null &&
                (typeof body.caloriesBurned !== 'number' || body.caloriesBurned < 0)
            ) {
                return res.status(400).json({ error: 'Invalid calories burned' });
            }
            fields.caloriesBurned = body.caloriesBurned;
        }
        if (body.fatBurnG !== undefined) {
            if (body.fatBurnG !== null && (typeof body.fatBurnG !== 'number' || body.fatBurnG < 0)) {
                return res.status(400).json({ error: 'Invalid fat burned' });
            }
            fields.fatBurnG = body.fatBurnG;
        }
        if (body.sessionId !== undefined) {
            fields.sessionId =
                body.sessionId != null && isNonEmptyString(body.sessionId)
                    ? body.sessionId.trim()
                    : null;
        }
        if (body.sessionLabel !== undefined) {
            fields.sessionLabel =
                body.sessionLabel != null && isNonEmptyString(body.sessionLabel)
                    ? body.sessionLabel.trim()
                    : null;
        }
        if (body.supersetGroup !== undefined) {
            if (
                body.supersetGroup !== null &&
                (!Number.isInteger(body.supersetGroup) || body.supersetGroup < 1)
            ) {
                return res.status(400).json({ error: 'Invalid superset group' });
            }
            fields.supersetGroup = body.supersetGroup;
        }
        if (fields.sessionLabel && fields.sessionId === undefined) {
            fields.sessionId = randomUUID();
        }

        if (Object.keys(fields).length === 0) {
            return res.status(400).json({ error: 'No fields to update' });
        }

        const ok = await updateWorkout(id, fields);
        if (!ok) return res.status(404).json({ error: 'Workout not found' });
        res.json({ ok: true });
    } catch (err) {
        console.error('PATCH /api/workouts/:id', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

router.delete('/:id', async (req, res) => {
    try {
        const id = parseIdParam(req.params.id);
        if (!id) return res.status(400).json({ error: 'Invalid id' });

        const ok = await deleteWorkout(id);
        if (!ok) return res.status(404).json({ error: 'Workout not found' });
        res.json({ ok: true });
    } catch (err) {
        console.error('DELETE /api/workouts/:id', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});

export default router;
