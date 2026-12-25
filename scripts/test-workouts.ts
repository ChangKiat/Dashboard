// Self-check for lifts, records and workouts, no database: npx tsx scripts/test-workouts.ts
import assert from 'node:assert/strict';
import type { WorkoutExerciseRecord } from '../agent/services/gymService';
import { oldEstimate } from '../server/oldBurn';
import { parseNumber, parseWeights, workDone } from '../client/src/utils/workoutText';
import { buildFormChoices, buildLifts, buildWorkouts, burnFor, changedBurn, liftKey, monthRecords } from '../server/workoutSessions';

let id = 0;
const row = (date: string, exercise: string, fields: Partial<WorkoutExerciseRecord> = {}): WorkoutExerciseRecord => ({
    id: ++id, date, exercise, sets: null, reps: null, weightKg: null, weightsKgText: null, durationMin: null, notes: null,
    caloriesBurned: null, fatBurnG: null, sessionId: null, sessionLabel: null, supersetGroup: null, ...fields,
});
const key = (exercise: string, weightKg: number | null = null) => liftKey({ exercise, weightKg, weightsKgText: null });

// Spellings of one lift meet; different lifts stay apart.
assert.equal(key('Standing calf raises'), key('standing Calf-Raise'));
assert.equal(key('Hip Abduction (Inner)'), key('Hip abduction inner'));
assert.equal(key('Latpulldown'), key('Lat pulldown'));
assert.equal(key('Leg press'), key('leg  Press'));
assert.notEqual(key('Leg press'), key('Leg curl'));
assert.equal(key('Dip', -41), key('Dip (Assisted)', 27));
assert.equal(key('Assisted pull up', -73), key('Pull up', -77));
assert.notEqual(key('Pull up', 10), key('Pull up', -77));

const s = (sessionId: string, sessionLabel: string | null = null) => ({ sessionId, sessionLabel });
const history = [
    row('2026-10-01', 'Leg press', { weightKg: 40, ...s('a', 'Leg day') }),
    row('2026-10-01', 'Dip', { weightKg: -41, ...s('a', 'Leg day') }),
    row('2026-10-01', 'Stair climber', { durationMin: 20, reps: 12, ...s('a', 'Leg day') }),
    row('2026-10-01', 'Plank', s('a', 'Leg day')),
    row('2026-11-03', 'leg press', { weightKg: 45, weightsKgText: '50/45', ...s('b', 'Leg Days') }),
    row('2026-11-03', 'Dip (Assisted)', { weightKg: 27, ...s('b', 'Leg Days') }),
    row('2026-11-10', 'Leg Press', { weightKg: 55 }),
    row('2026-11-10', 'Squats', { weightKg: 10 }),
    row('2026-12-01', 'Leg Press', { weightKg: 55 }),
];
const lifts = buildLifts(history.toReversed());
const lift = (name: string, kg: number | null = null) => lifts.find((l) => l.key === key(name, kg))!;
assert.equal(lifts[0].key, key('Leg press'));
assert.deepEqual(lift('Leg press').points.map((p) => [p.value, p.record]), [[40, false], [50, true], [55, true], [55, false]]);
assert.equal(lift('Leg press').best.date, '2026-11-10');
assert.deepEqual([lift('Dip', -1).unit, lift('Dip', -1).best.value, lift('Dip', -1).name], ['help', 27, 'Dip (Assisted)']);
assert.equal(lift('Stair climber').unit, 'min');
assert.equal(lift('Plank'), undefined);

assert.deepEqual(monthRecords(lifts, '2026-11').map((r) => [r.name, r.was, r.value, r.date]), [
    ['Leg Press', 40, 55, '2026-11-10'],
    ['Dip (Assisted)', 41, 27, '2026-11-03'],
]);
assert.deepEqual(monthRecords(lifts, '2026-12'), []);
assert.deepEqual(monthRecords(lifts, '2026-10'), []);

const all = buildWorkouts(history, lifts);
assert.deepEqual(all.map((w) => [w.date, w.title, w.exercises.length]), [
    ['2026-12-01', 'Leg Press', 1], ['2026-11-10', 'Workout', 2], ['2026-11-03', 'Leg Days', 2], ['2026-10-01', 'Leg day', 4],
]);
assert.deepEqual(all[0].exercises.map((e) => [e.value, e.previous, e.record]), [[55, 55, false]]);
assert.deepEqual(all[2].exercises.map((e) => [e.value, e.previous, e.record]), [[50, 40, true], [27, 41, true]]);

const form = buildFormChoices(history);
assert.deepEqual(form.types.map((t) => [t.name, t.date]), [['Leg Days', '2026-11-03']]);
const press = form.exercises.find((e) => e.last.lift === key('Leg press'))!;
assert.deepEqual([press.name, press.last.date, press.spellings], ['Leg Press', '2026-12-01', ['leg press']]);

