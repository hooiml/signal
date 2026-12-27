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
