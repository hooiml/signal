'use client';

import { useId, type ReactNode } from 'react';
import type { MarketInternalsPayload } from '@/app/api/signals/internals/route';
import type { MarketSignal } from '@/lib/types/signal-v2';
import type { SavedMarketPulse } from '@/lib/v9-market-pulse';
import { getLivePulseSnapshot } from '@/lib/v9-live-market-pulse';
import { getIndicatorBaseWeights, getIndicatorDisplayName } from '@/lib/indicator-registry';
import { buildMarketBrief } from '@/lib/market-brief';
import { marketEvidenceCoverage, marketEvidenceDay } from '@/lib/market-evidence-coverage';
import { marketReadingLabel, marketTimestampLabel } from '@/lib/market-display';
import { signed } from '@/components/v8/market-v8-fixtures';
import { MarketUnscored } from '@/components/v8/V8Primitives';
import { confirmationBadge } from './V9MarketInternals';
import { V9MiniSparkline } from './V9Primitives';
import { V9MarketGauge } from './V9MarketGauge';
import { PendingMarketDrivers } from './V9MarketPulse';
import pulseStyles from './v9-market-pulse.module.css';
import styles from './v9-workspace.module.css';

type Tone = 'up' | 'neutral' | 'down';

const toneForTier = (tier: MarketSignal['tier']): Tone =>
    tier === 'buy' || tier === 'strong-buy' ? 'up' : tier === 'sell' || tier === 'strong-sell' ? 'down' : 'neutral';

