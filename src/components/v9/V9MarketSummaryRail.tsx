'use client';

import { useId, type ReactNode } from 'react';
import type { MarketInternalsPayload } from '@/app/api/signals/internals/route';
import type { MarketSignal } from '@/lib/types/signal-v2';
import type { SavedMarketPulse } from '@/lib/v9-market-pulse';
import { getLivePulseSnapshot } from '@/lib/v9-live-market-pulse';
import { pulseScoreChange } from '@/lib/v9-pulse-context';
import { getIndicatorBaseWeights, getIndicatorDisplayName } from '@/lib/indicator-registry';
import { buildMarketBrief } from '@/lib/market-brief';
import { marketEvidenceCoverage, marketEvidenceDay } from '@/lib/market-evidence-coverage';
import { marketReadingLabel, marketTimestampLabel } from '@/lib/market-display';
import { signed } from '@/components/shared/market-display';
import { MarketUnscored } from '@/components/shared/Primitives';
import { confirmationBadge } from './V9MarketInternals';
import { V9MiniSparkline } from './V9Primitives';
import { V9MarketGauge } from './V9MarketGauge';
import { savedCoverageLabel } from './V9MarketPulse';
import { V9PulseContextReading } from './V9PulseContextReading';
import pulseStyles from './v9-market-pulse.module.css';
import styles from './v9-workspace.module.css';
import v10Styles from './v10-market.module.css';

type Tone = 'up' | 'neutral' | 'down';

const toneForTier = (tier: MarketSignal['tier']): Tone =>
    tier === 'buy' || tier === 'strong-buy' ? 'up' : tier === 'sell' || tier === 'strong-sell' ? 'down' : 'neutral';

