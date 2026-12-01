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
import { confirmationBadge } from './V9MarketInternals';
import { V9MiniSparkline, V9RadialTickGauge } from './V9Primitives';
import styles from './v9-workspace.module.css';

type Tone = 'up' | 'neutral' | 'down';

const toneForTier = (tier: MarketSignal['tier']): Tone =>
    tier === 'buy' || tier === 'strong-buy' ? 'up' : tier === 'sell' || tier === 'strong-sell' ? 'down' : 'neutral';

function V9MarketScoreCard({ market, mode, tier, score, timestamp, showModelInfo, gaugeDetails, children }: {
    readonly market: 'US' | 'MY';
    readonly mode: MarketSignal['mode'];
    readonly tier: MarketSignal['tier'];
    readonly score: number | null;
    readonly timestamp?: ReactNode;
    readonly showModelInfo?: boolean;
    readonly gaugeDetails?: ReactNode;
    readonly children?: ReactNode;
}) {
    const tone = toneForTier(tier);
    const { neutralLower, neutralUpper } = MARKET_SCORE_TIER_THRESHOLDS;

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
                    <span className={styles.toneBadge} data-tone={tone}>{marketReadingLabel(tier)}</span>
                </div>

                <div className={styles.v9HeroInstrument}>
                    <V9RadialTickGauge
                        score={score}
                        tone={tone}
                        neutralLower={neutralLower}
                        neutralUpper={neutralUpper}
                        size="lg"
                        scoreTestId="connected-score"
                        ariaLabel={score !== null ? `Score ${Math.round(score)} out of 100` : 'Score unavailable'}
                        showScaleLabels
                    />
                    {gaugeDetails}
                </div>

                {children}
            </section>
        </aside>
    );
}

export function V9MarketSavedRail({ pulse, loading }: { readonly pulse: SavedMarketPulse; readonly loading: boolean }) {
    return (
        <V9MarketScoreCard
            market={pulse.config.market}
            mode={pulse.config.mode}
            tier={pulse.tier}
            score={pulse.score}
            timestamp={<>Saved snapshot · <time dateTime={pulse.snapshotDate}>{marketTimestampLabel(pulse.snapshotDate)}</time></>}
        >
            <p className={styles.v9ScoreSub}>Last updated <time dateTime={pulse.savedAt}>{marketTimestampLabel(pulse.savedAt)}</time></p>
            <p className={styles.v9ScoreSub} role="status">{loading ? 'Refreshing market data…' : 'Live market data unavailable.'}</p>
        </V9MarketScoreCard>
    );
}

