import type { ExpenseTransaction, IncomeTransaction } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import CategoryIcon from '../CategoryIcon';
import HomeCard from './HomeCard';
import { dayLabel } from './homeDates';
import type { CardData } from './useCardData';

export interface HomeEntry {
    key: string;
    date: string;
    createdAt: string;
    description: string;
    category: string;
    amount: number;
    /** move: the money stayed with the owner, so it is neither in nor out. */
    kind: 'in' | 'out' | 'move';
    note?: string;
}

/** Expenses and income together, newest first. */
export function latestEntries(expenses: ExpenseTransaction[], incomes: IncomeTransaction[], count: number): HomeEntry[] {
    const out = expenses.map((row): HomeEntry => {
        // Paid from trip money that already counted as spent when it was exchanged.
        const fromTripMoney = row.tripLeg === 'fund';
        return {
            key: `expense-${row.id}`,
            date: row.date,
            createdAt: row.createdAt,
            description: row.description || row.category,
            category: row.category,
            amount: row.amount,
            kind: fromTripMoney ? 'move' : 'out',
            note: fromTripMoney ? 'from trip money' : undefined,
        };
    });
    const into = incomes
        // The transfer an expense made (money put into an investment) is already there as that expense.
        .filter((row) => row.category !== 'Account transfer' || row.expenseId === null)
        .map((row): HomeEntry => {
            const transfer = row.category === 'Account transfer';
            return {
                key: `income-${row.id}`,
                date: row.date,
                createdAt: row.createdAt,
                description: row.description || row.category,
                category: row.category,
                amount: row.amount,
                kind: transfer ? 'move' : 'in',
                note: transfer
                    ? row.fromPaymentMethod && row.paymentMethod
                        ? `${row.fromPaymentMethod} to ${row.paymentMethod}`
                        : 'between your accounts'
                    : undefined,
            };
        });
    return [...out, ...into]
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        .slice(0, count);
}

const SIGN = { in: '+', out: '−', move: '' };

export default function LatestCard({ today, latest }: { today: string; latest: CardData<HomeEntry[]> }) {
    const formatMYR = useFormatMYR();
    return (
        <HomeCard title="Latest" link={{ tab: 'calendar', label: 'Calendar' }} sources={[latest]}>
            {latest.data?.length === 0 && (
                <p className="home-empty">Nothing logged this month or last month.</p>
            )}
            {latest.data && latest.data.length > 0 && (
                <ul className="home-rows">
                    {latest.data.map((entry) => (
                        <li key={entry.key} className="home-row">
                            <CategoryIcon category={entry.category} size="sm" />
                            <span className="home-row-text">
                                <span>{entry.description}</span>
                                <span className="home-soft">
                                    {dayLabel(entry.date, today)} · {entry.category}
                                    {entry.note && ` · ${entry.note}`}
                                </span>
                            </span>
                            <span className={`home-amount${entry.kind === 'in' ? ' home-in' : entry.kind === 'move' ? ' home-soft' : ''}`}>
                                {SIGN[entry.kind]}
                                {formatMYR(entry.amount)}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </HomeCard>
    );
}
