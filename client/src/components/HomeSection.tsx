import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';

import {
    applyDueFixedContributions,
    fetchAssets,
    fetchBillsTimeline,
    fetchBodyWeightLogs,
    fetchCarServiceOverview,
    fetchDailyActivityLogs,
    fetchExpenseOverview,
    fetchExpenseTransactions,
    fetchIncomeTransactions,
    fetchMonthlyCashflow,
    fetchNutritionDaily,
    fetchSyncStatus,
    fetchTaxReliefOverview,
    fetchTrips,
    fetchWorkoutHistory,
    type PaymentAccount,
    type SyncScope,
} from '../api';
import { shiftMonth } from '../hooks/useMonth';
import { usePaymentAccounts } from '../hooks/usePaymentAccounts';
import { useRefreshSignal } from '../hooks/useRefreshSignal';
import type { TabId } from '../hooks/useSectionTab';
import { useSmartRefresh } from '../hooks/useSmartRefresh';
import AccountsCard from './home/AccountsCard';
import ComingUpCard from './home/ComingUpCard';
import HealthCard, { type HomeHealth } from './home/HealthCard';
import { addDays } from './home/homeDates';
import HomeHero from './home/HomeHero';
import LatestCard, { latestEntries } from './home/LatestCard';
import MoneyChartCard from './home/MoneyChartCard';
import NeedsYouCard from './home/NeedsYouCard';
import RecordsCard from './home/RecordsCard';
import { useCardData, useToday, type CardData } from './home/useCardData';
import WhereItWentCard from './home/WhereItWentCard';
import '../home.css';

const COMING_UP_DAYS = 14;

async function loadHealth(today: string): Promise<HomeHealth> {
    const [food, weight, steps, workouts] = await Promise.all([
        fetchNutritionDaily({ start: today, end: today }),
        fetchBodyWeightLogs({ start: today, end: today }),
        fetchDailyActivityLogs({ start: addDays(today, -6), end: today }),
        fetchWorkoutHistory({ start: addDays(today, -59), end: today }),
    ]);
    const newest = <T extends { date: string }>(rows: T[]) =>
        rows.reduce<T | null>((best, row) => (best && best.date >= row.date ? best : row), null);
    const lastDay = newest(workouts.entries)?.date;
    return {
        food: food.series[0] ?? null,
        // The latest two weigh-ins come with any range.
        weight: { latest: weight.latest, previous: weight.previous },
        steps: newest(steps.entries),
        lastWorkout: workouts.entries.filter((entry) => entry.date === lastDay),
    };
}

/** Reloads when records change elsewhere, e.g. through the Telegram bot. */
function useWatchChanges(month: string, scope: SyncScope, reload: () => Promise<boolean>) {
    const fingerprintRef = useRef<string | null>(null);
    const watchedMonth = useRef(month);
    watchedMonth.current = month;

    const remember = useCallback(async () => {
        // If this fails, '' makes the next check reload and try again.
        const fingerprint = await fetchSyncStatus(month, scope)
            .then((status) => status.fingerprint)
            .catch(() => '');
        if (watchedMonth.current === month) fingerprintRef.current = fingerprint;
    }, [month, scope]);

    useEffect(() => {
        fingerprintRef.current = null;
        void remember();
    }, [remember]);

    const refresh = useCallback(async () => {
        const [worked] = await Promise.all([reload(), remember()]);
        if (!worked) fingerprintRef.current = '';
    }, [reload, remember]);

    useSmartRefresh({ month, scope, fingerprintRef, onStale: refresh });
    return refresh;
}

const WIDE = window.matchMedia('(min-width: 1360px)');
const MEDIUM = window.matchMedia('(min-width: 768px)');

function watchWidth(onChange: () => void) {
    WIDE.addEventListener('change', onChange);
    MEDIUM.addEventListener('change', onChange);
    return () => {
        WIDE.removeEventListener('change', onChange);
        MEDIUM.removeEventListener('change', onChange);
    };
}

const columnCount = () => (WIDE.matches ? 3 : MEDIUM.matches ? 2 : 1);

