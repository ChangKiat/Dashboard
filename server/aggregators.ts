export function groupFixedExpensesByCategory(
    rows: { category: string; amount: number }[]
): { category: string; amount: number }[] {
    const totals = new Map<string, number>();
    for (const row of rows) {
        totals.set(row.category, (totals.get(row.category) ?? 0) + row.amount);
    }
    return [...totals.entries()]
        .map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount);
}

export type ExpenseTransactionRow = {
    id: number;
    date: string;
    createdAt: Date;
    amount: string;
    category: string;
    description: string;
    paymentMethod?: string | null;
    tripId?: number | null;
    tripLeg?: string | null;
    fxAmount?: string | null;
    fxCurrency?: string | null;
    fxRate?: string | null;
};

export function formatExpenseTransactions(rows: ExpenseTransactionRow[]) {
    return rows.map((row) => ({
        id: row.id,
        date: row.date,
        amount: parseFloat(row.amount),
        category: row.category,
        description: row.description,
    }));
}

export type ExpenseReimbursementRow = {
    id: number;
    source: string | null;
    amount: string;
    date?: string;
    category?: string;
    description?: string;
    paymentMethod?: string | null;
};

/** The Account transfer income an expense created (investment funding / moving money between accounts). */
export type ExpenseLinkedTransferRow = {
    id: number;
    date: string;
    amount: string;
    description: string;
    paymentMethod: string | null;
    fromPaymentMethod: string | null;
    transferFee: string | null;
};

export function enrichExpenseTransactions(
    rows: ExpenseTransactionRow[],
    reimbursedByExpenseId: Map<number, number>,
    reimbursementsByExpenseId: Map<number, ExpenseReimbursementRow[]>,
    fundingToByExpenseId?: Map<number, string>,
    transferByExpenseId?: Map<number, ExpenseLinkedTransferRow>
) {
    return rows.map((row) => {
        const grossAmount = parseFloat(row.amount);
        const reimbursed = reimbursedByExpenseId.get(row.id) || 0;
        const netAmount = Math.max(0, grossAmount - reimbursed);
        const reimbursements = (reimbursementsByExpenseId.get(row.id) || []).map((r) => ({
            id: r.id,
            source: r.source,
            amount: parseFloat(r.amount),
            date: r.date ?? null,
            category: r.category ?? null,
            description: r.description ?? null,
            paymentMethod: r.paymentMethod ?? null,
        }));
        const transfer = transferByExpenseId?.get(row.id);
        const linkedTransfer = transfer
            ? {
                  id: transfer.id,
                  date: transfer.date,
                  amount: parseFloat(transfer.amount),
                  description: transfer.description,
                  paymentMethod: transfer.paymentMethod,
                  fromPaymentMethod: transfer.fromPaymentMethod,
                  transferFee: transfer.transferFee != null ? parseFloat(transfer.transferFee) : null,
              }
            : null;
        return {
            id: row.id,
            date: row.date,
            createdAt: row.createdAt,
            amount: grossAmount,
            grossAmount,
            reimbursed,
            netAmount,
            category: row.category,
            description: row.description,
            paymentMethod: row.paymentMethod ?? null,
            toInvestmentAccount: fundingToByExpenseId?.get(row.id) ?? null,
            reimbursements,
            linkedTransfer,
            tripId: row.tripId ?? null,
            tripLeg: row.tripLeg ?? null,
            fxAmount: row.fxAmount != null ? parseFloat(row.fxAmount) : null,
            fxCurrency: row.fxCurrency ?? null,
            fxRate: row.fxRate != null ? parseFloat(row.fxRate) : null,
        };
    });
}

export function groupExpensesByDate(
    rows: { date: string; amount: string; category: string }[]
) {
    const byDate: Record<string, { total: number; byCategory: Record<string, number> }> = {};

    for (const row of rows) {
        if (!byDate[row.date]) {
            byDate[row.date] = { total: 0, byCategory: {} };
        }
        const amount = parseFloat(row.amount);
        byDate[row.date].total += amount;
        const cat = row.category;
        byDate[row.date].byCategory[cat] = (byDate[row.date].byCategory[cat] || 0) + amount;
    }

    return byDate;
}

export type IncomeTransactionRow = {
    id: number;
    date: string;
    createdAt: Date;
    amount: string;
    category: string;
    description: string;
    source: string | null;
    expenseId: number | null;
    paymentMethod?: string | null;
    fromPaymentMethod?: string | null;
    transferFee?: string | null;
};

export function formatIncomeTransactions(rows: IncomeTransactionRow[]) {
    return rows.map((row) => ({
        id: row.id,
        date: row.date,
        createdAt: row.createdAt,
        amount: parseFloat(row.amount),
        category: row.category,
        description: row.description,
        source: row.source,
        expenseId: row.expenseId,
        paymentMethod: row.paymentMethod ?? null,
        fromPaymentMethod: row.fromPaymentMethod ?? null,
        transferFee:
            row.transferFee != null && row.transferFee !== ''
                ? parseFloat(row.transferFee)
                : null,
    }));
}

