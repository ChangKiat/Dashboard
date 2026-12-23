import type { ReactNode, SVGProps } from 'react';

type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number };

function Icon({ size = 20, children, ...rest }: IconProps & { children: ReactNode }) {
    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
            {...rest}
        >
            {children}
        </svg>
    );
}

export function UserIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21a8 8 0 0 1 16 0" />
        </Icon>
    );
}

export function MenuIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M4 6h16M4 12h16M4 18h16" />
        </Icon>
    );
}

export function LockIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </Icon>
    );
}

export function RefreshIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" />
            <path d="M3 21v-5h5" />
            <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" />
            <path d="M21 3v5h-5" />
        </Icon>
    );
}

export function SunIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </Icon>
    );
}

export function MoonIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        </Icon>
    );
}

export function EyeIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
        </Icon>
    );
}

export function EyeOffIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M3 3l18 18" />
            <path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1" />
            <path d="M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
            <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
        </Icon>
    );
}

export function ChevronLeftIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="m15 18-6-6 6-6" />
        </Icon>
    );
}

export function ChevronRightIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="m9 18 6-6-6-6" />
        </Icon>
    );
}

export function InfoIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v5M12 8h.01" />
        </Icon>
    );
}

export function WalletIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v3" />
            <path d="M3 5v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3" />
            <path d="M21 12h-4a2 2 0 0 0 0 4h4z" />
        </Icon>
    );
}

export function IncomeIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M12 3v12" />
            <path d="m7 10 5 5 5-5" />
            <path d="M5 21h14" />
        </Icon>
    );
}

export function TrendUpIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="m3 17 6-6 4 4 8-8" />
            <path d="M14 7h7v7" />
        </Icon>
    );
}

export function PlusIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M12 5v14M5 12h14" />
        </Icon>
    );
}

export function ClockIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
        </Icon>
    );
}

export function CalendarIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M3 10h18M8 3v4M16 3v4" />
        </Icon>
    );
}

export function CalendarCheckIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M3 10h18M8 3v4M16 3v4M9 15l2 2 4-4" />
        </Icon>
    );
}

export function FlameIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M12 22c4 0 7-2.7 7-6.8 0-3.4-2.2-5.6-3.8-7.6-.5 1.6-1.4 2.6-2.6 3.1C12.9 7.6 11.6 4.6 9 2c.3 3.1-1.2 5.2-2.7 7C4.9 10.6 5 12.4 5 15.2 5 19.3 8 22 12 22z" />
        </Icon>
    );
}

export function BarsIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M4 6h10M4 12h16M4 18h7" />
        </Icon>
    );
}

export function TrashIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
        </Icon>
    );
}

export function UnlinkIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M9 17H7a5 5 0 0 1 0-10h2M15 7h2a5 5 0 0 1 3.5 8.5M8 12h3M3 3l18 18" />
        </Icon>
    );
}

export function CloseIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M6 6l12 12M18 6 6 18" />
        </Icon>
    );
}

export function ActivityIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
        </Icon>
    );
}

export function BoxIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M21 8 12 3 3 8v8l9 5 9-5z" />
            <path d="M3 8l9 5 9-5M12 13v8" />
        </Icon>
    );
}

export function CarIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M19 17h2v-4l-2.5-5h-13L3 13v4h2" />
            <circle cx="7" cy="17" r="2" />
            <circle cx="17" cy="17" r="2" />
            <path d="M9 17h6M3 13h18" />
        </Icon>
    );
}

export function ReceiptIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z" />
            <path d="M9 8h6M9 12h6M9 16h3" />
        </Icon>
    );
}

export function PieIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M21 13A9 9 0 1 1 11 3v10z" />
            <path d="M15 3.5A9 9 0 0 1 20.5 9H15z" />
        </Icon>
    );
}

export function RepeatIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="m17 2 4 4-4 4" />
            <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
            <path d="m7 22-4-4 4-4" />
            <path d="M21 13v1a4 4 0 0 1-4 4H3" />
        </Icon>
    );
}

