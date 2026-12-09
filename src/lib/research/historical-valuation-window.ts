import type { HistoricalValuationReport } from '../types/historical-valuation';

export type ValuationMetricKey = 'priceEarnings' | 'priceSales' | 'freeCashFlowYield';
export type ValuationWindow = 'all' | 3 | 5;

export function historicalValuationWindow(report: HistoricalValuationReport, metric: ValuationMetricKey, years: ValuationWindow) {
    const end = new Date(report.generatedAt).toISOString().slice(0, 10);
    let start: string | null = null;
    if (years !== 'all') {
        const cutoff = new Date(end);
        const month = cutoff.getUTCMonth();
        cutoff.setUTCFullYear(cutoff.getUTCFullYear() - years);
        // February 29 rolls into March in a non-leap cutoff year.
        if (cutoff.getUTCMonth() !== month) cutoff.setUTCDate(0);
        start = cutoff.toISOString().slice(0, 10);
    }

    const filings = report.observations.filter(obs => obs.filedAt <= end && (start === null || obs.filedAt >= start))
        .sort((a, b) => b.filedAt.localeCompare(a.filedAt) || b.id.localeCompare(a.id));
    const chronological = [...filings].reverse().flatMap(observation => {
        const value = observation[metric].value;
        return value === null || !Number.isFinite(value) ? [] : [{ observation, value }];
    });
    const sorted = chronological.map(item => item.value).sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    const stats = sorted.length ? {
        low: sorted[0],
        median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
        high: sorted[sorted.length - 1],
        maxMag: Math.max(1, ...sorted.map(value => Math.abs(value))),
    } : null;
    return { start, end, filings, chronological, stats };
}
