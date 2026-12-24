import type { LiftUnit, WorkoutExercise } from '../api';

/** "55 kg", "41 kg help", "25.9 min", "12 reps" */
export function figure(unit: LiftUnit, value: number): string {
    if (unit === 'help') return `${value} kg help`;
    return unit === 'reps' && value === 1 ? '1 rep' : `${value} ${unit}`;
}

type Work = Pick<WorkoutExercise, 'exercise' | 'sets' | 'reps' | 'weightKg' | 'weightsKg' | 'durationMin'>;

/** What was done, as short as it can be: "10/20/30 kg · 10 reps", "55 kg · 3 × 12", "25.9 min" */
export function workDone({ exercise, sets, reps, weightKg, weightsKg, durationMin }: Work): string {
    const weight = weightsKg ?? (weightKg ? String(weightKg) : null);
    // Typed with a minus; a last set without help can be 0.
    const helped = /assist/i.test(exercise) || (weight !== null && weight.includes('-') && weight.split('/').every((kg) => Number(kg) <= 0));
    const parts = [weight && `${helped ? weight.replaceAll('-', '') : weight} kg${helped ? ' help' : ''}`];
    // One weight per set already says how many sets there were.
    if (sets && reps && !weightsKg) parts.push(`${sets} × ${reps}`);
    else if (reps) parts.push(figure('reps', reps));
    else if (sets && !weightsKg) parts.push(`${sets} ${sets === 1 ? 'set' : 'sets'}`);
    if (durationMin) parts.push(durationMin < 1 ? `${Math.round(durationMin * 60)} sec` : `${durationMin} min`);
    return parts.filter(Boolean).join(' · ');
}

/** Compared with the time before: "+5 kg", "−2.5 kg", or null when it is the same or the first time. */
export function changeSince({ unit, value, previous }: Pick<WorkoutExercise, 'unit' | 'value' | 'previous'>): string | null {
    if (!unit || value === null || previous === null || value === previous) return null;
    const change = Math.round(Math.abs(value - previous) * 100) / 100;
    return `${value > previous ? '+' : '−'}${figure(unit, change)}`;
}

/** "10/20/30", "22,5" or "-41" as numbers, one per set. Null when it is not a weight. */
export function parseWeights(text: string): number[] | null {
    const clean = text.replace(/kg/i, '').replace(/\s+/g, '').replaceAll(',', '.').replaceAll('−', '-');
    if (!clean) return [];
    const parts = clean.split('/');
    if (!parts.every((part) => /^-?(\d+\.?\d*|\.\d+)$/.test(part))) return null;
    const weights = parts.map(Number);
    return weights.length > 1 && weights.some((kg) => kg !== 0) ? weights : weights.filter((kg) => kg !== 0);
}

/** "1,200" is 1200 and "22,5" is 22.5. Null when empty, NaN when it is not a number. */
export function parseNumber(text: string): number | null {
    const clean = text.trim();
    if (!clean) return null;
    return Number(/^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(clean) ? clean.replaceAll(',', '') : clean.replace(',', '.'));
}
