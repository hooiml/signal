import type { ResearchQuarterly } from '../types/research-snapshot';

// A plausible duration alone cannot establish the opening day of last fiscal year.
export function matchCashEarnings(
    priorCash: { start: string; value: number },
    previousYear: readonly { start: string }[],
    currentNetIncome: number | null,
    priorNetIncome: number | null,
): ResearchQuarterly['cashComparison'] {
    if (currentNetIncome === null || priorNetIncome === null || !previousYear.length
        || previousYear.some(row => row.start !== priorCash.start)) return;
    return { currentNetIncome, priorStart: priorCash.start, priorOperatingCash: priorCash.value, priorNetIncome };
}

export function cashConversionPercent(operatingCash: number, netIncome: number) {
    if (netIncome <= 0) return null;
    const percent = operatingCash / netIncome * 100;
    return Number.isFinite(percent) ? percent : null;
}

// The snapshot matches income to cash within each filing. For dollar changes,
// also require equal durations across years, even for a 52/53-week calendar.
export function cashEarningsChanges(quarterly: ResearchQuarterly) {
    const { current, prior, operatingCashYtd: cash, cashComparison: comparison } = quarterly;
    if (!cash || !comparison || !prior) return null;
    const { priorStart, priorOperatingCash, currentNetIncome, priorNetIncome } = comparison;
    if (Date.parse(current.end) - Date.parse(cash.start) !== Date.parse(prior.end) - Date.parse(priorStart)
        || ![cash.value, priorOperatingCash, currentNetIncome, priorNetIncome].every(Number.isFinite)) return null;

    const cashChange = cash.value - priorOperatingCash;
    const incomeChange = currentNetIncome - priorNetIncome;
    const currentGap = cash.value - currentNetIncome;
    const priorGap = priorOperatingCash - priorNetIncome;
    const gapChange = currentGap - priorGap;
    if (![cashChange, incomeChange, currentGap, priorGap, gapChange].every(Number.isFinite)) return null;
    const opposite = (cashChange > 0 && incomeChange < 0) || (cashChange < 0 && incomeChange > 0);
    return { cashChange, incomeChange, currentGap, priorGap, gapChange, opposite };
}
