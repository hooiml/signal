import { marketClockTime, parseMarketReportDate } from '../market-observation-date';
import type { ResearchSnapshot, SecShareProvenance } from '../types/research-snapshot';
import { coversSplitPeriod } from './chart-provenance';
import { inlineShareCount, isSecShareCount } from './metric-provenance';
import type { YahooResearchResult } from './yahoo-research';

export type ValuationSnapshot = {
    readonly marketCap: number | null;
    readonly priceEarnings: number | null;
    readonly priceSales: number | null;
    readonly freeCashFlowYieldPercent: number | null;
    readonly netCash: number | null;
};

export type ValuationInputs = {
    readonly price: number | null;
    readonly shares: number | null;
    readonly annualRevenue: number | null;
    readonly annualNetIncome: number | null;
    readonly freeCashFlow: number | null;
    readonly netCash: number | null;
};

const ratio = (numerator: number | null, denominator: number | null): number | null =>
    numerator === null || denominator === null || denominator <= 0
        ? null
        : Number((numerator / denominator).toFixed(2));

type SecValuationShares = {
    readonly count: number;
    readonly provenance: SecShareProvenance;
    readonly gap: null;
} | {
    readonly count: null;
    readonly provenance: null;
    readonly gap: 'unverified' | 'split' | 'quote-before-share' | 'quote-date-unavailable' | 'split-coverage-unavailable';
};

export function selectSecValuationShares(
    fundamentals: Pick<ResearchSnapshot['fundamentals'], 'shares' | 'metricProvenance'>,
    quote: Pick<YahooResearchResult, 'observedAt' | 'splitDates' | 'splitCoverage'> | null,
): SecValuationShares {
    const provenance = fundamentals.metricProvenance?.shares.secShare;
    const count = fundamentals.shares;
    if (!provenance || !isSecShareCount(count)
        || (provenance.inline !== undefined ? inlineShareCount(provenance) !== count : provenance.basis !== 'outstanding')
        || !parseMarketReportDate(provenance.filedDate) || !parseMarketReportDate(provenance.reportingDate, provenance.filedDate))
        return { count: null, provenance: null, gap: 'unverified' };
    const observed = marketClockTime(quote?.observedAt);
    if (!Number.isFinite(observed))
        return { count: null, provenance: null, gap: 'quote-date-unavailable' };
    const quoteDate = new Date(observed).toISOString().slice(0, 10);
    if (quoteDate < provenance.filedDate)
        return { count: null, provenance: null, gap: 'quote-before-share' };
    const splitDates = quote?.splitDates;
    if (Array.isArray(splitDates) && splitDates.some(date => parseMarketReportDate(date) && date > provenance.reportingDate && date <= quoteDate))
        return { count: null, provenance: null, gap: 'split' };
    if (!coversSplitPeriod(splitDates, quote?.splitCoverage, provenance.reportingDate, quoteDate))
        return { count: null, provenance: null, gap: 'split-coverage-unavailable' };
    return { count, provenance, gap: null };
}

export const calculateValuation = (inputs: ValuationInputs): ValuationSnapshot => {
    const marketCap = inputs.price === null || inputs.shares === null || !Number.isFinite(inputs.price) || !Number.isFinite(inputs.shares) || inputs.price <= 0 || inputs.shares <= 0 ? null : inputs.price * inputs.shares;
    const freeCashFlowYield = inputs.freeCashFlow === null || marketCap === null || marketCap <= 0
        ? null : (inputs.freeCashFlow / marketCap) * 100;
    return {
        marketCap,
        priceEarnings: ratio(marketCap, inputs.annualNetIncome),
        priceSales: ratio(marketCap, inputs.annualRevenue),
        freeCashFlowYieldPercent: freeCashFlowYield === null ? null : Number(freeCashFlowYield.toFixed(2)),
        netCash: inputs.netCash,
    };
};