export function V9MarketSavedRail({ pulse, loading, briefAction, ageLabel, online, error, onRetry, upcomingEvents }: {
    readonly pulse: SavedMarketPulse;
    readonly loading: boolean;
    readonly briefAction: ReactNode;
    readonly ageLabel: string;
    readonly online: boolean;
    readonly error: string;
    readonly upcomingEvents: ReactNode;
    readonly onRetry?: () => void;
}) {
    const sameDay = new Date(pulse.savedAt).toISOString().slice(0, 10) === pulse.snapshotDate;
    const asOf = sameDay ? pulse.savedAt : pulse.snapshotDate;
    const refresh = !online ? 'Offline · Refresh unavailable.' : loading ? 'Refreshing market data…'
        : /timed out|deadline exceeded/i.test(error) ? 'Refresh timed out.'
            : error ? `Refresh failed. ${error}` : 'No current reading available.';
    return (
        <section className={`${pulseStyles.sentiment} ${pulseStyles.savedSentiment}`} data-tone="neutral" aria-label="Market assessment">
            <h1 className={styles.visuallyHidden}>{pulse.config.market === 'MY' ? 'Malaysia · Bursa' : 'United States'}</h1>
            <header className={pulseStyles.sentimentHead}>
                <h2>Market sentiment</h2>
                <span className={styles.toneBadge}>Saved reading</span>
            </header>
            <V9MarketGauge score={pulse.score} mode={pulse.config.mode} tone={toneForTier(pulse.tier)} label={marketReadingLabel(pulse.tier)} testId="connected-score" />
            <div className={pulseStyles.savedDates}>
                <p>As of <time dateTime={asOf}>{marketTimestampLabel(asOf)}</time>{!sameDay && ' UTC'}{ageLabel && ` · ${ageLabel}`}</p>
                <p>{savedCoverageLabel(pulse)}</p>
            </div>
            <div className={pulseStyles.savedStatus}>
                <p role="status">{refresh}</p>
                {!loading && onRetry && <button className={pulseStyles.link} type="button" onClick={onRetry}>Retry</button>}
            </div>
            {upcomingEvents}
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
    v10 = false,
    mode,
    social,
    signal,
    referenceDate,
    receivedAt,
    refreshStatus,
    comparisonNotice,
    briefAction,
    upcomingEvents,
    onOpenDrivers,
    onOpenToday,
    onOpenScenarios,
    onReviewEvidence,
}: {
    readonly market: 'US' | 'MY';
    readonly v10?: boolean;
    readonly mode: 'standard' | 'contrarian';
    readonly social: boolean;
    readonly signal: MarketSignal;
    readonly referenceDate?: string;
    readonly receivedAt?: string;
    readonly refreshStatus?: ReactNode;
    readonly comparisonNotice?: string | null;
    readonly briefAction: ReactNode;
    readonly upcomingEvents: ReactNode;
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
    const change = pulseScoreChange(signal, brief, { market, mode, enableSocial: social });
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
    const limits = <>
        {comparisonNotice && <p className={pulseStyles.comparisonNotice}>{comparisonNotice}</p>}
        {limitedReason && <p className={pulseStyles.limitedReason}><b>Limited evidence · {marketReadingLabel(signal.tier)}</b> {limitedReason.text}</p>}
        {elevatedWeights && vixComponent && <p className={pulseStyles.weightNote}>
            VIX is at <b>{vixComponent.value.toFixed(2)}</b>, above 25. Its weight rises from {(baselineUsVixWeight * 100).toFixed(0)}% to <b>{(elevatedWeights.vix * 100).toFixed(1)}%</b>.
        </p>}
    </>;
    const coverageTitle = v10 && brief.status === 'limited' ? 'Limited evidence' : 'Evidence coverage';
    const coverageWeight = v10 && coverage.configuredWeightsVerified && observedPct !== null
        ? `${Number(observedPct.toFixed(1))}% of score weight` : weightLabel;
    const coveragePanel = (
        <div className={pulseStyles.coverageWrap} data-limited={brief.status === 'limited' || unavailable || undefined}>
            <button type="button" className={pulseStyles.coverageReview}
                aria-label={`Review indicator evidence · ${v10 ? coverageTitle + ' · ' : ''}${inputCount} · ${coverageWeight}`}
                aria-describedby={sourceStatus || fallbackLabel ? coverageNoteId : undefined} onClick={onReviewEvidence}>
                <svg width="16" height="16" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.4" fill="none" aria-hidden="true"><path d="m2 6 8-4 8 4-8 4zM2 10l8 4 8-4M2 14l8 4 8-4"/></svg>
                <span className={pulseStyles.coverageTitle}>{coverageTitle}</span>
                {!v10 && <small className={pulseStyles.coverageCount}>{inputCount}</small>}
                <span className={pulseStyles.coverageWeight}>{coverageWeight}</span>
                <span className={pulseStyles.coverageArrow} aria-hidden="true">›</span>
            </button>
            {partitionAvailable && (
                <div className={styles.v9CoverageTrack} role="img" aria-label={`Evidence weight: ${Math.round(freshPct)}% fresh, ${Math.round(stalePct)}% stale, ${Math.round(fallbackPct)}% fallback`}>
                    {freshPct > 0 && <span className={styles.v9CovSegFresh} style={{ flex: freshPct }} />}
                    {stalePct > 0 && <span className={styles.v9CovSegStale} style={{ flex: stalePct }} />}
                    {fallbackPct > 0 && <span className={styles.v9CovSegMissing} style={{ flex: fallbackPct }} />}
                </div>
            )}
            {v10 && <div className={v10Styles.coverageCopy}>{inputCount} used
                {partitionAvailable && fallbackPct > 0 && ` · ${Number(fallbackPct.toFixed(1))}% fallback (neutral)`}
                {partitionAvailable && stalePct > 0 && ` · ${Number(stalePct.toFixed(1))}% stale`}
                {!sourceStatus && !fallbackLabel && coverage.configuredWeightsVerified && partitionAvailable && stalePct === 0 && fallbackPct === 0 && ' · All available'}
            </div>}
            {(sourceStatus || fallbackLabel) && <div id={coverageNoteId} className={pulseStyles.coverageNotes}>
                {sourceStatus && <p>{!v10 && limitedByMissingInputs && <span>Limited evidence · </span>}<span data-missing={missingLabels.length > 0 || undefined}>{sourceStatus}</span></p>}
                {fallbackLabel && <p>{fallbackLabel}</p>}
            </div>}
        </div>
    );

    return (
        <section className={`${pulseStyles.sentiment} ${v10 ? v10Styles.sentiment : ''}`} data-tone={tone} aria-label="Market assessment">
            <h1 className={styles.visuallyHidden}>{market === 'MY' ? 'Malaysia · Bursa' : 'United States'}</h1>
            <header className={pulseStyles.sentimentHead}>
                <h2>Market sentiment</h2>
                {v10 && !unavailable && !comparisonNotice && change && <button type="button" className={v10Styles.delta}
                    data-direction={change.delta < 0 ? 'down' : change.delta > 0 ? 'up' : undefined}
                    aria-label={`Score ${signed(change.delta, 1)} points since ${marketTimestampLabel(change.previous_date)}. Review score drivers.`}
                    onClick={onOpenDrivers}>{signed(change.delta, 0)} {Math.abs(change.delta) === 1 ? 'pt' : 'pts'}</button>}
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
            {refreshStatus}
            {unavailable && <><strong>{badge}</strong>{reasons.length > 0 && <ul className={styles.v9BriefLine}>{reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}</>}
            {unavailable ? (
                snapshotDay && currentScore !== null && <p className={styles.v9ScoreSub}>Calculated daily score <strong data-testid="connected-score">{Math.round(currentScore)}</strong>/100 · <time dateTime={snapshotDay}>{marketTimestampLabel(snapshotDay)}</time></p>
            ) : currentScore !== null && <>
                <V9MarketGauge score={currentScore} mode={mode} tone={tone} label={marketReadingLabel(signal.tier)} testId="connected-score" />
            </>}
            {v10 && coveragePanel}
            {!comparisonNotice && (!v10 || !change || unavailable) && (
                <button type="button" className={pulseStyles.sentimentDelta} onClick={onOpenDrivers}>
                    {change ? `${unavailable ? 'Calculated score' : 'Score'} ${change.delta === 0 ? 'unchanged' : signed(change.delta, 1) + ' pts'} since ${marketTimestampLabel(change.previous_date)} ↗`
                        : 'Score comparison details ↗'}
                </button>
            )}
            {!v10 && comparisonNotice && <p className={pulseStyles.comparisonNotice}>{comparisonNotice}</p>}
            {!v10 && upcomingEvents}
            {!unavailable && <V9PulseContextReading signal={signal} config={{ market, mode, enableSocial: social }}
                brief={brief} freshVolatility={coverage.freshKeys.includes('vix')} v10={v10} />}
            {v10 && (limitedReason || comparisonNotice || elevatedWeights) && <details className={v10Styles.readingLimits}>
                <summary>{[limitedReason && 'Why evidence is limited', comparisonNotice && 'Comparison unavailable', elevatedWeights && 'Higher VIX weight'].filter(Boolean).join(' · ')}</summary>
                {limits}
            </details>}
            {!v10 && limitedReason && <p className={pulseStyles.limitedReason}><b>Limited evidence · {marketReadingLabel(signal.tier)}</b> {limitedReason.text}</p>}

            {!v10 && elevatedWeights && (
                <p className={pulseStyles.weightNote}>
                    VIX is above 25. Its weight in the US score rises from {(baselineUsVixWeight * 100).toFixed(0)}% to {(elevatedWeights.vix * 100).toFixed(0)}%.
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
            {!v10 && coveragePanel}
            {v10 && upcomingEvents}
            <div className={pulseStyles.scoreActions}>
                <button type="button" className={pulseStyles.link} onClick={v10 ? onOpenDrivers : onOpenToday}>{v10 ? 'What changed?' : 'What changed today?'}</button>
                <button type="button" className={pulseStyles.link} onClick={onOpenScenarios}>Scenarios</button>
                <a className={pulseStyles.settingsLink} href="#market-settings">Market settings</a>
                {briefAction}
            </div>
        </section>
    );
}

export function V9CrossMarketStrip({
    market,
    notice,
    assessmentScore,
    internals,
    internalsLoading = false,
    onOpenContext,
}: {
    readonly market: 'US' | 'MY';
    readonly assessmentScore: number | null;
    readonly internals?: MarketInternalsPayload | null;
    readonly internalsLoading?: boolean;
    readonly notice?: ReactNode;
    readonly onOpenContext: () => void;
}) {
    const hasInternals = Boolean(internals && internals.available && internals.items.length > 0);
    const summaryBadge = hasInternals && internals ? overallCheckBadge(assessmentScore, internals) : null;
    const hasBaselineTrace = hasInternals && internals?.items.some(item => item.points.some((point, index) =>
        index > 0 && Number.isFinite(point.baseline) && Number.isFinite(item.points[index - 1].baseline),
    ));

    return (
        <section className={pulseStyles.crossChecks} aria-label="Cross-Market Check">
            <div className={pulseStyles.panelHead}>
                        <h2>Cross-market checks</h2>
                        {internalsLoading && !internals ? (
                            <span className={styles.toneBadge}>Loading</span>
                        ) : notice && internals?.items.length === 1 ? (
                            <span className={styles.toneBadge}>1 check</span>
                        ) : summaryBadge ? (
                            <span className={styles.toneBadge} data-tone={summaryBadge.tone}>{summaryBadge.label}</span>
                        ) : (
                            <span className={styles.toneBadge}>Unavailable</span>
                        )}
            </div>

            {notice}
            {hasInternals && internals ? (
                <div>
                    {internals.items.map(item => {
                        const check = confirmationBadge(
                            assessmentScore,
                            item.tone,
                            market === 'MY' && item.id === 'global_credit',
                        );
                        const points = item.points.filter(point => Number.isFinite(point.value));
                        return (
                            <div key={item.id} className={pulseStyles.crossRow}>
                                <div>
                                    <b>{item.name}</b>
                                    <small>{item.baselineLabel}</small>
                                </div>
                                <div className={pulseStyles.crossVisual}>
                                    {points.length >= 2 && <span role="img" aria-label={`${item.name} trend, ${marketTimestampLabel(points[0].date)} to ${marketTimestampLabel(points.at(-1)?.date)}`}>
                                        <V9MiniSparkline points={points} tone={check.tone} width={112} height={42} />
                                    </span>}
                                </div>
                                <div className={pulseStyles.crossResult}>
                                    <strong>{item.latestLabel}</strong>
                                    <span className={styles.v9StatusText} data-tone={check.tone}>{check.label}</span>
                                </div>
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
                {hasBaselineTrace && <small className={pulseStyles.crossLegend}>Dashed line · Reference</small>}
            </div>
        </section>
    );
}
