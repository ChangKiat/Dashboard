import SchedulerSection from './components/SchedulerSection';
import { useCallback, useEffect, useState } from 'react';
import { fetchHealth, getAuthMe, logoutAuth, setPageAccount, type AuthUser } from './api';
import AppHeader from './components/AppHeader';
import AssetsSection from './components/AssetsSection';
import BudgetsSection from './components/BudgetsSection';
import CalendarSection from './components/CalendarSection';
import CashflowSection from './components/CashflowSection';
import HealthCalendarSection from './components/HealthCalendarSection';
import HealthSection from './components/HealthSection';
import CarServiceSection from './components/CarServiceSection';
import LoginGate from './components/LoginGate';
import MealsSection from './components/MealsSection';
import ProfileSection from './components/ProfileSection';
import SetupSection from './components/SetupSection';
import Sidebar from './components/Sidebar';
import TaxReliefSection from './components/TaxReliefSection';
import TripsSection from './components/TripsSection';
import VariableExpensesSection from './components/VariableExpensesSection';
import WorkoutsSection from './components/WorkoutsSection';
import { AmountVisibilityProvider } from './hooks/useAmountVisibility';
import { PaymentAccountsProvider } from './hooks/usePaymentAccounts';
import { RefreshProvider } from './hooks/useRefreshSignal';
import { useSectionTab, type TabId } from './hooks/useSectionTab';
import './App.css';

export default function App() {
    const { activeTab, setActiveTab } = useSectionTab();
    const [menuOpen, setMenuOpen] = useState(false);
    const closeMenu = useCallback(() => setMenuOpen(false), []);
    const openTab = useCallback(
        (tab: TabId) => {
            setActiveTab(tab);
            setMenuOpen(false);
            window.scrollTo(0, 0);
        },
        [setActiveTab]
    );
    const [authChecked, setAuthChecked] = useState(false);
    const [user, setUser] = useState<AuthUser | null>(null);
    const authenticated = user !== null;
    const dataAccess = user?.dataAccess === true;
    const [health, setHealth] = useState<{ ok: boolean; database: string; telegramUser: string } | null>(null);

    useEffect(() => {
        getAuthMe()
            .then((me) => {
                const signedIn = me.authenticated ? (me.user ?? null) : null;
                setPageAccount(signedIn?.email ?? null);
                setUser(signedIn);
            })
            .catch(() => setUser(null))
            .finally(() => setAuthChecked(true));
    }, []);

    useEffect(() => {
        if (!dataAccess) return;
        fetchHealth()
            .then(setHealth)
            .catch(() => setHealth({ ok: false, database: 'unreachable', telegramUser: 'unreachable' }));
    }, [dataAccess]);

    if (!authChecked) {
        return (
            <div className="app login-gate">
                <p className="subtitle">Checking session…</p>
            </div>
        );
    }

    if (!authenticated || !user) {
        return <LoginGate />;
    }

    const configWarning =
        health &&
        (!health.ok || health.telegramUser.includes('missing'));

    async function onLogout() {
        try {
            await logoutAuth();
        } finally {
            // A full reload, so nothing kept in memory reaches the next account on this browser.
            window.location.replace('/');
        }
    }

    // Signed up, but the data is not split per user yet (server hasDataAccess): profile only.
    if (!dataAccess) {
        return (
            <div className="app profile-only">
                <div className="banner warning">
                    Your account is set up. The dashboard itself is not open to new accounts yet, but you
                    can connect Telegram now so you are ready when it is.
                </div>
                <ProfileSection user={user} onUserChange={setUser} />
                <button type="button" className="btn-secondary" onClick={onLogout}>
                    Sign out
                </button>
            </div>
        );
    }

    return (
        <AmountVisibilityProvider>
            <RefreshProvider>
                <PaymentAccountsProvider>
                    <div className="app-shell">
                        <Sidebar active={activeTab} onChange={openTab} open={menuOpen} onClose={closeMenu} />
                        <div className="app">
                            <AppHeader
                                activeTab={activeTab}
                                onOpenMenu={() => setMenuOpen(true)}
                                menuOpen={menuOpen}
                                onLock={onLogout}
                            />

                            {configWarning && (
                                <div className="banner warning">
                                    API config issue: {health?.database}
                                    {health?.telegramUser.includes('missing') && ' · Set TELEGRAM_USER_ID in .env'}
                                </div>
                            )}

                            <main className="main">
                                {activeTab === 'cashflow' && <CashflowSection />}
                                {activeTab === 'calendar' && <CalendarSection />}
                                {activeTab === 'variable' && <VariableExpensesSection />}
                                {activeTab === 'health' && <HealthSection />}
                                {activeTab === 'healthCalendar' && <HealthCalendarSection />}
                                {activeTab === 'workouts' && <WorkoutsSection />}
                                {activeTab === 'meals' && <MealsSection />}
                                {activeTab === 'car' && <CarServiceSection />}
                                {activeTab === 'assets' && <AssetsSection />}
                                {activeTab === 'tax' && <TaxReliefSection />}
                                {activeTab === 'budgets' && <BudgetsSection />}
                                {activeTab === 'recurring' && <SetupSection view="recurring" />}
                                {activeTab === 'loans' && <SetupSection view="loans" />}
                                {activeTab === 'interest' && <SetupSection view="interest" />}
                                {activeTab === 'mealGoals' && <SetupSection view="mealGoals" />}
                                {activeTab === 'accounts' && <SetupSection view="accounts" />}
                                {activeTab === 'scheduler' && <SchedulerSection />}
                                {activeTab === 'trips' && <TripsSection />}
                                {activeTab === 'profile' && (
                                    <ProfileSection user={user} onUserChange={setUser} />
                                )}
                            </main>
                        </div>
                    </div>
                </PaymentAccountsProvider>
            </RefreshProvider>
        </AmountVisibilityProvider>
    );
}
