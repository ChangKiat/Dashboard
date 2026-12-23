import { useEffect, useRef } from 'react';
import { useAmountVisibility } from '../hooks/useAmountVisibility';
import { useRefreshControl } from '../hooks/useRefreshSignal';
import { litTab, sectionOf, TAB_LABELS, type TabId } from '../hooks/useSectionTab';
import { useTheme } from '../hooks/useTheme';
import { EyeIcon, EyeOffIcon, LockIcon, MoonIcon, RefreshIcon, SettingsIcon, SunIcon } from './icons';

interface Props {
    activeTab: TabId;
    onLock: () => void;
}

export default function AppHeader({ activeTab, onLock }: Props) {
    const { theme, toggleTheme } = useTheme();
    const { hidden, toggleHidden } = useAmountVisibility();
    const { refreshing, requestRefresh } = useRefreshControl();
    const section = sectionOf(activeTab);
    const tabsRef = useRef<HTMLElement>(null);

    // On a phone the tabs scroll sideways: keep the open one in view.
    useEffect(() => {
        const tabs = tabsRef.current;
        const open = tabs?.querySelector<HTMLElement>('[aria-current]');
        if (tabs && open) tabs.scrollLeft = open.offsetLeft - (tabs.clientWidth - open.offsetWidth) / 2;
    }, [activeTab]);

    return (
        <header className="page-head">
            <div className="page-head-row">
                <h1>{section.label}</h1>
                <div className="page-head-controls">
                    <button
                        type="button"
                        className="icon-btn"
                        aria-label="Hide amounts"
                        aria-pressed={hidden}
                        title={hidden ? 'Show amounts' : 'Hide amounts'}
                        onClick={toggleHidden}
                    >
                        {hidden ? <EyeOffIcon /> : <EyeIcon />}
                    </button>
                    <button
                        type="button"
                        className="icon-btn"
                        aria-label={theme === 'dark' ? 'Switch to warm theme' : 'Switch to dark theme'}
                        title={theme === 'dark' ? 'Warm theme' : 'Dark theme'}
                        onClick={toggleTheme}
                    >
                        {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
                    </button>
                    <button
                        type="button"
                        className="icon-btn"
                        aria-label={refreshing ? 'Refreshing' : 'Refresh'}
                        title="Refresh"
                        onClick={requestRefresh}
                        disabled={refreshing}
                    >
                        <RefreshIcon className={refreshing ? 'spin' : undefined} />
                    </button>
                    <button type="button" className="icon-btn" aria-label="Sign out" title="Sign out" onClick={onLock}>
                        <LockIcon />
                    </button>
                    <a className="icon-btn page-head-settings" href="#profile" aria-label="Settings" title="Settings">
                        <SettingsIcon />
                    </a>
                </div>
            </div>
            {section.tabs.length > 1 && (
                <nav ref={tabsRef} className="subtabs" aria-label={`${section.label} pages`}>
                    {section.tabs.map((tab) => (
                        <a key={tab} href={`#${tab}`} aria-current={litTab(activeTab) === tab ? 'page' : undefined}>
                            {TAB_LABELS[tab]}
                        </a>
                    ))}
                </nav>
            )}
        </header>
    );
}
