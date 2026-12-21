import type { DiscoveryResult, DiscoveryRisk } from '../types/research-discovery';
import { highRiskThreshold, liquidityThreshold } from './discovery-score';

export type EarlyTrendStage = 'emerging' | 'confirmed' | 'extended' | 'not ready';
export type ValuationGuardrail = 'attractive' | 'fair' | 'expensive' | 'extreme' | 'unavailable';

type EarlyTrendInput = {
    readonly aboveMa50: boolean;
    readonly aboveMa200: boolean;
    readonly momentum3MonthPercent: number;
    readonly momentum6MonthPercent: number;
    readonly momentum3MonthAvailable?: boolean;
    readonly momentum6MonthAvailable?: boolean;
    readonly distanceFromMa50Percent: number;
    readonly risk: DiscoveryRisk;
};

type ValuationInput = {
    readonly priceEarnings: number | null;
    readonly priceSales: number | null;
    readonly freeCashFlowYieldPercent: number | null;
};

const valuationMetrics = [
    { key: 'priceEarnings', label: 'P/E', unit: '×' },
    { key: 'priceSales', label: 'P/S', unit: '×' },
    { key: 'freeCashFlowYieldPercent', label: 'FCF yield', unit: '%' },
] as const;
type ValuationMetric = (typeof valuationMetrics)[number];

type ValuationRule = {
    readonly guardrail: Exclude<ValuationGuardrail, 'extreme' | 'unavailable'>;
    readonly thresholds: Partial<Readonly<Record<ValuationMetric['key'], number>>>;
};

const valuationRules: readonly ValuationRule[] = [
    { guardrail: 'attractive', thresholds: { priceEarnings: 18, freeCashFlowYieldPercent: 5 } },
    { guardrail: 'fair', thresholds: { priceEarnings: 30, freeCashFlowYieldPercent: 3 } },
    { guardrail: 'expensive', thresholds: { priceEarnings: 50, priceSales: 15 } },
];

function matchesValuationThreshold(key: ValuationMetric['key'], value: number | null, threshold: number | undefined) {
    if (value === null || threshold === undefined) return false;
    if (key === 'freeCashFlowYieldPercent') return value >= threshold;
    return (key !== 'priceEarnings' || value > 0) && value <= threshold;
}

const matchingValuationRule = (input: ValuationInput) => valuationRules.find(({ thresholds }) =>
    valuationMetrics.some(({ key }) => matchesValuationThreshold(key, input[key], thresholds[key])));

const ruleText = ({ key, label, unit }: ValuationMetric, threshold: number | undefined) => threshold === undefined ? null
    : `${key === 'priceEarnings' ? '0 < ' : ''}${label} ${key === 'freeCashFlowYieldPercent' ? '≥' : '≤'} ${threshold}${unit}`;

const valuationNumber = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const availableValuationValue = (value: number | null) => value !== null && Number.isFinite(value) ? value : null;

export const earlyTrendLimits = {
    emerging: { minimumGain: 5, maximumDistance: 6 },
    confirmed: { minimumGain: 8, maximumDistance: 12 },
    maximumGain: 35,
} as const;

export const classifyEarlyTrend = (input: EarlyTrendInput): EarlyTrendStage => {
    const { emerging, confirmed, maximumGain } = earlyTrendLimits;
    if (input.risk === 'high' || !input.aboveMa50 || !input.aboveMa200 || input.momentum6MonthPercent <= 0
        || input.momentum3MonthAvailable === false || input.momentum6MonthAvailable === false) return 'not ready';
    if (input.distanceFromMa50Percent > confirmed.maximumDistance || input.momentum3MonthPercent > maximumGain) return 'extended';
    if (input.momentum3MonthPercent >= emerging.minimumGain && input.distanceFromMa50Percent <= emerging.maximumDistance) return 'emerging';
    if (input.momentum3MonthPercent >= confirmed.minimumGain) return 'confirmed';
    return 'not ready';
};

const minimumPrice = 5;
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 4 });
const dollars = currency.format;

