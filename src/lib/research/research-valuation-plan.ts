import {
    calculateResearchMemoryImpliedEpsGrowth,
    calculateResearchMemoryValuation,
    calculateResearchMemoryValuationGap,
    type ResearchMemoryValuationScenario,
} from './research-memory-valuation.ts';
import { normalizeResearchMemoryTicker } from './research-memory.ts';
import { normalizeCurrencyCode } from './price-format.ts';

export const epsReportingBases = ['annual', 'trailing', 'forward', 'normalized'] as const;
export type EpsProvenance = {
    readonly source: string | null;
    readonly basis: typeof epsReportingBases[number] | null;
    readonly period: string | null;
    readonly currency: string | null;
    readonly capturedAt: string | null;
};

export type ResearchValuationPlan = {
    readonly ticker: string;
    readonly currentEps: number | null;
    readonly epsProvenance: EpsProvenance;
    readonly assumptionsStatus: 'example' | 'authored';
    readonly years: number;
    readonly annualDiscountRatePct: number;
    readonly scenarios: readonly ResearchMemoryValuationScenario[];
    readonly updatedAt: string;
};

export type ResearchValuationPlanResult = {
    readonly plan: ResearchValuationPlan;
    readonly scenarioResults: readonly ({
        readonly id: string;
        readonly label: string;
        readonly epsCagrPct: number;
        readonly terminalPe: number;
        readonly presentValue: number;
        readonly terminalEps: number;
        readonly gapPct: number | null;
    })[];
    readonly impliedEpsCagrPct: number | null;
    readonly comparableMarketPrice: number | null;
    readonly comparisonIssue: string | null;
};

const growthLimits = { min: -50, max: 100 };
const terminalPeLimits = { min: 1, max: 100 };

const finiteRange = (value: unknown, label: string, min: number, max: number) => {
    const number = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '') ? Number(value) : NaN;
    if (!Number.isFinite(number) || number < min || number > max) throw new Error(`${label} must be between ${min} and ${max}.`);
    return number;
};

const nullablePositive = (value: unknown, label: string) => {
    if (value === undefined || value === null || value === '') return null;
    return finiteRange(value, label, 0.000001, 1000000);
};

const timestamp = (value: unknown, label: string) => {
    if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) throw new Error(`Invalid valuation ${label}.`);
    return new Date(value).toISOString();
};

const optionalText = (value: unknown, label: string, limit: number): string | null => {
    if (value == null) return null;
    if (typeof value !== 'string' || value.trim().length > limit) throw new Error(`${label} must be text of at most ${limit} characters.`);
    return value.trim() || null;
};

const parseEpsProvenance = (input: unknown): EpsProvenance => {
    if (input != null && (typeof input !== 'object' || Array.isArray(input))) throw new Error('Invalid EPS provenance.');
    const raw = (input ?? {}) as Record<string, unknown>;
    const basis = epsReportingBases.find(value => value === raw.basis) ?? null;
    if (raw.basis != null && !basis) throw new Error('Choose a valid EPS reporting basis.');
    const code = optionalText(raw.currency, 'EPS currency', 3);
    const currency = code && normalizeCurrencyCode(code);
    if (code && !currency) throw new Error('Enter a three-letter EPS currency.');
    let capturedAt = null;
    if (raw.capturedAt != null) {
        if (typeof raw.capturedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(raw.capturedAt)) throw new Error('Invalid EPS capture time. Use a UTC timestamp.');
        capturedAt = timestamp(raw.capturedAt, 'EPS capture time');
        if (capturedAt.slice(0, 19) !== raw.capturedAt.slice(0, 19)) throw new Error('Invalid EPS capture time.');
    }
    return { source: optionalText(raw.source, 'EPS source', 500), period: optionalText(raw.period, 'EPS period', 120), basis, currency, capturedAt };
};

export const createResearchValuationPlan = (ticker: string, now = new Date()): ResearchValuationPlan => ({
    ticker: normalizeResearchMemoryTicker(ticker),
    currentEps: null,
    epsProvenance: parseEpsProvenance(null),
    assumptionsStatus: 'example',
    years: 5,
    annualDiscountRatePct: 10,
    scenarios: [
        { id: 'bear', label: 'Bear', currentEps: 1, epsCagrPct: 4, terminalPe: 20, years: 5, annualDiscountRatePct: 10 },
        { id: 'base', label: 'Base', currentEps: 1, epsCagrPct: 10, terminalPe: 25, years: 5, annualDiscountRatePct: 10 },
        { id: 'bull', label: 'Bull', currentEps: 1, epsCagrPct: 16, terminalPe: 30, years: 5, annualDiscountRatePct: 10 },
    ],
    updatedAt: now.toISOString(),
});

