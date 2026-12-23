import type { ExpenseOverviewResponse } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import { getBudgetStatus, getBudgetUsagePct } from '../../utils/budgetStatus';
import CategoryIcon from '../CategoryIcon';
import HomeCard from './HomeCard';
import type { CardData } from './useCardData';

export default function WhereItWentCard({ overview }: { overview: CardData<ExpenseOverviewResponse> }) {
    const formatMYR = useFormatMYR();
    const total = overview.data?.totals.actualSpend ?? 0;
    const top = (overview.data?.variable ?? [])
        .filter((row) => row.spending > 0)
        .sort((a, b) => b.spending - a.spending)
        .slice(0, 6);

    return (
        <HomeCard title="Where it went" link={{ tab: 'variable', on: 'month', label: 'All categories' }} sources={[overview]}>
            {overview.data && top.length === 0 && <p className="home-empty">No spending yet this month.</p>}
            {top.length > 0 && (
                <ul className="home-rows">
                    {top.map((row) => {
                        const hasBudget = row.monthlyBudget > 0;
                        const pct = hasBudget
                            ? getBudgetUsagePct(row.spending, row.monthlyBudget)
                            : Math.round((row.spending / total) * 100);
                        const tone = hasBudget ? getBudgetStatus(row.spending, row.monthlyBudget) : 'none';
                        return (
                            <li key={row.category}>
                                <a className="home-row" href="#variable/month">
                                    <CategoryIcon category={row.category} size="sm" />
                                    <span className="home-row-text">
                                        <span className="home-split">
                                            <span>{row.category}</span>
                                            <span className="home-amount">{formatMYR(row.spending)}</span>
                                        </span>
                                        <span className="home-bar" aria-hidden="true">
                                            <span
                                                className={`home-bar-fill home-bar-fill--${tone}`}
                                                style={{ width: `${Math.min(100, pct)}%` }}
                                            />
                                        </span>
                                        <span className={tone === 'over' ? 'home-small home-bad' : 'home-soft'}>
                                            {hasBudget
                                                ? `${pct}% of ${formatMYR(row.monthlyBudget)} budget`
                                                : `${pct}% of all spending, no budget set`}
                                        </span>
                                    </span>
                                </a>
                            </li>
                        );
                    })}
                </ul>
            )}
        </HomeCard>
    );
}
