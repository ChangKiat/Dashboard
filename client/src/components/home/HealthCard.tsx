import type { BodyWeightLogEntry, DailyActivityLogEntry, NutritionDailyPoint, WorkoutEntry } from '../../api';
import type { TabId } from '../../hooks/useSectionTab';
import HomeCard from './HomeCard';
import { ago, dayLabel, shortDate } from './homeDates';
import type { CardData } from './useCardData';

export interface HomeHealth {
    food: NutritionDailyPoint | null;
    weight: { latest: BodyWeightLogEntry | null; previous: BodyWeightLogEntry | null };
    /** The latest day with steps, from the past week. */
    steps: DailyActivityLogEntry | null;
    /** Every exercise of the latest day with a workout. */
    lastWorkout: WorkoutEntry[];
}

function Meter({ label, value, target, unit }: { label: string; value: number; target: number; unit: string }) {
    const figure = `${value.toLocaleString('en-MY')} ${unit}`;
    return (
        <a className="home-row" href="#meals">
            <span className="home-row-text">
                <span className="home-split">
                    <span>{label}</span>
                    <span>
                        <strong>{figure}</strong>
                        {target > 0 && <span className="home-soft"> of {target.toLocaleString('en-MY')}</span>}
                    </span>
                </span>
                {target > 0 && (
                    <span className="home-bar" aria-hidden="true">
                        <span
                            className="home-bar-fill home-bar-fill--ok"
                            style={{ width: `${Math.min(100, (value / target) * 100)}%` }}
                        />
                    </span>
                )}
            </span>
        </a>
    );
}

function Fact({ tab, day, label, value, sub }: { tab: TabId; day?: string; label: string; value: string; sub: string }) {
    return (
        <a className="home-row" href={day ? `#${tab}/${day}` : `#${tab}`}>
            <span className="home-row-text">
                <span>{label}</span>
                <span className="home-soft">{sub}</span>
            </span>
            <strong className="home-fact">{value}</strong>
        </a>
    );
}

function weightChange({ latest, previous }: HomeHealth['weight']) {
    if (!latest) return 'No weight logged yet';
    if (!previous) return `Logged ${shortDate(latest.date)}`;
    const change = Math.round((latest.weightKg - previous.weightKg) * 10) / 10;
    if (change === 0) return `Same as ${shortDate(previous.date)}`;
    return `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change)} kg since ${shortDate(previous.date)}`;
}

export default function HealthCard({ today, health }: { today: string; health: CardData<HomeHealth> }) {
    const data = health.data;
    const workout = data?.lastWorkout ?? [];
    const workoutName = workout.find((entry) => entry.sessionLabel)?.sessionLabel ?? workout[0]?.exercise;
    const others = workout.some((entry) => entry.sessionLabel) ? 0 : workout.length - 1;

    return (
        <HomeCard title="Health today" link={{ tab: 'health', label: 'See more' }} sources={[health]}>
            {data && (
                <div className="home-rows">
                    <Meter
                        label="Calories"
                        value={data.food?.calories ?? 0}
                        target={data.food?.targets.calories ?? 0}
                        unit="kcal"
                    />
                    <Meter
                        label="Protein"
                        value={data.food?.protein ?? 0}
                        target={data.food?.targets.protein ?? 0}
                        unit="g"
                    />
                    <Fact
                        tab="workouts"
                        day={workout[0]?.date}
                        label="Last workout"
                        value={workoutName ? `${workoutName}${others > 0 ? ` and ${others} more` : ''}` : 'None'}
                        sub={workout[0] ? `Done ${ago(workout[0].date, today)}` : 'Nothing in the last 60 days'}
                    />
                    <Fact
                        tab="health"
                        label="Weight"
                        value={data.weight.latest ? `${data.weight.latest.weightKg} kg` : 'None'}
                        sub={weightChange(data.weight)}
                    />
                    <Fact
                        tab="health"
                        label="Steps"
                        value={data.steps ? data.steps.steps.toLocaleString('en-MY') : 'None'}
                        sub={data.steps ? dayLabel(data.steps.date, today) : 'Nothing in the last 7 days'}
                    />
                </div>
            )}
        </HomeCard>
    );
}
