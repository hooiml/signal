import { getIndicatorReleaseSchedule, getIndicatorStaleAfterDays } from './indicator-registry';
import { hasRetrievalTimestamp, marketEvidenceDay, marketIndicatorAgeMs, verifiedScoredObservationAt } from './market-evidence-coverage';
import { isScoredSentimentIndicator, marketClockTime, SCORED_SENTIMENT_WINDOW_MS } from './market-observation-date';
import type { MarketSignal } from './types/signal-v2';

const DAY_MS = 86_400_000;

export function marketIndicatorClock(signal: MarketSignal, key: string, reference: string) {
    const indicator = signal.components[key];
    const release = getIndicatorReleaseSchedule(key, signal.metadata.market, indicator?.metadata?.unit);
    const staleAfterDays = getIndicatorStaleAfterDays(key, signal.metadata.market);
    const rolling = isScoredSentimentIndicator(key);
    const limitMs = rolling ? SCORED_SENTIMENT_WINDOW_MS : staleAfterDays === undefined ? null : staleAfterDays * DAY_MS;
    const limitLabel = rolling ? '24 hours' : staleAfterDays === undefined ? null : `${staleAfterDays} calendar day${staleAfterDays === 1 ? '' : 's'}`;
    const candidate = indicator?.last_updated ?? '';
    const observedAt = !indicator ? null : rolling ? verifiedScoredObservationAt(indicator)
        : indicator.metadata?.timestamp_basis === 'observed' && marketEvidenceDay(candidate) ? candidate : null;
    const retrieved = indicator?.metadata?.retrieved_at ?? (hasRetrievalTimestamp(indicator) ? candidate : undefined);
    const evaluated = rolling ? indicator?.metadata?.evaluated_at : undefined;
    const ageMs = observedAt && indicator?.enabled ? marketIndicatorAgeMs(indicator, reference) : null;
    const ageFraction = ageMs !== null && limitMs !== null ? Math.min(1, ageMs / limitMs) : null;
    const stale = ageMs !== null && limitMs !== null && ageMs > limitMs;
    const status = !indicator ? 'No supplied input' : !indicator.enabled ? 'Disabled'
        : !observedAt ? 'Observation time unknown' : ageFraction === null ? 'Freshness unknown'
        : stale ? (indicator.weight > 0 ? 'Stale · included by service' : 'Stale') : 'Within freshness limit';

    return {
        release,
        observedAt,
        retrievedAt: Number.isFinite(marketClockTime(retrieved)) ? retrieved : undefined,
        evaluatedAt: Number.isFinite(marketClockTime(evaluated)) ? evaluated : undefined,
        limitLabel,
        ageFraction,
        stale,
        status,
    };
}
