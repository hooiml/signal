import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { ReviewAnchorChoice } from '@/lib/research/review-chart-anchor';
import { priceSpanChange } from '@/lib/research/reading-display';
import type { PeerSuggestionMatch } from '@/lib/research/peer-suggestions';
import type { ResearchReviewSnapshot } from '@/lib/types/research';
import type { ResearchChartPoint } from '@/lib/types/research-snapshot';
import type { PeerCharts } from './useV9PeerCharts';
import { peerChartStyle, reportedVolume, useV9PriceChartPlot, V9PriceChartLayers, type ChartRange } from './V9PriceChartPlot';
import { V9SegmentedPill } from './V9Primitives';
import { fmtPrice } from './V9ResearchReview';
import { ResearchChartSkeleton } from './V9ResearchLoading';
import { useV10 } from './v9-navigation';
import styles from './v9-workspace.module.css';
import researchStyles from './v9-research.module.css';

const shortDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fullDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function ChartIcon({ name }: { readonly name: 'measure' | 'download' | 'expand' | 'options' }) {
    const paths = {
        measure: 'm3 16 13-13 5 5L8 21zM7 13l3 3m0-6 2 2m1-5 2 2',
        download: 'M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4',
        expand: 'M8 4H4v4m12-4h4v4m0 8v4h-4M4 16v4h4',
        options: 'M3 6h18M3 12h18M3 18h18m-12-14v4m6 2v4m-8 2v4',
    };
    return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={paths[name]} />
    </svg>;
}

