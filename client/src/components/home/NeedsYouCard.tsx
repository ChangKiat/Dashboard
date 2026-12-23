import { useState } from 'react';
import type { BillsTimeline, ExpenseOverviewResponse, TaxReliefOverview } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import type { TabId } from '../../hooks/useSectionTab';
import HomeCard from './HomeCard';
import { plural, shortDate } from './homeDates';
import type { CardData } from './useCardData';

const SHOWN = 6;

interface Item {
    key: string;
    tab: TabId;
    /** After the page in the link: the month or period to open it on. */
    on?: string;
    title: string;
    sub: string;
    action: string;
}

interface Props {
    bills: CardData<BillsTimeline>;
    lastBills: CardData<BillsTimeline>;
    overview: CardData<ExpenseOverviewResponse>;
    tax: CardData<TaxReliefOverview>;
}

/** Things only the owner can settle: missed bills, then prices to check, then cards to pay, then budgets, then receipts. */
export default function NeedsYouCard({ bills, lastBills, overview, tax }: Props) {
    const formatMYR = useFormatMYR();
    const [showAll, setShowAll] = useState(false);

    const newestFirst = [...(bills.data?.bills ?? []), ...(lastBills.data?.bills ?? [])].sort((a, b) => b.date.localeCompare(a.date));
    const missing = newestFirst
        .filter((bill) => bill.status === 'missing')
        .map((bill): Item => ({
            key: `bill-${bill.billId}-${bill.date}`,
            tab: 'bills',
            on: bill.date.slice(0, 7),
            title: `${bill.description} has no payment yet`,
            sub: `Was due ${shortDate(bill.date)}, ${formatMYR(bill.amount)}`,
            action: 'Log it',
        }));
    const confirm = newestFirst
        .filter((bill) => bill.status === 'confirm')
        .map((bill): Item => ({
            key: `bill-${bill.billId}-${bill.date}`,
            tab: 'bills',
            on: bill.date.slice(0, 7),
            title: `How much was ${bill.description} in RM?`,
            sub: `Charged ${shortDate(bill.paidDate ?? bill.date)}, about ${formatMYR(bill.amount)}`,
            action: 'Enter amount',
        }));
    // Each card's latest closed statement, while something is left to pay on it. Late and soonest first.
    const cards = [...(bills.data?.statements ?? []), ...(lastBills.data?.statements ?? [])]
        .filter((card) => card.status === 'late' || card.status === 'due')
        .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || b.left - a.left)
        .map((card): Item => ({
            key: `card-${card.accountId}`,
            tab: 'accounts',
            on: `${card.accountId}.${card.period}`,
            title: `${card.name} statement to pay`,
            sub: `${formatMYR(card.left)}${
                card.dueDate ? `, ${card.status === 'late' ? 'was due' : 'by'} ${shortDate(card.dueDate)}` : `, closed ${shortDate(card.closeDate)}`
            }`,
            action: 'Check and pay',
        }));
    // A category with no budget set is not a warning, so it is left out here.
    const over = (overview.data?.variable ?? [])
        .filter((row) => row.monthlyBudget > 0 && row.spending > row.monthlyBudget)
        .sort((a, b) => b.spending - b.monthlyBudget - (a.spending - a.monthlyBudget))
        .map((row): Item => ({
            key: `over-${row.category}`,
            tab: 'variable',
            on: 'month',
            title: `${row.category} is over budget`,
            sub: `By ${formatMYR(row.spending - row.monthlyBudget)}, budget ${formatMYR(row.monthlyBudget)}`,
            action: 'See why',
        }));
    const noReceipt = tax.data?.summary.missingReceiptCount ?? 0;
    const receipts: Item[] =
        noReceipt > 0
            ? [
                  {
                      key: 'tax',
                      tab: 'tax',
                      title: `${plural(noReceipt, 'tax claim')} without a receipt`,
                      sub: `Tax relief ${tax.data?.year}`,
                      action: 'Add',
                  },
              ]
            : [];

    const items = [...missing, ...confirm, ...cards, ...over, ...receipts];
    const shown = showAll ? items : items.slice(0, SHOWN);
    const sources = [bills, lastBills, overview, tax];
    const allLoaded = sources.every((source) => source.data !== null);

    return (
        <HomeCard title="Needs you" sources={sources}>
            {items.length === 0 && allLoaded && <p className="home-empty">All caught up. Nothing needs you now.</p>}
            {items.length > 0 && (
                <ul className="home-rows">
                    {shown.map((item) => (
                        <li key={item.key}>
                            <a className="home-row" href={`#${item.tab}${item.on ? `/${item.on}` : ''}`}>
                                <span className="home-row-text">
                                    <span>{item.title}</span>
                                    <span className="home-soft">{item.sub}</span>
                                </span>
                                <span className="home-pill">{item.action}</span>
                            </a>
                        </li>
                    ))}
                </ul>
            )}
            {items.length > SHOWN && (
                <button
                    type="button"
                    className="home-action"
                    aria-expanded={showAll}
                    onClick={() => setShowAll((open) => !open)}
                >
                    {showAll ? 'Show less' : `and ${items.length - SHOWN} more`}
                </button>
            )}
        </HomeCard>
    );
}
