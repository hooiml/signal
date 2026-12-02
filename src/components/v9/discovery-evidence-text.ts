import type { DiscoveryCatalyst, QualityDiscoveryResult } from '../../lib/types/research-discovery';
import { discoveryValuationEvidence } from '../../lib/research/discovery-opportunity';

export function valuationScreenText(valuation: QualityDiscoveryResult['valuation']) {
    const { summary, matchedRules } = discoveryValuationEvidence(valuation);
    return [summary, ...matchedRules].join(' · ');
}

export const signedPercent = (value: number) =>
    `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)}%`;

// Older scans used zero for both a flat trend and an unavailable baseline.
export const hasDiscoveryTrend = (value: number, available: boolean | undefined) => available ?? value !== 0;
export const discoveryTrendText = (value: number, available: boolean | undefined) =>
    hasDiscoveryTrend(value, available) ? signedPercent(value) : 'Unavailable';

export const earningsTimingText = (timing: DiscoveryCatalyst['timing']) =>
    timing === 'pre-market' ? 'before open' : timing === 'after-hours' ? 'after close' : 'time not supplied';
