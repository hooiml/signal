import type { ResearchSnapshot } from '../types/research-snapshot';
import { businessQuality } from './business-quality';
import { annualReportingDates, isAnnualShareSpan } from './metric-provenance';

type Annual = ReturnType<typeof businessQuality>['rows'][number];

function percent(value: number | null) {
    return value !== null && Number.isFinite(value) ? Number(value.toFixed(2)) : null;
}

function measure(label: string, latest: number | null, previous: number | null) {
    const current = percent(latest);
    const prior = percent(previous);
    const change = current !== null && prior !== null ? percent(current - prior) : null;
    return { label, current, prior, change };
}

function conversion({ row, income, flow }: Annual) {
    if (income === null || income <= 0 || flow === null
        || (row.source === 'SEC EDGAR' && row.netIncomePeriodStart !== row.cashFlowInputs?.operatingStart)) return null;
    return flow / income * 100;
}

function margin({ row }: Annual) {
    return row.annualRevenue !== null && row.annualRevenue > 0 ? row.operatingMarginPercent : null;
}

function annualPeriod({ row }: Annual) {
    return !row.netIncomePeriodStart || isAnnualShareSpan(row.netIncomePeriodStart, row.reportingPeriod);
}

function growth({ row }: Annual, previous: Annual | undefined) {
    const revenue = row.annualRevenue;
    const prior = previous?.row.annualRevenue;
    if (revenue === null || revenue < 0 || prior == null || prior <= 0
        || (row.comparisonRevenue !== undefined && row.comparisonRevenue !== prior)) return null;
    const calculated = Number(((revenue - prior) / prior * 100).toFixed(1));
    return calculated === row.revenueGrowthPercent ? calculated : null;
}

// Use consecutive reported years, never a calendar date or an EPS receipt, to roll the comparison forward.
export function earningsReview(snapshot: ResearchSnapshot, now: number) {
    const f = snapshot.fundamentals;
    const dates = annualReportingDates(f).reverse();
    const rows = businessQuality(snapshot, now).rows;
    const latest = rows[0];
    if (!latest || latest.row.reportingPeriod !== dates[0]) return null;

    function comparable(index: number) {
        const current = rows[index]?.row;
        const earlier = rows[index + 1];
        if (!current || !earlier || !annualPeriod(rows[index]) || !annualPeriod(earlier)
            || earlier.row.reportingPeriod !== dates[index + 1]
            || (current.netIncomePeriodStart && Date.parse(current.netIncomePeriodStart) - Date.parse(earlier.row.reportingPeriod) !== 86_400_000)
            || current.comparableAnnual === false || (current.comparisonPeriod !== undefined
                && current.comparisonPeriod !== earlier.row.reportingPeriod)) return undefined;
        return earlier;
    }

    const previous = comparable(0);
    const opening = previous && comparable(1);
    const { row } = latest;
    const revenueMatches = row.annualRevenue === f.annualRevenue;
    const aligned = previous && (row.source !== 'SEC EDGAR' || (row.netIncomePeriodStart && previous.row.netIncomePeriodStart));
    return {
        end: row.reportingPeriod, priorEnd: previous?.row.reportingPeriod, openingEnd: opening?.row.reportingPeriod,
        source: row.source, currency: row.currency,
        metrics: [
            measure('Operating margin', annualPeriod(latest) && revenueMatches && row.operatingMarginPercent === f.operatingMarginPercent
                ? margin(latest) : null, previous && aligned ? margin(previous) : null),
            measure('Revenue growth', revenueMatches && row.revenueGrowthPercent === f.revenueGrowthPercent
                ? growth(latest, previous) : null, previous ? growth(previous, opening) : null),
            measure('Cash conversion', latest.income === f.annualNetIncome && latest.flow === f.freeCashFlow
                ? conversion(latest) : null, previous && aligned ? conversion(previous) : null),
        ],
    };
}