export function groupIncomesByDate(
    rows: { date: string; amount: string; category: string }[]
) {
    const byDate: Record<string, { total: number; byCategory: Record<string, number> }> = {};

    for (const row of rows) {
        if (row.category === 'Account transfer') continue;
        if (!byDate[row.date]) {
            byDate[row.date] = { total: 0, byCategory: {} };
        }
        const amount = parseFloat(row.amount);
        byDate[row.date].total += amount;
        const cat = row.category;
        byDate[row.date].byCategory[cat] = (byDate[row.date].byCategory[cat] || 0) + amount;
    }

    return byDate;
}

export function groupExpensesByDateNet(
    rows: { date: string; amount: string; category: string; id: number; tripLeg?: string | null }[],
    reimbursedByExpenseId: Map<number, number>
) {
    const byDate: Record<string, { total: number; byCategory: Record<string, number> }> = {};

    for (const row of rows) {
        if (row.tripLeg === 'fund') continue;
        if (!byDate[row.date]) {
            byDate[row.date] = { total: 0, byCategory: {} };
        }
        const gross = parseFloat(row.amount);
        const reimbursed = reimbursedByExpenseId.get(row.id) || 0;
        const net = Math.max(0, gross - reimbursed);
        byDate[row.date].total += net;
        const cat = row.category;
        byDate[row.date].byCategory[cat] = (byDate[row.date].byCategory[cat] || 0) + net;
    }

    return byDate;
}

export type WorkoutRow = {
    id?: number;
    date: string;
    exercise: string;
    sets: number | null;
    reps: number | null;
    weightKg: number | null;
    weightsKgText?: string | null;
    durationMin: number | null;
    notes: string | null;
    caloriesBurned: number | null;
    fatBurnG: number | null;
    sessionId?: string | null;
    sessionLabel?: string | null;
    supersetGroup?: number | null;
};

export type PersonalRecord = {
    exercise: string;
    weightKg: number;
    reps: number | null;
    sets: number | null;
    date: string;
};

export function groupWorkoutsByDate(
    rows: Pick<WorkoutRow, 'date' | 'exercise' | 'sets' | 'sessionId'>[]
) {
    const byDate: Record<string, { rows: Pick<WorkoutRow, 'date' | 'exercise' | 'sets' | 'sessionId'>[] }> =
        {};

    for (const row of rows) {
        if (!byDate[row.date]) {
            byDate[row.date] = { rows: [] };
        }
        byDate[row.date].rows.push(row);
    }

    const result: Record<string, { sessionCount: number; totalSets: number; exercises: string[] }> =
        {};

    for (const [date, { rows: dayRows }] of Object.entries(byDate)) {
        const sessionIds = new Set<string>();
        let sessionCount = 0;
        let totalSets = 0;
        const exercises: string[] = [];

        for (const row of dayRows) {
            totalSets += row.sets ?? 0;
            exercises.push(row.exercise);
            if (row.sessionId) {
                sessionIds.add(row.sessionId);
            } else {
                sessionCount += 1;
            }
        }
        sessionCount += sessionIds.size;

        result[date] = { sessionCount, totalSets, exercises };
    }

    return result;
}

export function computePersonalRecords(rows: WorkoutRow[]): {
    prs: PersonalRecord[];
    heaviest: PersonalRecord | null;
} {
    const bestByExercise: Record<string, PersonalRecord> = {};

    for (const row of rows) {
        if (row.weightKg == null) continue;

        const existing = bestByExercise[row.exercise];
        if (
            !existing ||
            row.weightKg > existing.weightKg ||
            (row.weightKg === existing.weightKg && row.date > existing.date)
        ) {
            bestByExercise[row.exercise] = {
                exercise: row.exercise,
                weightKg: row.weightKg,
                reps: row.reps,
                sets: row.sets,
                date: row.date,
            };
        }
    }

    const prs = Object.values(bestByExercise).sort((a, b) => b.weightKg - a.weightKg);
    return { prs, heaviest: prs[0] ?? null };
}

export function formatWorkoutEntries(rows: WorkoutRow[]) {
    return rows.map((row) => ({
        id: row.id,
        date: row.date,
        exercise: row.exercise,
        sets: row.sets,
        reps: row.reps,
        weightKg: row.weightKg,
        weightsKg: row.weightsKgText ?? null,
        durationMin: row.durationMin,
        notes: row.notes,
        caloriesBurned: row.caloriesBurned,
        fatBurnG: row.fatBurnG,
        sessionId: row.sessionId ?? null,
        sessionLabel: row.sessionLabel ?? null,
        supersetGroup: row.supersetGroup ?? null,
    }));
}

export function countExercises(
    rows: { exercise: string; weightKg: number | null; date: string }[]
) {
    const counts: Record<string, number> = {};
    const weightTrend: Record<string, { date: string; weightKg: number }[]> = {};

    for (const row of rows) {
        counts[row.exercise] = (counts[row.exercise] || 0) + 1;
        if (row.weightKg != null) {
            if (!weightTrend[row.exercise]) weightTrend[row.exercise] = [];
            weightTrend[row.exercise].push({ date: row.date, weightKg: row.weightKg });
        }
    }

    const top = Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([exercise, count]) => ({ exercise, count }));

    for (const key of Object.keys(weightTrend)) {
        weightTrend[key].sort((a, b) => a.date.localeCompare(b.date));
    }

    return { top, weightTrend };
}
