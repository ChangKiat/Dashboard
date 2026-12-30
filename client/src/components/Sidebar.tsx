import type { ReactNode } from 'react';
import { SECTIONS, sectionOf, type SectionId, type TabId } from '../hooks/useSectionTab';
import { ActivityIcon, CardIcon, HomeIcon, ReceiptIcon, SettingsIcon, WalletIcon } from './icons';

const SECTION_ICONS: Record<SectionId, ReactNode> = {
    home: <HomeIcon />,
    money: <WalletIcon />,
    accounts: <CardIcon />,
    health: <ActivityIcon />,
    records: <ReceiptIcon />,
    settings: <SettingsIcon />,
};

interface Props {
    active: TabId;
    /** The Add button, first in the menu on wide screens and floating on narrow ones. */
    addButton: ReactNode;
}

/** The main menu: down the left side on wide screens, along the bottom on narrow ones. */
export default function Sidebar({ active, addButton }: Props) {
    const current = sectionOf(active).id;
    return (
        <aside className="nav">
            <span className="nav-brand">
                <img src="/kira.svg" alt="" width={34} height={34} />
                Kira
            </span>
            <div className="nav-add">{addButton}</div>
            <nav className="nav-items" aria-label="Main menu">
                {SECTIONS.map((section) => (
                    <a
                        key={section.id}
                        href={`#${section.tabs[0]}`}
                        className={`nav-item nav-item--${section.id}`}
                        aria-current={current === section.id ? 'page' : undefined}
                    >
                        {SECTION_ICONS[section.id]}
                        {section.label}
                    </a>
                ))}
            </nav>
        </aside>
    );
}
