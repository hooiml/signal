import type { DiscoveryResult, DiscoveryRisk } from '../types/research-discovery';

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

export const classifyEarlyTrend = (input: EarlyTrendInput): EarlyTrendStage => {
    if (input.risk === 'high' || !input.aboveMa50 || !input.aboveMa200 || input.momentum6MonthPercent <= 0
        || input.momentum3MonthAvailable === false || input.momentum6MonthAvailable === false) return 'not ready';
    if (input.distanceFromMa50Percent > 12 || input.momentum3MonthPercent > 35) return 'extended';
    if (input.momentum3MonthPercent >= 5 && input.distanceFromMa50Percent <= 6) return 'emerging';
    if (input.momentum3MonthPercent >= 8) return 'confirmed';
    return 'not ready';
};

export const classifyDiscoveryTrend = (input: DiscoveryResult): 'trending' | 'recovery' | null => {
    if (input.price < 5 || input.averageDollarVolume < 20_000_000 || input.risk === 'high' || !input.aboveMa50
        || input.momentum3MonthAvailable !== true || input.momentum6MonthAvailable !== true || input.momentum3MonthPercent <= 0) return null;
    return input.aboveMa200 && input.momentum6MonthPercent > 0 ? 'trending' : 'recovery';
};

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
