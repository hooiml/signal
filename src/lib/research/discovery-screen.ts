import type { DiscoveryRankHistoryCoverage, EarlyTrendStage, QualityDiscoveryResult, ValuationGuardrail } from '../types/research-discovery';

export const stageLabels = {
    emerging: 'Early uptrend', confirmed: 'Uptrend', extended: 'Extended', 'not ready': 'Not ready',
} satisfies Record<EarlyTrendStage, string>;

export const valuationLabels = {
    attractive: 'Attractive', fair: 'Fair', expensive: 'Expensive', extreme: 'Extreme',
} satisfies Record<Exclude<ValuationGuardrail, 'unavailable'>, string>;

export const coverageLabels = { full: 'Complete', partial: 'Incomplete' };
export const ranges = {
    minScore: ['Minimum score', 0, 100],
    minQuality: ['Minimum business quality', 0, 100],
    earningsDays: ['Earnings within (days)', 0, 20],
    min3m: ['3M change min (%)', -100, 10000],
    max3m: ['3M change max (%)', -100, 10000],
    min6m: ['6M change min (%)', -100, 10000],
    max6m: ['6M change max (%)', -100, 10000],
    minRevenueGrowth: ['Revenue growth min (%)', -100, 10000],
    minGrossMargin: ['Gross margin min (%)', -10000, 100],
    minOperatingMargin: ['Operating margin min (%)', -10000, 100],
    maxShareChange: ['Share count change max (%)', -100, 10000],
    trendWeight: ['Trend weight (%)', 0, 100],
    minCustomScore: ['Minimum custom score', 0, 100],
} as const;
export type ScreenRules = Partial<Record<keyof typeof ranges, number>> & {
    stage?: EarlyTrendStage;
    valuation?: keyof typeof valuationLabels;
    coverage?: keyof typeof coverageLabels;
};

export function parseScreenRules(value: unknown): ScreenRules | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const rules: ScreenRules = {};
    for (const [key, field] of Object.entries(value)) {
        if (Object.hasOwn(ranges, key)) {
            const name = key as keyof typeof ranges;
            const [, min, max] = ranges[name];
            if (typeof field !== 'number' || !Number.isFinite(field) || field < min || field > max
                || (min === 0 && !Number.isInteger(field))) return null;
            rules[name] = field;
        } else if (key === 'stage' && typeof field === 'string' && Object.hasOwn(stageLabels, field)) {
            rules.stage = field as EarlyTrendStage;
        } else if (key === 'valuation' && typeof field === 'string' && Object.hasOwn(valuationLabels, field)) {
            rules.valuation = field as keyof typeof valuationLabels;
        } else if (key === 'coverage' && (field === 'full' || field === 'partial')) {
            rules.coverage = field;
        } else return null;
    }
    if (rules.minCustomScore !== undefined && rules.trendWeight === undefined) return null;
    if ((rules.min3m ?? -100) > (rules.max3m ?? Infinity) || (rules.min6m ?? -100) > (rules.max6m ?? Infinity)) return null;
    return rules;
}

export function describeRules(rules?: ScreenRules) {
    if (!rules) return [];
    const { minScore, minQuality, earningsDays, stage, valuation, coverage } = rules;
    const { minRevenueGrowth, minGrossMargin, minOperatingMargin, maxShareChange, trendWeight, minCustomScore } = rules;
    const move = (label: string, min?: number, max?: number) => min === undefined && max === undefined ? null
        : `${label} ${min === undefined ? '' : `≥ ${min}%`}${min !== undefined && max !== undefined ? ' and ' : ''}${max === undefined ? '' : `≤ ${max}%`}`;
    return [
        minScore !== undefined && `Score ≥ ${minScore}`, minQuality !== undefined && `Quality ≥ ${minQuality}`,
        stage && stageLabels[stage],
        coverage && (coverage === 'full' ? 'Trading checks & financial data complete' : 'Trading checks or financial data incomplete'),
        valuation && `${valuationLabels[valuation]} valuation`,
        earningsDays !== undefined && (earningsDays ? `Earnings within ${earningsDays} days` : 'Earnings on scan day'),
        move('3M', rules.min3m, rules.max3m), move('6M', rules.min6m, rules.max6m),
        minRevenueGrowth !== undefined && `Revenue growth ≥ ${minRevenueGrowth}%`,
        minGrossMargin !== undefined && `Gross margin ≥ ${minGrossMargin}%`,
        minOperatingMargin !== undefined && `Operating margin ≥ ${minOperatingMargin}%`,
        maxShareChange !== undefined && `Share count change ≤ ${maxShareChange}%`,
        trendWeight !== undefined && `${trendWeight}% trend / ${100 - trendWeight}% quality${minCustomScore === undefined ? '' : ` ≥ ${minCustomScore}`}`,
    ].filter(Boolean);
}

