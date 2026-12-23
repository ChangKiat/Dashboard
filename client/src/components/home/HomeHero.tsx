import type { ReactNode } from 'react';
import type { BillsTimeline, ExpenseOverviewResponse, PaymentAccount } from '../../api';
import { useAddRecord } from '../../hooks/useAddRecord';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import type { TabId } from '../../hooks/useSectionTab';
import { getBudgetStatus } from '../../utils/budgetStatus';
import { monthToDateRange } from '../../utils/dateRange';
import { LoadError, Placeholder } from './HomeCard';
import { daysBetween, longDate, plural, shortDate } from './homeDates';
import type { CardData } from './useCardData';

function greeting() {
    const hour = Number(
        new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kuala_Lumpur' }).format(
            new Date()
        )
    );
    if (hour < 12) return 'Good morning';
    return hour < 18 ? 'Good afternoon' : 'Good evening';
}

/** Same sum as the Net worth card on the Money overview. */
function netWorthOf(accounts: PaymentAccount[]) {
    return accounts.reduce((total, account) => {
        if (account.accountType === 'credit') return total - (account.amountOwed ?? 0);
        if (account.accountType === 'investment') return total + (account.nav ?? account.balance ?? 0);
        return total + (account.balance ?? 0);
    }, 0);
}

interface StatProps {
    label: string;
    tab: TabId;
    source: CardData<unknown>;
    value: string;
    sub?: string;
    tone?: 'in' | 'bad';
    action?: ReactNode;
}

function Stat({ label, tab, source, value, sub, tone, action }: StatProps) {
    const missing = source.data === null;
    return (
        <div className="home-stat">
            <a className="home-stat-link" href={`#${tab}${tab === 'cashflow' || tab === 'variable' ? '/month' : ''}`}>
                <span className="home-soft">{label}</span>
                <strong className={!missing && tone ? `home-${tone}` : undefined}>
                    {missing ? (source.error ? 'Not loaded' : '…') : value}
                </strong>
                {!missing && sub && <span className="home-soft">{source.error ? 'Not updated' : sub}</span>}
            </a>
            {action}
        </div>
    );
}

function BudgetLeft({ overview, today, billsToCome }: {
    overview: ExpenseOverviewResponse;
    today: string;
    /** Null while the bills are not loaded. */
    billsToCome: number | null;
}) {
    const formatMYR = useFormatMYR();
    const { budget, actualSpend } = overview.totals;

    if (budget <= 0) {
        return (
            <>
                <p className="home-soft">Spent this month</p>
                <p className="home-hero-amount">{formatMYR(actualSpend)}</p>
                <p>
                    <a className="home-link" href="#budgets">
                        Set a budget
                    </a>{' '}
                    to see how much you have left to spend.
                </p>
            </>
        );
    }

    // In sen: the subtraction can leave a tiny remainder.
    const left = Math.round((budget - actualSpend) * 100) / 100;
    const over = left < 0;
    // Bills count towards the budget, so only what is left after them is free to spend.
    const free = left - (billsToCome ?? 0);
    const { start, end } = monthToDateRange(today.slice(0, 7));
    const daysLeft = daysBetween(today, end) + 1;
    const pace = ((daysBetween(start, today) + 1) / (daysBetween(start, end) + 1)) * 100;
    const used = Math.max(0, (actualSpend / budget) * 100);

    return (
        <>
            <p className="home-soft">{over ? 'Over budget this month' : 'Left in this month’s budget'}</p>
            <p className={over ? 'home-hero-amount home-bad' : 'home-hero-amount'}>{formatMYR(Math.abs(left))}</p>
            <p>
                {over
                    ? `${plural(daysLeft, 'day')} to go until ${shortDate(end)}`
                    : free < 0
                      ? `Bills still to pay are ${formatMYR(-free)} more than this`
                      : `${formatMYR(free / daysLeft)} a day until ${shortDate(end)}${billsToCome ? ', after bills' : ''}`}
            </p>
            <div
                className="home-bar home-bar--big"
                role="progressbar"
                aria-label="Budget used"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.min(100, Math.round(used))}
                aria-valuetext={`${Math.round(used)}% used`}
            >
                <span
                    className={`home-bar-fill home-bar-fill--${getBudgetStatus(actualSpend, budget)}`}
                    style={{ width: `${Math.min(100, used)}%` }}
                />
                <span className="home-bar-mark" style={{ left: `min(${pace}%, 100% - 2px)` }} />
            </div>
            <p className="home-soft">
                {formatMYR(actualSpend)} spent of {formatMYR(budget)}. The mark shows an even pace for today.
            </p>
        </>
    );
}

interface Props {
    today: string;
    overview: CardData<ExpenseOverviewResponse>;
    bills: CardData<BillsTimeline>;
    accounts: CardData<PaymentAccount[]>;
}

export default function HomeHero({ today, overview, bills, accounts }: Props) {
    const formatMYR = useFormatMYR();
    const { openAdd } = useAddRecord();
    const toCome = (bills.data?.bills ?? []).filter((b) => b.status === 'due' || b.status === 'missing');
    const billsToCome = toCome.reduce((sum, bill) => sum + bill.amount, 0);
    const missing = toCome.filter((b) => b.status === 'missing').length;
    const netWorth = netWorthOf(accounts.data ?? []);
    const totals = overview.data?.totals;

    return (
        <>
            <p className="home-greeting">
                <strong>{greeting()}</strong> <span className="home-soft">{longDate(today)}</span>
            </p>
            <section className="card home-hero" aria-label="This month">
                <div className="home-hero-main">
                    <LoadError sources={[overview]} />
                    {overview.data ? (
                        <BudgetLeft overview={overview.data} today={today} billsToCome={bills.data ? billsToCome : null} />
                    ) : (
                        !overview.error && <Placeholder lines={4} />
                    )}
                </div>
                <div className="home-stats">
                    <Stat
                        label="Money in"
                        tab="cashflow"
                        source={overview}
                        value={formatMYR(totals?.totalIncome ?? 0)}
                        tone="in"
                        action={
                            <button type="button" className="home-action" onClick={() => openAdd('income')}>
                                + Log income
                            </button>
                        }
                    />
                    <Stat
                        label="Money out"
                        tab="variable"
                        source={overview}
                        value={formatMYR(totals?.actualSpend ?? 0)}
                        action={
                            <button type="button" className="home-action" onClick={() => openAdd('expense')}>
                                + Log expense
                            </button>
                        }
                    />
                    <Stat
                        label="Bills still to pay"
                        tab="bills"
                        source={bills}
                        value={formatMYR(billsToCome)}
                        sub={
                            toCome.length === 0
                                ? 'None left this month'
                                : `${plural(toCome.length, 'bill')}${missing > 0 ? `, ${missing} not logged` : ' this month'}`
                        }
                    />
                    <Stat
                        label="Net worth"
                        tab="accounts"
                        source={accounts}
                        value={formatMYR(netWorth)}
                        sub="Accounts less cards owed"
                        tone={netWorth < 0 ? 'bad' : undefined}
                    />
                </div>
            </section>
        </>
    );
}
