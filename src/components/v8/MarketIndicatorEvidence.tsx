import { hasRetrievalTimestamp, marketEvidenceDay } from '@/lib/market-evidence-coverage';
import { useId, useMemo, useState } from 'react';
import type { MarketSignal } from '@/lib/types/signal-v2';
import { getIndicatorDisplayName } from '@/lib/indicator-registry';
import { computeScoreAnatomy } from '@/lib/market-score-anatomy';
import { marketIndicatorClock } from '@/lib/market-indicator-clock';
import { marketReadingLabel } from '@/lib/market-display';
import { formatRawValue } from '@/components/v2/cockpit-utils';
import { fullDate, indicatorReadingLabel, indicatorStatus } from './MarketV8ConnectedData';
import { socialSourceSummaries } from './MarketV8Coverage';
import base from './market-v8.module.css';
import styles from './market-v8-connected.module.css';
import { inputImpact } from './market-last-visit';
import { MetricGlossary } from './MetricGlossary';
import { metricForIndicator } from '@/lib/learn/metric-links';
import { V8FreshnessLine } from './V8Primitives';

export type IndicatorSeriesPoint = {
    readonly date: string;
    readonly raw: number | null;
    readonly score: number | null;
};

type ThresholdRef =
    | { readonly kind: 'line'; readonly value: number; readonly label: string }
    | { readonly kind: 'band'; readonly min: number; readonly max: number; readonly label: string };

const INDICATOR_THRESHOLDS: Readonly<Record<string, ThresholdRef>> = {
    vix: { kind: 'line', value: 25, label: 'Threshold 25' },
    aaii: { kind: 'band', min: 32, max: 38, label: 'Neutral ~35%' },
    put_call: { kind: 'line', value: 0.90, label: 'Neutral 0.90' },
    klci_trend: { kind: 'line', value: 50, label: '52w mid 50%' },
    my_breadth: { kind: 'line', value: 50, label: 'Balanced 50%' },
    social: { kind: 'line', value: 0, label: 'Neutral 0.0' },
    news: { kind: 'line', value: 0, label: 'Neutral 0.0' },
};

function IndicatorMiniSpark({
    indicatorKey,
    series,
    direction,
    unit,
}: {
    readonly indicatorKey: string;
    readonly series: readonly IndicatorSeriesPoint[];
    readonly direction: string;
    readonly unit?: string;
}) {
    const [hoverIdx, setHoverIdx] = useState<number | null>(null);
    const plotted = series
        .map(point => ({
            date: point.date,
            isRaw: point.raw !== null && Number.isFinite(point.raw),
            val: point.raw !== null && Number.isFinite(point.raw) ? point.raw : point.score,
        }))
        .filter((point): point is { date: string; isRaw: boolean; val: number } => point.val !== null && Number.isFinite(point.val))
        .slice(-20);
    if (plotted.length < 2) return null;

    const allRaw = plotted.every(point => point.isRaw);
    const threshold = allRaw ? INDICATOR_THRESHOLDS[indicatorKey] : undefined;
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

    const w = 220;
    const h = 50;
    const padX = 4;
    const padY = 5;
    const xFor = (idx: number) => padX + (idx / (plotted.length - 1)) * (w - padX * 2);
    const yFor = (val: number) => padY + (1 - (val - padMin) / (padMax - padMin || 1)) * (h - padY * 2);

    const coords = plotted.map((pt, index) => ({
        x: xFor(index),
        y: yFor(pt.val),
        pt,
    }));
    const linePts = coords.map(pt => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
    const areaPts = `${padX},${h - 2} ${linePts} ${(w - padX).toFixed(1)},${h - 2}`;
    const activeIdx = hoverIdx !== null ? Math.max(0, Math.min(coords.length - 1, hoverIdx)) : coords.length - 1;
    const active = coords[activeIdx];
    const stroke = direction.endsWith('positive')
        ? 'var(--up-mark)'
        : direction.endsWith('negative')
            ? 'var(--down-mark)'
            : 'var(--caution-mark)';
    const decimals = Math.abs(active.pt.val) < 10 ? 2 : 1;
    const valueText = `${active.pt.val.toFixed(decimals)}${unit ? ` ${unit}` : ''}`;

    return (
        <span
            className={styles.v9SparkWrap}
            onPointerLeave={() => setHoverIdx(null)}
            onPointerMove={event => {
                const rect = event.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / (rect.width || 1)));
                setHoverIdx(Math.round(ratio * (coords.length - 1)));
            }}
        >
            <svg viewBox={`0 0 ${w} ${h}`} className={styles.v9MiniSpark} aria-hidden="true">
                {threshold?.kind === 'band' && (
                    <rect
                        x={padX}
                        y={yFor(threshold.max)}
                        width={w - padX * 2}
                        height={Math.max(2, yFor(threshold.min) - yFor(threshold.max))}
                        fill="var(--line-strong)"
                        fillOpacity="0.22"
                    />
                )}
                {threshold?.kind === 'line' && (
                    <line
                        x1={padX}
                        x2={w - padX}
                        y1={yFor(threshold.value)}
                        y2={yFor(threshold.value)}
                        stroke="var(--subtle)"
                        strokeWidth="1.2"
                        strokeDasharray="4 3"
                        opacity="0.85"
                    />
                )}
                <polygon fill={stroke} fillOpacity="0.14" points={areaPts} />
                <polyline fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" points={linePts} />
                {hoverIdx !== null && (
                    <line x1={active.x.toFixed(1)} x2={active.x.toFixed(1)} y1={padY} y2={h - 2} stroke="var(--subtle)" strokeDasharray="3 3" opacity="0.65" />
                )}
                <circle cx={active.x.toFixed(1)} cy={active.y.toFixed(1)} r="3" fill="var(--surface)" stroke={stroke} strokeWidth="2" />
            </svg>
            <span className={styles.v9SparkMeta}>
                <span>
                    {hoverIdx !== null ? (
                        <><b>{fullDate(active.pt.date)}</b>: {valueText}</>
                    ) : (
                        <>{fullDate(plotted[0].date)} – {fullDate(plotted[plotted.length - 1].date)}</>
                    )}
                </span>
                {threshold && <span className={styles.v9SparkRef}>{threshold.label}</span>}
            </span>
        </span>
    );
}