export function CoinsIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <circle cx="9" cy="9" r="6" />
            <path d="M18.1 10.4a6 6 0 1 1-7.7 7.7" />
            <path d="M9 6.5v5M7.5 8h2.5" />
        </Icon>
    );
}

export function PercentIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M19 5 5 19" />
            <circle cx="6.5" cy="6.5" r="2.5" />
            <circle cx="17.5" cy="17.5" r="2.5" />
        </Icon>
    );
}

export function UtensilsIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M4 3v7a3 3 0 0 0 6 0V3M7 3v18" />
            <path d="M18 21V3c-2 0-4 2-4 6v4h4" />
        </Icon>
    );
}

export function CardIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <rect x="2" y="5" width="20" height="14" rx="2" />
            <path d="M2 10h20M6 15h4" />
        </Icon>
    );
}

export function PlaneIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />
        </Icon>
    );
}

export function BankIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M3 21h18M5 21V10M19 21V10M9 21V10M15 21V10" />
            <path d="M12 3 3 8h18z" />
        </Icon>
    );
}

export function CoffeeIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M17 8h1a4 4 0 0 1 0 8h-1" />
            <path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" />
            <path d="M6 2v3M10 2v3M14 2v3" />
        </Icon>
    );
}

export function TicketIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M3 9a3 3 0 0 0 0 6v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3a3 3 0 0 1 0-6V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z" />
            <path d="M13 5v2M13 11v2M13 17v2" />
        </Icon>
    );
}

export function ShoppingBagIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
            <path d="M3 6h18M16 10a4 4 0 0 1-8 0" />
        </Icon>
    );
}

export function ShieldIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </Icon>
    );
}

export function BoltIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M13 2 3 14h9l-1 8 10-12h-9z" />
        </Icon>
    );
}

export function HeartIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z" />
        </Icon>
    );
}

export function TagIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M12 2H2v10l9.3 9.3a2 2 0 0 0 2.8 0l7.2-7.2a2 2 0 0 0 0-2.8z" />
            <path d="M7 7h.01" />
        </Icon>
    );
}

export function DumbbellIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M6.5 6.5l11 11M21 21l-1-1M3 3l1 1M18 22l4-4M2 6l4-4M3 10l7-7M14 21l7-7" />
        </Icon>
    );
}

export function ScaleIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <circle cx="12" cy="5" r="3" />
            <path d="M6.5 8a2 2 0 0 0-1.9 1.5L2.1 18.5A2 2 0 0 0 4 21h16a2 2 0 0 0 1.9-2.5L19.4 9.5A2 2 0 0 0 17.5 8z" />
        </Icon>
    );
}

export function FootprintsIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M4 16v-2.4C4 11.5 3 10.5 3 8c0-2.7 1.5-6 4.5-6C9.4 2 10 3.8 10 5.5c0 3.1-2 5.7-2 8.7V16a2 2 0 1 1-4 0z" />
            <path d="M20 20v-2.4c0-2.1 1-3.1 1-5.6 0-2.7-1.5-6-4.5-6C14.6 6 14 7.8 14 9.5c0 3.1 2 5.7 2 8.7V20a2 2 0 1 0 4 0z" />
            <path d="M16 17h4M4 13h4" />
        </Icon>
    );
}

export function TrophyIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16" />
            <path d="M10 14.7V17c0 .6-.5 1-1 1.2C7.9 18.8 7 20.2 7 22M14 14.7V17c0 .6.5 1 1 1.2 1.1.6 2 2 2 3.8" />
            <path d="M18 2H6v7a6 6 0 0 0 12 0z" />
        </Icon>
    );
}

export function TargetIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <circle cx="12" cy="12" r="10" />
            <circle cx="12" cy="12" r="6" />
            <circle cx="12" cy="12" r="2" />
        </Icon>
    );
}

export function HomeIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="m3 11 9-8 9 8" />
            <path d="M5 9.5V21h5v-6h4v6h5V9.5" />
        </Icon>
    );
}

export function SettingsIcon(props: IconProps) {
    return (
        <Icon {...props}>
            <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
            <circle cx="16" cy="7" r="3" />
            <circle cx="8" cy="17" r="3" />
        </Icon>
    );
}
