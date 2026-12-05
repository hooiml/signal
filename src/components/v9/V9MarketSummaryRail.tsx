'use client';

import type { ReactNode } from 'react';
import type { MarketInternalsPayload } from '@/app/api/signals/internals/route';
import type { MarketSignal } from '@/lib/types/signal-v2';
import type { SavedMarketPulse } from '@/lib/v9-market-pulse';
import { getLivePulseSnapshot } from '@/lib/v9-live-market-pulse';
import { getIndicatorBaseWeights, getIndicatorDisplayName } from '@/lib/indicator-registry';
import { buildMarketBrief } from '@/lib/market-brief';
import { marketEvidenceCoverage, marketEvidenceDay } from '@/lib/market-evidence-coverage';
import { marketReadingLabel, marketTimestampLabel } from '@/lib/market-display';
import { MARKET_SCORE_TIER_THRESHOLDS } from '@/lib/market-score-thresholds';
import { signed } from '@/components/v8/market-v8-fixtures';
import { MarketUnscored } from '@/components/v8/V8Primitives';
import { confirmationBadge } from './V9MarketInternals';
import { V9MiniSparkline, V9RadialTickGauge } from './V9Primitives';
import styles from './v9-workspace.module.css';

type Tone = 'up' | 'neutral' | 'down';

const toneForTier = (tier: MarketSignal['tier']): Tone =>
    tier === 'buy' || tier === 'strong-buy' ? 'up' : tier === 'sell' || tier === 'strong-sell' ? 'down' : 'neutral';

function V9MarketScoreCard({ market, mode, badge, tone, timestamp, showModelInfo, children }: {
    readonly market: 'US' | 'MY';
    readonly mode: MarketSignal['mode'];
    readonly badge: string;
    readonly tone: Tone;
    readonly timestamp?: ReactNode;
    readonly showModelInfo?: boolean;
    readonly children?: ReactNode;
}) {
    return (
        <aside className={styles.v9SummaryRail} aria-label="Market summary">
            <section className={`${styles.card} ${styles.v9ScoreCard}`} data-tone={tone} aria-label="Market assessment">
                <div className={styles.v9ScoreHeaderRow}>
                    <div className={styles.v9ScoreTitleBlock}>
                        <h1>{market === 'MY' ? 'Malaysia · Bursa' : 'United States'}</h1>
                        <div className={styles.v9ScoreSubRow}>
                            <p className={styles.v9ScoreSub}>
                                {mode === 'contrarian' ? 'Contrarian' : 'Momentum'}
                                {timestamp && <> · {timestamp}</>}
                            </p>
                            {showModelInfo && (
                                <details className={styles.v9InfoPopover}>
                                    <summary aria-label="Model version info">i</summary>
                                    <div className={styles.v9InfoPopoverCard}>
                                        <b>{market === 'US' ? 'Model v2.2.0' : 'Malaysia v2'}</b>
                                        <p>
                                            {mode === 'contrarian'
                                                ? 'Contrarian lens treats extreme pessimism as potential opportunity and crowding as risk.'
                                                : 'Momentum lens tracks whether sentiment and volatility confirm trend strength.'}
                                        </p>
                                    </div>
                                </details>
                            )}
                        </div>
                    </div>
                    <span className={styles.toneBadge} data-tone={tone}>{badge}</span>
                </div>

                {children}
            </section>
        </aside>
    );
}

export function V9MarketSavedRail({ pulse, loading, briefAction }: {
    readonly pulse: SavedMarketPulse;
    readonly loading: boolean;
    readonly briefAction: ReactNode;
}) {
    return (
        <V9MarketScoreCard
            market={pulse.config.market}
            mode={pulse.config.mode}
            badge="Saved reading"
            tone="neutral"
            timestamp={<>Saved snapshot · <time dateTime={pulse.snapshotDate}>{marketTimestampLabel(pulse.snapshotDate)}</time></>}
        >
            <p className={styles.v9ScoreSub}>Saved daily score <strong data-testid="connected-score">{Math.round(pulse.score)}</strong>/100</p>
            <p className={styles.v9ScoreSub}>Last updated <time dateTime={pulse.savedAt}>{marketTimestampLabel(pulse.savedAt)}</time></p>
            <p className={styles.v9ScoreSub} role="status">{loading ? 'Refreshing market data…' : 'Live market data unavailable.'}</p>
            {briefAction}
        </V9MarketScoreCard>
    );
}

