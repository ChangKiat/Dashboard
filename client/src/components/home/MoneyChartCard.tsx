import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { MonthlyCashflowPoint } from '../../api';
import { useAmountVisibility, useFormatMYR } from '../../hooks/useAmountVisibility';
import { formatMonthLabel } from '../../hooks/useMonth';
import { niceTicks } from '../../utils/chartTicks';
import { formatCompactMYR } from '../../utils/money';
import HomeCard from './HomeCard';
import type { CardData } from './useCardData';

interface Props {
    month: string;
    monthly: CardData<MonthlyCashflowPoint[]>;
}

const shortMonth = (month: string) => formatMonthLabel(month).slice(0, 3);

export default function MoneyChartCard({ month, monthly }: Props) {
    const formatMYR = useFormatMYR();
    const { hidden } = useAmountVisibility();
    const [picked, setPicked] = useState<string | null>(null);

    const series = monthly.data ?? [];
    const hasEntries = series.some((point) => point.income !== 0 || point.spending !== 0);
    const shown = series.find((point) => point.month === picked) ?? series[series.length - 1];
    const ticks = niceTicks(series.flatMap((point) => [point.income, point.spending]), 4);
    // The axis leaves out "RM" to give the bars the room on a phone.
    const axisLabel = (value: number) => (hidden ? '••' : formatCompactMYR(value).replace('RM ', ''));

    return (
        <HomeCard title="Money in and out" link={{ tab: 'cashflow', label: 'See more' }} sources={[monthly]}>
            {monthly.data && !hasEntries && (
                <p className="home-empty">Nothing in the last 6 months. Log income or an expense to start.</p>
            )}
            {hasEntries && shown && (
                <>
                    <p className="home-legend">
                        <span>
                            <i className="home-dot home-dot--in" /> Money in
                        </span>
                        <span>
                            <i className="home-dot home-dot--out" /> Money out
                        </span>
                    </p>
                    <div className="home-chart" aria-hidden="true">
                        <ResponsiveContainer width="100%" height={190}>
                            <BarChart
                                data={series}
                                margin={{ top: 8, right: 0, left: 0, bottom: 4 }}
                                barGap={3}
                                onClick={(state) => {
                                    if (state?.activeLabel) setPicked(state.activeLabel);
                                }}
                            >
                                <CartesianGrid vertical={false} stroke="var(--border)" />
                                <XAxis dataKey="month" hide />
                                <YAxis
                                    ticks={ticks}
                                    domain={[ticks[0], ticks[ticks.length - 1]]}
                                    tickFormatter={axisLabel}
                                    tickLine={false}
                                    axisLine={false}
                                    width={36}
                                    tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
                                />
                                <Tooltip
                                    cursor={{ fill: 'var(--surface-hover)', opacity: 0.6 }}
                                    contentStyle={{
                                        background: 'var(--surface-2)',
                                        border: '1px solid var(--border)',
                                        borderRadius: 12,
                                    }}
                                    labelStyle={{ color: 'var(--text-heading)', fontWeight: 700 }}
                                    itemStyle={{ color: 'var(--text)' }}
                                    labelFormatter={(label) => formatMonthLabel(String(label))}
                                    formatter={(value: number, name: string) => [formatMYR(value), name]}
                                />
                                <Bar
                                    dataKey="income"
                                    name="Money in"
                                    fill="var(--chart-in)"
                                    radius={[4, 4, 0, 0]}
                                    maxBarSize={12}
                                    isAnimationActive={false}
                                />
                                <Bar
                                    dataKey="spending"
                                    name="Money out"
                                    fill="var(--chart-out)"
                                    radius={[4, 4, 0, 0]}
                                    maxBarSize={12}
                                    isAnimationActive={false}
                                />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                    {/* The month names under the bars are buttons, so the chart also works by keyboard. */}
                    <div className="home-months" role="group" aria-label="Pick a month">
                        {series.map((point) => (
                            <button
                                key={point.month}
                                type="button"
                                aria-pressed={point === shown}
                                aria-label={formatMonthLabel(point.month)}
                                onClick={() => setPicked(point.month)}
                            >
                                {shortMonth(point.month)}
                            </button>
                        ))}
                    </div>
                    <div className="home-month" aria-live="polite">
                        <p>
                            <strong>{formatMonthLabel(shown.month)}</strong>
                            {shown.month === month && <span className="home-soft"> so far</span>}
                        </p>
                        <dl>
                            <div>
                                <dt>In</dt>
                                <dd>{formatMYR(shown.income)}</dd>
                            </div>
                            <div>
                                <dt>Out</dt>
                                <dd>{formatMYR(shown.spending)}</dd>
                            </div>
                            <div>
                                <dt>{shown.net < 0 ? 'Short by' : 'Left over'}</dt>
                                <dd className={shown.net < 0 ? 'home-bad' : 'home-in'}>
                                    {formatMYR(Math.abs(shown.net))}
                                </dd>
                            </div>
                        </dl>
                    </div>
                </>
            )}
        </HomeCard>
    );
}