export function MarketIndicatorEvidence({ signal, inputKeys, configured, freshnessReference, referenceLabel, sourceEnabled, seriesByKey, compactCards, neutralFallbackScore, onSelect }: {
    signal: MarketSignal; inputKeys: string[]; configured: Record<string, number>; freshnessReference: string;
    referenceLabel?: string;
    sourceEnabled: boolean;
    seriesByKey?: Readonly<Record<string, readonly IndicatorSeriesPoint[]>>;
    compactCards?: boolean;
    neutralFallbackScore?: number;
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
    // Inputs with no observation share one compact row in V8 or fill the 2x2 grid in V9.
    const observed = ordered.filter(key => signal.components[key]);
    const missing = ordered.filter(key => !signal.components[key]);
    const changeComponents = signal.metadata.change_reconciliation?.components ?? [];
    const formatDirection = (label: string) => label ? label[0].toUpperCase() + label.slice(1) : '';
    const canExploreAnatomy = Boolean(compactCards && anatomy && anatomy.items.length >= 2);
    return <section className={styles.evidence} aria-label="Explore indicators">
        <div className={base.sectionHeading}>
            <div>
                <h2>Current indicator evidence</h2>
                <p>{referenceLabel ?? (date ? fullDate(date) : 'Snapshot date unavailable')} · select an observation for details</p>
            </div>
            {canExploreAnatomy && (
                <button
                    type="button"
                    className={styles.v9AnatomyToggle}
                    aria-expanded={anatomyOpen}
                    onClick={() => setAnatomyOpen(value => !value)}
                >
                    {anatomyOpen ? 'Hide score anatomy' : 'Explore score anatomy'}
                </button>
            )}
        </div>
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
        <div className={styles.evidenceRows} data-expanded={expanded} data-v9-grid={compactCards ? 'true' : undefined} data-v9-cols={compactCards ? String(observed.length + missing.length === 3 ? 3 : 2) : undefined}>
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
                return <MetricGlossary key={key} metric={metricForIndicator(key)} onInspect={element => onSelect(key, element)} buttonProps={{ type: 'button', 'data-indicator': key, 'data-overflow': index >= 3, 'data-available': !!item && !disabled, className: styles.evidenceRow, 'aria-label': item?.display_name ?? getIndicatorDisplayName(key), title: clock ? clock.release?.expectation ?? 'Release schedule unverified' : undefined }}>
                    <span>
                        <b>{item?.display_name ?? getIndicatorDisplayName(key)}</b>
                        {clock ? <>
                            <small className={clock.stale ? styles.caution : undefined}>
                                {freshness}{clock.observedAt && ` · Observed ${fullDate(marketEvidenceDay(clock.observedAt))}`}
                            </small>
                            {!disabled && clock.ageFraction !== null && <meter className={base.indicatorAgeMeter} aria-label="Age against freshness limit" value={clock.ageFraction} data-stale={clock.stale} />}
                        </> : <>
                            <small className={status.startsWith('Stale') ? styles.caution : ''}>{status}</small>
                            {item && <V8FreshnessLine as="small" label={hasRetrievalTimestamp(item) ? 'Retrieved' : 'Dated'} separator=" " value={fullDate(marketEvidenceDay(item.last_updated))} />}
                        </>}
                    </span>
                    <span>
                        <strong>{item ? formatRawValue(item, signal.metadata.market) : 'Unavailable'}</strong>
                        {compactCards ? (
                            <span className={styles.v9DirectionRow}>
                                <span className={styles.direction} data-direction={direction}>
                                    {disabled ? 'Disabled' : scored ? formatDirection(direction) : item ? 'Unscored' : 'No reading'}
                                </span>
                                {scored && <small className={styles.v9WeightTag}>{Math.round(item.weight * 100)}% wt</small>}
                            </span>
                        ) : (
                            <span className={styles.direction} data-direction={direction}>{disabled ? 'Disabled' : scored ? `${signal.mode === 'contrarian' ? 'Contrarian' : 'Momentum'}: ${direction} · ${Math.round(item.weight * 100)}% wt` : item ? 'Context · not scored' : 'No reading'}</span>
                        )}
                        {scored && <ImpactChip impact={inputImpact(item.score, item.weight)} />}
                        {conflict && <small>Disagrees with composite</small>}
                    </span>
                    {compactCards && (series.length >= 2 ? (
                        <IndicatorMiniSpark indicatorKey={key} series={series} direction={direction} unit={item?.metadata?.unit} />
                    ) : hasDeltaHint && changeRow ? (
                        <span className={styles.v9DeltaHint}>
                            Prior {changeRow.previous_raw_value} → {changeRow.current_raw_value}{changeRow.current_unit ? ` ${changeRow.current_unit}` : ''}
                        </span>
                    ) : null)}
                </MetricGlossary>;
            })}
            {compactCards && missing.map(key => {
                const configuredPct = (configured[key] ?? 0) * 100;
                const disabled = (key === 'social' || key === 'news') && !sourceEnabled;
                const sources = key === 'social' && !disabled ? socialSourceSummaries(signal.metadata.source_availability) : [];
                const schedule = marketIndicatorClock(signal, key, freshnessReference).release?.expectation;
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
                            className: `${styles.evidenceRow} ${styles.v9MissingCard}`,
                        }}
                    >
                        <span>
                            <b>{getIndicatorDisplayName(key)}</b>
                            <span id={sourceDetailsId} className={styles.v9MissingSources}>
                                {sources.length > 0 ? sources.map(source => <small key={source}>{source}</small>)
                                    : <small>{disabled ? 'Switched off in market settings' : 'No current reading'}</small>}
                            </span>
                        </span>
                        <span id={scoringDetailsId}>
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
        {observed.length > 3 && <button className={`${base.textButton} ${styles.expandEvidence}`} aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Show fewer inputs' : `Show all ${observed.length} observed inputs`} {expanded ? '↑' : '↓'}</button>}
        {!compactCards && <p className={styles.evidenceNote}>Unavailable observations are not neutral sentiment. Configured missing weight may use neutral fallback.</p>}
    </section>;
}

// Points this input adds to or takes from the composite, measured from the neutral 50.
function ImpactChip({ impact }: { impact: number }) {
    const rounded = Math.round(impact * 10) / 10;
    const direction = rounded > 0 ? 'up' : rounded < 0 ? 'down' : 'flat';
    return <small className={styles.impact} data-impact={direction} title="(normalized score − 50) × applied weight">{rounded > 0 ? '+' : rounded < 0 ? '−' : '±'}{Math.abs(rounded).toFixed(1)} pts vs neutral</small>;
}
