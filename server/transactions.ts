import { desc } from 'drizzle-orm';
import { requireDb } from '../agent/db/client';
import { ownedBy } from '../agent/db/owner';
import { expenses, incomes } from '../agent/db/schema';
import { listInvestedExpenseIds } from '../agent/services/investmentPortfolioService';

/** Everything account balances and statements are worked out from. */
export async function loadAllTransactions() {
    const db = requireDb();
    const [expenseRows, incomeRows, investedExpenseIds] = await Promise.all([
        db.select().from(expenses).where(ownedBy(expenses)).orderBy(desc(expenses.date), desc(expenses.id)),
        db.select().from(incomes).where(ownedBy(incomes)).orderBy(desc(incomes.date), desc(incomes.id)),
        listInvestedExpenseIds(),
    ]);
    return { expenseRows, incomeRows, investedExpenseIds };
}
