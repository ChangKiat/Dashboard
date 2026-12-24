import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Lift } from '../../api';
import { figure } from '../../utils/workoutText';
import { niceDate, plural, relativeDay, shortDate } from '../bills/billsFormat';

const CHIPS = 6;
const RECENT = 5;

const dayMs = (date: string) => Date.parse(`${date}T00:00:00Z`);
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

interface Props {
    lifts: Lift[];
    today: string;
    /** The lift to show; the one done most often when null. */
    picked: string | null;
    onPick: (lift: string) => void;
    onOpenDay: (date: string) => void;
}

/** One lift over time. Its days open the workout. */
export default function LiftProgress({ lifts, today, picked, onPick, onOpenDay }: Props) {
    const lift = lifts.find((entry) => entry.key === picked) ?? lifts[0];
    if (!lift) {
        return (
            <div className="card wk-card" id="lift-progress">
                <h3>Progress</h3>
                <p className="wk-soft">Log a workout with weights, and each exercise&apos;s progress shows here.</p>
            </div>
        );
    }
    const chips = lifts.slice(0, CHIPS);
    const points = lift.points.map((point) => ({ ...point, day: dayMs(point.date) }));
    const recent = lift.points.slice(-RECENT).reverse();
    const others = [...lifts].sort((a, b) => a.name.localeCompare(b.name));

    return (
        <div className="card wk-card" id="lift-progress">
            <h3>Progress</h3>
            <div className="wk-chips" role="group" aria-label="Exercises you do most">
                {chips.map((entry) => (
                    <button key={entry.key} type="button" className="wk-chip" aria-pressed={entry.key === lift.key} onClick={() => onPick(entry.key)}>
                        {entry.name}
                    </button>
                ))}
            </div>
            {lifts.length > CHIPS && (
                <label className="wk-select">
                    <span className="wk-soft">Any exercise</span>
                    <select value={lift.key} onChange={(e) => onPick(e.target.value)}>
                        {others.map((entry) => (
                            <option key={entry.key} value={entry.key}>
                                {entry.name}
                            </option>
                        ))}
                    </select>
                </label>
            )}

            <dl className="wk-facts" aria-live="polite">
                <div>
                    <dt>{lift.judged ? 'Best' : 'Longest'}</dt>
                    <dd>{figure(lift.unit, lift.best.value)}</dd>
                    <dd className="wk-soft">{shortDate(lift.best.date)}</dd>
                </div>
                <div>
                    <dt>Latest</dt>
                    <dd>{figure(lift.unit, lift.last.value)}</dd>
                    <dd className="wk-soft">{relativeDay(lift.last.date, today)}</dd>
                </div>
                <div>
                    <dt>Done on</dt>
                    <dd>{plural(lift.days, 'day')}</dd>
                    <dd className="wk-soft">since {shortDate(lift.since)}</dd>
                </div>
            </dl>
            {lift.unit === 'help' && (
                <p className="wk-soft">This is the help you get from the machine, so a lower number is better.</p>
            )}

            {points.length > 1 ? (
                <ResponsiveContainer width="100%" height={220}>
                    <LineChart
                        data={points}
                        margin={{ top: 10, right: 14, left: 0, bottom: 0 }}
                        style={{ cursor: 'pointer' }}
                        onClick={(at) => {
                            if (at?.activeLabel !== undefined) onOpenDay(dayOf(Number(at.activeLabel)));
                        }}
                    >
                        <CartesianGrid vertical={false} stroke="var(--border)" />
                        <XAxis
                            dataKey="day"
                            type="number"
                            scale="time"
                            domain={['dataMin', 'dataMax']}
                            tickFormatter={(ms: number) => shortDate(dayOf(ms))}
                            tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                            tickLine={false}
                            axisLine={{ stroke: 'var(--border)' }}
                            minTickGap={28}
                        />
                        <YAxis
                            domain={['auto', 'auto']}
                            tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                            tickLine={false}
                            axisLine={false}
                            width={40}
                        />
                        <Tooltip
                            contentStyle={{ background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 12 }}
                            labelStyle={{ color: 'var(--text-heading)', fontWeight: 700 }}
                            itemStyle={{ color: 'var(--text)' }}
                            labelFormatter={(ms) => niceDate(dayOf(Number(ms)))}
                            formatter={(value: number) => [figure(lift.unit, value), lift.name]}
                        />
                        <Line
                            type="linear"
                            dataKey="value"
                            stroke="var(--workout)"
                            strokeWidth={2}
                            dot={{ r: 4, fill: 'var(--workout)', stroke: 'var(--surface-2)', strokeWidth: 2 }}
                            activeDot={{ r: 6 }}
                            isAnimationActive={false}
                        />
                    </LineChart>
                </ResponsiveContainer>
            ) : (
                <p className="wk-soft">Only one day has a figure so far. The line starts from the second.</p>
            )}

            <ul className="wk-days">
                {recent.map((point) => (
                    <li key={point.date}>
                        <button type="button" onClick={() => onOpenDay(point.date)}>
                            <span>{niceDate(point.date)}</span>
                            <span>
                                {point.record && <span className="wk-soft">New best </span>}
                                <strong>{figure(lift.unit, point.value)}</strong>
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
        </div>
    );
}
