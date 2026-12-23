import { useCallback, useEffect, useState } from 'react';

export type TabId =
    | 'home'
    | 'cashflow'
    | 'calendar'
    | 'variable'
    | 'bills'
    | 'health'
    | 'healthCalendar'
    | 'workouts'
    | 'meals'
    | 'car'
    | 'assets'
    | 'tax'
    | 'budgets'
    | 'recurring'
    | 'loans'
    | 'interest'
    | 'mealGoals'
    | 'accounts'
    | 'trips'
    | 'scheduler'
    | 'profile';

export type SectionId = 'home' | 'money' | 'accounts' | 'health' | 'records' | 'settings';

const STORAGE_KEY = 'dashboard-active-tab';

/** The main menu, in order. A section's tabs are the pages listed across its top. */
export const SECTIONS: { id: SectionId; label: string; tabs: TabId[] }[] = [
    { id: 'home', label: 'Home', tabs: ['home'] },
    { id: 'money', label: 'Money', tabs: ['cashflow', 'calendar', 'variable', 'bills', 'budgets'] },
    { id: 'accounts', label: 'Accounts', tabs: ['accounts', 'loans', 'interest'] },
    { id: 'health', label: 'Health', tabs: ['health', 'healthCalendar', 'workouts', 'meals', 'mealGoals'] },
    { id: 'records', label: 'Records', tabs: ['trips', 'car', 'assets', 'tax'] },
    { id: 'settings', label: 'Settings', tabs: ['profile', 'scheduler'] },
];

/** Pages opened from another page instead of the tabs, and the tab that stays lit for them. */
const PARENT_TAB: Partial<Record<TabId, TabId>> = { recurring: 'bills' };

export const TAB_LABELS: Record<TabId, string> = {
    home: 'Home',
    cashflow: 'Overview',
    calendar: 'Calendar',
    variable: 'Categories',
    bills: 'Bills',
    health: 'Overview',
    healthCalendar: 'Day by day',
    workouts: 'Workouts',
    meals: 'Meals',
    car: 'Car',
    assets: 'Things I own',
    tax: 'Tax relief',
    budgets: 'Budgets',
    recurring: 'Manage bills',
    loans: 'Loans',
    interest: 'Interest',
    mealGoals: 'Meal goals',
    accounts: 'Accounts',
    trips: 'Trips',
    profile: 'Profile',
    scheduler: 'Daily jobs',
};

export function litTab(tab: TabId): TabId {
    return PARENT_TAB[tab] ?? tab;
}

export function sectionOf(tab: TabId) {
    return SECTIONS.find((section) => section.tabs.includes(litTab(tab))) ?? SECTIONS[0];
}

function asTab(value: string | null): TabId | null {
    return value && Object.hasOwn(TAB_LABELS, value) ? (value as TabId) : null;
}

/** The page in the address: "bills" in #bills and in #bills/2026-11. */
function hashTab(): TabId | null {
    return asTab(window.location.hash.slice(1).split('/')[0]);
}

/** What a link says about how to open its page: "2026-11" in #bills/2026-11. */
export function hashDetail(): string | null {
    return window.location.hash.split('/')[1] ?? null;
}

function readTab(): TabId {
    const fromAddress = hashTab();
    if (fromAddress) return fromAddress;
    try {
        return asTab(sessionStorage.getItem(STORAGE_KEY)) ?? 'home';
    } catch {
        return 'home';
    }
}

/** The open page, kept in the address (#bills) so Back, reload and bookmarks work. */
export function useSectionTab() {
    const [activeTab, setTab] = useState<TabId>(readTab);
    const [detail, setDetail] = useState(hashDetail);

    useEffect(() => {
        // Opened without a page in the address: add it, or Back would later lead Home instead of here.
        if (!hashTab()) window.history.replaceState(null, '', `#${readTab()}`);
        function onHashChange() {
            setTab(hashTab() ?? 'home');
            setDetail(hashDetail());
            window.scrollTo(0, 0);
        }
        window.addEventListener('hashchange', onHashChange);
        return () => window.removeEventListener('hashchange', onHashChange);
    }, []);

    useEffect(() => {
        try {
            sessionStorage.setItem(STORAGE_KEY, activeTab);
        } catch {
            // sessionStorage unavailable
        }
    }, [activeTab]);

    const setActiveTab = useCallback((tab: TabId) => {
        window.location.hash = tab;
    }, []);

    return { activeTab, detail, setActiveTab };
}
