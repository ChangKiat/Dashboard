import { loadExpenseCategories } from '../agent/config/expenseCategories';
import { loadPaymentAccounts } from '../agent/config/paymentMethods';
import { perUser } from '../agent/db/owner';

const loading = perUser<{ done?: Promise<unknown> }>(() => ({}));

/**
 * Loads the current user's accounts and categories once. Without them every category resolves to
 * "Other" and every account to none, so requests wait for it. A failed load is retried next time.
 */
export async function ensureFinanceCaches(): Promise<void> {
    const state = loading();
    state.done ??= Promise.all([loadExpenseCategories(), loadPaymentAccounts()]).catch((error) => {
        state.done = undefined;
        throw error;
    });
    await state.done;
}