export function V9MarketSavedRail({ pulse, loading, briefAction, ageLabel, timedOut, onRetry }: {
    readonly pulse: SavedMarketPulse;
    readonly loading: boolean;
    readonly briefAction: ReactNode;
    readonly ageLabel: string;
    readonly timedOut: boolean;
    readonly onRetry?: () => void;
}) {
    return (
        <section className={`${pulseStyles.sentiment} ${pulseStyles.savedSentiment}`} data-tone="neutral" aria-label="Market assessment">
            <h1 className={styles.visuallyHidden}>{pulse.config.market === 'MY' ? 'Malaysia · Bursa' : 'United States'}</h1>
            <header className={pulseStyles.sentimentHead}>
                <h2>Market sentiment</h2>
                <span className={styles.toneBadge}>Saved reading</span>
            </header>
            <V9MarketGauge score={pulse.score} mode={pulse.config.mode} tone={toneForTier(pulse.tier)} label={marketReadingLabel(pulse.tier)} testId="connected-score" />
            <div className={pulseStyles.savedDates}>
                <p>Saved snapshot · <time dateTime={pulse.snapshotDate}>{marketTimestampLabel(pulse.snapshotDate)}</time>{ageLabel && ` · ${ageLabel}`}</p>
                <p>Last updated <time dateTime={pulse.savedAt}>{marketTimestampLabel(pulse.savedAt)}</time></p>
            </div>
            {loading && <PendingMarketDrivers />}
            <div className={pulseStyles.savedStatus}>
                <p role="status">{loading ? 'Refreshing market data…' : timedOut ? 'Stale snapshot · Refresh timed out.' : 'Stale snapshot · Live market data unavailable.'}</p>
                {!loading && onRetry && <button className={pulseStyles.link} type="button" onClick={onRetry}>Retry</button>}
            </div>
            <div className={pulseStyles.scoreActions}>
                <a className={pulseStyles.settingsLink} href="#market-settings">Market settings</a>
                {briefAction}
            </div>
        </section>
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
    const coverageNoteId = useId();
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
    const leading = [{ key: brief.supportKey, label: 'Aligned' }, { key: brief.conflictKey, label: 'Differs' }]
        .flatMap(({ key, label }) => key && signal.components[key] ? [{ key, label, input: signal.components[key] }] : []);
    const limitedReason = brief.status === 'limited' ? primaryReason : null;
    const limitedByMissingInputs = brief.status === 'limited' && !limitedReason;
    const additionalLimits = limitedReason ? brief.reasons.filter(reason => reason !== limitedReason && reason.code !== 'missing') : [];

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
    const inputCount = `${coverage.scoredCount} of ${coverage.configuredCount} inputs`;
    const weightLabel = coverage.configuredWeightsVerified && observedPct !== null ? `Scored weight · ${Math.round(observedPct)}%` : 'Weight unavailable';
    const sourceStatus = missingLabels.length > 0 ? `${missingLabels.join(', ')} missing` : !social ? (market === 'MY' ? 'News off' : 'Social off') : null;
    const partitionAvailable = freshPct !== null && stalePct !== null && fallbackPct !== null;
    const fallbackLabel = !partitionAvailable && coverage.configuredWeightsVerified && fallbackPct !== null
        ? `${Math.round(fallbackPct)}% fallback · Freshness breakdown unavailable` : null;

    return (
        <section className={pulseStyles.sentiment} data-tone={tone} aria-label="Market assessment">
            <h1 className={styles.visuallyHidden}>{market === 'MY' ? 'Malaysia · Bursa' : 'United States'}</h1>
            <header className={pulseStyles.sentimentHead}>
                <h2>Market sentiment</h2>
                <details className={pulseStyles.sentimentInfo}>
                    <summary aria-label="Model version info">ⓘ</summary>
                    <div>
                        <b>{market === 'US' ? 'Model v2.2.0' : 'Malaysia v2'} · {mode === 'contrarian' ? 'Contrarian' : 'Momentum'}</b>
                        {timestamp && <p>{timestamp}</p>}
                        <p>{mode === 'contrarian' ? 'Contrarian treats extreme pessimism as potential opportunity and crowding as risk.' : 'Momentum tracks whether sentiment and volatility confirm trend strength.'}</p>
                        {additionalLimits.length > 0 && <ul aria-label="Additional evidence limits">{additionalLimits.map(reason => <li key={reason.text}>{reason.text}</li>)}</ul>}
                    </div>
                </details>
            </header>
            {unavailable && <><strong>{badge}</strong>{reasons.length > 0 && <ul className={styles.v9BriefLine}>{reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}</>}
            {unavailable ? (
                snapshotDay && currentScore !== null && <p className={styles.v9ScoreSub}>Calculated daily score <strong data-testid="connected-score">{Math.round(currentScore)}</strong>/100 · <time dateTime={snapshotDay}>{marketTimestampLabel(snapshotDay)}</time></p>
            ) : currentScore !== null && <>
                <V9MarketGauge score={currentScore} mode={mode} tone={tone} label={marketReadingLabel(signal.tier)} testId="connected-score" />
            </>}
            {!comparisonNotice && (
                <button type="button" className={pulseStyles.sentimentDelta} onClick={onOpenDrivers} aria-label={!unavailable && typeof delta === 'number' && Number.isFinite(delta)
                    ? `Score change ${signed(delta, 1)} pts${prevDate ? ` since ${marketTimestampLabel(prevDate)}` : ''}` : undefined}>
                    {unavailable ? `Calculated score ${prevDate ? `vs ${marketTimestampLabel(prevDate)}` : 'vs prior'} · ${typeof delta === 'number' && Number.isFinite(delta) ? `${signed(delta, 1)} pts` : 'Details'}` : typeof delta === 'number' && Number.isFinite(delta)
                        ? <>{delta > 0 ? '↑ ' : delta < 0 ? '↓ ' : ''}{Math.abs(delta)} {Math.abs(delta) === 1 ? 'point' : 'points'}{prevDate && ` since ${marketTimestampLabel(prevDate)}`}</>
                        : 'Score comparison details ↗'}
                </button>
            )}
            {comparisonNotice && <p className={styles.v9Caution}>{comparisonNotice}</p>}
            {leading.length > 0 && <ul className={pulseStyles.leadingSignals}>
                {leading.map(({ key, label, input }) => <li key={key}>
                    <strong>{input.display_name || getIndicatorDisplayName(key)}</strong>
                    <span>{label} · {marketReadingLabel(input.signal)}</span>
                </li>)}
            </ul>}
            {limitedReason && <p className={pulseStyles.limitedReason}><b>Limited evidence · {marketReadingLabel(signal.tier)}</b> {limitedReason.text}</p>}

            {elevatedWeights && (
                <p className={styles.v9Caution}>
                    VIX is above 25, so its weight ramps smoothly to {(elevatedWeights.vix * 100).toFixed(0)}% of the US score (from its {(baselineUsVixWeight * 100).toFixed(0)}% baseline).
                </p>
            )}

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
            <div className={pulseStyles.coverageWrap}>
                <button type="button" className={pulseStyles.coverageReview}
                    aria-label={`Review indicator evidence · ${inputCount} · ${weightLabel}`}
                    aria-describedby={sourceStatus || fallbackLabel ? coverageNoteId : undefined} onClick={onReviewEvidence}>
                    <svg width="16" height="16" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.4" fill="none" aria-hidden="true"><path d="m2 6 8-4 8 4-8 4zM2 10l8 4 8-4M2 14l8 4 8-4"/></svg>
                    <span className={pulseStyles.coverageTitle}>Evidence coverage</span>
                    <small className={pulseStyles.coverageCount}>{inputCount}</small>
                    <span className={pulseStyles.coverageWeight}>{weightLabel}</span>
                    <span className={pulseStyles.coverageArrow} aria-hidden="true">›</span>
                </button>
                {partitionAvailable && (
                    <div className={styles.v9CoverageTrack} role="img" aria-label={`Evidence weight: ${Math.round(freshPct)}% fresh, ${Math.round(stalePct)}% stale, ${Math.round(fallbackPct)}% fallback`}>
                        {freshPct > 0 && <span className={styles.v9CovSegFresh} style={{ flex: freshPct }} />}
                        {stalePct > 0 && <span className={styles.v9CovSegStale} style={{ flex: stalePct }} />}
                        {fallbackPct > 0 && <span className={styles.v9CovSegMissing} style={{ flex: fallbackPct }} />}
                    </div>
                )}
                {(sourceStatus || fallbackLabel) && <div id={coverageNoteId} className={pulseStyles.coverageNotes}>
                    {sourceStatus && <p>{limitedByMissingInputs && <span>Limited evidence · </span>}<span data-missing={missingLabels.length > 0 || undefined}>{sourceStatus}</span></p>}
                    {fallbackLabel && <p>{fallbackLabel}</p>}
                </div>}
            </div>
            <div className={pulseStyles.scoreActions}>
                <button type="button" className={pulseStyles.link} onClick={onOpenToday}>What changed today?</button>
                <button type="button" className={pulseStyles.link} onClick={onOpenScenarios}>Scenarios</button>
                <a className={pulseStyles.settingsLink} href="#market-settings">Market settings</a>
                {briefAction}
            </div>
        </section>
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
        <section className={pulseStyles.crossChecks} aria-label="Cross-Market Check">
            <div className={pulseStyles.panelHead}>
                        <h2>Cross-market checks</h2>
                        {internalsLoading && !internals ? (
                            <span className={styles.toneBadge}>Loading</span>
                        ) : summaryBadge ? (
                            <span className={styles.toneBadge} data-tone={summaryBadge.tone}>{summaryBadge.label}</span>
                        ) : (
                            <span className={styles.toneBadge}>Unavailable</span>
                        )}
            </div>

            {hasInternals && internals ? (
                <div>
                    {internals.items.map(item => {
                        const check = confirmationBadge(
                            assessmentScore,
                            item.tone,
                            market === 'MY' && item.id === 'global_credit',
                        );
                        const latest = item.points.at(-1);
                        const points = item.points.filter(point => Number.isFinite(point.value));
                        const baseline = latest?.baseline;
                        const deviation = latest && baseline != null && Number.isFinite(baseline) && Number.isFinite(latest.value)
                            ? baseline !== 0 ? (latest.value - baseline) / Math.abs(baseline) * 100 : latest.value : null;
                        return (
                            <div key={item.id} className={pulseStyles.crossRow}>
                                <div>
                                    <b>{item.name}</b>
                                    <small>{item.baselineLabel}</small>
                                </div>
                                <strong>{item.latestLabel}</strong>
                                <div className={pulseStyles.crossVisual}>
                                    {points.length >= 2 && <span role="img" aria-label={`${item.name} trend, ${marketTimestampLabel(points[0].date)} to ${marketTimestampLabel(points.at(-1)?.date)}`}>
                                        <V9MiniSparkline values={points.map(point => point.value)} tone={check.tone} baseline={baseline} width={112} height={22} />
                                    </span>}
                                    <div className={pulseStyles.crossTrack} aria-hidden="true">
                                        {deviation !== null && <span className={pulseStyles.contributionBar} data-direction={item.tone} style={{
                                            [deviation < 0 ? 'right' : 'left']: '50%', width: `${Math.min(50, Math.abs(deviation) * 5)}%`,
                                        }} />}
                                    </div>
                                </div>
                                <span className={styles.v9StatusText} data-tone={check.tone}>{check.label}</span>
                            </div>
                        );
                    })}
                </div>
            ) : (
                <p className={`${styles.v9FngFallback} ${pulseStyles.trustNotice}`} role="status" data-state={internalsLoading ? 'loading' : undefined}>
                    {internalsLoading
                        ? 'Fetching cross-market confirmation series…'
                        : 'Cross-market reference feed is unavailable right now. Signal scoring is unaffected.'}
                </p>
            )}
            <div className={pulseStyles.briefLinks}>
                <MarketUnscored />
                {hasInternals && internals && <button type="button" className={pulseStyles.link} onClick={onOpenContext}>Inspect {internals.items.length} baseline charts ↓</button>}
            </div>
        </section>
    );
}