function overallCheckBadge(
    assessmentScore: number | null,
    internals: MarketInternalsPayload,
): { readonly label: string; readonly tone: Tone } {
    const items = internals.items;
    if (assessmentScore === null) return { label: `${items.length} checks`, tone: 'neutral' };
    if (internals.market === 'MY') {
        const upCount = items.filter(item => item.tone === 'up').length;
        const downCount = items.filter(item => item.tone === 'down').length;
        if (upCount >= 2) return { label: `Resilient locally · ${upCount}/${items.length}`, tone: 'up' };
        if (downCount >= 2) return { label: `Caution · ${downCount}/${items.length}`, tone: 'down' };
        return { label: `Mixed · ${items.length} checks`, tone: 'neutral' };
    }
    const signalBearish = assessmentScore < 40;
    const signalBullish = assessmentScore >= 65;
    if (signalBearish) {
        const confirms = items.filter(item => item.tone === 'down').length;
        return confirms >= 2
            ? { label: `Confirms caution · ${confirms}/${items.length}`, tone: 'down' }
            : { label: `Mixed vs caution · ${confirms}/${items.length}`, tone: 'neutral' };
    }
    if (signalBullish) {
        const confirms = items.filter(item => item.tone === 'up').length;
        return confirms >= 2
            ? { label: `Confirms strength · ${confirms}/${items.length}`, tone: 'up' }
            : { label: `Divergent · ${confirms}/${items.length}`, tone: 'neutral' };
    }
    const downCount = items.filter(item => item.tone === 'down').length;
    const upCount = items.filter(item => item.tone === 'up').length;
    if (downCount >= 2) return { label: `Cautious internals · ${downCount}/${items.length}`, tone: 'down' };
    if (upCount >= 2) return { label: `Constructive · ${upCount}/${items.length}`, tone: 'up' };
    return { label: `Balanced · ${items.length} checks`, tone: 'neutral' };
}