// Mostly timed stays timed; a slower run over a distance is no new best; a day without a figure still counts as done.
const cardio = buildLifts([
    row('2026-11-01', 'Treadmill', { durationMin: 20, notes: '1.62 km' }),
    row('2026-11-05', 'Treadmill', { durationMin: 30 }),
    row('2026-11-08', 'Treadmill', { durationMin: 35, weightKg: 5 }),
    row('2026-06-01', 'Plank'),
    row('2026-12-01', 'Plank', { durationMin: 2 }),
    row('2026-12-05', 'Plank', { durationMin: 3 }),
]);
const [treadmill, plank] = ['Treadmill', 'Plank'].map((name) => cardio.find((l) => l.name === name)!);
assert.deepEqual([treadmill.unit, treadmill.points.length, treadmill.best.value, treadmill.points.some((p) => p.record)], ['min', 3, 35, false]);
assert.deepEqual([plank.days, plank.since, plank.last.record], [3, '2026-06-01', true]);

// A last set without help is still an assisted lift.
const [helped] = buildLifts([
    row('2026-12-01', 'Pull up', { weightKg: 0, weightsKgText: '-40/-20/0' }),
    row('2026-12-05', 'Pull up', { weightKg: 0, weightsKgText: '-20/-10/0' }),
]);
assert.deepEqual([helped.unit, helped.points.map((p) => [p.value, p.record])], ['help', [[20, false], [10, true]]]);

// A lift with only a weight is a few minutes of work, not 45; typed calories are used as they are.
const input = { exercise: 'Leg curl', sets: null, reps: null, weights: [40], durationMin: null, caloriesBurned: null, notes: null };
assert.ok(burnFor(input, 75)!.caloriesBurned < 80);
assert.equal(burnFor({ ...input, caloriesBurned: 253 }, 75)!.caloriesBurned, 253);
assert.equal(burnFor(input, null), null);
assert.deepEqual(burnFor(input, 75), burnFor({ ...input, sets: 3, reps: 10 }, 75));

// Changing an exercise makes its estimate again, whoever made it. Typed calories stay.
type SavedRow = Parameters<typeof changedBurn>[0];
const saved = (calories: string | null) => ({ exercise: 'Treadmill', sets: null, reps: null, weightKg: null, weightsKg: null, durationMin: '20.00', notes: null, caloriesBurned: calories }) as SavedRow;
const run = { ...input, exercise: 'Treadmill', weights: [], durationMin: 20 };
const estimate = burnFor(run, 75)!.caloriesBurned;
assert.equal(changedBurn(saved(String(estimate)), { ...run, caloriesBurned: estimate }, [75]), null);
assert.equal(changedBurn(saved(String(estimate)), { ...run, durationMin: 40, caloriesBurned: estimate }, [75])!.caloriesBurned, estimate * 2);
assert.equal(changedBurn(saved('253'), { ...run, durationMin: 40, caloriesBurned: 253 }, [75]), null);
assert.equal(changedBurn(saved('253'), run, [75])!.caloriesBurned, estimate);
assert.equal(changedBurn(saved(null), run, [75]), null);
assert.equal(changedBurn(saved(String(estimate)), { ...run, durationMin: 40, caloriesBurned: estimate }, [74, 75])!.caloriesBurned, burnFor({ ...run, durationMin: 40 }, 74)!.caloriesBurned);
// The bot's old 45 minutes for each exercise.
assert.equal(oldEstimate({ ...input, exercise: 'Bodyweight circuit', weights: [], durationMin: 20 }, 75), 125);
assert.deepEqual([oldEstimate({ ...input, exercise: 'Leg Press', weights: [55] }, 86.2), oldEstimate({ ...input, exercise: 'Bicycle Crunches', weights: [] }, 86.2)], [356, 634]);
const botCurl = { ...saved(String(oldEstimate({ ...input, exercise: 'Leg curl', weights: [40] }, 75))), exercise: 'Leg curl', weightKg: '40.00', durationMin: null } as SavedRow;
assert.ok(changedBurn(botCurl, { ...input, weights: [45], caloriesBurned: Number(botCurl.caloriesBurned) }, [75])!.caloriesBurned < 80);

// What people type, and read.
assert.equal(workDone({ exercise: 'Pull up', sets: 3, reps: null, weightKg: 0, weightsKg: '-40/-20/0', durationMin: null }), '40/20/0 kg help');
assert.equal(workDone({ exercise: 'Leg press', sets: 3, reps: 12, weightKg: 55, weightsKg: null, durationMin: null }), '55 kg · 3 × 12');
assert.deepEqual(parseWeights('0/20/30 kg'), [0, 20, 30]);
assert.deepEqual(parseWeights('22,5'), [22.5]);
assert.deepEqual([parseWeights('0'), parseWeights(''), parseWeights('-41'), parseWeights('14/abc')], [[], [], [-41], null]);
assert.deepEqual(['1,200', '22,5', '3', ' ', '1.200,5', '12x'].map(parseNumber), [1200, 22.5, 3, null, NaN, NaN]);

console.log('Workout checks passed');