/** The landing page: this month's money, what needs doing, then a look at everything else. */
export default function HomeSection(_props: { onOpenTab: (tab: TabId) => void }) {
    const today = useToday();
    const month = today.slice(0, 7);
    const year = Number(today.slice(0, 4));
    const until = addDays(today, COMING_UP_DAYS - 1);
    const nextMonth = until.slice(0, 7) === month ? null : until.slice(0, 7);

    const overview = useCardData(useCallback(() => fetchExpenseOverview(month), [month]));
    const bills = useCardData(useCallback(() => fetchBillsTimeline(month), [month]));
    // Something missed on the 31st still needs doing on the 1st.
    const lastBills = useCardData(useCallback(() => fetchBillsTimeline(shiftMonth(month, -1)), [month]));
    const nextBills = useCardData(
        useCallback(async () => (nextMonth ? fetchBillsTimeline(nextMonth) : (false as const)), [nextMonth])
    );
    const monthly = useCardData(
        useCallback(() => fetchMonthlyCashflow(month, 6).then((res) => res.series), [month])
    );
    const latest = useCardData(
        useCallback(async () => {
            // Last month too, so the list is not empty on the 1st.
            const range = { start: `${shiftMonth(today.slice(0, 7), -1)}-01`, end: today };
            const [expenses, incomes] = await Promise.all([
                fetchExpenseTransactions(today.slice(0, 7), range),
                fetchIncomeTransactions(today.slice(0, 7), range),
            ]);
            return latestEntries(expenses.entries, incomes.entries, 8);
        }, [today])
    );
    const health = useCardData(useCallback(() => loadHealth(today), [today]));
    const tax = useCardData(useCallback(() => fetchTaxReliefOverview(year), [year]));
    const trips = useCardData(useCallback(() => fetchTrips().then((res) => res.entries), []));
    const car = useCardData(fetchCarServiceOverview);
    const assets = useCardData(fetchAssets);

    const {
        accounts: allAccounts,
        loading: accountsLoading,
        error: accountsError,
        refresh: refreshAccounts,
    } = usePaymentAccounts();
    const accounts = useMemo<CardData<PaymentAccount[]>>(
        () => ({
            data:
                allAccounts.length === 0 && (accountsLoading || accountsError)
                    ? null
                    : allAccounts.filter((account) => account.active),
            error: accountsError,
            reload: refreshAccounts,
        }),
        [allAccounts, accountsLoading, accountsError, refreshAccounts]
    );

    // The accounts are kept between pages, so get them again when coming back from another page.
    const cameBack = useRef(!accountsLoading);
    useEffect(() => {
        if (cameBack.current) void refreshAccounts();
    }, [refreshAccounts]);

    const moneyLoads = [
        overview.reload,
        bills.reload,
        lastBills.reload,
        nextBills.reload,
        monthly.reload,
        latest.reload,
        refreshAccounts,
    ];
    const reloadMoney = useCallback(
        async () => (await Promise.all(moneyLoads.map((load) => load()))).every(Boolean),
        moneyLoads
    );
    const refreshMoney = useWatchChanges(month, 'expenses', reloadMoney);
    const refreshHealth = useWatchChanges(month, 'health', health.reload);

    useEffect(() => {
        let cancelled = false;
        applyDueFixedContributions()
            .then((result) => {
                if (!cancelled && result.applied > 0) void refreshMoney();
            })
            .catch(() => {
                /* ignore auto-apply errors; Contribute remains available */
            });
        return () => {
            cancelled = true;
        };
    }, [refreshMoney]);

    // At midnight a bill that was due becomes one that was missed.
    const shownDay = useRef(today);
    useEffect(() => {
        if (shownDay.current === today) return;
        shownDay.current = today;
        void refreshMoney();
    }, [today, refreshMoney]);

    useRefreshSignal(() =>
        Promise.all([refreshMoney(), refreshHealth(), tax.reload(), trips.reload(), car.reload(), assets.reload()])
    );

    const needsYou = <NeedsYouCard key="needs" bills={bills} lastBills={lastBills} overview={overview} tax={tax} />;
    const comingUp = <ComingUpCard key="coming" today={today} until={until} bills={bills} nextBills={nextBills} />;
    const chart = <MoneyChartCard key="chart" month={month} monthly={monthly} />;
    const whereItWent = <WhereItWentCard key="where" overview={overview} />;
    const accountList = <AccountsCard key="accounts" accounts={accounts} />;
    const healthToday = <HealthCard key="health" today={today} health={health} />;
    const records = <RecordsCard key="records" today={today} trips={trips} car={car} tax={tax} assets={assets} />;
    const latestList = <LatestCard key="latest" today={today} latest={latest} />;

    // Real columns, not a grid with rows, so a short card leaves no hole beside a tall one. Built here
    // and not with CSS order, so the keyboard follows what is on screen.
    const columns = useSyncExternalStore(watchWidth, columnCount);
    const layouts: Record<number, ReactNode[][]> = {
        1: [[needsYou, comingUp, chart, whereItWent, accountList, latestList, healthToday, records]],
        2: [
            [needsYou, whereItWent, accountList, healthToday],
            [comingUp, chart, latestList, records],
        ],
        3: [
            [needsYou, whereItWent, healthToday],
            [comingUp, accountList],
            [chart, latestList, records],
        ],
    };

    return (
        <div className="home">
            <HomeHero today={today} overview={overview} bills={bills} accounts={accounts} />
            <div className="home-columns">
                {layouts[columns].map((cards, index) => (
                    <div key={index} className="home-column">
                        {cards}
                    </div>
                ))}
            </div>
        </div>
    );
}
