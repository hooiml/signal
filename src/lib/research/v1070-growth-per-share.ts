import type { ResearchSnapshot } from '../types/research-snapshot';
import type { businessQuality } from './business-quality';
import { annualReportingDates } from './metric-provenance';
import { annualShareChange } from './v10-financial-health';

type Annual = ReturnType<typeof businessQuality>['rows'][number];

function changes(before: number, after: number, priorShares: number, shares: number) {
    const prior = before / priorShares;
    const current = after / shares;
    const percent = before > 0 && after > 0;
    const company = percent ? (after - before) / before * 100 : after - before;
    const perShare = percent ? (current - prior) / prior * 100 : current - prior;
    // Hold this year's result constant and change only the denominator.
    const effect = priorShares === shares ? 0 : percent ? perShare - company : current - after / priorShares;
    if (![company, perShare, effect, prior, current].every(Number.isFinite)) return null;
    return { percent, company, perShare, effect, before, after, prior, current };
}

// Use the same latest-first annual rows and active split chart as Business quality.
export function growthPerShare(snapshot: ResearchSnapshot, rows: readonly Annual[]) {
    const f = snapshot.fundamentals;
    const dates = annualReportingDates(f).reverse();
    return rows.slice(0, -1).map((latest, index) => {
        const previous = rows[index + 1];
        const { row } = latest;
        const prior = previous.row;
        const period = { start: prior.reportingPeriod, end: row.reportingPeriod, currency: row.currency };
        if (period.end !== dates[index] || period.start !== dates[index + 1] || snapshot.quote.currency !== row.currency)
            return { ...period, issue: 'Needs consecutive annual statements and a matching quote currency' } as const;
        if (latest.shares?.basis !== 'diluted average')
            return { ...period, issue: 'Needs comparable diluted average shares for both years' } as const;
        const count = annualShareChange(snapshot, latest, previous);
        if (count.issue !== null) return { ...period, issue: count.issue } as const;
        const { before: priorShares, after: shares } = count;

        function measure(field: 'annualNetIncome' | 'freeCashFlow') {
            const key = field === 'annualNetIncome' ? 'income' : 'flow';
            const before = previous[key], after = latest[key];
            if (before == null || after == null || (index === 0 && after !== f[field])
                || f.annualCurrencyMismatches?.some(item => item.field === field
                    && (item.reportingPeriod === period.start || item.reportingPeriod === period.end))) return null;
            if (row.source === 'SEC EDGAR' && key === 'income'
                && (!row.netIncomeConcept || row.netIncomeConcept !== prior.netIncomeConcept)) return null;
            if (row.source === 'SEC EDGAR' && [prior, row].some(item => {
                const start = key === 'income' ? item.netIncomePeriodStart : item.cashFlowInputs?.operatingStart;
                return start !== item.secShare?.periodStart;
            })) return null;
            return changes(before, after, priorShares, shares);
        }

        return { ...period, issue: null, count, income: measure('annualNetIncome'), flow: measure('freeCashFlow') } as const;
    });
}
