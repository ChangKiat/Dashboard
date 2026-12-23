import type { PaymentAccount, PaymentAccountType } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import AccountIcon from '../AccountIcon';
import HomeCard from './HomeCard';
import type { CardData } from './useCardData';

const GROUPS: { type: PaymentAccountType; title: string }[] = [
    { type: 'account', title: 'Cash' },
    { type: 'credit', title: 'Cards' },
    { type: 'investment', title: 'Investments' },
];

/** The same figure as the row on the Accounts page. */
function amountOf(account: PaymentAccount): number {
    if (account.accountType === 'credit') return account.amountOwed ?? 0;
    if (account.accountType === 'investment') return account.nav ?? account.balance ?? 0;
    return account.balance ?? 0;
}

/** `accounts` holds the active ones only. */
export default function AccountsCard({ accounts }: { accounts: CardData<PaymentAccount[]> }) {
    const formatMYR = useFormatMYR();
    const groups = GROUPS.map((group) => ({
        ...group,
        rows: (accounts.data ?? [])
            .filter((account) => account.accountType === group.type)
            .sort((a, b) => amountOf(b) - amountOf(a)),
    })).filter((group) => group.rows.length > 0);

    function detail(account: PaymentAccount) {
        if (account.accountType === 'credit' && account.creditLimit && account.availableCredit != null) {
            return `${formatMYR(account.availableCredit)} left to use`;
        }
        if (account.accountType === 'account' && account.fdLocked && account.available != null) {
            return `${formatMYR(account.available)} free to use`;
        }
        return null;
    }

    return (
        <HomeCard title="Accounts" link={{ tab: 'accounts', label: 'All accounts' }} sources={[accounts]}>
            {accounts.data && groups.length === 0 && (
                <p className="home-empty">No accounts yet. Add one on the Accounts page.</p>
            )}
            {groups.map((group) => {
                const owed = group.type === 'credit' ? ' owed' : '';
                return (
                    <div key={group.type} className="home-day">
                        <h3>
                            <span>{group.title}</span>
                            <span>
                                {formatMYR(group.rows.reduce((sum, account) => sum + amountOf(account), 0))}
                                {owed}
                            </span>
                        </h3>
                        <ul className="home-lines">
                            {group.rows.map((account) => (
                                <li key={account.id}>
                                    <span className="home-account">
                                        <AccountIcon name={account.name} accountType={account.accountType} />
                                        <span>
                                            {account.name}
                                            {detail(account) && <span className="home-sub">{detail(account)}</span>}
                                        </span>
                                    </span>
                                    <span className={amountOf(account) < 0 && !owed ? 'home-amount home-bad' : 'home-amount'}>
                                        {formatMYR(amountOf(account))}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                );
            })}
        </HomeCard>
    );
}
