import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import chartStyles from './v10-price-chart.module.css';
import { downloadChartImage } from './v10-chart-image';
import { changeChartView, defaultChartView, readChartView } from './v10-chart-view';
import type { matchScanDates } from './match-scan-dates';

const shortDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fullDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function ChartIcon({ name }: { readonly name: 'measure' | 'download' | 'expand' | 'options' | 'fullscreen' }) {
    const paths = {
        measure: 'm3 16 13-13 5 5L8 21zM7 13l3 3m0-6 2 2m1-5 2 2',
        download: 'M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4',
        expand: 'M4 10V4h6M4 4l6 6m4 4 6 6m-6 0h6v-6',
        fullscreen: 'M8 4H4v4m12-4h4v4m0 8v4h-4M4 16v4h4',
        options: 'M3 6h18M3 12h18M3 18h18m-12-14v4m6 2v4m-8 2v4',
    };
    return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={paths[name]} />
    </svg>;
}

// The 5Y request can prepend older candles while the user is measuring the shorter series.
function useDatedPoint(points: readonly ResearchChartPoint[]) {
    const [selection, setSelection] = useState<{ time: string; occurrence: number } | null>(null);
    const select = (next: number | null) => {
        if (next === null || !points[next]) return setSelection(null);
        const time = points[next].time;
        let occurrence = 0;
        for (let i = 0; i < next; i++) if (points[i].time === time) occurrence++;
        setSelection({ time, occurrence });
    };
    if (selection) {
        let occurrence = 0;
        for (const [index, point] of points.entries()) {
            if (point.time === selection.time && occurrence++ === selection.occurrence) return [index, select] as const;
        }
    }
    return [null, select] as const;
}