export function V9ResearchPriceChart({
    symbol,
    points,
    provisionalDay,
    currency,
    range,
    loadingHistory,
    reviewHistory,
    peerSuggestions,
    peerMatches,
    selectedPeers,
    peerCharts,
    onOverlayChange,
    onRangeChange,
    compareHref,
    entryTarget,
}: {
    readonly symbol: string;
    readonly points: readonly ResearchChartPoint[];
    readonly provisionalDay?: string;
    readonly currency: string | null;
    readonly range: ChartRange;
    readonly loadingHistory: boolean;
    readonly reviewHistory?: readonly ResearchReviewSnapshot[];
    readonly peerSuggestions: readonly string[];
    readonly peerMatches: ReadonlyMap<string, PeerSuggestionMatch>;
    readonly selectedPeers: readonly string[];
    readonly peerCharts: PeerCharts;
    readonly onOverlayChange: (peers: readonly string[]) => void;
    readonly onRangeChange: (next: ChartRange) => void;
    readonly compareHref?: string;
    readonly entryTarget?: number | null;
}) {
    const v10 = useV10();
    const gradId = `v9-price-grad-${useId().replace(/:/g, '')}`;
    const [hoverIndex, setHoverIndex] = useState<number | null>(null);
    const [focusIndex, setFocusIndex] = useState<number | null>(null);
    const [measureMode, setMeasureMode] = useState(false);
    const [spanStart, setSpanStart] = useState<number | null>(null);
    const [spanEnd, setSpanEnd] = useState<number | null>(null);
    const [draggingPointer, setDraggingPointer] = useState<number | null>(null);
    const [activeReviewId, setActiveReviewId] = useState<string | null>(null);
    const chartRef = useRef<HTMLDivElement>(null);
    const [plotWidth, setPlotWidth] = useState(640);
    const [choice, setChoice] = useState<ReviewAnchorChoice | null>(null);
    const [showTools, setShowTools] = useState(false);
    const [showCompare, setShowCompare] = useState(false);
    const [showDaily, setShowDaily] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const chartOptionsId = useId();
    const chartCompareId = useId();
    const chartDailyId = useId();

    useEffect(() => {
        const chart = chartRef.current;
        if (!chart || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(([entry]) => {
            if (entry.contentRect.width > 0) setPlotWidth(Math.max(200, Math.round(entry.contentRect.width)));
        });
        observer.observe(chart);
        return () => observer.disconnect();
    }, []);

    const plot = useV9PriceChartPlot(points, range, reviewHistory, selectedPeers, peerCharts, choice, plotWidth, provisionalDay, expanded);
    const {
        sliced, drawdown, milestones, rebased, reviewPins, hasPins, overlayActive, anchor,
        w, h, plotLeft, plotRight, coords, rebasedPeerPaths, volume,
    } = plot;

    const latestReturn = rebased?.subject.at(-1);
    const reviewReturn = latestReturn && anchor?.reviewClose && anchor.reviewClose !== anchor.baseline
        ? (latestReturn.close - anchor.reviewClose.close) / anchor.reviewClose.close * 100
        : null;
    const showRebased = !!anchor?.baseline || (overlayActive && !anchor?.reason);
    const togglePeerOverlay = (peer: string) => {
        onOverlayChange(selectedPeers.includes(peer)
            ? selectedPeers.filter(item => item !== peer)
            : [...selectedPeers.slice(-1), peer]);
        clearMeasurement();
    };

    const clearMeasurement = () => {
        setSpanStart(null);
        setSpanEnd(null);
        setMeasureMode(false);
        setDraggingPointer(null);
    };

    const validSpan = !overlayActive && spanStart !== null && spanEnd !== null && spanStart !== spanEnd
        && spanStart < sliced.length && spanEnd < sliced.length;
    const measured = useMemo(
        () => (validSpan ? priceSpanChange(sliced, spanStart!, spanEnd!) : null),
        [sliced, spanEnd, spanStart, validSpan],
    );

    const activeIdx = hoverIndex !== null && hoverIndex < coords.length
        ? hoverIndex
        : focusIndex !== null && focusIndex < coords.length
            ? focusIndex
            : coords.length - 1;
    const active = coords[activeIdx]?.point ?? null;
    const first = coords[0]?.point ?? null;
    const activeVolume = active ? reportedVolume(active) : null;
    const provisional = !!provisionalDay && active?.time === provisionalDay;
    const latestProvisional = !!provisionalDay && coords.at(-1)?.point.time === provisionalDay;
    const volumeLabel = activeVolume === null ? 'Vol unavailable' : `Vol ${activeVolume.toLocaleString()}`;
    const periodPct = active && first && first.close > 0 ? ((active.close - first.close) / first.close) * 100 : null;
    const firstDay = first ? new Date(first.time) : null;
    const activeDay = active ? new Date(active.time) : null;
    const rangeDates = firstDay && activeDay && Number.isFinite(firstDay.valueOf()) && Number.isFinite(activeDay.valueOf())
        ? `${shortDay.format(firstDay)} – ${fullDay.format(activeDay)}` : null;
    const target = v10 && !showRebased && entryTarget != null && Number.isFinite(entryTarget) && currency ? entryTarget : null;
    const targetY = target !== null && target >= plot.bounds.min && target <= plot.bounds.max
        ? plot.padTop + (plot.bounds.max - target) / (plot.bounds.max - plot.bounds.min) * (plot.plotBottom - plot.padTop)
        : null;

    const activeCoord = coords[activeIdx] ?? null;
    const spanLeftIdx = validSpan ? Math.min(spanStart!, spanEnd!) : null;
    const spanRightIdx = validSpan ? Math.max(spanStart!, spanEnd!) : null;
    const spanLeft = spanLeftIdx !== null ? coords[spanLeftIdx] : null;
    const spanRight = spanRightIdx !== null ? coords[spanRightIdx] : null;
    const activePin = activeReviewId ? reviewPins.find(pin => pin.id === activeReviewId) ?? null : null;

    const indexFromClientX = (clientX: number, svg: SVGSVGElement): number => {
        const rect = svg.getBoundingClientRect();
        if (!rect.width || !coords.length) return 0;
        const scaledX = ((clientX - rect.left) / rect.width) * w;
        const ratio = Math.min(1, Math.max(0, (scaledX - plotLeft) / (plotRight - plotLeft)));
        return Math.round(ratio * (coords.length - 1));
    };

    const rebasedReadout = activeCoord?.pct == null ? null : `${symbol} ${activeCoord.pct >= 0 ? '+' : ''}${activeCoord.pct.toFixed(1)}%`;
    const peerReadouts = overlayActive ? selectedPeers.map(peer => {
        const status = peerCharts[peer];
        if (!status || status === 'loading') return `${peer} loading`;
        const matched = rebased?.peers.find(series => series.symbol === peer)?.points.find(point => point.date === active?.time.slice(0, 10));
        return matched ? `${peer} ${matched.pct >= 0 ? '+' : ''}${matched.pct.toFixed(1)}%` : `${peer} unavailable for this date`;
    }) : [];
    const selectedPriceValue = active ? [
        active.time.slice(0, 10),
        showRebased ? rebasedReadout ?? `${symbol} rebased return unavailable` : fmtPrice(active.close, currency),
        ...peerReadouts,
        provisional ? `Provisional price and volume, ${volumeLabel}` : volumeLabel,
    ].join(', ') : undefined;
    const selectRange = (item: ChartRange) => {
        setHoverIndex(null);
        setFocusIndex(null);
        clearMeasurement();
        setActiveReviewId(null);
        onRangeChange(item);
    };
    const measureButton = coords.length > 1 && !overlayActive && (
        <button
            type="button"
            className={v10 ? researchStyles.v10Measure : styles.measureBtn}
            aria-pressed={measureMode || validSpan}
            onClick={() => {
                if (measureMode || validSpan) { clearMeasurement(); }
                else {
                    setMeasureMode(true);
                    setSpanStart(null);
                    setSpanEnd(null);
                    if (v10) chartRef.current?.querySelector<SVGElement>('svg[role="slider"]')?.focus({ preventScroll: true });
                }
            }}
        >
            {v10 && <ChartIcon name="measure" />}
            {validSpan ? 'Clear measure' : measureMode ? 'Cancel measure' : 'Measure'}
        </button>
    );
    const downloadPrices = () => {
        const headers = 'Date,Close,Currency,Volume,Provisional';
        const rows = sliced.map(point => [point.time.slice(0, 10), point.close, currency ?? '', reportedVolume(point) ?? '', point.time === provisionalDay ? 'yes' : 'no'].join(','));
        const url = URL.createObjectURL(new Blob([[headers, ...rows].join('\r\n')], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `${symbol.replace(/[^A-Za-z0-9.-]/g, '')}-daily-prices.csv`;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    return (
        <div id="research-price-chart" ref={chartRef} className={`${styles.chartBox} ${v10 ? researchStyles.v10Chart : ''}`} data-expanded={expanded || undefined}>
            {v10 && <div className={researchStyles.chartTitle}>
                <h2>Share price</h2>
                {periodPct !== null && !showRebased && <strong className={researchStyles.priceChange} data-direction={periodPct >= 0 ? 'up' : 'down'}>
                    {periodPct >= 0 ? '+' : ''}{periodPct.toFixed(2)}%
                </strong>}
                {rangeDates && <span>{rangeDates}{currency && ` · ${currency}`}{provisional && ' · Provisional'}</span>}
            </div>}
            <div className={styles.chartControls}>
                <div className={`${styles.chartControlLeft} ${researchStyles.priceControlRow}`}>
                    <V9SegmentedPill<ChartRange>
                        ariaLabel="Chart range"
                        size="sm"
                        value={range}
                        onChange={selectRange}
                        options={[
                            ...(v10 ? [{ value: '1W' as const, label: '1W' }] : []),
                            { value: '1M', label: '1M' },
                            { value: '3M', label: '3M' },
                            ...(!v10 ? [{ value: '1Y' as const, label: '1Y' }, { value: '5Y' as const, label: '5Y' }] : []),
                            ...(v10 && (range === '1Y' || range === '5Y') ? [{ value: range, label: range }] : []),
                        ]}
                    />
                    {!v10 && measureButton}
                    {v10 && <>
                        {peerSuggestions.length > 0 && coords.length > 1
                            ? <button type="button" className={researchStyles.chartCompareButton} aria-expanded={showCompare}
                                aria-controls={chartCompareId} onClick={() => setShowCompare(value => !value)}>＋ Compare</button>
                            : <Link className={researchStyles.chartCompareButton} href={compareHref ?? '#'}>＋ Compare</Link>}
                        <div className={researchStyles.chartUtilities}>
                            <button type="button" className={researchStyles.rangeOptions} aria-label="Chart ranges and downloads" aria-expanded={showTools}
                                aria-controls={chartOptionsId} onClick={() => setShowTools(value => !value)}><ChartIcon name="options" />Ranges &amp; CSV</button>
                            <button type="button" className={researchStyles.csvShortcut} aria-label="Download daily prices as CSV" title="Download daily prices as CSV"
                                disabled={!coords.length} onClick={downloadPrices}><ChartIcon name="download" /></button>
                            <button type="button" aria-label={expanded ? 'Restore chart' : 'Expand chart'} title={expanded ? 'Restore chart' : 'Expand chart'}
                                aria-pressed={expanded} onClick={() => setExpanded(value => !value)}><ChartIcon name="expand" /></button>
                        </div>
                    </>}
                </div>
                {active && (!v10 || showRebased || activePin || focusIndex !== null) && <div className={`${styles.chartMeta} ${researchStyles.priceReadout}`}>
                    {showRebased && !activePin ? (
                        <>
                            <strong className={researchStyles.subjectReturn}>{rebasedReadout ?? `${symbol} rebased return unavailable`}</strong>
                            {peerReadouts.map(readout => <span key={readout}>{readout}</span>)}
                            <time dateTime={active.time.slice(0, 10)}>{active.time.slice(0, 10)}</time>
                        </>
                    ) : activePin ? (
                        <span>
                            <strong>Review · {activePin.day}</strong> · {activePin.entry.decisionJournal.decision}
                            {activePin.entry.decisionJournal.observedPrice !== null
                                ? ` at ${fmtPrice(activePin.entry.decisionJournal.observedPrice, activePin.entry.decisionJournal.observedCurrency ?? currency)}`
                                : ''}
                        </span>
                    ) : (
                        <>
                            <strong className={researchStyles.priceValue}>{fmtPrice(active.close, currency)}</strong>
                            {periodPct !== null && <span>
                                <strong className={researchStyles.priceChange} data-direction={periodPct >= 0 ? 'up' : 'down'}>
                                    {periodPct >= 0 ? '+' : ''}{periodPct.toFixed(2)}%
                                </strong>{activeIdx === coords.length - 1 ? ` over ${range}` : ' since start'}
                            </span>}
                            <time dateTime={active.time.slice(0, 10)}>{active.time.slice(0, 10)}</time>
                        </>
                    )}
                    {provisional && !activePin && <span>Provisional</span>}
                </div>}
            </div>

            {v10 && <div id={chartOptionsId} hidden={!showTools} className={researchStyles.chartOptions}>
                <div role="group" aria-label="Extended chart range">
                    {(['1Y', '5Y'] as const).map(item => <button type="button" key={item} aria-pressed={range === item}
                        onClick={() => selectRange(item)}>{item}</button>)}
                    <button type="button" disabled={!coords.length} onClick={downloadPrices}>Download CSV</button>
                </div>
            </div>}
            {!!reviewHistory?.length && (!v10 || showTools || anchor) && (
                <div className={styles.peerOverlayBar}>
                    <label>Chart baseline{' '}
                        <select value={choice ?? ''} onChange={event => {
                            const value = event.target.value;
                            setChoice(value === 'earliest' || value === 'latest' ? value : null);
                            setHoverIndex(null);
                            setFocusIndex(null);
                            setActiveReviewId(null);
                            clearMeasurement();
                        }}>
                            <option value="">Default</option>
                            <option value="earliest">Earliest saved review</option>
                            <option value="latest">Latest saved review</option>
                        </select>
                    </label>
                    {anchor && <span role="status">
                        Review {anchor.reviewDay} · {anchor.baseline ? <>
                            {anchor.reviewClose !== anchor.baseline && <>First trading close {anchor.reviewClose.time.slice(0, 10)} · {fmtPrice(anchor.reviewClose.close, currency)}.
                                {reviewReturn !== null && latestReturn && <> {symbol} through {latestReturn.date}: {reviewReturn.toFixed(2)}%.</>}{' '}</>}
                            {anchor.reviewClose !== anchor.baseline ? 'Shared baseline' : 'Baseline'} {anchor.baseline.time.slice(0, 10)} · {fmtPrice(anchor.baseline.close, currency)}.
                            {latestReturn && <> Through {latestReturn.date}: {latestReturn.pct.toFixed(2)}%.</>}
                        </> : <>Comparison unavailable. {anchor.reason}</>}
                    </span>}
                </div>
            )}

            {coords.length > 1 && peerSuggestions.length > 0 && (
                <div id={v10 ? chartCompareId : undefined} className={styles.peerOverlayBar} hidden={v10 && !showCompare} role="group" aria-label="Overlay peer comparison" data-testid="v9-peer-overlay-bar">
                    <span className={styles.peerOverlayLabel}>Compare on chart</span>
                    <div className={styles.peerOverlayPills}>
                        {peerSuggestions.map(peer => {
                            const activePeer = selectedPeers.includes(peer);
                            const peerStyle = peerChartStyle(peer, selectedPeers);
                            const status = peerCharts[peer];
                            return (
                                <button
                                    key={peer}
                                    type="button"
                                    className={styles.peerChip}
                                    aria-pressed={activePeer}
                                    title={peerMatches.get(peer)}
                                    onClick={() => togglePeerOverlay(peer)}
                                >
                                    {activePeer && (
                                        <span
                                            className={researchStyles.peerLineSwatch}
                                            style={{ color: peerStyle.color, borderTopStyle: peerStyle.dash === '1 3' ? 'dotted' : peerStyle.dash ? 'dashed' : 'solid' }}
                                            aria-hidden="true"
                                        />
                                    )}
                                    <span>{activePeer ? peer : `+ ${peer}`}</span>
                                    {activePeer && status === 'loading' && <small>…</small>}
                                    {activePeer && status === 'error' && <small>err</small>}
                                </button>
                            );
                        })}
                        {selectedPeers.length > 0 && (
                            <button type="button" className={styles.peerClearBtn} onClick={() => onOverlayChange([])}>
                                Clear overlay
                            </button>
                        )}
                        {v10 && compareHref && <Link className={researchStyles.chartCompareButton} href={compareHref}>Compare stocks</Link>}
                    </div>
                </div>
            )}

            {(measureMode || measured) && !overlayActive && (
                <div className={styles.measureReadout} role="status" data-testid="v9-chart-measurement">
                    {measured ? (
                        <>
                            <span>
                                <strong>{measured.start.slice(0, 10)} → {measured.end.slice(0, 10)}</strong>
                                {' · '}
                                <span className={styles.measureDelta} data-direction={measured.amount >= 0 ? 'up' : 'down'}>
                                    {measured.amount >= 0 ? '+' : '−'}{fmtPrice(Math.abs(measured.amount), currency)}
                                    {measured.percentage !== null ? ` (${measured.percentage >= 0 ? '+' : ''}${measured.percentage.toFixed(2)}%)` : ''}
                                </span>
                                {' · '}
                                {measured.observations} returned {measured.observations === 1 ? 'observation' : 'observations'}
                            </span>
                            <span className={styles.measureNote}>Exploring · not saved · Price change only</span>
                        </>
                    ) : (
                        <span>
                            {spanStart !== null && sliced[spanStart]
                                ? `Start: ${sliced[spanStart].time.slice(0, 10)} — tap or click a second date to finish.`
                                : 'Tap or click a start date on the chart, or drag across two dates.'}
                        </span>
                    )}
                </div>
            )}

            {coords.length > 1 ? (
                <div className={styles.chartSvgStage}>
                    <svg
                        className={`${styles.chartSvg} ${researchStyles.pricePlot}`}
                        viewBox={`0 0 ${w} ${h}`}
                        role="slider"
                        tabIndex={0}
                        aria-label={anchor?.baseline ? `Price return relative to saved review baseline over ${range} for ${symbol}` : showRebased
                            ? `Rebased percentage price history over ${range} for ${symbol} and ${selectedPeers.join(', ')}`
                            : `Price history over ${range}. Drag or use Shift plus arrow keys to measure between two dates.`}
                        aria-valuemin={0}
                        aria-valuemax={coords.length - 1}
                        aria-valuenow={activeIdx}
                        aria-valuetext={selectedPriceValue}
                        onBlur={v10 ? () => setFocusIndex(null) : undefined}
                        onKeyDown={event => {
                            if (event.key === 'Escape') {
                                if (measureMode || validSpan || spanStart !== null) { event.preventDefault(); clearMeasurement(); }
                                return;
                            }
                            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
                            event.preventDefault();
                            const current = focusIndex ?? activeIdx;
                            const step = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : -1;
                            const next = event.key === 'Home'
                                ? 0
                                : event.key === 'End'
                                    ? coords.length - 1
                                    : Math.max(0, Math.min(coords.length - 1, current + step));
                            setHoverIndex(null);
                            setFocusIndex(next);
                            if (event.shiftKey && !overlayActive) {
                                if (spanStart === null) setSpanStart(current);
                                setSpanEnd(next);
                            }
                        }}
                        onPointerDown={event => {
                            if (overlayActive) return;
                            if (event.button !== 0 && event.pointerType === 'mouse') return;
                            const idx = indexFromClientX(event.clientX, event.currentTarget);
                            if (measureMode) {
                                if (spanStart === null || spanEnd !== null) {
                                    setSpanStart(idx);
                                    setSpanEnd(null);
                                } else {
                                    setSpanEnd(idx);
                                    setMeasureMode(false);
                                }
                                return;
                            }
                            if (event.pointerType === 'mouse' || event.pointerType === 'pen') {
                                setDraggingPointer(event.pointerId);
                                setSpanStart(idx);
                                setSpanEnd(idx);
                                event.currentTarget.setPointerCapture?.(event.pointerId);
                            }
                        }}
                        onPointerMove={event => {
                            const idx = indexFromClientX(event.clientX, event.currentTarget);
                            setHoverIndex(idx);
                            if (!overlayActive && draggingPointer === event.pointerId) setSpanEnd(idx);
                        }}
                        onPointerUp={event => {
                            if (draggingPointer !== event.pointerId) return;
                            const idx = indexFromClientX(event.clientX, event.currentTarget);
                            setDraggingPointer(null);
                            event.currentTarget.releasePointerCapture?.(event.pointerId);
                            if (spanStart === idx) { setSpanStart(null); setSpanEnd(null); }
                            else setSpanEnd(idx);
                        }}
                        onPointerCancel={event => {
                            if (draggingPointer !== event.pointerId) return;
                            setDraggingPointer(null);
                            setSpanStart(null);
                            setSpanEnd(null);
                        }}
                        onPointerLeave={() => {
                            setHoverIndex(null);
                            setActiveReviewId(null);
                        }}
                    >
                        <V9PriceChartLayers
                            plot={plot} gradId={gradId} range={range} latestProvisional={latestProvisional}
                            spanLeft={spanLeft} spanRight={spanRight}
                            activeCoord={hoverIndex !== null || focusIndex !== null ? activeCoord : null} validSpan={validSpan}
                            activeReviewId={activeReviewId} setActiveReviewId={setActiveReviewId}
                        />
                        {targetY !== null && <line x1={plotLeft} x2={plotRight} y1={targetY} y2={targetY}
                            stroke="var(--benchmark-line, var(--brand))" strokeWidth="1.15" strokeDasharray="5 4" aria-hidden="true" />}
                    </svg>
                    {hoverIndex !== null && !validSpan && active && activeCoord && (
                        <div
                            className={styles.v9PriceTooltip}
                            data-flip={activeCoord.x > plotLeft + (plotRight - plotLeft) * 0.6 ? 'true' : 'false'}
                            style={{ left: `${(activeCoord.x / w) * 100}%` }}
                            aria-hidden="true"
                        >
                            <span className={styles.v9PriceTooltipDate}>{active.time.slice(0, 10)}</span>
                            {rebased && activeCoord.pct !== null ? (
                                <strong className={styles.v9PriceTooltipVal}>
                                    {symbol} {activeCoord.pct >= 0 ? '+' : ''}{activeCoord.pct.toFixed(1)}%
                                </strong>
                            ) : (
                                <strong className={styles.v9PriceTooltipVal}>
                                    {fmtPrice(active.close, currency)}
                                    {periodPct !== null && (
                                        <span data-direction={periodPct >= 0 ? 'up' : 'down'}>
                                            {periodPct >= 0 ? '+' : ''}{periodPct.toFixed(1)}%
                                        </span>
                                    )}
                                </strong>
                            )}
                            <span className={researchStyles.tooltipVolume}>{volumeLabel}{provisional && ' · Provisional'}</span>
                        </div>
                    )}
                </div>
            ) : loadingHistory ? <ResearchChartSkeleton /> : <div className={researchStyles.chartEmpty} data-testid="v9-price-history-empty">
                <strong>{coords.length ? 'Only one closing price available' : 'No price history available'}</strong>
                {!coords.length && <span>Daily closes have not been supplied for this listing and range.</span>}
            </div>}
            {v10 && <div className={researchStyles.chartFooter}>
                <div>
                    {target !== null && <a className={researchStyles.chartTarget} href="#v10-entry-guardrail">
                        {targetY !== null && <span aria-hidden="true" />}Entry {fmtPrice(target, currency)}
                    </a>}
                {sliced.length > 0 && <button type="button" aria-expanded={showDaily} aria-controls={showDaily ? chartDailyId : undefined}
                        onClick={() => setShowDaily(value => !value)}>Daily prices <span aria-hidden="true">›</span></button>}
                </div>
                {showDaily && sliced.length > 0 && <div id={chartDailyId} className={researchStyles.dailyPrices}
                    role="region" aria-label="Daily prices" tabIndex={0}>
                    <table>
                        <thead><tr><th scope="col">Date</th><th scope="col">Close</th><th scope="col">Volume</th></tr></thead>
                        <tbody>{sliced.slice().reverse().map(point => <tr key={point.time}>
                            <th scope="row">{point.time.slice(0, 10)}{provisionalDay === point.time && ' (Provisional)'}</th>
                            <td>{fmtPrice(point.close, currency)}</td><td>{reportedVolume(point)?.toLocaleString() ?? 'Unavailable'}</td>
                        </tr>)}</tbody>
                    </table>
                </div>}
                {measureButton}
            </div>}
            {(!v10 || showTools || showDaily || provisionalDay || volume.count < coords.length) && (!loadingHistory || coords.length > 1) && <p className={researchStyles.volumeCoverage} data-testid="v9-volume-coverage">
                <span><strong>Vol</strong> · {activeVolume === null ? (active ? 'Unavailable for selected session' : 'Unavailable') : activeVolume.toLocaleString()}</span>
                <span>{volume.count === 0 ? 'No reported volume in this range' : volume.count < coords.length
                    ? `Reported for ${volume.count} of ${coords.length} sessions`
                    : volume.max === 0 ? 'All reported volumes are zero' : 'Reported trading volume'}
                    {volume.max > 0 && ' · By close direction'}</span>
                {provisionalDay && <span>Latest session provisional · Excluded from closing decline</span>}
            </p>}
            {(!v10 || showTools) && (!loadingHistory || coords.length > 1) && <div className={styles.drawdownSummary} data-testid="v9-chart-drawdown">
                <strong>Largest closing decline{drawdown?.kind === 'decline' && <span className={researchStyles.declineValue}>
                    {drawdown.percentage < 0.005 ? '<0.01%' : `−${drawdown.percentage.toFixed(2)}%`}
                </span>}</strong>
                {drawdown?.kind === 'decline' ? <>
                    <span>{symbol}</span>
                    {milestones.map(mark => <span key={mark.label}>
                        <span aria-hidden="true">{mark.glyph} </span>{mark.label} {mark.point.time} · {fmtPrice(mark.point.close, currency)}
                    </span>)}
                    {drawdown.recovery === null && <span>Unrecovered within this window</span>}
                </> : <span>{drawdown ? 'No closing decline in this window.' : sliced.length - (provisionalDay ? 1 : 0) < 2
                    ? 'At least two closing prices are needed.' : 'Chronological closing prices are unavailable.'}</span>}
            </div>}
            {overlayActive && !anchor?.reason && (
                <p className={styles.pinLegend} data-testid="v9-peer-overlay-note">
                    {anchor?.baseline ? 'Compared series use 0% on the baseline date' : 'Rebased to 0% at range start'} · Price return only · Currencies are not combined.
                    {rebasedPeerPaths.some(p => !p.available) && ` ${anchor?.baseline ? 'Insufficient overlap with baseline' : 'Unavailable in range'}: ${rebasedPeerPaths.filter(p => !p.available).map(p => p.symbol).join(', ')}.`}
                    {anchor?.baseline && selectedPeers.some(peer => peerCharts[peer] === 'error') && ' Some peer prices could not be loaded.'}
                </p>
            )}
            {hasPins && (
                <p className={styles.pinLegend}>
                    <span className={styles.pinDiamond} aria-hidden="true" />
                    {reviewPins.length} saved {reviewPins.length === 1 ? 'review' : 'reviews'} in this range · hover or tap a marker for context
                </p>
            )}
        </div>
    );
}
