import { hasRetrievalTimestamp, marketEvidenceDay } from '@/lib/market-evidence-coverage';
import { useId, useMemo, useState } from 'react';
import type { MarketSignal } from '@/lib/types/signal-v2';
import { getIndicatorDisplayName, INDICATOR_REGISTRY } from '@/lib/indicator-registry';
import { computeScoreAnatomy } from '@/lib/market-score-anatomy';
import { marketIndicatorClock } from '@/lib/market-indicator-clock';
import { marketReadingLabel } from '@/lib/market-display';
import { formatRawValue } from '@/components/v2/cockpit-utils';
import { fullDate, indicatorReadingLabel, indicatorStatus } from './MarketConnectedData';
import { socialSourceSummaries, socialSourcesDisconnected } from './MarketCoverage';
import base from './market.module.css';
import styles from './market-connected.module.css';
import { inputImpact } from './market-last-visit';
import { MetricGlossary } from './MetricGlossary';
import { metricForIndicator } from '@/lib/learn/metric-links';
import { V8FreshnessLine } from './Primitives';
import { signed } from './market-display';
import { smoothSplinePath } from '@/components/v9/V9Primitives';
import { pulseMetricKey } from '@/components/v9/V9MarketPulse';
import pulse from '@/components/v9/v9-market-pulse.module.css';
import v10Styles from '@/components/v9/v10-market.module.css';

export type IndicatorSeriesPoint = {
    readonly date: string;
    readonly raw: number | null;
    readonly score: number | null;
    readonly group?: number;
};

type ThresholdRef =
    | { readonly kind: 'line'; readonly value: number; readonly label: string }
    | { readonly kind: 'band'; readonly min: number; readonly max: number; readonly label: string };