export const parseResearchValuationPlan = (input: unknown): ResearchValuationPlan => {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new Error('Invalid valuation plan.');
    const raw = input as Record<string, unknown>;
    const ticker = normalizeResearchMemoryTicker(typeof raw.ticker === 'string' ? raw.ticker : '');
    const currentEps = nullablePositive(raw.currentEps, 'Current EPS');
    const years = finiteRange(raw.years, 'Years', 1, 10);
    const annualDiscountRatePct = finiteRange(raw.annualDiscountRatePct, 'Discount rate', 0, 50);
    if (!Array.isArray(raw.scenarios) || raw.scenarios.length !== 3) throw new Error('Valuation plan requires bear, base and bull scenarios.');
    const ids = ['bear', 'base', 'bull'] as const;
    const labels = ['Bear', 'Base', 'Bull'] as const;
    const scenarios = raw.scenarios.map((item, index): ResearchMemoryValuationScenario => {
        if (typeof item !== 'object' || item === null || Array.isArray(item)) throw new Error(`Invalid ${labels[index]} scenario.`);
        const scenario = item as Record<string, unknown>;
        return {
            id: ids[index],
            label: labels[index],
            currentEps: currentEps ?? 1,
            epsCagrPct: finiteRange(scenario.epsCagrPct, `${labels[index]} EPS CAGR`, growthLimits.min, growthLimits.max),
            terminalPe: finiteRange(scenario.terminalPe, `${labels[index]} terminal P/E`, terminalPeLimits.min, terminalPeLimits.max),
            years,
            annualDiscountRatePct,
        };
    });
    const epsProvenance = parseEpsProvenance(raw.epsProvenance);
    const assumptionsStatus = raw.assumptionsStatus === undefined ? 'authored' : raw.assumptionsStatus;
    if (assumptionsStatus !== 'example' && assumptionsStatus !== 'authored') throw new Error('Invalid valuation assumptions status.');
    return { ticker, currentEps, epsProvenance, assumptionsStatus, years, annualDiscountRatePct, scenarios, updatedAt: timestamp(raw.updatedAt, 'updatedAt') };
};

export const researchValuationSensitivity = (result: ResearchValuationPlanResult | null, caseId: string) => {
    const scenario = result?.plan.scenarios.find(item => item.id === caseId);
    if (!scenario || result?.plan.currentEps == null) return null;

    const terminalPes = [scenario.terminalPe - 2, scenario.terminalPe, scenario.terminalPe + 2];
    const growthRates = [scenario.epsCagrPct - 2, scenario.epsCagrPct, scenario.epsCagrPct + 2];
    const rows = growthRates.map(epsCagrPct => ({
        epsCagrPct,
        values: terminalPes.map(terminalPe => {
            if (epsCagrPct < growthLimits.min || epsCagrPct > growthLimits.max ||
                terminalPe < terminalPeLimits.min || terminalPe > terminalPeLimits.max) return null;
            return calculateResearchMemoryValuation({ ...scenario, epsCagrPct, terminalPe }).presentValue;
        }),
    }));
    return { label: scenario.label, terminalPes, rows };
};

export function discountRateSensitivity(result: ResearchValuationPlanResult | null, caseId: string) {
    const scenario = result?.plan.scenarios.find(item => item.id === caseId);
    if (!scenario || !result?.plan.currentEps || !result.plan.epsProvenance.currency) return null;
    return [-2, 0, 2].map(step => {
        const annualDiscountRatePct = scenario.annualDiscountRatePct + step;
        const presentValue = annualDiscountRatePct < 0 || annualDiscountRatePct > 50 ? null
            : calculateResearchMemoryValuation({ ...scenario, annualDiscountRatePct }).presentValue;
        return { annualDiscountRatePct, presentValue };
    });
}

const marketComparisonIssue = (eps: EpsProvenance, price: number | null, quoteCurrency: string | null) => {
    if (!eps.basis || !eps.period) return 'Enter the EPS reporting basis and period to compare with the market price.';
    if (!eps.currency) return 'Enter the EPS currency to compare with the market price.';
    if (!quoteCurrency || !normalizeCurrencyCode(quoteCurrency)) return 'Market comparison unavailable because the quote currency is unknown.';
    if (eps.currency !== normalizeCurrencyCode(quoteCurrency)) return `Market comparison unavailable because EPS is in ${eps.currency} and the quote is in ${quoteCurrency}.`;
    if (price === null || !Number.isFinite(price) || price <= 0) return 'Market comparison requires a positive market price.';
    return null;
};

export const evaluateResearchValuationPlan = (planInput: ResearchValuationPlan, quotePrice: number | null, quoteCurrency: string | null = null): ResearchValuationPlanResult => {
    const plan = parseResearchValuationPlan(planInput);
    if (plan.currentEps === null) return { plan, scenarioResults: [], impliedEpsCagrPct: null, comparableMarketPrice: null, comparisonIssue: null };
    const comparisonIssue = marketComparisonIssue(plan.epsProvenance, quotePrice, quoteCurrency);
    const marketPrice = comparisonIssue === null ? quotePrice : null;
    const scenarioResults = plan.scenarios.map((scenario) => {
        const result = calculateResearchMemoryValuation(scenario);
        const gapPct = marketPrice && marketPrice > 0 ? calculateResearchMemoryValuationGap(marketPrice, result.presentValue).pctOfMarketPrice : null;
        return {
            id: scenario.id,
            label: scenario.label,
            epsCagrPct: scenario.epsCagrPct,
            terminalPe: scenario.terminalPe,
            presentValue: result.presentValue,
            terminalEps: result.terminalEps,
            gapPct,
        };
    });
    const base = plan.scenarios.find((scenario) => scenario.id === 'base') ?? plan.scenarios[1];
    const impliedEpsCagrPct = marketPrice && marketPrice > 0
        ? calculateResearchMemoryImpliedEpsGrowth({
            marketPrice,
            currentEps: plan.currentEps,
            terminalPe: base.terminalPe,
            years: plan.years,
            annualDiscountRatePct: plan.annualDiscountRatePct,
        }).impliedEpsCagrPct
        : null;
    return { plan, scenarioResults, impliedEpsCagrPct, comparableMarketPrice: marketPrice, comparisonIssue };
};