export function V9MarketSummaryRail({
    market,
    mode,
    social,
    signal,
    referenceDate,
    receivedAt,
    comparisonNotice,
    briefAction,
    onOpenDrivers,
    onOpenToday,
    onOpenScenarios,
    onReviewEvidence,
}: {
    readonly market: 'US' | 'MY';
    readonly mode: 'standard' | 'contrarian';
    readonly social: boolean;
    readonly signal: MarketSignal;
    readonly referenceDate?: string;
    readonly receivedAt?: string;
    readonly comparisonNotice?: string | null;
    readonly briefAction: ReactNode;
    readonly onOpenDrivers: () => void;
    readonly onOpenToday: () => void;
    readonly onOpenScenarios: () => void;
    readonly onReviewEvidence: () => void;
}) {
    const snapshot = getLivePulseSnapshot(signal);
    const snapshotDay = snapshot?.snapshotDate;
    const timestamp = snapshot?.savedAt
        ? <>Last updated <time dateTime={snapshot.savedAt}>{marketTimestampLabel(snapshot.savedAt)}</time></>
        : snapshotDay
            ? <>Snapshot <time dateTime={snapshotDay}>{marketTimestampLabel(snapshotDay)}</time></>
            : marketEvidenceDay(receivedAt)
                ? <>Checked <time dateTime={receivedAt}>{marketTimestampLabel(receivedAt)}</time></>
                : undefined;
    const evidenceReference = snapshotDay ?? referenceDate ?? receivedAt;
    const brief = buildMarketBrief(signal, evidenceReference);
    const coverage = marketEvidenceCoverage(signal, evidenceReference);
    const { observedPct, freshPct, stalePct, fallbackPct } = coverage;
    const delta = signal.metadata.score_delta?.delta;
    const prevDate = signal.metadata.score_delta?.previous_date;
    const currentScore = signal.composite_score >= 0 && signal.composite_score <= 100 ? signal.composite_score : null;
    const unavailable = brief.status === 'unavailable';
    const tone = unavailable ? 'neutral' : toneForTier(signal.tier);
    const badge = unavailable ? 'Assessment unavailable'
        : `${brief.status === 'limited' ? 'Limited evidence · ' : ''}${marketReadingLabel(signal.tier)}`;
    const reasons: string[] = [];
    // The coverage row already names the missing inputs.
    const primaryReason = brief.reasons.find(reason => reason.code !== 'missing');
    if (primaryReason) reasons.push(primaryReason.text);
    if (unavailable && brief.reasons[0]?.code === 'no-fresh-evidence') {
        const gap = brief.reasons.find(reason => reason.code === 'stale' || reason.code === 'unknown-date');
        if (gap) reasons.push(gap.text);
    }
    for (const [key, label] of [[brief.supportKey, 'Leading support'], [brief.conflictKey, 'Leading conflict']] as const) {
        if (key && reasons.length < 2) {
            const input = signal.components[key];
            reasons.push(`${label} · ${input.display_name || getIndicatorDisplayName(key)} (${marketReadingLabel(input.signal)}).`);
        }
    }

    const vixComponent = signal.components.vix;
    const effectiveSourceEnabled = signal.metadata.source_included ?? social;
    const isUsVix = signal.metadata.market === 'US' && vixComponent?.enabled === true && Number.isFinite(vixComponent.value);
    const elevatedVolatility = isUsVix && (vixComponent?.value ?? 0) > 25;
    const elevatedWeights = elevatedVolatility
        ? getIndicatorBaseWeights('US', { vixValue: vixComponent?.value, enableSocial: effectiveSourceEnabled })
        : null;
    const baselineUsVixWeight = getIndicatorBaseWeights('US', { enableSocial: effectiveSourceEnabled }).vix;

    const staleItems = coverage.staleKeys
        .map(itemKey => ({ key: itemKey, comp: signal.components[itemKey] }))
        .filter((entry): entry is { key: string; comp: NonNullable<MarketSignal['components'][string]> } => Boolean(entry.comp))
        .sort((a, b) => (b.comp.weight ?? 0) - (a.comp.weight ?? 0));
    const topStale = staleItems[0] ?? null;
    const topStaleDay = topStale ? marketEvidenceDay(topStale.comp.last_updated) : null;
    const topStaleAgeDays = topStaleDay && snapshotDay
        ? Math.round((Date.parse(`${snapshotDay}T00:00:00Z`) - Date.parse(`${topStaleDay}T00:00:00Z`)) / 86_400_000)
        : null;

    const missingLabels = coverage.unavailableKeys.map(getIndicatorDisplayName);
    const coverageSubtext = [
        `${coverage.scoredCount} of ${coverage.configuredCount} inputs`,
        missingLabels.length > 0
            ? `${missingLabels.join(', ')} missing`
            : !social
                ? market === 'MY'
                    ? 'News off by setting'
                    : 'Social off by setting'
                : null,
    ]
        .filter(Boolean)
        .join(' · ');

    return (
        <V9MarketScoreCard
            market={market}
            mode={mode}
            badge={badge}
            tone={tone}
            timestamp={timestamp}
            showModelInfo
        >
            {reasons.length > 0 && <ul className={styles.v9BriefLine}>{reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}
            {unavailable && <button type="button" className={styles.textLink} onClick={onReviewEvidence}>Review indicator evidence →</button>}
            {unavailable ? (
                snapshotDay && currentScore !== null && <p className={styles.v9ScoreSub}>Calculated daily score <strong data-testid="connected-score">{Math.round(currentScore)}</strong>/100 · <time dateTime={snapshotDay}>{marketTimestampLabel(snapshotDay)}</time></p>
            ) : <div className={styles.v9HeroInstrument}>
                <span className={styles.v9ScoreSub}>Daily score · {snapshotDay ? <time dateTime={snapshotDay}>{marketTimestampLabel(snapshotDay)}</time> : 'Snapshot date unavailable'}</span>
                <V9RadialTickGauge score={currentScore} tone={tone} neutralLower={MARKET_SCORE_TIER_THRESHOLDS.neutralLower} neutralUpper={MARKET_SCORE_TIER_THRESHOLDS.neutralUpper}
                    size="lg" scoreTestId="connected-score" ariaLabel={`Daily score ${currentScore} out of 100`} showScaleLabels />
            </div>}
            {!comparisonNotice && (
                <div className={styles.v9HeroDeltas}>
                    <button type="button" className={styles.v9DeltaBtn} onClick={onOpenDrivers}>
                        <span className={styles.v9DeltaLabel}>
                            {unavailable && 'Calculated score '}
                            {prevDate ? `vs ${marketTimestampLabel(prevDate)}` : 'vs prior'}
                        </span>
                        <span
                            className={styles.v9DeltaVal}
                            data-direction={!unavailable && typeof delta === 'number' && delta !== 0 ? (delta > 0 ? 'up' : 'down') : undefined}
                        >
                            {typeof delta === 'number' && Number.isFinite(delta)
                                ? `${signed(delta, 1)} pts`
                                : 'Details'}{' '}
                            <span aria-hidden="true">↗</span>
                        </span>
                    </button>
                </div>
            )}
            {comparisonNotice && <p className={styles.v9Caution}>{comparisonNotice}</p>}

            {elevatedWeights && (
                <p className={styles.v9Caution}>
                    VIX is above 25, so its weight ramps smoothly to {(elevatedWeights.vix * 100).toFixed(0)}% of the US score (from its {(baselineUsVixWeight * 100).toFixed(0)}% baseline).
                </p>
            )}

            <div className={styles.v9TrustGrid} data-has-stale={topStale ? 'true' : 'false'}>
                <div className={styles.v9CoverageBox}>
                    <div className={styles.v9CoverageHead}>
                        <span>Evidence coverage</span>
                        <span>{coverage.configuredWeightsVerified && observedPct !== null ? `${Math.round(observedPct)}% of weight` : 'Weight unavailable'}</span>
                    </div>
                    {freshPct !== null && stalePct !== null && fallbackPct !== null ? (
                        <div className={styles.v9CoverageTrack} role="img"
                            aria-label={`Evidence weight: ${Math.round(freshPct)}% fresh, ${Math.round(stalePct)}% stale, ${Math.round(fallbackPct)}% fallback`}>
                            {freshPct > 0 && <span className={styles.v9CovSegFresh} style={{ flex: freshPct }} />}
                            {stalePct > 0 && <span className={styles.v9CovSegStale} style={{ flex: stalePct }} />}
                            {fallbackPct > 0 && <span className={styles.v9CovSegMissing} style={{ flex: fallbackPct }} />}
                        </div>
                    ) : coverage.configuredWeightsVerified && fallbackPct !== null && (
                        <small className={styles.v9CoverageNote}>
                            {Math.round(fallbackPct)}% fallback · Freshness breakdown unavailable
                        </small>
                    )}
                    <small className={styles.v9CoverageNote}>{coverageSubtext}</small>
                </div>

                {topStale && (
                    <div className={styles.v9StaleBox} role="note">
                        <b>{coverage.configuredWeightsVerified && topStale.comp.weight >= 0.35 ? 'Main driver is stale' : 'Stale input included'}</b>
                        <span>
                            {topStale.comp.display_name || getIndicatorDisplayName(topStale.key)}
                            {coverage.configuredWeightsVerified && ` (${Math.round(topStale.comp.weight * 100)}% wt)`}
                            {topStaleDay ? ` dated ${marketTimestampLabel(topStaleDay)}` : ''}
                            {topStaleAgeDays !== null && topStaleAgeDays > 0 ? `, ${topStaleAgeDays} ${topStaleAgeDays === 1 ? 'day' : 'days'} old` : ''}.
                        </span>
                    </div>
                )}
            </div>

            <div className={styles.v9CardFoot}>
                <button type="button" className={styles.textLink} onClick={onOpenToday}>What changed today? →</button>
                <button type="button" className={styles.textLink} onClick={onOpenScenarios}>Scenarios →</button>
                <a className={styles.textLink} href="#market-settings">Market settings</a>
                {briefAction}
            </div>
        </V9MarketScoreCard>
    );
}

export function V9CrossMarketStrip({
    market,
    assessmentScore,
    internals,
    internalsLoading = false,
    onOpenContext,
}: {
    readonly market: 'US' | 'MY';
    readonly assessmentScore: number | null;
    readonly internals?: MarketInternalsPayload | null;
    readonly internalsLoading?: boolean;
    readonly onOpenContext: () => void;
}) {
    const hasInternals = Boolean(internals && internals.available && internals.items.length > 0);
    const summaryBadge = hasInternals && internals ? overallCheckBadge(assessmentScore, internals) : null;

    return (
        <section className={`${styles.card} ${styles.v9CrossStrip}`} aria-label="Cross-Market Check">
            <div className={styles.v9CrossStripHead}>
                <div className={styles.v9CrossStripTitle}>
                    <div className={styles.v9CrossStripTitleRow}>
                        <h3>Cross-Market Check</h3>
                        {internalsLoading && !internals ? (
                            <span className={styles.toneBadge}>Loading</span>
                        ) : summaryBadge ? (
                            <span className={styles.toneBadge} data-tone={summaryBadge.tone}>{summaryBadge.label}</span>
                        ) : (
                            <span className={styles.toneBadge}>Unavailable</span>
                        )}
                    </div>
                    <p>{market === 'MY' ? 'KLCI, Ringgit & US credit' : 'Yahoo benchmarks'} · <MarketUnscored /></p>
                </div>
                {hasInternals && internals && (
                    <button type="button" className={styles.textLink} onClick={onOpenContext}>
                        Inspect {internals.items.length} baseline charts ↓
                    </button>
                )}
            </div>

            {hasInternals && internals ? (
                <div className={styles.v9CrossStripGrid} data-cols="3">
                    {internals.items.map(item => {
                        const check = confirmationBadge(
                            assessmentScore,
                            item.tone,
                            market === 'MY' && item.id === 'global_credit',
                        );
                        return (
                            <div key={item.id} className={styles.v9CrossTile}>
                                <div className={styles.v9CrossTileTop}>
                                    <b>{item.name}</b>
                                    <span className={styles.v9StatusText} data-tone={check.tone}>
                                        <span className={styles.v9StatusDot} aria-hidden="true" />
                                        {check.label}
                                    </span>
                                </div>
                                <div className={styles.v9CrossTileMetricRow}>
                                    <strong className={styles.v9CrossTileVal}>{item.latestLabel}</strong>
                                    {item.points.length >= 2 && (
                                        <V9MiniSparkline
                                            values={item.points.map(pt => pt.value)}
                                            tone={check.tone}
                                            baseline={item.points.at(-1)?.baseline ?? null}
                                        />
                                    )}
                                </div>
                                <small className={styles.v9CrossTileMeta}>{item.baselineLabel}</small>
                            </div>
                        );
                    })}
                </div>
            ) : (
                <p className={styles.v9FngFallback}>
                    {internalsLoading
                        ? 'Fetching cross-market confirmation series…'
                        : 'Cross-market reference feed is unavailable right now. Signal scoring is unaffected.'}
                </p>
            )}
        </section>
    );
}
