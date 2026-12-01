import type { MarketSignal } from '@/lib/types/signal-v2';
import { MetricGlossary } from './MetricGlossary';
import { metricForIndicator } from '@/lib/learn/metric-links';
import { verifiedScoredObservationAt, type MarketEvidenceCoverage } from '@/lib/market-evidence-coverage';
import { marketTimestampLabel } from '@/lib/market-display';
import layout from './market-v8-connected.module.css';

type Segment = { key: string; label: string; weight: number; state: 'fresh' | 'stale' | 'unknown' | 'fallback' };
const stateLabel = { fresh: 'fresh', stale: 'stale', unknown: 'freshness unverified', fallback: 'neutral fallback' } as const;

/** Score weight by input: clean horizontal segmented bar + hairline legend rows. */
export function MarketCoverageRing({ signal, coverage, onSelect }: {
    signal: MarketSignal; coverage: MarketEvidenceCoverage;
    onSelect: (key: string, element: HTMLButtonElement) => void;
}) {
    if (coverage.observedPct === null || coverage.fallbackPct === null) return null;
    const inputs: Segment[] = Object.entries(signal.components)
        .filter(([, item]) => item.enabled !== false && item.weight > 0)
        .sort(([, a], [, b]) => b.weight - a.weight)
        .map(([key, item]) => ({
            key, label: item.display_name, weight: item.weight * 100,
            state: coverage.staleKeys.includes(key) ? 'stale' : coverage.freshKeys.includes(key) ? 'fresh' : 'unknown',
        }));
    const segments: Segment[] = coverage.fallbackPct > 0 ? [...inputs, { key: 'fallback', label: 'Neutral fallback', weight: coverage.fallbackPct, state: 'fallback' }] : inputs;
    const newsEvidence = signal.metadata.news_evidence;
    const newsIndicator = signal.components.news;
    const newsObservedAt = newsIndicator && verifiedScoredObservationAt(newsIndicator);
    const newsObservation = !newsIndicator
        ? 'aggregate sentiment observation unavailable'
        : newsObservedAt
            ? `aggregate sentiment observed ${marketTimestampLabel(newsObservedAt)}`
            : 'aggregate sentiment observation timestamp unknown';
    const myNewsFreshness = signal.metadata.market === 'MY'
        ? `MY news: ${newsEvidence?.eligible_count === undefined ? 'eligible article count unavailable' : `${newsEvidence.eligible_count} eligible dated article${newsEvidence.eligible_count === 1 ? '' : 's'}`} · ${newsEvidence?.within_24h_count === undefined ? '24-hour count unavailable' : `${newsEvidence.within_24h_count} dated within 24h`} of ${newsEvidence?.evaluated_at ? marketTimestampLabel(newsEvidence.evaluated_at) : 'an unavailable evidence-check time'} · ${newsObservation}.`
        : null;
    const total = segments.reduce((sum, segment) => sum + segment.weight, 0) || 1;
    const bars = segments.map((segment, index) => {
        const x = (segments.slice(0, index).reduce((sum, prev) => sum + prev.weight, 0) / total) * 300;
        const width = (segment.weight / total) * 300;
        return { segment, x, width: Math.max(0, width - (segments.length > 1 ? 2 : 0)) };
    });

    return <div className={layout.coverageRing}>
        <div className={layout.coverageBarHead}>
            <strong className={layout.coveragePct}>{Math.round(coverage.observedPct)}% <span>scored</span></strong>
            <span className={layout.coverageSummary}>{coverage.fallbackPct > 0 ? `${Math.round(coverage.fallbackPct)}% fallback` : 'All inputs scored'}</span>
        </div>
        <svg className={layout.coverageBarSvg} viewBox="0 0 300 12" preserveAspectRatio="none" role="img" aria-label={`Score weight: ${segments.map(segment => `${segment.label} ${segment.weight.toFixed(1)}%, ${stateLabel[segment.state]}`).join('; ')}.`}>
            <rect x="0" y="1" width="300" height="10" rx="5" fill="var(--surface-muted)" />
            {bars.map(({ segment, x, width }) => (
                <rect
                    key={segment.key}
                    data-indicator={segment.key}
                    data-state={segment.state}
                    x={x.toFixed(1)}
                    y="1"
                    width={width.toFixed(1)}
                    height="10"
                    rx="4"
                />
            ))}
        </svg>
        <ul className={layout.ringLegend}>
            {segments.map(segment => <li key={segment.key}>
                {segment.state === 'fallback'
                    ? <span className={layout.ringItem}><i data-indicator="fallback" aria-hidden="true" />{segment.label}<b>{segment.weight.toFixed(0)}%</b></span>
                    : <MetricGlossary metric={metricForIndicator(segment.key)} onInspect={element => onSelect(segment.key, element)} buttonProps={{ type: 'button', className: layout.ringItem, 'data-indicator': segment.key, 'aria-label': segment.label }}><i data-indicator={segment.key} aria-hidden="true" />{segment.label}<small>{stateLabel[segment.state]}</small><b>{segment.weight.toFixed(0)}%</b></MetricGlossary>}
            </li>)}
        </ul>
        <p className={layout.ringNote}>Scored weight: {coverage.observedPct.toFixed(1)}%.</p>
        {myNewsFreshness && <p className={layout.ringNote}>{myNewsFreshness}</p>}
    </div>;
}
