import { getIndicatorBaseWeights, getIndicatorStaleAfterDays, INDICATOR_REGISTRY } from './indicator-registry';
import { isScoredSentimentIndicator, marketClockTime, parseMarketReportDate, scoredSentimentObservationAt, SCORED_SENTIMENT_WINDOW_MS } from './market-observation-date';
import type { IndicatorData, MarketSignal } from './types/signal-v2';

export function hasRetrievalTimestamp(indicator: IndicatorData | undefined): boolean {
    // Older news and social responses omitted the basis on retrieval timestamps.
    return indicator?.metadata?.timestamp_basis === 'retrieved'
        || (indicator?.metadata?.timestamp_basis === undefined && (indicator?.name === 'social' || indicator?.name === 'news'));
}

/** Values are weight percentages, not input counts. Unknown observation dates are never marked fresh. */
export interface MarketEvidenceCoverage {
    configuredCount: number;
    scoredCount: number;
    unavailableKeys: string[];
    freshKeys: string[];
    staleKeys: string[];
    unknownDateKeys: string[];
    observedPct: number | null;
    fallbackPct: number | null;
    freshPct: number | null;
    stalePct: number | null;
    verifiedPartition: boolean;
    configuredWeightsVerified: boolean;
}

const close = (a: number, b: number) => Math.abs(a - b) < 0.005;
// The scorer sums fractional weights, so a full total can exceed 1 by one floating-point step.
const validWeight = (value: number) => Number.isFinite(value) && value >= 0 && value <= 1 + Number.EPSILON;
/** UTC calendar day, rejecting impossible dates instead of letting Date.parse normalize them. */
export function marketEvidenceDay(value: string | null | undefined): string | null {
    if (!value || !/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value) || !Number.isFinite(Date.parse(value))) return null;
    const day = value.slice(0, 10);
    return new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) === day ? day : null;
}

export function verifiedScoredObservationAt(indicator: IndicatorData): string | null {
    const metadata = indicator.metadata;
    return isScoredSentimentIndicator(indicator.name) && metadata?.timestamp_basis === 'observed'
        ? scoredSentimentObservationAt(indicator.last_updated, metadata.evaluated_at, metadata.retrieved_at) : null;
}

export function marketIndicatorAgeMs(indicator: IndicatorData, reference: string | null | undefined): number | null {
    if (indicator.metadata?.timestamp_basis !== 'observed' || !reference) return null;
    if (isScoredSentimentIndicator(indicator.name)) {
        const observation = verifiedScoredObservationAt(indicator);
        if (!observation) return null;
        const observed = marketClockTime(observation);
        const evaluated = marketClockTime(indicator.metadata.evaluated_at);
        const compared = marketClockTime(reference);
        if (Number.isFinite(compared)) return compared >= evaluated ? compared - observed : null;
        if (!parseMarketReportDate(reference)) return null;
        if (reference === new Date(evaluated).toISOString().slice(0, 10)) return evaluated - observed;
        const earliestAge = Date.parse(reference) - observed;
        // A calendar date alone only proves staleness once its entire day is beyond the window.
        return earliestAge > SCORED_SENTIMENT_WINDOW_MS ? earliestAge : null;
    }
    const observedDay = marketEvidenceDay(indicator.last_updated);
    const referenceDay = marketEvidenceDay(reference);
    if (!observedDay || !referenceDay || observedDay > referenceDay) return null;
    return Date.parse(referenceDay) - Date.parse(observedDay);
}

export function marketIndicatorFreshness(
    indicator: IndicatorData,
    reference: string | null | undefined,
    staleAfterDays = INDICATOR_REGISTRY[indicator.name]?.staleAfterDays,
): 'fresh' | 'stale' | 'unknown' {
    const age = marketIndicatorAgeMs(indicator, reference);
    const limit = isScoredSentimentIndicator(indicator.name) ? SCORED_SENTIMENT_WINDOW_MS
        : staleAfterDays === undefined ? null : staleAfterDays * 86_400_000;
    return age === null || limit === null ? 'unknown' : age > limit ? 'stale' : 'fresh';
}

export function marketEvidenceCoverage(signal: MarketSignal, snapshotDate: string | null | undefined): MarketEvidenceCoverage {
    const vixVal = signal.components.vix?.enabled === true && Number.isFinite(signal.components.vix.value)
        ? signal.components.vix.value
        : undefined;
    const enableSocial = signal.metadata.source_included ?? true;
    const weights = getIndicatorBaseWeights(signal.metadata.market, {
        vixValue: vixVal,
        highVolatilityOverride: signal.metadata.market === 'US' && (vixVal ?? 0) > 25,
        enableSocial,
    });
    const keys = Object.keys(weights).filter(key => weights[key] > 0);
    const total = keys.reduce((sum, key) => sum + weights[key], 0);
    const scored = keys.filter(key => signal.components[key]?.enabled === true);
    const unavailableKeys = keys.filter(key => !scored.includes(key));
    const source = signal.metadata.coverage_adjustment;
    const sourceValid = !!source && validWeight(source.active_weight) && validWeight(source.missing_weight)
        && close(source.active_weight + source.missing_weight, 1);
    const configuredValid = sourceValid && total > 0
        && close(scored.reduce((sum, key) => sum + signal.components[key].weight, 0), source!.active_weight)
        && close(scored.reduce((sum, key) => sum + weights[key] / total, 0), source!.active_weight)
        && scored.every(key => close(signal.components[key].weight, weights[key] / total));
    let freshWeight = 0;
    let staleWeight = 0;
    const freshKeys: string[] = [];
    const staleKeys: string[] = [];
    const unknownDateKeys: string[] = [];
    for (const key of scored) {
        const item = signal.components[key];
        const state = marketIndicatorFreshness(item, snapshotDate, getIndicatorStaleAfterDays(key, signal.metadata.market));
        if (state === 'fresh') { freshWeight += item.weight; freshKeys.push(key); }
        else if (state === 'stale') { staleWeight += item.weight; staleKeys.push(key); }
        else unknownDateKeys.push(key);
    }
    const verifiedPartition = configuredValid && unknownDateKeys.length === 0
        && close(freshWeight + staleWeight, source!.active_weight)
        && close(freshWeight + staleWeight + source!.missing_weight, 1);
    return {
        configuredCount: keys.length, scoredCount: scored.length, unavailableKeys,
        freshKeys: configuredValid ? freshKeys : [], staleKeys, unknownDateKeys,
        observedPct: sourceValid ? source!.active_weight * 100 : null,
        fallbackPct: sourceValid ? source!.missing_weight * 100 : null,
        freshPct: verifiedPartition ? freshWeight * 100 : null,
        stalePct: verifiedPartition ? staleWeight * 100 : null,
        verifiedPartition,
        configuredWeightsVerified: configuredValid,
    };
}