const INDICATOR_THRESHOLDS: Readonly<Record<string, ThresholdRef>> = {
    vix: { kind: 'line', value: 24, label: 'Neutral at 24' },
    aaii: { kind: 'band', min: 32, max: 38, label: 'Neutral 32–38%' },
    put_call: { kind: 'line', value: 0.90, label: 'Neutral 0.90' },
    klci_trend: { kind: 'line', value: 50, label: '52w mid 50%' },
    my_breadth: { kind: 'line', value: 50, label: 'Balanced 50%' },
    social: { kind: 'line', value: 0, label: 'Neutral 0.0' },
    news: { kind: 'line', value: 0, label: 'Neutral 0.0' },
};
const observationDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function IndicatorMiniSpark({
    indicatorKey,
    series,
    unit,
    showThreshold,
    descriptionId,
}: {
    readonly indicatorKey: string;
    readonly series: readonly IndicatorSeriesPoint[];
    readonly unit?: string;
    readonly showThreshold: boolean;
    readonly descriptionId: string;
}) {
    const gradient = useId();
    const [hoverIdx, setHoverIdx] = useState<number | null>(null);
    const plotted = series
        .map(point => ({
            date: point.date,
            group: point.group,
            isRaw: point.raw !== null && Number.isFinite(point.raw),
            val: point.raw !== null && Number.isFinite(point.raw) ? point.raw : point.score,
        }))
        .filter((point): point is typeof point & { val: number } => point.val !== null && Number.isFinite(point.val))
        .slice(-20);
    if (plotted.length < 2) return null;

    const allRaw = plotted.every(point => point.isRaw);
    const threshold = allRaw && showThreshold ? INDICATOR_THRESHOLDS[indicatorKey] : undefined;
    const rawVals = plotted.map(point => point.val);
    const extVals = threshold
        ? threshold.kind === 'line'
            ? [...rawVals, threshold.value]
            : [...rawVals, threshold.min, threshold.max]
        : rawVals;

    const rawMin = Math.min(...extVals);
    const rawMax = Math.max(...extVals);
    const span = rawMax - rawMin || 1;
    const padMin = rawMin - span * 0.08;
    const padMax = rawMax + span * 0.08;

    const w = 340;
    const h = 76;
    const padX = 4;
    const padY = 5;
    const ratioSeries = indicatorKey === 'put_call' && allRaw;
    const survey = indicatorKey === 'aaii' && allRaw;
    const inset = survey ? 6 : padX;
    const xFor = (idx: number) => inset + (idx / (plotted.length - 1)) * (w - inset * 2);
    const yFor = (val: number) => padY + (1 - (val - padMin) / (padMax - padMin || 1)) * (h - padY * 2);

    const coords = plotted.map((pt, index) => ({
        x: xFor(index),
        y: yFor(pt.val),
        pt,
    }));
    const chunks: (typeof coords)[] = [];
    for (const coordinate of coords) {
        const group = chunks.at(-1);
        if (group && group[0].pt.group === coordinate.pt.group) group.push(coordinate);
        else chunks.push([coordinate]);
    }
    const activeIdx = hoverIdx !== null ? Math.max(0, Math.min(coords.length - 1, hoverIdx)) : coords.length - 1;
    const active = coords[activeIdx];
    const stroke = 'var(--indicator-accent)';
    const first = plotted[0];
    const previous = plotted[plotted.length - 2];
    const latest = plotted[plotted.length - 1];
    const decimals = Math.abs(active.pt.val) < 10 ? 2 : 1;
    const valueText = survey ? `${active.pt.val.toFixed(1)}% bullish` : `${active.pt.val.toFixed(decimals)}${unit ? ` ${unit}` : ''}`;
    const percentage = survey || unit?.startsWith('%');
    const vixPoints = indicatorKey === 'vix' && (showThreshold || unit === 'VIX points');
    const changeDigits = percentage ? 1 : 2;
    const windowChange = allRaw && (percentage || vixPoints || ratioSeries)
        ? signed(Number((latest.val - first.val).toFixed(changeDigits)), changeDigits) + (percentage ? ' pp' : vixPoints ? ' pts' : '')
        : null;
    const comparison = survey
        ? `The two latest surveys went from ${previous.val.toFixed(1)}% bullish on ${fullDate(previous.date)} to ${latest.val.toFixed(1)}% on ${fullDate(latest.date)} (${signed(latest.val - previous.val, 1)} percentage points).`
        : ratioSeries ? `Archived ratio went from ${first.val.toFixed(2)} to ${latest.val.toFixed(2)}.` : null;

    return (
        <span className={pulse.indicatorPlot}>
            <svg
                viewBox={`0 0 ${w} ${h}`}
                preserveAspectRatio="none"
                aria-hidden="true"
                onPointerLeave={() => setHoverIdx(null)}
                onPointerMove={event => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / (rect.width || 1)));
                    setHoverIdx(Math.round(ratio * (coords.length - 1)));
                }}
            >
                <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop stopColor={stroke} stopOpacity=".76" /><stop offset="1" stopColor={stroke} stopOpacity=".17" /></linearGradient></defs>
                {threshold?.kind === 'line' && <line x1="0" x2={w} y1={yFor(threshold.value)} y2={yFor(threshold.value)} stroke={ratioSeries ? 'var(--muted)' : stroke} strokeDasharray="4 4" opacity=".65" />}
                {threshold?.kind === 'band' && <rect width={w} y={yFor(threshold.max)} height={yFor(threshold.min) - yFor(threshold.max)} fill={stroke} fillOpacity=".1" stroke={stroke} strokeOpacity=".28" strokeDasharray="4 4" />}
                {chunks.map(group => {
                    if (group.length === 1) return <circle key={group[0].pt.date} cx={group[0].x} cy={group[0].y} r={survey ? 3.2 : 2.5} fill={stroke} />;
                    if (survey || ratioSeries) {
                        const line = smoothSplinePath(group);
                        return <g key={group[0].pt.date}>
                            {ratioSeries && <path d={`${line} L${group.at(-1)!.x},${h} L${group[0].x},${h} Z`} fill={`url(#${gradient})`} opacity=".38" />}
                            <path d={line} fill="none" stroke={stroke} strokeWidth="2" vectorEffect="non-scaling-stroke" />
                            {survey && group.map(({ x, y, pt }) => <circle key={pt.date} cx={x} cy={y} r="3.2" fill={stroke} />)}
                        </g>;
                    }
                    const line = group.map(({ x, y }) => `${x},${y}`).join(' ');
                    return <g key={group[0].pt.date}>
                        <polygon fill={`url(#${gradient})`} opacity=".38" points={`${group[0].x},${h} ${line} ${group.at(-1)?.x},${h}`} />
                        <polyline fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" points={line} vectorEffect="non-scaling-stroke" />
                    </g>;
                })}
                {hoverIdx !== null && (
                    <line x1={active.x.toFixed(1)} x2={active.x.toFixed(1)} y1={padY} y2={h - 2} stroke="var(--subtle)" strokeDasharray="3 3" opacity="0.65" />
                )}
                <circle cx={active.x} cy={active.y} r={survey ? 4 : 3} fill="var(--surface)" stroke={stroke} strokeWidth="2" />
            </svg>
            <span className={pulse.plotRange}>
                <time dateTime={active.pt.date} title={fullDate(active.pt.date)}>{observationDate.format(new Date(active.pt.date))}</time>
                <span>{hoverIdx !== null ? valueText : survey ? 'Weekly' : 'Archived'}</span>
            </span>
            <span className={pulse.plotChange} id={descriptionId} title={comparison ?? undefined}>
                {windowChange !== null ? <><b>{windowChange}</b> since <time dateTime={first.date} title={fullDate(first.date)}>{first.date.slice(0, 4) === latest.date.slice(0, 4) ? observationDate.format(new Date(first.date)) : fullDate(first.date)}</time></>
                    : <><time dateTime={first.date}>{observationDate.format(new Date(first.date))}</time> – <time dateTime={latest.date}>{fullDate(latest.date)}</time></>}
                {comparison && <span className={base.visuallyHidden}>. {comparison}</span>}
            </span>
        </span>
    );
}

