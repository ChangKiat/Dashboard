import type { ExerciseInput } from './workoutSessions';

/** The bot's words and figures until December 2026, found anywhere in the name: "crunches" had "run" in it. */
const OLD_METS: [string[], number][] = [
    [['run', 'jog'], 9.8], [['sprint'], 12.5], [['walk'], 3.5], [['hike', 'hiking'], 6],
    [['cycle', 'cycling', 'bike', 'biking'], 7.5], [['swim'], 8], [['treadmill'], 9], [['elliptical'], 7],
    [['row'], 7], [['stair'], 9], [['jump rope', 'skipping', 'skip rope'], 11], [['hiit', 'interval'], 8],
    [['yoga'], 3], [['pilates'], 3.5], [['stretch'], 2.5], [['dance', 'dancing', 'zumba'], 6.5],
    [['badminton'], 5.5], [['tennis'], 7.3], [['basketball'], 6.5], [['football', 'soccer'], 7], [['squash'], 7.3],
    [['bench'], 6], [['squat'], 6], [['deadlift'], 6], [['leg press'], 5.5], [['shoulder press', 'overhead press', 'ohp'], 5.5],
    [['lat pulldown', 'pull down'], 5], [['pull up', 'pullup', 'chin up', 'chinup'], 8], [['push up', 'pushup'], 8],
    [['plank'], 3.5], [['curl', 'bicep'], 3.5], [['tricep', 'dip'], 4], [['lunge'], 5], [['leg extension'], 4.5],
    [['cable', 'machine'], 5], [['cardio'], 7], [['weight', 'lifting', 'strength', 'gym'], 5],
];

/**
 * What the bot estimated until December 2026, when each exercise without sets and reps counted as 45 minutes.
 * Only to know such an estimate from calories that were typed in.
 */
export function oldEstimate({ exercise, weights, sets, reps, durationMin }: ExerciseInput, bodyWeightKg: number): number {
    const name = exercise.toLowerCase();
    const met = OLD_METS.find(([words]) => words.some((word) => name.includes(word)))?.[1] ?? (durationMin ? 4 : 5);
    let minutes = 45;
    if (durationMin) minutes = durationMin;
    else if (sets && reps) minutes = Math.min(90, sets * 2.5 + Math.min(15, (sets * reps * Math.max(0, weights.at(-1) ?? 0)) / 500));
    return Math.round(met * bodyWeightKg * (minutes / 60));
}