export function V9ResearchPriceChart({
    symbol,
    scanMatch,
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
    readonly scanMatch?: ReturnType<typeof matchScanDates>;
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
    const [view, setView] = useState(() => v10 ? readChartView() : defaultChartView);
    const { volume: showVolume, compare: showCompare } = view;
    const [imageState, setImageState] = useState<'idle' | 'busy' | 'failed'>('idle');
    const [placeholderHeight, setPlaceholderHeight] = useState<number | null>(null);
    const fullscreen = placeholderHeight !== null;
    const dialogRef = useRef<HTMLDialogElement>(null);
    const openRef = useRef<HTMLButtonElement>(null);
    const restoreFocus = useRef(false);
    const restoredView = useRef(false);
    const dailyRef = useRef<HTMLDivElement>(null);
    const [measureMode, setMeasureMode] = useState(false);
    const [draggingPointer, setDraggingPointer] = useState<number | null>(null);
    const [activeReviewId, setActiveReviewId] = useState<string | null>(null);
    const chartRef = useRef<HTMLDivElement>(null);
    const [plotWidth, setPlotWidth] = useState(640);
    const [choice, setChoice] = useState<ReviewAnchorChoice | null>(null);
    const [showTools, setShowTools] = useState(false);
    const [showDaily, setShowDaily] = useState(false);
    const [expanded, setExpanded] = useState(false);
    const chartOptionsId = useId();
    const chartCompareId = useId();
    const chartDailyId = useId();
    const measurementId = useId();

    useLayoutEffect(() => {
        if (!v10 || restoredView.current) return;
        restoredView.current = true;
        if (view.range !== range) onRangeChange(view.range);
    }, [v10, range, view.range, onRangeChange]);

    useLayoutEffect(() => {
        const dialog = dialogRef.current;
        if (fullscreen && dialog) {
            dialog.showModal();
            restoreFocus.current = true;
            return () => dialog.close();
        }
        if (restoreFocus.current) {
            openRef.current?.focus({ preventScroll: true });
            restoreFocus.current = false;
        }
    }, [fullscreen]);

    useEffect(() => {
        const chart = chartRef.current;
        if (!chart || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(([entry]) => {
            if (entry.contentRect.width > 0) setPlotWidth(Math.max(200, Math.round(entry.contentRect.width)));
        });
        observer.observe(chart);
        return () => observer.disconnect();
    }, [fullscreen]);

    const [matching, setMatching] = useState(false);
    const scan = v10 && !selectedPeers.length && !choice ? scanMatch : undefined;
    const matchedPoints = matching && range === '3M' ? scan?.points : undefined;
    const plot = useV9PriceChartPlot(matchedPoints ?? points, range, reviewHistory, selectedPeers, peerCharts, choice, plotWidth, provisionalDay, expanded || fullscreen, showVolume);
    const {
        sliced, drawdown, milestones, rebased, reviewPins, hasPins, overlayActive, anchor,
        w, h, plotLeft, plotRight, coords, rebasedPeerPaths, volume,
    } = plot;

    const plottedPoints = useMemo(() => coords.map(coord => coord.point), [coords]);
    const [hoverIndex, setHoverIndex] = useDatedPoint(plottedPoints);
    const [focusIndex, setFocusIndex] = useDatedPoint(plottedPoints);
    const [spanStart, setSpanStart] = useDatedPoint(sliced);
    const [spanEnd, setSpanEnd] = useDatedPoint(sliced);
    const selectingDates = v10 && measureMode && !overlayActive;
    useLayoutEffect(() => {
        // Focus after the slider's instructions have mounted.
        if (selectingDates) chartRef.current?.querySelector<SVGElement>('svg[role="slider"]')?.focus({ preventScroll: true });
    }, [selectingDates]);

    const latestReturn = rebased?.subject.at(-1);
    const reviewReturn = latestReturn && anchor?.reviewClose && anchor.reviewClose !== anchor.baseline
        ? (latestReturn.close - anchor.reviewClose.close) / anchor.reviewClose.close * 100
        : null;
    const showRebased = !!anchor?.baseline || (overlayActive && !anchor?.reason);
    const togglePeerOverlay = (peer: string) => {
        setMatching(false);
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

    const selectMeasurementPoint = (index: number) => {
        if (v10) setFocusIndex(index);
        if (spanStart === null || (!v10 && spanEnd !== null)) {
            setSpanStart(index);
            setSpanEnd(null);
        } else if (!v10 || index !== spanStart) {
            setSpanEnd(index);
            setMeasureMode(false);
        }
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
    const inspecting = hoverIndex !== null || focusIndex !== null;
    useLayoutEffect(() => {
        const table = dailyRef.current;
        if (!table || !showDaily || !inspecting) return;
        const selected = table.querySelector('tr[aria-current="true"]');
        if (!selected) return;
        const box = table.getBoundingClientRect();
        const row = selected.getBoundingClientRect();
        if (row.top < box.top) table.scrollTop += row.top - box.top;
        else if (row.bottom > box.bottom) table.scrollTop += row.bottom - box.bottom;
    }, [activeIdx, showDaily, inspecting, sliced, fullscreen]);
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
        const matched = rebased?.peers.find(series => series.symbol === peer)?.points.find(point => point.index === activeIdx);
        return matched ? `${peer} ${matched.pct >= 0 ? '+' : ''}${matched.pct.toFixed(1)}%` : `${peer} unavailable for this date`;
    }) : [];
    const selectedMarker = milestones.find(mark => mark.point === active)?.label;
    const selectedPriceValue = active ? [
        active.time.slice(0, 10),
        showRebased ? rebasedReadout ?? `${symbol} rebased return unavailable` : fmtPrice(active.close, currency),
        ...peerReadouts,
        provisional ? `Provisional price and volume, ${volumeLabel}` : volumeLabel,
        ...(selectedMarker ? [selectedMarker] : []),
    ].join(', ') : undefined;
    const clearSelection = () => {
        setHoverIndex(null);
        setFocusIndex(null);
        clearMeasurement();
        setActiveReviewId(null);
    };
    const selectRange = (item: ChartRange, reset = false) => {
        clearSelection();
        setMatching(false);
        if (v10) setView(changeChartView(view, reset ? defaultChartView : { range: item }));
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
                    if (v10) {
                        setHoverIndex(null);
                        setFocusIndex(coords.length - 1);
                    }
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

    const exportImage = async () => {
        const svg = chartRef.current?.querySelector<SVGSVGElement>('svg[role="slider"]');
        const last = coords.at(-1)?.point;
        if (!svg || !first || !last || imageState === 'busy') return;
        setImageState('busy');
        try {
            const heading = `${symbol} · ${rebased ? 'Price return (%)' : currency ?? 'Close'}`;
            const dates = `${first.time} – ${last.time}${latestProvisional ? ' · Latest provisional' : ''}`;
            await downloadChartImage(svg, symbol, heading, dates);
            setImageState('idle');
        } catch {
            setImageState('failed');
        }
    };

    const chart = (
        <div id="research-price-chart" ref={chartRef} className={`${styles.chartBox} ${v10 ? researchStyles.v10Chart : ''}`} data-expanded={expanded || undefined}
            onBlur={v10 ? event => {
                if (!event.currentTarget.contains(event.relatedTarget)) setFocusIndex(null);
            } : undefined}>
            {v10 && <div className={researchStyles.chartTitle}>
                <h2>Share price</h2>
                {periodPct !== null && !showRebased && <strong className={researchStyles.priceChange} data-direction={periodPct >= 0 ? 'up' : 'down'}>
                    {periodPct >= 0 ? '+' : ''}{periodPct.toFixed(2)}%
                </strong>}
                {rangeDates && <span>{rangeDates}{currency && ` · ${currency}`}{provisional && ' · Provisional'}</span>}
            </div>}
            {scan && <div className={chartStyles.scan} data-testid="scan-dates">
                {range !== '3M' ? <span>Select 3M to check the scan dates.</span>
                    : scan.points ? <>
                        <button type="button" className={researchStyles.chartCompareButton} onClick={() => {
                            clearSelection();
                            setMatching(!matching);
                        }}>{matching ? 'Use usual 3M' : 'Match scan dates'}</button>
                        <span role="status">
                            <strong>Scan {scan.percent >= 0 ? '+' : ''}{scan.percent.toFixed(1)}%</strong>
                            {matching && <>
                                {' · '}{scan.start} close {fmtPrice(scan.startClose, 'USD')}
                                {' → '}{scan.end} {scan.endpoint} {fmtPrice(scan.endPrice, 'USD')}
                                {scan.endpoint === 'quote' && fmtPrice(scan.endClose, 'USD') !== fmtPrice(scan.endPrice, 'USD')
                                    && <> · Chart price {fmtPrice(scan.endClose, 'USD')}</>}
                                {provisionalDay === scan.end && ' · Latest session provisional'}
                            </>}
                        </span>
                    </> : <span role="status">Showing usual 3M. {scan.reason}</span>}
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
                                aria-controls={chartCompareId} onClick={() => setView(changeChartView(view, { compare: !showCompare }))}>＋ Compare</button>
                            : <Link className={researchStyles.chartCompareButton} href={compareHref ?? '#'}>＋ Compare</Link>}
                        <div className={researchStyles.chartUtilities}>
                            <button type="button" className={researchStyles.rangeOptions} aria-label="Chart tools, including decline and recovery, chart ranges and downloads" aria-expanded={showTools}
                                aria-controls={chartOptionsId} onClick={() => setShowTools(value => !value)}><ChartIcon name="options" />Chart tools</button>
                            <button type="button" className={researchStyles.csvShortcut} aria-label="Download daily prices as CSV" title="Download daily prices as CSV"
                                disabled={!coords.length} onClick={downloadPrices}><ChartIcon name="download" /></button>
                            {!fullscreen && <>
                                <button type="button" aria-label={expanded ? 'Restore chart' : 'Expand chart'} title={expanded ? 'Restore chart' : 'Expand chart'}
                                    aria-pressed={expanded} onClick={() => setExpanded(value => !value)}><ChartIcon name="expand" /></button>
                                <button type="button" ref={openRef} aria-label="Full screen" title="Full screen" aria-haspopup="dialog"
                                    onClick={() => setPlaceholderHeight(chartRef.current?.offsetHeight ?? 0)}><ChartIcon name="fullscreen" /></button>
                            </>}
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
                    {selectedMarker && !activePin && <span>{selectedMarker}</span>}
                    {provisional && !activePin && <span>Provisional</span>}
                </div>}
            </div>

            {v10 && <div id={chartOptionsId} hidden={!showTools} className={researchStyles.chartOptions}>
                <div role="group" aria-label="Extended chart range">
                    {(['1Y', '5Y'] as const).map(item => <button type="button" key={item} aria-pressed={range === item}
                        onClick={() => selectRange(item)}>{item}</button>)}
                    <button type="button" disabled={!coords.length} onClick={downloadPrices}>Download CSV</button>
                    <button type="button" disabled={coords.length < 2 || loadingHistory || imageState === 'busy'} onClick={exportImage}>
                        {imageState === 'busy' ? 'Preparing PNG…' : 'Download PNG'}
                    </button>
                    <button type="button" aria-pressed={showVolume}
                        onClick={() => setView(changeChartView(view, { volume: !showVolume }))}>Volume bars</button>
                </div>
                {imageState === 'failed' && <p role="alert">Couldn’t create the chart image. Try again or download the CSV.</p>}
                <div className={chartStyles.preference}>
                    <label><input type="checkbox" checked={view.remember}
                        onChange={event => setView(changeChartView(view, { remember: event.target.checked }))} />
                        Remember chart view in this browser</label>
                    <button type="button" onClick={() => selectRange(defaultChartView.range, true)}>Reset view</button>
                </div>
                <p className={chartStyles.hint}>Range, volume bars and the Compare panel apply across stocks. Peer selections stay separate.</p>
            </div>}
            {v10 && view.temporary && <p role="alert">This change applies in this tab. Your browser couldn’t update the saved view.</p>}
            {!!reviewHistory?.length && (!v10 || showTools || anchor) && (
                <div className={styles.peerOverlayBar}>
                    <label>Chart baseline{' '}
                        <select value={choice ?? ''} onChange={event => {
                            const value = event.target.value;
                            setMatching(false);
                            setChoice(value === 'earliest' || value === 'latest' ? value : null);
                            clearSelection();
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
                <div id={measurementId} className={styles.measureReadout} role="status" data-testid="v9-chart-measurement">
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
                    ) : v10 ? (
                        <span>
                            {spanStart !== null && sliced[spanStart]
                                ? `Start: ${sliced[spanStart].time.slice(0, 10)}. Choose a different date.`
                                : 'Choose a start date.'}
                            {' '}Click or tap the chart, or use the arrow keys and press Enter or Space. Esc cancels.
                        </span>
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
                        aria-describedby={selectingDates ? measurementId : undefined}
                        onKeyDown={event => {
                            if (event.key === 'Escape') {
                                if (measureMode || validSpan || spanStart !== null) { event.preventDefault(); clearMeasurement(); }
                                return;
                            }
                            if (selectingDates && (event.key === 'Enter' || event.key === ' ')) {
                                event.preventDefault();
                                if (!event.repeat) selectMeasurementPoint(activeIdx);
                                return;
                            }
                            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
                            event.preventDefault();
                            const current = v10 ? activeIdx : focusIndex ?? activeIdx;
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
                                if (selectingDates && next !== (spanStart ?? current)) setMeasureMode(false);
                            }
                        }}
                        onPointerDown={event => {
                            if (event.button !== 0 && event.pointerType === 'mouse') return;
                            const idx = indexFromClientX(event.clientX, event.currentTarget);
                            if (v10 && event.pointerType === 'touch') setFocusIndex(idx);
                            if (overlayActive) return;
                            if (measureMode) {
                                selectMeasurementPoint(idx);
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
                            if (idx !== hoverIndex) setHoverIndex(idx);
                            if (v10 && event.pointerType === 'touch' && idx !== focusIndex) setFocusIndex(idx);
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
                            activeCoord={inspecting ? activeCoord : null} validSpan={validSpan}
                            syncIndex={v10 && inspecting ? activeIdx : undefined}
                            activeReviewId={activeReviewId} setActiveReviewId={setActiveReviewId}
                        />
                        {targetY !== null && <line data-chart-private="" x1={plotLeft} x2={plotRight} y1={targetY} y2={targetY}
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
                            {selectedMarker && <span>{selectedMarker}</span>}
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
                    {target !== null && <a className={researchStyles.chartTarget} href="#v10-entry-guardrail" onClick={() => setPlaceholderHeight(null)}>
                        {targetY !== null && <span aria-hidden="true" />}Entry {fmtPrice(target, currency)}
                    </a>}
                {sliced.length > 0 && <button type="button" aria-expanded={showDaily} aria-controls={showDaily ? chartDailyId : undefined}
                        onClick={() => setShowDaily(value => !value)}>Daily prices <span aria-hidden="true">›</span></button>}
                </div>
                {showDaily && sliced.length > 0 && <div id={chartDailyId} ref={dailyRef} className={`${researchStyles.dailyPrices} ${chartStyles.daily}`}
                    role="region" aria-label="Daily prices" tabIndex={0}>
                    <table>
                        <thead><tr><th scope="col">Date</th><th scope="col">Close</th><th scope="col">Volume</th></tr></thead>
                        <tbody onPointerLeave={() => setHoverIndex(null)}>{sliced.slice().reverse().map((point, index) => <tr key={`${point.time}-${index}`}
                            aria-current={point === active || undefined}
                            onPointerMove={event => {
                                if (event.pointerType === 'touch') return;
                                const next = plottedPoints.indexOf(point);
                                if (next !== hoverIndex) setHoverIndex(next === -1 ? null : next);
                            }}
                            onPointerUp={() => {
                                const next = plottedPoints.indexOf(point);
                                if (next !== -1) setFocusIndex(next);
                            }}>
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
                    {showVolume && volume.max > 0 && ' · By close direction'}</span>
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
                    <span>{drawdown.recovery === null ? 'Unrecovered within this window'
                        : 'Recovery marks the first close back at or above the price before the drop.'}</span>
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

    if (!fullscreen) return chart;
    return <div style={{ height: placeholderHeight }} data-expanded={expanded || undefined}>
        <dialog className={chartStyles.fullscreen} ref={dialogRef} aria-label={`${symbol} share price`}
            onCancel={event => { event.preventDefault(); setPlaceholderHeight(null); }}>
            <div className={chartStyles.header}>
                <strong>{symbol}</strong>
                <button type="button" onClick={() => setPlaceholderHeight(null)}>Exit full screen</button>
            </div>
            {chart}
        </dialog>
    </div>;
}
