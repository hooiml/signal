import type { DiscoveryCandidate, DiscoveryRankComponents, DiscoveryResult, DiscoveryTechnicalRiskKey } from '../types/research-discovery';

const clamp = (value: number, minimum: number, maximum: number) => Math.min(Math.max(value, minimum), maximum);

export const discoveryScoreWeights = { trend: 0.65, quality: 0.35 } as const;

export function discoveryScoreBreakdown(trendScore: number, qualityScore: number | null) {
    const trendPoints = trendScore * discoveryScoreWeights.trend;
    const qualityPoints = qualityScore === null ? null : qualityScore * discoveryScoreWeights.quality;
    const unroundedTotal = trendPoints + (qualityPoints ?? 0);
    return { trendPoints, qualityPoints, unroundedTotal, total: Math.round(unroundedTotal) };
}

/** Missing inputs cannot be reconstructed from the rounded total. */
export function rankComponents(value: unknown, total: unknown): DiscoveryRankComponents | undefined {
    if (!value || typeof value !== 'object' || !('trendScore' in value) || !('qualityScore' in value)) return;
    const { trendScore, qualityScore } = value;
    const valid = (score: unknown): score is number => typeof score === 'number' && Number.isInteger(score) && score >= 0 && score <= 100;
    if (!valid(trendScore) || !valid(qualityScore) || discoveryScoreBreakdown(trendScore, qualityScore).total !== total) return;
    const stage = 'earlyTrendStage' in value ? value.earlyTrendStage : undefined;
    return { trendScore, qualityScore, ...(stage === 'emerging' || stage === 'confirmed' ? { earlyTrendStage: stage } : {}) };
}

export const liquidityThreshold = 20_000_000;
export const highRiskThreshold = 40;
const technicalRiskChecks = [
    { key: 'averageDollarVolume', label: '20-day average volume × latest price', operator: '<', threshold: liquidityThreshold,
        unit: 'USD', flag: 'Low dollar liquidity', points: 30 },
    { key: 'maxDailyMovePercent', label: 'Largest one-day move over 60 sessions', operator: '>', threshold: 18,
        unit: '%', flag: 'Extreme one-day move', points: 25 },
    { key: 'volumeSpikeRatio', label: '20-day peak volume vs. average', operator: '>', threshold: 4,
        unit: '×', flag: 'Abnormal volume spike', points: 20 },
    { key: 'distanceFromMa50Percent', label: 'Price vs. 50-day average', operator: '>', threshold: 25,
        unit: '%', flag: 'Far above 50-day average', points: 15 },
    { key: 'annualizedVolatilityPercent', label: 'Annualized volatility over 60 sessions', operator: '>', threshold: 70,
        unit: '%', flag: 'Very high volatility', points: 20 },
] as const satisfies readonly {
    key: DiscoveryTechnicalRiskKey; label: string; operator: '<' | '>'; threshold: number;
    unit: 'USD' | '%' | '×'; flag: string; points: number;
}[];

type TechnicalRiskCheck = (typeof technicalRiskChecks)[number];
const triggersTechnicalFlag = (value: number, check: TechnicalRiskCheck) =>
    check.operator === '<' ? value < check.threshold : value > check.threshold;

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const compactDollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact' });
const technicalValueText = (value: number, unit: TechnicalRiskCheck['unit']) =>
    unit === 'USD' ? dollars.format(value) : `${number.format(value)}${unit}`;

const riskRule = ({ operator, threshold, unit }: TechnicalRiskCheck) =>
    `${operator === '<' ? 'Below' : 'Above'} ${unit === 'USD' ? compactDollars.format(threshold) : technicalValueText(threshold, unit)}`;

export const tradingRiskRules = technicalRiskChecks.map(check => ({
    key: check.key, label: check.label, rule: riskRule(check),
}));

type TechnicalRiskInput = Pick<DiscoveryResult, DiscoveryTechnicalRiskKey | 'riskMissingChecks'>
    & Partial<Pick<DiscoveryResult, 'flags'>>;

export function discoveryTechnicalRiskEvidence(candidate: TechnicalRiskInput) {
    const checks = technicalRiskChecks.map(check => {
        const { key, label, unit } = check;
        const value = candidate[key];
        // Old responses recorded zero for missing volume. Current responses distinguish a measured zero.
        const legacyVolumeGap = candidate.riskMissingChecks === undefined && value === 0
            && (key === 'averageDollarVolume' || key === 'volumeSpikeRatio');
        const missing = legacyVolumeGap || !Number.isFinite(value) || candidate.riskMissingChecks?.includes(key);
        const countedAsFlag = candidate.flags?.includes(check.flag) ?? triggersTechnicalFlag(value, check);
        const status = missing ? 'missing' : countedAsFlag ? 'flagged' : 'clear';
        return { key, label, rule: riskRule(check), value: missing ? null : technicalValueText(value, unit), status, countedAsFlag } as const;
    });
    const missingCount = checks.filter(check => check.status === 'missing').length;
    const flagCount = checks.filter(check => check.countedAsFlag).length;
    const coverage = missingCount === checks.length ? 'Evidence unavailable' : missingCount > 0 ? 'Partial evidence' : null;
    const flags = flagCount > 0 ? `${flagCount} ${flagCount === 1 ? 'flag' : 'flags'}`
        : coverage === 'Partial evidence' ? 'No flags in available checks'
        : coverage === null ? 'No flags' : null;
    return {
        summary: [flags, coverage].filter(Boolean).join(' · '),
        checks,
        coverageRecorded: candidate.riskMissingChecks !== undefined,
    };
}

export const scoreDiscoveryCandidate = (candidate: DiscoveryCandidate): DiscoveryResult => {
    const flaggedChecks = technicalRiskChecks.filter(check => triggersTechnicalFlag(candidate[check.key], check));
    const riskScore = clamp(flaggedChecks.reduce((total, check) => total + check.points, 0), 0, 100);
    const momentumScore = clamp(candidate.momentum3MonthPercent * 0.8, 0, 30)
        + clamp(candidate.momentum6MonthPercent * 0.5, 0, 30);
    const trendScore = Math.round(clamp(
        momentumScore + (candidate.aboveMa50 ? 12 : 0) + (candidate.aboveMa200 ? 18 : 0)
        + (candidate.volumeSpikeRatio >= 1 && candidate.volumeSpikeRatio <= 2.5 ? 10 : 4) - riskScore * 0.35,
        0, 100,
    ));
    const reasons = [
        candidate.momentum3MonthPercent > 10 ? `3-month momentum +${candidate.momentum3MonthPercent.toFixed(1)}%` : null,
        candidate.momentum6MonthPercent > 20 ? `6-month momentum +${candidate.momentum6MonthPercent.toFixed(1)}%` : null,
        candidate.aboveMa50 && candidate.aboveMa200 ? 'Above 50- and 200-day averages' : null,
        candidate.averageDollarVolume >= liquidityThreshold ? 'Liquid trading profile' : null,
    ].filter((reason): reason is string => reason !== null);
    return {
        ...candidate,
        trendScore,
        riskScore,
        risk: riskScore >= highRiskThreshold ? 'high' : riskScore >= 15 ? 'moderate' : 'low',
        reasons,
        flags: flaggedChecks.map(check => check.flag),
    };
};