function overallCheckBadge(
    signalScore: number,
    internals: MarketInternalsPayload,
): { readonly label: string; readonly tone: Tone } {
    const items = internals.items;
    if (internals.market === 'MY') {
        const upCount = items.filter(item => item.tone === 'up').length;
        const downCount = items.filter(item => item.tone === 'down').length;
        if (upCount >= 2) return { label: `Resilient locally · ${upCount}/${items.length}`, tone: 'up' };
        if (downCount >= 2) return { label: `Caution · ${downCount}/${items.length}`, tone: 'down' };
        return { label: `Mixed · ${items.length} checks`, tone: 'neutral' };
    }
    const signalBearish = signalScore < 40;
    const signalBullish = signalScore >= 65;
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

function findRangeStartComparison(
    signal: MarketSignal,
    snapshotDay: string | null,
    prevDay: string | null,
): { readonly date: string; readonly delta: number } | null {
    const history = signal.metadata.score_history;
    const currentScore = Number.isFinite(signal.composite_score) ? signal.composite_score : null;
    if (!history || history.length === 0 || currentScore === null) return null;

    const refMs = snapshotDay ? Date.parse(`${snapshotDay}T00:00:00Z`) : Date.now();
    const valid = history
        .map(entry => ({
            date: marketEvidenceDay(entry.date) ?? entry.date,
            ms: Date.parse(entry.date),
            score: entry.score,
        }))
        .filter(entry =>
            Number.isFinite(entry.ms)
            && Number.isFinite(entry.score)
            && (!snapshotDay || entry.date < snapshotDay)
            && (!prevDay || entry.date !== prevDay),
        )
        .sort((a, b) => a.ms - b.ms);

    if (valid.length === 0) return null;
    const ninetyTwoDaysMs = 92 * 86_400_000;
    const inQuarter = valid.filter(entry => refMs - entry.ms <= ninetyTwoDaysMs);
    const baseline = inQuarter[0] ?? valid[0];
    if (!baseline) return null;
    return {
        date: baseline.date,
        delta: currentScore - baseline.score,
    };
}

export function V9MarketSummaryRail({
    market,
    mode,
    social,
    signal,
    referenceDate,
    receivedAt,
    comparisonNotice,
    onOpenDrivers,
    onOpenToday,
    onOpenScenarios,
}: {
    readonly market: 'US' | 'MY';
    readonly mode: 'standard' | 'contrarian';
    readonly social: boolean;
    readonly signal: MarketSignal;
    readonly referenceDate?: string;
    readonly receivedAt?: string;
    readonly comparisonNotice?: string | null;
    readonly onOpenDrivers: () => void;
    readonly onOpenToday: () => void;
    readonly onOpenScenarios: () => void;
}) {
    const snapshot = getLivePulseSnapshot(signal);
    const snapshotDay = snapshot?.snapshotDate;
    const referenceDay = snapshotDay ?? marketEvidenceDay(referenceDate);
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
    const scoredWeightPct = coverage.observedPct ?? Math.round((signal.metadata.coverage_adjustment?.active_weight ?? 1) * 100);
    const delta = signal.metadata.score_delta?.delta;
    const prevDate = signal.metadata.score_delta?.previous_date;
    const prevDay = marketEvidenceDay(prevDate);
    const rangeBaseline = findRangeStartComparison(signal, referenceDay, prevDay);
    const currentScore = Number.isFinite(signal.composite_score) ? signal.composite_score : null;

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

    const staleWeightPct = Math.min(scoredWeightPct, staleItems.reduce((sum, item) => sum + (item.comp.weight ?? 0) * 100, 0));
    const freshWeightPct = Math.max(0, scoredWeightPct - staleWeightPct);
    const missingWeightPct = Math.max(0, 100 - scoredWeightPct);

    return (
        <V9MarketScoreCard
            market={market}
            mode={mode}
            tier={signal.tier}
            score={currentScore}
            timestamp={timestamp}
            showModelInfo
            gaugeDetails={!comparisonNotice && (
                <div className={styles.v9HeroDeltas}>
                    <button type="button" className={styles.v9DeltaBtn} onClick={onOpenDrivers}>
                        <span className={styles.v9DeltaLabel}>
                            {prevDate ? `vs ${marketTimestampLabel(prevDate)}` : 'vs prior'}
                        </span>
                        <span
                            className={styles.v9DeltaVal}
                            data-direction={typeof delta === 'number' && delta !== 0 ? (delta > 0 ? 'up' : 'down') : undefined}
                        >
                            {typeof delta === 'number' && Number.isFinite(delta)
                                ? `${signed(delta, 1)} pts`
                                : 'Details'}{' '}
                            <span aria-hidden="true">↗</span>
                        </span>
                    </button>
                    {rangeBaseline && (
                        <div className={styles.v9DeltaItem}>
                            <span className={styles.v9DeltaLabel}>vs {marketTimestampLabel(rangeBaseline.date)}</span>
                            <span
                                className={styles.v9DeltaVal}
                                data-direction={rangeBaseline.delta > 0.5 ? 'up' : rangeBaseline.delta < -0.5 ? 'down' : undefined}
                            >
                                {signed(rangeBaseline.delta, 0)} pts
                            </span>
                        </div>
                    )}
                </div>
            )}
        >
            {comparisonNotice && <p className={styles.v9Caution}>{comparisonNotice}</p>}

            {elevatedWeights && (
                <p className={styles.v9Caution}>
                    VIX is above 25, so its weight ramps smoothly to {(elevatedWeights.vix * 100).toFixed(0)}% of the US score (from its {(baselineUsVixWeight * 100).toFixed(0)}% baseline).
                </p>
            )}

            {brief.status !== 'unavailable' && (
                <p className={styles.v9BriefLine}>
                    <strong>Brief:</strong> {brief.conclusion}
                </p>
            )}

            <div className={styles.v9TrustGrid} data-has-stale={topStale ? 'true' : 'false'}>
                <div className={styles.v9CoverageBox}>
                    <div className={styles.v9CoverageHead}>
                        <span>Evidence coverage</span>
                        <span>{Math.round(scoredWeightPct)}% of weight</span>
                    </div>
                    <div className={styles.v9CoverageTrack} aria-hidden="true">
                        {freshWeightPct > 0 && <span className={styles.v9CovSegFresh} style={{ flex: freshWeightPct }} />}
                        {staleWeightPct > 0 && <span className={styles.v9CovSegStale} style={{ flex: staleWeightPct }} />}
                        {missingWeightPct > 0 && <span className={styles.v9CovSegMissing} style={{ flex: missingWeightPct }} />}
                    </div>
                    <small className={styles.v9CoverageNote}>{coverageSubtext}</small>
                </div>

                {topStale && (
                    <div className={styles.v9StaleBox} role="note">
                        <b>{(topStale.comp.weight ?? 0) >= 0.35 ? 'Main driver is stale' : 'Stale input included'}</b>
                        <span>
                            {topStale.comp.display_name || getIndicatorDisplayName(topStale.key)} ({Math.round(topStale.comp.weight * 100)}% wt)
                            {topStaleDay ? ` dated ${marketTimestampLabel(topStaleDay)}` : ''}
                            {topStaleAgeDays !== null && topStaleAgeDays > 0 ? `, ${topStaleAgeDays} ${topStaleAgeDays === 1 ? 'day' : 'days'} old` : ''}.
                        </span>
                    </div>
                )}
            </div>

            <div className={styles.v9CardFoot}>
                <button type="button" className={styles.textLink} onClick={onOpenToday}>What changed today? →</button>
                <button type="button" className={styles.textLink} onClick={onOpenScenarios}>Scenarios →</button>
            </div>
        </V9MarketScoreCard>
    );
}

export function V9CrossMarketStrip({
    market,
    signalScore,
    internals,
    internalsLoading = false,
    onOpenContext,
}: {
    readonly market: 'US' | 'MY';
    readonly signalScore: number;
    readonly internals?: MarketInternalsPayload | null;
    readonly internalsLoading?: boolean;
    readonly onOpenContext: () => void;
}) {
    const hasInternals = Boolean(internals && internals.available && internals.items.length > 0);
    const summaryBadge = hasInternals && internals ? overallCheckBadge(signalScore, internals) : null;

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
                    <p>{market === 'MY' ? 'KLCI, Ringgit & US credit · Context (not scored)' : 'Yahoo benchmarks · Context (not scored)'}</p>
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
                            signalScore,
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