// Older scans used zero for both a flat trend and an unavailable baseline.
export const hasDiscoveryTrend = (value: number, available: boolean | undefined) =>
    Number.isFinite(value) && (available ?? value !== 0);

export type ScreenRow = DiscoveryRankHistoryCoverage & Partial<QualityDiscoveryResult>;
export type ScreenMatch = 'matches' | 'unknown' | 'outside-filters';

// A screen needs evidence for each nonzero weight. Never change the scan's own score or rank.
export function customScreenScore(row: ScreenRow, trendWeight: number) {
    const valid = (value?: number | null): value is number => value != null && Number.isFinite(value) && value >= 0 && value <= 100;
    const trend = trendWeight === 0 ? 0 : row.trendScore;
    const quality = trendWeight === 100 ? 0 : row.qualityScore;
    if (!Number.isInteger(trendWeight) || !valid(trendWeight) || !valid(trend) || !valid(quality)) return null;
    return Math.round((trend * trendWeight + quality * (100 - trendWeight)) / 100);
}

export function earningsOffset(date?: string, generatedAt?: string) {
    if (!date || !generatedAt || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
    const day = Date.parse(date);
    const scan = Date.parse(generatedAt);
    if (!Number.isFinite(day) || !Number.isFinite(scan) || new Date(day).toISOString().slice(0, 10) !== date) return null;
    const offset = day / 86400000 - Math.floor(scan / 86400000);
    return offset >= 0 && offset <= 20 ? offset : null;
}

export function nearTermCatalyst(estimate: QualityDiscoveryResult['catalyst'], generatedAt: string) {
    return earningsOffset(estimate?.date, generatedAt) === null ? null : estimate;
}

export function matchRules(row: ScreenRow, rules: ScreenRules, generatedAt?: string): ScreenMatch {
    const checks: (boolean | null)[] = [];
    const range = (value: number | null | undefined, min?: number, max?: number) => {
        if (min === undefined && max === undefined) return;
        checks.push(value == null || !Number.isFinite(value) ? null
            : (min === undefined || value >= min) && (max === undefined || value <= max));
    };
    range(row.discoveryScore, rules.minScore);
    range(row.qualityScore, rules.minQuality);
    if (rules.trendWeight !== undefined) range(customScreenScore(row, rules.trendWeight), rules.minCustomScore ?? 0);
    const checksByKey = row.qualityCoverage?.checks;
    if (rules.minRevenueGrowth !== undefined) range(checksByKey?.find(c => c.key === 'revenueGrowthPercent')?.value, rules.minRevenueGrowth);
    if (rules.minGrossMargin !== undefined) range(checksByKey?.find(c => c.key === 'grossMarginPercent')?.value, rules.minGrossMargin);
    if (rules.minOperatingMargin !== undefined) range(checksByKey?.find(c => c.key === 'operatingMarginPercent')?.value, rules.minOperatingMargin);
    if (rules.maxShareChange !== undefined) range(checksByKey?.find(c => c.key === 'shareChangePercent')?.value, undefined, rules.maxShareChange);
    range(earningsOffset(row.catalyst?.date, generatedAt), undefined, rules.earningsDays);
    const { momentum3MonthPercent: short, momentum6MonthPercent: long } = row;
    const hasShort = short !== undefined && hasDiscoveryTrend(short, row.momentum3MonthAvailable);
    const hasLong = long !== undefined && hasDiscoveryTrend(long, row.momentum6MonthAvailable);
    range(hasShort ? short : null, rules.min3m, rules.max3m);
    range(hasLong ? long : null, rules.min6m, rules.max6m);
    if (rules.stage) checks.push(!row.earlyTrendStage || !hasShort || !hasLong || row.riskMissingChecks?.includes('distanceFromMa50Percent')
        ? null : row.earlyTrendStage === rules.stage);
    if (rules.valuation) checks.push(!row.valuation || row.valuation.guardrail === 'unavailable'
        ? null : row.valuation.guardrail === rules.valuation);
    if (rules.coverage) {
        const quality = row.qualityCoverage;
        const missing = row.riskMissingChecks;
        const full = quality && missing && !missing.length && quality.availableCount === quality.checks.length && !quality.balanceComparisonGap;
        checks.push(!quality || !missing ? null : (full ? 'full' : 'partial') === rules.coverage);
    }
    // Only count missing evidence when it could change the result. Visit comparisons
    // separately require complete ranking inputs for the symbol on both dates.
    return checks.includes(false) ? 'outside-filters' : checks.includes(null) ? 'unknown' : 'matches';
}
