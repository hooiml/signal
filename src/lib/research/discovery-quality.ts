import { discoveryQualityKeys, type DiscoveryCategory, type DiscoveryQualityCheck, type DiscoveryQualityCoverage, type DiscoveryQualityKey } from '../types/research-discovery';
import type { ResearchBalanceGap, ResearchBalanceSheet, ResearchFundamentalProvenance } from '../types/research-snapshot';

export type DiscoveryQualityInput = Readonly<Record<DiscoveryQualityKey, number | null>> & {
    readonly reportingPeriod?: string | null;
    readonly history?: readonly { readonly reportingPeriod: string }[];
    readonly metricProvenance?: ResearchFundamentalProvenance;
    readonly balanceSheet?: ResearchBalanceSheet;
};

export type DiscoveryQuality = {
    readonly score: number | null;
    readonly exclusionReason?: string;
    readonly category: DiscoveryCategory;
    readonly reasons: readonly string[];
    readonly coverage: DiscoveryQualityCoverage;
};

const missingReasons: Record<DiscoveryQualityKey, string> = {
    revenueGrowthPercent: 'Requires two annual revenue amounts and a nonzero prior amount.',
    grossMarginPercent: 'Requires annual gross profit and nonzero revenue for the same period.',
    operatingMarginPercent: 'Requires annual operating income and nonzero revenue for the same period.',
    freeCashFlow: 'Requires operating cash flow and capital spending for the same annual period and currency.',
    debt: 'No usable total debt reported.',
    cash: 'No usable cash balance reported.',
    shareChangePercent: 'Requires two annual share counts and a nonzero prior count.',
};

function qualityCoverage(input: DiscoveryQualityInput | null, balanceGap: ResearchBalanceGap | null): DiscoveryQualityCoverage {
    const annual = input?.reportingPeriod ? [input.reportingPeriod] : [];
    const periods: Record<DiscoveryQualityKey, readonly string[]> = {
        revenueGrowthPercent: input?.history?.slice(0, 2).map(row => row.reportingPeriod).reverse() ?? annual,
        grossMarginPercent: annual,
        operatingMarginPercent: annual,
        freeCashFlow: annual,
        debt: input?.metricProvenance?.debt.reportingPeriods ?? [],
        cash: input?.metricProvenance?.cash.reportingPeriods ?? [],
        shareChangePercent: input?.metricProvenance?.shareChange.reportingPeriods ?? [],
    };
    const checks = discoveryQualityKeys.map((key): DiscoveryQualityCheck => {
        const value = input?.[key] ?? null;
        const reportingPeriods = periods[key];
        const currency = key === 'freeCashFlow' ? 'USD'
            : key === 'cash' || key === 'debt' ? input?.metricProvenance?.[key].currency : null;
        return value === null
            ? { key, value, reportingPeriods, missingReason: input ? missingReasons[key] : 'SEC fundamentals unavailable.' }
            : { key, value, reportingPeriods, missingReason: null, ...(currency && { currency }) };
    });
    return {
        availableCount: checks.filter(check => check.value !== null).length,
        checks,
        ...(balanceGap && balanceGap !== 'missing' && { balanceComparisonGap: balanceGap }),
    };
}

export const scoreDiscoveryQuality = (
    input: DiscoveryQualityInput | null,
    trendScore: number,
    balanceGap = input?.balanceSheet?.netCashGap ?? null,
): DiscoveryQuality => {
    const coverage = qualityCoverage(input, balanceGap);
    if (!input || coverage.availableCount === 0) return { score: null, category: 'unconfirmed', reasons: [], coverage };

    const extraordinaryGrowth = input.revenueGrowthPercent !== null && input.revenueGrowthPercent > 100;
    const rules = [
        { max: 25, points: input.revenueGrowthPercent === null ? null : extraordinaryGrowth ? 18 : input.revenueGrowthPercent >= 15 ? 25 : input.revenueGrowthPercent >= 5 ? 18 : input.revenueGrowthPercent >= 0 ? 10 : 0 },
        { max: 15, points: input.grossMarginPercent === null ? null : input.grossMarginPercent >= 50 ? 15 : input.grossMarginPercent >= 30 ? 10 : input.grossMarginPercent > 0 ? 5 : 0 },
        { max: 20, points: input.operatingMarginPercent === null ? null : input.operatingMarginPercent >= 20 ? 20 : input.operatingMarginPercent >= 10 ? 12 : input.operatingMarginPercent > 0 ? 5 : 0 },
        { max: 20, points: input.freeCashFlow === null ? null : input.freeCashFlow > 0 ? 20 : 0 },
        { max: 10, points: balanceGap || input.cash === null || input.debt === null ? null : input.cash >= input.debt ? 10 : input.cash >= input.debt * 0.5 ? 5 : 0 },
        { max: 10, points: input.shareChangePercent === null ? null : input.shareChangePercent <= 1 ? 10 : input.shareChangePercent <= 5 ? 5 : 0 },
    ];
    if (rules.every(rule => rule.points === null)) return { score: null, category: 'unconfirmed', reasons: [], coverage };
    const score = rules.reduce((sum, rule) => sum + (rule.points ?? 0), 0);
    // Only reject a listing on low quality when missing rules cannot change that finding.
    const highestPossibleScore = rules.reduce((sum, rule) => sum + (rule.points ?? rule.max), 0);
    const reasons = [
        input.revenueGrowthPercent !== null ? `Revenue ${input.revenueGrowthPercent >= 0 ? '+' : ''}${input.revenueGrowthPercent.toFixed(1)}%${extraordinaryGrowth ? '; review comparability' : ''}` : null,
        input.operatingMarginPercent !== null ? `Operating margin ${input.operatingMarginPercent.toFixed(1)}%` : null,
        input.freeCashFlow !== null && input.freeCashFlow > 0 ? 'Positive free cash flow' : null,
        input.shareChangePercent !== null && input.shareChangePercent <= 1 ? 'Stable share count' : null,
    ].filter((reason): reason is string => reason !== null);
    let category: DiscoveryCategory = 'momentum only';
    const qualityFloor = 25;
    const fallingRevenue = input.revenueGrowthPercent !== null && input.revenueGrowthPercent < 0;
    if (highestPossibleScore < qualityFloor && (fallingRevenue || (input.freeCashFlow !== null && input.freeCashFlow < 0))) {
        const weakness = fallingRevenue ? `Revenue growth was ${input.revenueGrowthPercent}%`
            : `Free cash flow was ${input.freeCashFlow?.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}`;
        const ceiling = score === highestPossibleScore ? '' : ` (at most ${highestPossibleScore} with missing inputs)`;
        return { score, category: 'fundamentally unsupported', reasons, coverage,
            exclusionReason: `Fundamentally unsupported. ${weakness}. Quality scored ${score}${ceiling}, below ${qualityFloor}.` };
    }
    if (input.operatingMarginPercent !== null && input.operatingMarginPercent <= 0
        && input.revenueGrowthPercent !== null && input.revenueGrowthPercent > 0
        && input.freeCashFlow !== null && input.freeCashFlow > 0) category = 'turnaround';
    else if (extraordinaryGrowth && score >= 50) category = 'cyclical acceleration';
    else if (score >= 75 && trendScore >= 70) category = 'quality compounder';
    else if (input.revenueGrowthPercent !== null && input.revenueGrowthPercent >= 15 && score >= 50) category = 'cyclical acceleration';
    return { score, category, reasons, coverage };
};