export function MarketIndicatorEvidence({ signal, inputKeys, configured, freshnessReference, referenceLabel, sourceEnabled, seriesByKey, compactCards, neutralFallbackScore, historyLoading = false, onMethodology, onReviewEvidence, onSelect }: {
    signal: MarketSignal; inputKeys: string[]; configured: Record<string, number>; freshnessReference: string;
    referenceLabel?: string;
    sourceEnabled: boolean;
    seriesByKey?: Readonly<Record<string, readonly IndicatorSeriesPoint[]>>;
    compactCards?: boolean;
    neutralFallbackScore?: number;
    historyLoading?: boolean;
    onMethodology?: () => void;
    onReviewEvidence?: () => void;
    onSelect: (key: string, trigger: HTMLButtonElement) => void;
}) {
    const [expanded, setExpanded] = useState(false);
    const [anatomyOpen, setAnatomyOpen] = useState(false);
    const detailsId = useId();
    const date = marketEvidenceDay(freshnessReference);
    const signalScopeKey = `${signal.metadata.market}:${signal.mode}:${signal.composite_score}:${date ?? ''}`;
    const [excludedState, setExcludedState] = useState<{ scope: string; keys: string[] }>({ scope: signalScopeKey, keys: [] });
    const excludedKeys = useMemo(
        () => new Set(excludedState.scope === signalScopeKey ? excludedState.keys : []),
        [excludedState, signalScopeKey],
    );
    const anatomy = useMemo(
        () => (compactCards ? computeScoreAnatomy(signal, excludedKeys) : null),
        [compactCards, excludedKeys, signal],
    );
    const maxAbsImpact = useMemo(
        () => Math.max(4, ...(anatomy?.items.map(item => Math.abs(item.impact)) ?? [4])),
        [anatomy],
    );
    const toggleAnatomyKey = (key: string) => {
        setExcludedState(current => {
            const active = current.scope === signalScopeKey ? current.keys : [];
            const next = active.includes(key) ? active.filter(item => item !== key) : [...active, key];
            return { scope: signalScopeKey, keys: next };
        });
    };
    const resetAnatomy = () => setExcludedState({ scope: signalScopeKey, keys: [] });
    // Observations come first; unavailable configured inputs remain inspectable.
    const ordered = [...inputKeys].sort((a, b) => Number(!!signal.components[b]) - Number(!!signal.components[a]) || (signal.components[b]?.weight ?? configured[b] ?? 0) - (signal.components[a]?.weight ?? configured[a] ?? 0));
    // Keep unavailable cards together after observed readings in the compact V9 grid.
    const observed = ordered.filter(key => signal.components[key]);
    const missing = ordered.filter(key => !signal.components[key]);
    const changeComponents = signal.metadata.change_reconciliation?.components ?? [];
    const canExploreAnatomy = Boolean(compactCards && anatomy && anatomy.items.length >= 2);
    const anatomyActions = <>
        {canExploreAnatomy && <button type="button" className={styles.v9AnatomyToggle} aria-expanded={anatomyOpen}
            onClick={() => setAnatomyOpen(value => !value)}>{anatomyOpen ? 'Hide score anatomy' : 'Explore score anatomy'}</button>}
        {onMethodology && <button type="button" className={pulse.link} onClick={onMethodology}>How scoring works ›</button>}
    </>;
    return <section className={compactCards ? pulse.indicators : styles.evidence} aria-label="Explore indicators">
        <div className={compactCards ? pulse.panelHead : base.sectionHeading}>
            <div>
                <h2>{compactCards ? 'Scored indicators' : 'Current indicator evidence'}</h2>
                {!compactCards && <p>{referenceLabel ?? (date ? fullDate(date) : 'Snapshot date unavailable')} · select an observation for details</p>}
            </div>
            {compactCards && <div className={pulse.anatomyAction}>
                {onReviewEvidence ? <button type="button" className={pulse.link} onClick={onReviewEvidence}>Review evidence ›</button> : anatomyActions}
            </div>}
        </div>
        {onReviewEvidence && anatomyOpen && <div className={v10Styles.indicatorActions}>{anatomyActions}</div>}
        {canExploreAnatomy && anatomyOpen && anatomy && (
            <div className={styles.v9AnatomyPanel} data-testid="market-score-anatomy" aria-label="Interactive score anatomy">
                <div className={styles.v9AnatomyHead}>
                    <div className={styles.v9AnatomyScore}>
                        <strong>
                            {anatomy.excludedNames.length === 0
                                ? `Official score ${anatomy.officialScore.toFixed(0)} / 100`
                                : anatomy.exploringScore === null
                                    ? `Official ${anatomy.officialScore.toFixed(0)} → All active inputs excluded`
                                    : anatomy.delta === 0
                                        ? `${anatomy.officialScore.toFixed(0)} → ${anatomy.exploringScore} (unchanged without ${anatomy.excludedNames.join(', ')})`
                                        : `${anatomy.officialScore.toFixed(0)} → ${anatomy.exploringScore} (${anatomy.delta !== null && anatomy.delta > 0 ? '+' : ''}${anatomy.delta ?? 0} pts without ${anatomy.excludedNames.join(', ')})`}
                        </strong>
                        <span>
                            {anatomy.excludedNames.length > 0 && anatomy.exploringTier
                                ? `${marketReadingLabel(anatomy.exploringTier)} · Exploring · not saved`
                                : 'Toggle any active input below to test its effect on the score · Exploring · not saved'}
                        </span>
                    </div>
                    {anatomy.excludedNames.length > 0 && (
                        <button type="button" className={styles.v9AnatomyReset} onClick={resetAnatomy}>
                            Reset
                        </button>
                    )}
                </div>
                <div className={styles.v9AnatomyRows}>
                    {anatomy.items.map(item => {
                        const pctWidth = Math.min(100, (Math.abs(item.impact) / maxAbsImpact) * 100);
                        const direction = item.impact > 0.05 ? 'up' : item.impact < -0.05 ? 'down' : 'flat';
                        return (
                            <div key={item.key} className={styles.v9AnatomyRow} data-excluded={!item.included}>
                                <button
                                    type="button"
                                    className={styles.v9AnatomySwitch}
                                    aria-pressed={item.included}
                                    onClick={() => toggleAnatomyKey(item.key)}
                                >
                                    <span className={styles.v9AnatomyCheck} aria-hidden="true">{item.included ? '✓' : '—'}</span>
                                    <span>{item.name}</span>
                                    <small>{Math.round(item.weight * 100)}%</small>
                                </button>
                                <div className={styles.v9AnatomyTrack} aria-hidden="true">
                                    <span className={styles.v9AnatomySpine} />
                                    {direction === 'down' && (
                                        <span className={styles.v9AnatomyBar} data-direction="down" style={{ right: '50%', width: `${(pctWidth / 2).toFixed(1)}%` }} />
                                    )}
                                    {direction === 'up' && (
                                        <span className={styles.v9AnatomyBar} data-direction="up" style={{ left: '50%', width: `${(pctWidth / 2).toFixed(1)}%` }} />
                                    )}
                                </div>
                                <span className={styles.v9AnatomyImpact} data-impact={direction}>
                                    {item.impact > 0 ? '+' : item.impact < 0 ? '−' : '±'}{Math.abs(item.impact).toFixed(1)} pts
                                </span>
                            </div>
                        );
                    })}
                </div>
                <p className={styles.v9AnatomyFoot}>
                    Re-weights remaining active inputs across observed coverage while keeping neutral fallback unchanged. Official reading is never modified.
                </p>
            </div>
        )}
        <div className={compactCards ? pulse.indicatorGrid : styles.evidenceRows} data-expanded={expanded}>
            {observed.map((key, index) => {
                const item = signal.components[key];
                const disabled = item?.enabled === false || ((key === 'social' || key === 'news') && !sourceEnabled);
                const scored = !!item && !disabled && item.weight > 0;
                const conflict = scored && (signal.confidence.conflicting_indicators.includes(key) || signal.confidence.conflicting_indicators.includes(item.display_name));
                const clock = compactCards ? marketIndicatorClock(signal, key, freshnessReference) : null;
                const status = disabled ? 'Disabled' : clock?.status ?? indicatorStatus(signal, key, freshnessReference);
                const freshness = status === 'Within freshness limit' ? 'Fresh' : status;
                const direction = !scored ? 'unavailable' : indicatorReadingLabel(item.signal);
                const series = compactCards ? (seriesByKey?.[key] ?? []) : [];
                const changeRow = compactCards ? changeComponents.find(row => row.key === key) : undefined;
                const hasDeltaHint =
                    changeRow
                    && changeRow.previous_raw_value !== null
                    && changeRow.current_raw_value !== null
                    && changeRow.previous_raw_value !== changeRow.current_raw_value;
                if (compactCards && clock) {
                    const observedAt = clock.observedAt;
                    const frequency = INDICATOR_REGISTRY[key]?.frequency;
                    const showThreshold = key !== 'vix' || signal.metadata.market === 'US';
                    const plotDescriptionId = `${detailsId}-${key}-history`;
                    const hasPlot = series.filter(point => Number.isFinite(point.raw) || Number.isFinite(point.score)).length >= 2;
                    const metricMark = !disabled && item && Number.isFinite(item.value)
                        ? pulseMetricKey(signal.metadata.market, key, item.metadata?.unit)
                        : undefined;
                    const threshold = showThreshold ? INDICATOR_THRESHOLDS[key] : undefined;
                    const weight = (item?.weight ?? 0) * 100;
                    const impact = item ? inputImpact(item.score, item.weight) : 0;
                    const pulseValue = !item ? 'Unavailable'
                        : (key === 'vix' && signal.metadata.market === 'US') || key === 'put_call' ? item.value.toFixed(2)
                        : key === 'aaii' ? `${item.value.toFixed(1)}%` : formatRawValue(item, signal.metadata.market);
                    return <MetricGlossary key={key} metric={metricForIndicator(key)} onInspect={element => onSelect(key, element)} buttonProps={{
                        type: 'button', 'data-indicator': key, 'data-overflow': index >= 4, 'data-available': !!item && !disabled,
                        'data-signal-metric': metricMark,
                        className: pulse.indicator, 'aria-label': item?.display_name ?? getIndicatorDisplayName(key),
                        'aria-describedby': hasPlot ? plotDescriptionId : undefined, title: clock.release?.expectation ?? 'Release schedule unverified',
                    }}>
                        <span className={pulse.indicatorHead}>
                            <b>{item?.display_name ?? getIndicatorDisplayName(key)}</b>
                            <span aria-hidden="true">↗</span>
                        </span>
                        <span className={pulse.indicatorValue}><strong>{pulseValue}</strong>{onReviewEvidence && scored ? <small className={v10Styles.indicatorImpact}
                            data-direction={impact > 0 ? 'up' : impact < 0 ? 'down' : 'neutral'} title="Points contributed relative to the neutral baseline">{signed(impact, 2)} pts</small>
                            : <>{key === 'aaii' && item && <span>bullish</span>}{threshold && <small>{threshold.label}</small>}</>}</span>
                        {onReviewEvidence && scored && <span className={v10Styles.indicatorStats}><span>Score <b>{Number(item.score.toFixed(1))}</b></span><span>Weight <b>{weight.toFixed(1)}%</b></span></span>}
                        <small className={pulse.indicatorDate}>{observedAt ? <time dateTime={observedAt} title={fullDate(marketEvidenceDay(observedAt))}>{observationDate.format(new Date(observedAt))}</time> : 'Undated'}{frequency && ` · ${frequency[0].toUpperCase()}${frequency.slice(1)}`}</small>
                        {onReviewEvidence && !disabled && <small className={v10Styles.nextUpdate}>{clock.release?.expectation ?? 'Release schedule unverified'}</small>}
                        {hasPlot ? <IndicatorMiniSpark indicatorKey={key} series={series} unit={item?.metadata?.unit} showThreshold={showThreshold} descriptionId={plotDescriptionId} />
                            : <span className={pulse.noIndicatorPlot}>{hasDeltaHint && changeRow
                                ? `Prior ${changeRow.previous_raw_value} → ${changeRow.current_raw_value}${changeRow.current_unit ? ` ${changeRow.current_unit}` : ''}`
                                : historyLoading ? 'Loading indicator history…' : 'Indicator history unavailable'}</span>}
                        {(!onReviewEvidence || !scored) && <span className={pulse.indicatorFoot}>
                            {scored ? <><span aria-hidden="true" className={pulse.weightTicks}><span style={{ width: `${weight}%` }} /></span><span>{weight.toFixed(1)}% weight</span><b data-direction={impact > 0 ? 'up' : impact < 0 ? 'down' : 'neutral'} title="Points contributed relative to the neutral baseline"><span>Score </span>{signed(impact, 2)} pts</b></> : <span>{disabled ? 'Disabled' : 'Unscored'}</span>}
                        </span>}
                        <span className={pulse.indicatorFreshness}>
                            <small>{freshness}{observedAt && ' · Observed'}{conflict && ' · Disagrees with composite'}</small>
                            {scored && <b className={pulse.indicatorDirection} data-direction={direction.endsWith('positive') ? 'up' : direction.endsWith('negative') ? 'down' : 'neutral'}>{marketReadingLabel(item.signal)}</b>}
                            {!disabled && clock.ageFraction !== null && <meter className={base.indicatorAgeMeter} aria-label="Age against freshness limit" value={clock.ageFraction} data-stale={clock.stale} />}
                        </span>
                    </MetricGlossary>;
                }
                return <MetricGlossary key={key} metric={metricForIndicator(key)} onInspect={element => onSelect(key, element)} buttonProps={{ type: 'button', 'data-indicator': key, 'data-overflow': index >= 3, 'data-available': !!item && !disabled, className: styles.evidenceRow, 'aria-label': item?.display_name ?? getIndicatorDisplayName(key) }}>
                    <span>
                        <b>{item?.display_name ?? getIndicatorDisplayName(key)}</b>
                        <small className={status.startsWith('Stale') ? styles.caution : ''}>{status}</small>
                        {item && <V8FreshnessLine as="small" label={hasRetrievalTimestamp(item) ? 'Retrieved' : 'Dated'} separator=" " value={fullDate(marketEvidenceDay(item.last_updated))} />}
                    </span>
                    <span>
                        <strong>{item ? formatRawValue(item, signal.metadata.market) : 'Unavailable'}</strong>
                        <span className={styles.direction} data-direction={direction}>{disabled ? 'Disabled' : scored ? `${signal.mode === 'contrarian' ? 'Contrarian' : 'Momentum'}: ${direction} · ${Math.round(item.weight * 100)}% wt` : item ? 'Context · not scored' : 'No reading'}</span>
                        {scored && <ImpactChip impact={inputImpact(item.score, item.weight)} />}
                        {conflict && <small>Disagrees with composite</small>}
                    </span>
                </MetricGlossary>;
            })}
            {compactCards && missing.map(key => {
                const configuredPct = (configured[key] ?? 0) * 100;
                const disabled = (key === 'social' || key === 'news') && !sourceEnabled;
                const availability = signal.metadata.source_availability;
                const sources = key === 'social' && !disabled ? socialSourceSummaries(availability, !!onReviewEvidence) : [];
                const disconnected = key === 'social' && socialSourcesDisconnected(availability);
                const schedule = disconnected && onReviewEvidence ? 'No social sources connected'
                    : marketIndicatorClock(signal, key, freshnessReference).release?.expectation;
                const sourceDetailsId = `${detailsId}-${key}-source`;
                const scoringDetailsId = `${detailsId}-${key}-scoring`;
                return (
                    <MetricGlossary
                        key={key}
                        metric={metricForIndicator(key)}
                        onInspect={element => onSelect(key, element)}
                        buttonProps={{
                            type: 'button',
                            'data-indicator': key,
                            'data-available': false,
                            'aria-label': getIndicatorDisplayName(key),
                            'aria-describedby': `${sourceDetailsId} ${scoringDetailsId}`,
                            title: disabled ? undefined : schedule ?? 'Release schedule unverified',
                            className: `${pulse.indicator} ${pulse.missingIndicator} ${styles.v9MissingCard}`,
                        }}
                    >
                        <span className={pulse.indicatorHead}>
                            <b>{getIndicatorDisplayName(key)}</b><span aria-hidden="true">↗</span>
                        </span>
                        <span className={pulse.indicatorValue}><strong aria-hidden="true">—</strong></span>
                        <span className={pulse.missingObservation}>
                            <span id={sourceDetailsId} className={styles.v9MissingSources}>
                                {sources.length > 0 ? sources.map(source => <small key={source}>{source}</small>)
                                    : <small>{disabled ? 'Switched off in market settings' : 'No current reading'}</small>}
                            </span>
                        </span>
                        {onReviewEvidence && !disabled && <small className={v10Styles.nextUpdate}>{schedule ?? 'Release schedule unverified'}</small>}
                        <span id={scoringDetailsId} className={pulse.missingWeight}>
                            <span className={styles.v9UnavailablePill}>{disabled ? 'Disabled' : 'Unavailable'}</span>
                            {!disabled && configuredPct > 0 && <small>{Number(configuredPct.toFixed(1))}% {neutralFallbackScore === undefined ? 'configured weight' : `weight · counted at ${neutralFallbackScore}/100 (neutral)`}</small>}
                        </span>
                    </MetricGlossary>
                );
            })}
        </div>
        {!compactCards && missing.length > 0 && <div className={styles.missingRow} role="group" aria-label="Unavailable inputs">
            <span><b>{missing.length} {missing.length === 1 ? 'input' : 'inputs'} unavailable</b><small>No current observation · select one for details</small></span>
            <span className={styles.missingList}>{missing.map(key => <MetricGlossary key={key} metric={metricForIndicator(key)} onInspect={element => onSelect(key, element)} buttonProps={{ type: 'button', 'data-indicator': key, 'data-available': false, 'aria-label': getIndicatorDisplayName(key), className: styles.missingChip }}><span>{getIndicatorDisplayName(key)}</span><small>{(configured[key] ?? 0) > 0 ? `${((configured[key] ?? 0) * 100).toFixed(1)}% configured weight · neutral reserve` : 'No configured scoring weight'}</small></MetricGlossary>)}</span>
        </div>}
        {observed.length > (compactCards ? 4 : 3) && <button className={`${base.textButton} ${styles.expandEvidence}`} aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Show fewer inputs' : `Show all ${observed.length} observed inputs`} {expanded ? '↑' : '↓'}</button>}
        {onReviewEvidence && !anatomyOpen && <div className={v10Styles.indicatorActions}>{anatomyActions}</div>}
        {!compactCards && <p className={styles.evidenceNote}>Unavailable observations are not neutral sentiment. Configured missing weight may use neutral fallback.</p>}
    </section>;
}

// Points this input adds to or takes from the composite, measured from the neutral 50.
function ImpactChip({ impact }: { impact: number }) {
    const rounded = Math.round(impact * 10) / 10;
    const direction = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat';
    return <small className={styles.impact} data-impact={direction} title="(normalized score − 50) × applied weight">{rounded > 0 ? '+' : rounded < 0 ? '−' : '±'}{Math.abs(rounded).toFixed(1)} pts vs neutral</small>;
}