export function assessDiscoveryTrend(input: DiscoveryResult, averages?: { ma50: number | null; ma200: number | null }) {
    const failures: string[] = [];
    function checkAverage(days: number, average?: number | null) {
        const threshold = average == null ? '' : ` of ${dollars(average)}`;
        const gap = average != null && average > input.price ? ` (${dollars(average - input.price)} below)` : '';
        failures.push(`Price ${dollars(input.price)} must exceed the ${days}-day average${threshold}${gap}.`);
    }
    function checkReturn(months: number, value: number) {
        const gap = value < 0 ? ` (${-value} percentage points below zero)` : '';
        failures.push(`${months}-month return ${value}% must exceed 0%${gap}.`);
    }
    if (input.price < minimumPrice) failures.push(`Price ${dollars(input.price)} is ${dollars(minimumPrice - input.price)} below the ${dollars(minimumPrice)} minimum.`);
    if (input.averageDollarVolume < liquidityThreshold) failures.push(input.riskMissingChecks?.includes('averageDollarVolume')
        ? 'Average daily trading value unavailable.'
        : `Average daily trading value ${dollars(input.averageDollarVolume)} is ${dollars(liquidityThreshold - input.averageDollarVolume)} below the ${dollars(liquidityThreshold)} minimum.`);
    if (input.risk === 'high') {
        const gap = input.riskScore - highRiskThreshold + 1;
        failures.push(`Trading risk ${input.riskScore} must be below ${highRiskThreshold} (at least ${gap} ${gap === 1 ? 'point' : 'points'} lower).`);
    }
    if (!input.aboveMa50) checkAverage(50, averages?.ma50);
    if (input.momentum3MonthAvailable !== true) failures.push('3-month return unavailable.');
    else if (input.momentum3MonthPercent <= 0) checkReturn(3, input.momentum3MonthPercent);
    if (input.momentum6MonthAvailable !== true) failures.push('6-month return unavailable.');
    // Recovery can miss only the two longer-term checks.
    const canRecover = failures.length === 0;
    if (!input.aboveMa200) checkAverage(200, averages?.ma200);
    if (input.momentum6MonthAvailable === true && !(input.momentum6MonthPercent > 0)) checkReturn(6, input.momentum6MonthPercent);
    const trend: 'trending' | 'recovery' | null = !canRecover ? null : failures.length ? 'recovery' : 'trending';
    return { trend, reason: failures.join(' ') };
}

export const classifyDiscoveryTrend = (input: DiscoveryResult) => assessDiscoveryTrend(input).trend;

export const classifyValuation = (input: ValuationInput): ValuationGuardrail => {
    return matchingValuationRule(input)?.guardrail
        ?? (valuationMetrics.every(({ key }) => input[key] === null) ? 'unavailable' : 'extreme');
};

export function discoveryValuationEvidence(input: ValuationInput) {
    const available = {
        priceEarnings: availableValuationValue(input.priceEarnings),
        priceSales: availableValuationValue(input.priceSales),
        freeCashFlowYieldPercent: availableValuationValue(input.freeCashFlowYieldPercent),
    };
    const matchingRule = matchingValuationRule(available);
    const metrics = valuationMetrics.map(metric => {
        const { key, label, unit } = metric;
        const value = available[key];
        const thresholds = valuationRules.flatMap(rule => rule.thresholds[key] ?? []);
        const matchedThreshold = thresholds.find(threshold => matchesValuationThreshold(key, value, threshold));
        // Show another rule the metric meets, or the most permissive threshold when it meets none.
        const threshold = matchedThreshold ?? thresholds.at(-1);
        const status = value === null ? 'missing'
            : matchedThreshold !== undefined ? matchedThreshold === matchingRule?.thresholds[key] ? 'matched' : 'other-rule'
            : matchingRule ? 'conflicting' : 'not-matched';
        return { key, label, rule: ruleText(metric, threshold), value: value === null ? null : `${valuationNumber.format(value)}${unit}`, status } as const;
    });
    const missingCount = metrics.filter(metric => metric.status === 'missing').length;
    const coverage = missingCount === metrics.length ? 'missing' : missingCount > 0 ? 'partial' : 'complete';
    const mixed = metrics.some(metric => metric.status === 'conflicting');
    const matchedRules = metrics.flatMap(metric => metric.status === 'matched' && metric.rule ? [metric.rule] : []);
    const summary = coverage === 'missing' ? 'Valuation evidence unavailable' : [
        matchingRule ? 'Valuation screen match' : 'No valuation screen match',
        mixed ? 'Mixed evidence' : null,
        coverage === 'partial' ? 'Partial evidence' : null,
    ].filter(Boolean).join(' · ');
    return { summary, coverage, mixed, metrics, matchedRules };
}
