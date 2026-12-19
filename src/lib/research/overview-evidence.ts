import { parseMarketReportDate } from '../market-observation-date';
import type { ResearchSnapshot } from '../types/research-snapshot';
import { assessCurrentResearch } from './current-assessment';
import { annualAmountComparison, financialPercentage, type AnnualComparison } from './financial-display';
import { isAnnualShareSpan } from './metric-provenance';
import { overviewMetricGap } from './overview-metric-gap';
import { researchAvailability } from './reading-display';

function comparisonLimit({ market, fetchedAt }: ResearchSnapshot, { current, previous }: AnnualComparison) {
    if (current.currency !== (market === 'MY' ? 'MYR' : 'USD')
        || current.source !== (market === 'MY' ? 'Yahoo Finance' : 'SEC EDGAR')
        || (current.sourceUrl && previous.sourceUrl && current.sourceUrl !== previous.sourceUrl)) {
        return 'The annual source or currency could not be matched to this listing.';
    }
    if (current.comparisonPeriod !== undefined && current.comparisonPeriod !== previous.reportingPeriod) {
        return 'The reported comparison period does not match the previous fiscal year.';
    }
    for (const row of [current, previous]) {
        const cash = row.cashFlowInputs;
        if (!parseMarketReportDate(row.reportingPeriod, fetchedAt)
            || (row.netIncomePeriodStart && !isAnnualShareSpan(row.netIncomePeriodStart, row.reportingPeriod))
            || (cash && (cash.operatingStart !== cash.capitalStart || !isAnnualShareSpan(cash.operatingStart, row.reportingPeriod)
                || (row.netIncomePeriodStart && row.netIncomePeriodStart !== cash.operatingStart)))) {
            return 'Profit and cash flow could not be matched to the same annual periods.';
        }
    }
    return null;
}

/** The shared annual comparator selects the same closest prior row for both amounts. */
export function overviewAccountingEvidence(snapshot: ResearchSnapshot, now: number) {
    const f = snapshot.fundamentals;
    const income = annualAmountComparison(f, 'annualNetIncome');
    const flow = annualAmountComparison(f, 'freeCashFlow');
    const pair = income ?? flow;
    const limit = pair && comparisonLimit(snapshot, pair);
    // Keep the current row for sign checks and units. Exclude conflicting history from the table and disclosure too.
    const fundamentals = limit ? { ...f, history: f.history.filter(row => row.reportingPeriod === f.reportingPeriod) } : f;
    const assessment = assessCurrentResearch(limit ? { ...snapshot, fundamentals } : snapshot, now);
    const result = { assessment, fundamentals, trend: null, comparisonGap: null };
    if (!assessment.applicable || !assessment.coverage) return result;
    if (limit) return { ...result, comparisonGap: limit };
    if (f.annualNetIncome === null || f.freeCashFlow === null) return result;
    if (!income || !flow) return {
        ...result,
        comparisonGap: 'Year-over-year comparison unavailable. Profit and cash flow need two consecutive annual reports from the same source and in the same currency.',
    };
    if (income.percentage === null || flow.percentage === null) {
        return { ...result, comparisonGap: 'Year-over-year percentages need positive prior-year amounts for both net income and free cash flow.' };
    }
    if (income.percentage <= 0 || flow.percentage >= 0 || f.freeCashFlow <= 0) return result;
    const rate = (value: number) => Math.abs(value) < 0.005 ? 'less than 0.01%' : financialPercentage(Math.abs(value));
    return { ...result, trend: {
        text: `Net income rose ${rate(income.percentage)}. Free cash flow stayed positive and fell ${rate(flow.percentage)} year over year.`,
        previous: flow.previous.reportingPeriod,
        bridge: !!flow.current.cashFlowInputs && !!flow.previous.cashFlowInputs,
    } };
}

export function overviewValuationCoverage(snapshot: ResearchSnapshot) {
    const availability = researchAvailability(snapshot, 'Valuation');
    const { valuation, warnings } = snapshot;
    const missing = [valuation.priceEarnings, valuation.priceSales, valuation.freeCashFlowYieldPercent]
        .every(value => !Number.isFinite(value));
    // The snapshot can explain a withheld share count more precisely than the missing ratio alone.
    const notice = warnings.find(text => /split|share count|share-based|quote currency|valuation|outstanding shares/i.test(text));
    const ratioGap = overviewMetricGap(snapshot, 'freeCashFlowYieldPercent') ?? overviewMetricGap(snapshot, 'priceEarnings');
    return {
        label: !availability ? 'Valuation measures available' : missing ? 'Valuation ratios unavailable' : 'Partial valuation',
        detail: availability && !missing ? availability.detail : null,
        reason: notice ?? ratioGap?.reason ?? availability?.reasons[0],
        sourceNotice: notice ? null : warnings[0],
    };
}
