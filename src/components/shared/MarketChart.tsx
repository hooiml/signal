'use client';

import { useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Point } from './market-display';
import { fullDate } from './MarketConnectedData';
import { getIndicatorDisplayName } from '@/lib/indicator-registry';
import { policyMeetings } from '@/lib/policy-meetings';
import { MARKET_SCORE_TIER_THRESHOLDS } from '@/lib/market-score-thresholds';
import styles from './market.module.css';
import pulseStyles from '@/components/v9/v9-market-pulse.module.css';

type XY = { readonly x: number; readonly y: number };

function scoreColour(value: number) {
    if (value < MARKET_SCORE_TIER_THRESHOLDS.neutralLower) return 'var(--zone-low)';
    if (value >= MARKET_SCORE_TIER_THRESHOLDS.neutralUpper) return 'var(--zone-high)';
    return 'var(--zone-neutral)';
}

function round2(value: number): number {
    return Math.round(value * 100) / 100;
}

/** Fritsch-Carlson monotone cubic Bézier segments so curves stay smooth without overshooting extrema. */
function monotoneSegments(pts: readonly XY[]): string[] {
    const n = pts.length;
    if (n < 2) return [];
    if (n === 2) return [`L${round2(pts[1].x)},${round2(pts[1].y)}`];

    const dx: number[] = [];
    const slopes: number[] = [];
    for (let i = 0; i < n - 1; i += 1) {
        const span = pts[i + 1].x - pts[i].x;
        dx.push(span);
        slopes.push(Math.abs(span) > 1e-6 ? (pts[i + 1].y - pts[i].y) / span : 0);
    }

    const tangents = new Array<number>(n).fill(0);
    tangents[0] = slopes[0];
    tangents[n - 1] = slopes[n - 2];
    for (let i = 1; i < n - 1; i += 1) {
        if (slopes[i - 1] * slopes[i] <= 0) {
            tangents[i] = 0;
        } else {
            const w1 = 2 * dx[i] + dx[i - 1];
            const w2 = dx[i] + 2 * dx[i - 1];
            const denom = w1 / slopes[i - 1] + w2 / slopes[i];
            tangents[i] = Math.abs(denom) > 1e-12 ? (w1 + w2) / denom : 0;
        }
    }

    for (let i = 0; i < n - 1; i += 1) {
        if (Math.abs(slopes[i]) < 1e-9) {
            tangents[i] = 0;
            tangents[i + 1] = 0;
        } else {
            const a = tangents[i] / slopes[i];
            const b = tangents[i + 1] / slopes[i];
            const sq = a * a + b * b;
            if (sq > 9) {
                const scale = 3 / Math.sqrt(sq);
                tangents[i] = scale * a * slopes[i];
                tangents[i + 1] = scale * b * slopes[i];
            }
        }
    }

    const segments: string[] = [];
    for (let i = 0; i < n - 1; i += 1) {
        const h = dx[i] / 3;
        const c1x = round2(pts[i].x + h);
        const c1y = round2(pts[i].y + h * tangents[i]);
        const c2x = round2(pts[i + 1].x - h);
        const c2y = round2(pts[i + 1].y - h * tangents[i + 1]);
        segments.push(`C${c1x},${c1y} ${c2x},${c2y} ${round2(pts[i + 1].x)},${round2(pts[i + 1].y)}`);
    }
    return segments;
}

function smoothPath(pts: readonly XY[]): string {
    if (pts.length === 0) return '';
    const head = `M${round2(pts[0].x)},${round2(pts[0].y)}`;
    if (pts.length === 1) return head;
    return `${head} ${monotoneSegments(pts).join(' ')}`;
}


/** Time-based trailing average, used only for the optional V9 presentation layer. */
function trailingDateAverage(points: readonly Point[], windowDays: number): number[] {
    let sum = 0;
    let start = 0;
    return points.map((point, index) => {
        sum += point.value;
        const cutoff = Date.parse(point.date) - windowDays * 86_400_000;
        while (start < index && Date.parse(points[start].date) < cutoff) {
            sum -= points[start].value;
            start += 1;
        }
        return sum / (index - start + 1);
    });
}

function geometry(points: Point[], width: number, height: number, min: number, max: number, pad = 0, firstDate = points[0].date, lastDate = points.at(-1)!.date) {
    const first = Date.parse(firstDate);
    const duration = Date.parse(lastDate) - first || 1;
    const rounded = (value: number) => Math.round(value * 100) / 100;
    return points.map(point => ({ x: rounded(pad + (Date.parse(point.date) - first) / duration * (width - pad * 2)), y: rounded(pad + (1 - (point.value - min) / (max - min || 1)) * (height - pad * 2)) }));
}
/** Score axis zoomed to the data, always keeping the neutral band visible and snapping to 10s inside 0–100. */
export function scoreAxis(values: readonly number[]): { minimum: number; maximum: number } {
    const low = Math.min(...values, MARKET_SCORE_TIER_THRESHOLDS.neutralLower);
    const high = Math.max(...values, MARKET_SCORE_TIER_THRESHOLDS.neutralUpper);
    let minimum = Math.max(0, Math.floor((low - 5) / 10) * 10);
    let maximum = Math.min(100, Math.ceil((high + 5) / 10) * 10);
    if (maximum - minimum < 40) { const grow = 40 - (maximum - minimum); minimum = Math.max(0, minimum - Math.ceil(grow / 2)); maximum = Math.min(100, minimum + 40); }
    return { minimum, maximum };
}
export function Sparkline({ points, weekly = false }: { points: Point[]; weekly?: boolean }) {
    if (points.length < 2) return <span className={styles.noHistory}>History unavailable</span>;
    const values = points.map(p => p.value);
    const locations = geometry(points, 160, 44, Math.min(...values), Math.max(...values), 3);
    return <svg className={styles.sparkline} viewBox="0 0 160 44" aria-hidden="true"><path d={locations.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />{weekly && locations.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="2" fill="currentColor" />)}</svg>;
}
export type ScoreHistoryView = 'recorded' | 'recalculated';
export type BenchmarkOverlaySeries = {
    readonly label: string;
    readonly shortLabel?: string;
    readonly points: readonly { readonly date: string; readonly close: number }[];
    readonly unitPrefix?: string;
};

function historyPointLabel(point: Point, view: ScoreHistoryView) {
    const source = point.origin === 'reconstructed' ? 'Backfilled' : point.origin === 'observed' ? 'Observed' : 'Origin unavailable';
    return view === 'recalculated'
        ? `Recalculated with v2.2.0 · ${source.toLowerCase()} inputs`
        : `${source} · ${point.modelVersion ? `Model v${point.modelVersion}` : 'Model version unknown'}`;
}

const TREND_PREFERENCE_KEY = 'signal-v9-score-trend-v1';
const defaultShowTrend = () => true;
const skipTrendSubscription = () => () => {};
let sessionShowTrend: boolean | null = null;

function readShowTrend() {
    if (sessionShowTrend !== null) return sessionShowTrend;
    try { return window.localStorage.getItem(TREND_PREFERENCE_KEY) !== 'daily'; }
    catch { return defaultShowTrend(); }
}

function subscribeToTrend(listener: () => void) {
    function storageChanged(event: StorageEvent) {
        if (event.key === TREND_PREFERENCE_KEY || event.key === null) listener();
    }
    window.addEventListener('storage', storageChanged);
    window.addEventListener(TREND_PREFERENCE_KEY, listener);
    return () => {
        window.removeEventListener('storage', storageChanged);
        window.removeEventListener(TREND_PREFERENCE_KEY, listener);
    };
}

function saveShowTrend(value: boolean) {
    try {
        window.localStorage.setItem(TREND_PREFERENCE_KEY, value ? 'smooth' : 'daily');
        sessionShowTrend = null;
    } catch {
        sessionShowTrend = value;
    }
    window.dispatchEvent(new Event(TREND_PREFERENCE_KEY));
}

export function ScoreTrendToggle({ days, className }: { days: number; className: string }) {
    const visible = useSyncExternalStore(subscribeToTrend, readShowTrend, defaultShowTrend);
    return <label className={className} title="Show the trailing average alongside daily scores">
        <input type="checkbox" checked={visible} onChange={event => saveShowTrend(event.target.checked)}
            aria-label={`Show ${days}-day average`} />
        <span>{days}d avg</span>
    </label>;
}

export function MarketChart({ points, selectedDate, onSelect, onRewind, turningDates, raw = false, name = 'Market condition score', sourced = false, replayAvailable = true, compactLegend = false, historyView, dateLabels, benchmarkOverlay, enableTrend = false, trendWindowDays = 14, pulse = false, contrarian = false, policyMarket, controls, v10 = false }: {
    points: Point[]; selectedDate?: string; onSelect?: (point: Point) => void; raw?: boolean; name?: string;
    onRewind?: (point: Point) => void; turningDates?: readonly string[];
    sourced?: boolean; replayAvailable?: boolean; compactLegend?: boolean; historyView?: ScoreHistoryView;
    dateLabels?: readonly [string, string, string]; benchmarkOverlay?: BenchmarkOverlaySeries; enableTrend?: boolean; trendWindowDays?: number;
    pulse?: boolean;
    contrarian?: boolean;
    policyMarket?: 'US' | 'MY';
    controls?: ReactNode;
    v10?: boolean;
}) {
    const id = useId().replace(/:/g, '');
    const [cursor, setCursor] = useState(() => {
        const initial = points.findIndex(p => p.date === selectedDate);
        return initial >= 0 ? initial : points.length - 1;
    });
    const [hoverIndex, setHoverIndex] = useState<number | null>(null);
    const scrub = useRef<{ pointer: number; start: number; dragging: boolean } | null>(null);
    // Only embedded V9 enables this view; V8 retains the original chart.
    const trendAvailable = enableTrend && sourced && !raw;
    const showTrend = useSyncExternalStore(
        trendAvailable ? subscribeToTrend : skipTrendSubscription,
        trendAvailable ? readShowTrend : defaultShowTrend,
        defaultShowTrend,
    );
    const trendActive = trendAvailable && showTrend;
    if (!points.length) return <div className={styles.chartEmpty}>
        {controls}
        {historyView === 'recalculated' ? 'No recalculated scores are available in this range.' : 'No historical observations are supplied.'}
    </div>;
    const axis = raw ? { minimum: Math.floor(Math.min(...points.map(p => p.value)) * 0.75), maximum: Math.ceil(Math.max(...points.map(p => p.value)) * 1.15) } : scoreAxis(points.map(p => p.value));
    const { minimum, maximum } = axis;
    const yFor = (value: number) => (1 - (value - minimum) / (maximum - minimum || 1)) * 226;
    const [firstDate, middleDate, lastDate] = dateLabels ?? [points[0].date, points[Math.floor(points.length / 2)].date, points.at(-1)!.date];
    const locations = geometry(points, 800, 226, minimum, maximum, 0, firstDate, lastDate);
    const selectedIndex = points.findIndex(point => point.date === selectedDate);
    const committed = selectedIndex >= 0 ? selectedIndex : Math.max(0, Math.min(cursor, points.length - 1));
    const at = hoverIndex !== null ? Math.max(0, Math.min(hoverIndex, points.length - 1)) : committed;
    const position = locations[at];
    const path = smoothPath(locations);
    const active = points[at];
    const origin = historyView ? historyPointLabel(active, historyView)
        : compactLegend ? active.origin === 'observed' ? 'Observed' : active.origin === 'reconstructed' ? 'Reconstructed' : 'Origin unavailable'
            : `Origin: ${active.origin ?? 'unavailable'}`;
    const pulseOrigin = active.origin === 'reconstructed' ? 'Reconstructed' : active.origin === 'observed' ? 'Observed' : 'Origin unavailable';
    const recalculatedPoint = historyView === 'recalculated';
    const pulseModel = recalculatedPoint ? 'Recalculated with v2.2.0' : active.modelVersion ? `Model v${active.modelVersion}` : 'Model version unknown';
    const readoutOrigin = pulse ? `${recalculatedPoint ? 'Recalculated · ' : ''}${pulseOrigin}` : origin;
    const missingInputs = historyView === 'recalculated' ? active.recalculatedV220?.missing_inputs ?? [] : [];
    const missing = missingInputs.length > 0 ? `Partial · Neutral fallback for ${missingInputs.map(getIndicatorDisplayName).join(', ')}` : null;
    // V9's v2.2.0 recalculated scores share one scoring scale even when their input
    // provenance alternates. Other views retain the original source/model breaks.
    const comparableRecalculated = enableTrend && historyView === 'recalculated';
    const canConnect = (previous: Point | undefined, point: Point | undefined) => !!previous && !!point
        && !point.breakBefore
        && (comparableRecalculated
            ? !!previous.recalculatedV220 && !!point.recalculatedV220
                // Do not interpolate long unobserved gaps in sparse backfill.
                && Date.parse(point.date) > Date.parse(previous.date)
                && Date.parse(point.date) - Date.parse(previous.date) <= 21 * 86_400_000
            : previous.origin === point.origin
                && (historyView !== 'recorded' || (!!previous.modelVersion && previous.modelVersion === point.modelVersion)));
    const provenancePaths = points.map((point, i) => ({
        point,
        location: locations[i],
        connected: canConnect(points[i - 1], point),
        continues: canConnect(point, points[i + 1]),
    }));
    const provenanceRuns: {
        readonly origin: Point['origin'];
        readonly items: { readonly index: number; readonly point: Point; readonly location: XY }[];
    }[] = [];
    for (let i = 0; i < points.length; i += 1) {
        const point = points[i];
        const location = locations[i];
        const currentRun = provenanceRuns.at(-1);
        if (currentRun && canConnect(points[i - 1], point)) {
            currentRun.items.push({ index: i, point, location });
        } else {
            provenanceRuns.push({ origin: point.origin, items: [{ index: i, point, location }] });
        }
    }
    // Reset at actual gaps or incompatible models; comparable recalculated input
    // origins share the same curve without erasing their per-point labels.
    const trendByIndex = new Map<number, number>();
    const trendRuns = trendActive ? provenanceRuns.map(run => {
        const means = trailingDateAverage(run.items.map(item => item.point), trendWindowDays);
        const locations = run.items.map((item, index) => {
            trendByIndex.set(item.index, means[index]);
            return { x: item.location.x, y: round2(yFor(means[index])) };
        });
        return { origin: run.origin, items: run.items, locations };
    }) : [];
    const selectedTrend = trendByIndex.get(at);
    const trendReading = selectedTrend?.toFixed(1);
    const trendLabel = `${trendWindowDays}-day trailing average`;
    const segmentByIndex = new Map<number, string>();
    for (const run of provenanceRuns) {
        if (run.items.length < 2) continue;
        const segments = monotoneSegments(run.items.map(item => item.location));
        for (let k = 1; k < run.items.length; k += 1) {
            const prevLoc = run.items[k - 1].location;
            segmentByIndex.set(run.items[k].index, `M${round2(prevLoc.x)},${round2(prevLoc.y)} ${segments[k - 1]}`);
        }
    }
    const latestValue = points.at(-1)!.value;
    const tiered = pulse && sourced && !raw;
    const accentStroke = tiered ? scoreColour(active.value) : raw
        ? 'var(--chart-line)'
        : latestValue >= MARKET_SCORE_TIER_THRESHOLDS.neutralUpper
            ? 'var(--up-mark)'
            : latestValue < MARKET_SCORE_TIER_THRESHOLDS.neutralLower
                ? 'var(--down-mark)'
                : 'var(--caution-mark)';
    const dotPos = (x: number, y: number) => ({
        left: `${((x + 8) / 816) * 100}%`,
        top: `${((y + 8) / 242) * 100}%`,
    });
    const primaryDotY = selectedTrend === undefined || pulse ? position.y : yFor(selectedTrend);
    const comparableRange = historyView !== 'recorded' || (!!points[0]?.modelVersion && points.every(point => point.modelVersion === points[0].modelVersion));
    const extrema = pulse && comparableRange && points.length > 2 ? points.reduce(({ high, low }, point, index) => ({
        high: point.value > points[high].value ? index : high,
        low: point.value < points[low].value ? index : low,
    }), { high: 0, low: 0 }) : null;

    function nearestIndex(clientX: number, svg: SVGSVGElement) {
        const box = svg.getBoundingClientRect();
        const x = (clientX - box.left) / (box.width || 1) * 816 - 8;
        return locations.reduce((best, p, i) => Math.abs(p.x - x) < Math.abs(locations[best].x - x) ? i : best, 0);
    }

    const firstMs = Date.parse(firstDate);
    const lastMs = Date.parse(lastDate);
    const meetings = pulse && policyMarket ? policyMeetings[policyMarket] : null;
    const meetingDates = meetings && lastMs > firstMs && lastMs - firstMs <= 366 * 86_400_000
        ? meetings.dates.filter(day => day >= firstDate && day <= lastDate) : [];
    const overlayData = (() => {
        if (!benchmarkOverlay || !Number.isFinite(firstMs) || !Number.isFinite(lastMs) || lastMs <= firstMs) return null;
        const valid = benchmarkOverlay.points
            .map(point => ({ date: point.date, ms: Date.parse(point.date), close: point.close }))
            .filter(point => Number.isFinite(point.ms) && Number.isFinite(point.close) && point.close > 0)
            .sort((a, b) => a.ms - b.ms);
        const inside = valid.filter(point => point.ms >= firstMs && point.ms <= lastMs);
        let windowPoints = inside;
        if (inside.length < 2) {
            const prior = valid.filter(point => point.ms < firstMs).at(-1);
            if (prior) windowPoints = [prior, ...inside];
        }
        if (windowPoints.length < 2) return null;
        const baseClose = windowPoints[0].close;
        const duration = lastMs - firstMs || 1;
        const rawSeries = windowPoints.map(point => ({
            ...point,
            pct: ((point.close - baseClose) / baseClose) * 100,
        }));
        const rawMin = Math.min(...rawSeries.map(point => point.pct));
        const rawMax = Math.max(...rawSeries.map(point => point.pct));
        const rawSpan = rawMax - rawMin;
        const padPct = Math.max(0.5, rawSpan * 0.12);
        const minPct = rawMin - padPct;
        const maxPct = rawMax + padPct;
        const pctSpan = maxPct - minPct || 1;
        const pctY = (pct: number) => round2((1 - (pct - minPct) / pctSpan) * 226);
        const mapped = rawSeries.map(point => {
            const clampedMs = Math.max(firstMs, Math.min(lastMs, point.ms));
            return {
                ...point,
                x: round2(((clampedMs - firstMs) / duration) * 800),
                y: pctY(point.pct),
            };
        });
        const pathD = smoothPath(mapped);
        const activeMs = Date.parse(active.date);
        let matched = Number.isFinite(activeMs) && activeMs >= mapped[0].ms ? mapped[0] : null;
        if (matched && Number.isFinite(activeMs)) {
            for (const point of mapped) {
                if (point.ms <= activeMs) matched = point;
                else break;
            }
        }
        const decimals = pctSpan < 4 ? 1 : 0;
        const formatTick = (value: number) => {
            const cleaned = Math.abs(value) < 0.05 ? 0 : value;
            return `${cleaned > 0 ? '+' : ''}${cleaned.toFixed(decimals)}%`;
        };
        return {
            label: benchmarkOverlay.label,
            shortLabel: benchmarkOverlay.shortLabel ?? benchmarkOverlay.label.split(' ')[0],
            unitPrefix: benchmarkOverlay.unitPrefix ?? '',
            pathD,
            matched,
            zeroY: minPct <= 0 && maxPct >= 0 ? pctY(0) : null,
            ticks: [formatTick(maxPct), formatTick((minPct + maxPct) / 2), formatTick(minPct)] as const,
        };
    })();

    const benchmarkPath = overlayData && <path d={overlayData.pathD} data-testid="benchmark-overlay-path" fill="none" stroke="var(--benchmark-line, var(--subtle))" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />;
    const separateSeries = pulse && sourced && !raw && !!overlayData;
    const compact = sourced && !raw && compactLegend;
    const date = <time dateTime={active.date}>{fullDate(active.date)}</time>;
    const daily = <span className={styles.chartReading}>{pulse && <i aria-hidden="true" className={pulseStyles.dailyLine} style={{ backgroundColor: accentStroke }} />}{v10 ? 'Score' : trendAvailable && (compact ? 'Daily' : 'Daily score')} <b>{active.value.toFixed(raw ? 2 : 0)}{raw || v10 ? '' : ' /100'}</b></span>;
    const trend = trendReading !== undefined && <span className={styles.chartReading}>
        {pulse && <i aria-hidden="true" className={pulseStyles.averageLine} />}
        {compact ? <abbr title={trendLabel}>{trendWindowDays}d avg</abbr> : trendLabel} <b>{trendReading}{!v10 && ' /100'}</b>
    </span>;
    const overlayReading = overlayData && (pulse || overlayData.matched) && <span className={styles.chartReading}>
        {pulse && <i aria-hidden="true" data-testid="benchmark-overlay-legend" className={styles.benchmarkLegendLine} />}
        {overlayData.shortLabel} {overlayData.matched ? v10 ? `${overlayData.matched.pct >= 0 ? '+' : ''}${overlayData.matched.pct.toFixed(2)}%`
            : `${overlayData.unitPrefix}${overlayData.matched.close.toFixed(overlayData.matched.close >= 1000 ? 0 : 2)} (${overlayData.matched.pct >= 0 ? '+' : ''}${overlayData.matched.pct.toFixed(1)}%)` : '—'}
    </span>;
    return <div className={`${styles.chart} ${pulse ? pulseStyles.chart : ''}`} data-compact={compact || undefined} data-contrarian={pulse ? contrarian : undefined} data-benchmark={pulse && overlayData ? 'true' : undefined}>
        {compact && !pulse && <div className={styles.chartPresentation}>
            {trendAvailable && <div className={styles.chartPresentationToggle} role="group" aria-label="Score chart presentation">
                <button type="button" aria-pressed={trendActive} onClick={() => saveShowTrend(true)}>Smooth trend</button>
                <button type="button" aria-pressed={!trendActive} onClick={() => saveShowTrend(false)}>Daily scores</button>
            </div>}
            <ul className={styles.compactChartLegend} aria-label="Chart legend">
                <li><span aria-hidden="true">━</span> {trendActive && !pulse ? 'Trend' : historyView === 'recalculated' ? 'Observed inputs' : 'Observed'}</li>
                <li><span aria-hidden="true">┄</span> {trendActive && !pulse ? 'Daily · dashed backfill' : historyView === 'recalculated' ? 'Backfilled inputs' : historyView && !pulse ? 'Backfilled' : 'Reconstructed'}</li>
                <li><span aria-hidden="true" className={styles.neutralLegendSwatch} /> Neutral {MARKET_SCORE_TIER_THRESHOLDS.neutralLower}–{MARKET_SCORE_TIER_THRESHOLDS.neutralUpper - 1}</li>
                {overlayData && <li><span aria-hidden="true" data-testid="benchmark-overlay-legend" className={styles.benchmarkLegendLine} /> {overlayData.shortLabel} (right, %)</li>}
            </ul>
        </div>}
        <div className={`${styles.chartTopline}${pulse ? ` ${pulseStyles.chartReadout}` : ''}`}>
            {!compact && <span>{sourced ? raw ? 'Raw readings from archived snapshots' : `0–100 composite · axis ${minimum}–${maximum}` : raw ? 'Raw observations · illustrative' : '0–100 composite · illustrative history'}</span>}
            <output aria-live="polite">
                {compact ? <span className={styles.chartActiveReading}>{date}{daily}{trend}</span> : <>{date}{daily}{trend}</>}
                {sourced && !raw && (!pulse || active.origin !== 'observed') && <span className={pulse ? pulseStyles.origin : undefined}>{pulse ? pulseOrigin : origin}</span>}
                {overlayReading}
                {missing && <span>{missing}</span>}
            </output>
            {controls}
        </div>
        {sourced && !raw && !compact && <p className={styles.chartLegend}>{comparableRecalculated ? 'Comparable recalculated scores connect across input origins; missing-history gaps remain. ' : '━━ Observed · ┄┄ Reconstructed · breaks separate origins · ' }Shaded band = neutral score tier {MARKET_SCORE_TIER_THRESHOLDS.neutralLower}–{MARKET_SCORE_TIER_THRESHOLDS.neutralUpper - 1}</p>}
        {pulse && <div className={pulseStyles.axisCaptions}>
            <span data-testid="score-axis-caption">Score</span>
            {overlayData && <span data-testid="benchmark-axis-caption">{overlayData.shortLabel} change (%)</span>}
        </div>}
        <div className={`${styles.chartPlot} ${pulse ? pulseStyles.chartPlot : ''}`}>
            <div className={`${styles.axis}${pulse ? ` ${pulseStyles.scoreAxis}` : ''}`} data-testid={pulse ? 'score-history-axis' : undefined}>{(pulse ? [maximum, maximum - (maximum - minimum) / 4, (maximum + minimum) / 2, minimum + (maximum - minimum) / 4, minimum] : [maximum, (maximum + minimum) / 2, minimum]).map(value => <span key={value}>{value.toFixed(0)}</span>)}</div>
            <div className={`${styles.chartSvgWrap}${pulse ? ` ${pulseStyles.plotSurface}` : ''}`} data-testid={v10 && pulse ? 'score-history-plot' : undefined}>
                <svg viewBox="-8 -8 816 242" preserveAspectRatio="none" role={onSelect ? 'slider' : 'img'} tabIndex={onSelect ? 0 : undefined} aria-label={name} aria-valuemin={onSelect ? 0 : undefined} aria-valuemax={onSelect ? points.length - 1 : undefined} aria-valuenow={onSelect ? at : undefined} aria-valuetext={onSelect ? `${fullDate(active.date)}, score ${active.value}.${historyView || compact ? ` ${readoutOrigin}.${missing ? ` ${missing}.` : ''}` : ''}${trendReading !== undefined ? ` ${trendLabel} ${trendReading} out of 100.` : ''} Arrow keys preview, Enter selects a preview.` : undefined}
                    onKeyDown={event => {
                        if (!onSelect) return;
                        if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
                            event.preventDefault();
                            setHoverIndex(null);
                            const next = event.key === 'Home' ? 0 : event.key === 'End' ? points.length - 1 : Math.max(0, Math.min(points.length - 1, committed + (event.key === 'ArrowRight' ? 1 : -1)));
                            setCursor(next); if (sourced) onSelect(points[next]);
                        } else if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            if (onRewind) {
                                setHoverIndex(null);
                                onRewind(points[committed]);
                            } else onSelect(points[at]);
                        }
                    }}
                    onPointerDown={event => {
                        if (!v10 || !event.isPrimary || !onSelect) return;
                        scrub.current = event.pointerType === 'mouse' ? null
                            : { pointer: event.pointerId, start: event.clientX, dragging: false };
                    }}
                    onPointerMove={event => {
                        if (!onSelect) return;
                        if (event.pointerType === 'mouse') {
                            setHoverIndex(nearestIndex(event.clientX, event.currentTarget));
                            return;
                        }
                        const gesture = scrub.current;
                        if (!gesture || gesture.pointer !== event.pointerId) return;
                        if (!gesture.dragging && Math.abs(event.clientX - gesture.start) < 8) return;
                        gesture.dragging = true;
                        setHoverIndex(nearestIndex(event.clientX, event.currentTarget));
                    }}
                    onPointerUp={event => {
                        if (!onSelect || !scrub.current?.dragging || scrub.current.pointer !== event.pointerId) return;
                        const next = nearestIndex(event.clientX, event.currentTarget);
                        setHoverIndex(null);
                        setCursor(next);
                        onSelect(points[next]);
                    }}
                    onPointerCancel={() => { scrub.current = null; setHoverIndex(null); }}
                    onPointerLeave={() => setHoverIndex(null)}
                    onClick={event => {
                        if (!onSelect) return;
                        // A touch drag previews the date. Only a deliberate tap enters replay.
                        if (scrub.current?.dragging && event.detail > 0) {
                            scrub.current = null;
                            return;
                        }
                        const nearest = nearestIndex(event.clientX, event.currentTarget);
                        setHoverIndex(null);
                        setCursor(nearest); (onRewind ?? onSelect)(points[nearest]);
                    }}>
                    <defs>
                        {tiered && <>
                            {/* Paint the curve in score coordinates. Paired stops switch at the
                                actual Bézier crossing, even if one segment spans both thresholds. */}
                            <linearGradient id={`${id}-tiers`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="226" y2="0">
                                <stop offset={1 - yFor(MARKET_SCORE_TIER_THRESHOLDS.neutralLower) / 226} stopColor="var(--zone-low)" />
                                <stop offset={1 - yFor(MARKET_SCORE_TIER_THRESHOLDS.neutralLower) / 226} stopColor="var(--zone-neutral)" />
                                <stop offset={1 - yFor(MARKET_SCORE_TIER_THRESHOLDS.neutralUpper) / 226} stopColor="var(--zone-neutral)" />
                                <stop offset={1 - yFor(MARKET_SCORE_TIER_THRESHOLDS.neutralUpper) / 226} stopColor="var(--zone-high)" />
                            </linearGradient>
                            <linearGradient id={`${id}-wash`} gradientUnits="userSpaceOnUse" x1="0" x2="800" y1="0" y2="0">
                                {points.map((point, i) => {
                                    const colour = scoreColour(point.value);
                                    if (i && i < points.length - 1 && scoreColour(points[i - 1].value) === colour
                                        && scoreColour(points[i + 1].value) === colour) return null;
                                    return <stop key={point.date} offset={locations[i].x / 800} stopColor={colour} />;
                                })}
                            </linearGradient>
                            <mask id={`${id}-area`} maskUnits="userSpaceOnUse" x="0" y="0" width="800" height="226">
                                <rect width="800" height="226" fill={`url(#${id})`} />
                            </mask>
                        </>}
                        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                            <stop stopColor={tiered ? 'white' : accentStroke} stopOpacity=".24" />
                            <stop offset="1" stopColor={tiered ? 'white' : accentStroke} stopOpacity=".01" />
                        </linearGradient>
                        {pulse && <linearGradient id={`${id}-bands`} x1="0" y1="0" x2="0" y2="1">
                            <stop stopColor="var(--zone-high)" stopOpacity=".05" /><stop offset=".52" stopColor="var(--muted)" stopOpacity="0" /><stop offset="1" stopColor="var(--zone-low)" stopOpacity=".045" />
                        </linearGradient>}
                    </defs>
                    {!raw && (pulse ? <rect x="0" y="0" width="800" height="226" fill={`url(#${id}-bands)`} />
                        : <rect x="0" y={yFor(MARKET_SCORE_TIER_THRESHOLDS.neutralUpper)} width="800" height={yFor(MARKET_SCORE_TIER_THRESHOLDS.neutralLower) - yFor(MARKET_SCORE_TIER_THRESHOLDS.neutralUpper)} fill="var(--line-strong)" fillOpacity=".26" />)}
                    {[0, 56.5, 113, 169.5, 226].map(y => <line key={y} x1="0" x2="800" y1={y} y2={y} stroke={pulse ? 'var(--muted)' : 'currentColor'} strokeOpacity={pulse ? '.23' : '.10'} strokeDasharray="3 5" />)}
                    {!raw && [MARKET_SCORE_TIER_THRESHOLDS.neutralLower, MARKET_SCORE_TIER_THRESHOLDS.neutralUpper].map(threshold => <line key={threshold} x1="0" x2="800" y1={yFor(threshold)} y2={yFor(threshold)} stroke="var(--subtle)" strokeOpacity={pulse ? '.35' : '.72'} strokeDasharray="4 4" />)}
                    {pulse && overlayData?.zeroY != null && <line data-testid="benchmark-overlay-zero" aria-hidden="true" className={pulseStyles.benchmarkZero}
                        x1="0" x2="800" y1={overlayData.zeroY} y2={overlayData.zeroY} vectorEffect="non-scaling-stroke">
                        <title>{overlayData.shortLabel} 0% reference</title>
                    </line>}
                    {!separateSeries && benchmarkPath}
                    {meetingDates.map(day => {
                        const x = (Date.parse(day) - firstMs) / (lastMs - firstMs) * 800;
                        return <line key={day} className={pulseStyles.meetingTick} data-meeting={day} aria-hidden="true"
                            x1={x} x2={x} y1="-6" y2="8" vectorEffect="non-scaling-stroke" />;
                    })}
                    {sourced && !raw ? <>
                        {provenanceRuns.map((run, runIndex) => {
                            if ((!pulse && (comparableRecalculated || run.origin !== 'observed')) || run.items.length < 2) return null;
                            const runLine = smoothPath(trendActive && !pulse ? trendRuns[runIndex].locations : run.items.map(item => item.location));
                            const firstX = run.items[0].location.x;
                            const lastX = run.items[run.items.length - 1].location.x;
                            return (
                                <path
                                    key={`fill-${run.items[0].point.date}`}
                                    d={`${runLine} L${lastX},226 L${firstX},226 Z`}
                                    fill={tiered ? `url(#${id}-wash)` : `url(#${id})`}
                                    mask={tiered ? `url(#${id}-area)` : undefined}
                                />
                            );
                        })}
                        {separateSeries && <>
                            {benchmarkPath}
                            <g aria-hidden="true" className={pulseStyles.dailyOutline} fill="none" strokeLinecap="round" strokeLinejoin="round">
                                {provenancePaths.map(({ point, connected }, index) => {
                                    const path = connected && segmentByIndex.get(index);
                                    const dashed = point.origin === 'reconstructed';
                                    return path ? <path key={point.date} d={path} strokeWidth={dashed ? 4 : 4.4}
                                        strokeDasharray={dashed ? '5 4' : undefined} vectorEffect="non-scaling-stroke" /> : null;
                                })}
                            </g>
                        </>}
                        {provenancePaths.map(({ point, location, connected, continues }, index) => {
                            const isReconstructed = point.origin === 'reconstructed';
                            const pointColour = tiered ? scoreColour(point.value) : accentStroke;
                            const segStroke = tiered
                                ? connected && scoreColour(points[index - 1].value) !== pointColour ? `url(#${id}-tiers)` : pointColour
                                : trendActive || isReconstructed ? 'var(--muted)' : accentStroke;
                            const segD = connected ? segmentByIndex.get(index) : undefined;
                            return (
                                <g key={point.date} data-origin={point.origin ?? 'unavailable'}>
                                    {turningDates?.includes(point.date) && <circle
                                        data-turning-date={point.date} cx={location.x} cy={location.y} r={4}
                                        fill="var(--surface)" stroke={pointColour} strokeWidth={2}
                                        vectorEffect="non-scaling-stroke"
                                    />}
                                    {segD && (
                                        <path
                                            d={segD}
                                            fill="none"
                                            stroke={segStroke}
                                            strokeWidth={trendActive && !pulse ? '1.3' : isReconstructed ? '2' : '2.4'}
                                            strokeOpacity={trendActive && !pulse ? 0.42 : 1}
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeDasharray={isReconstructed ? '5 4' : undefined}
                                            vectorEffect="non-scaling-stroke"
                                        />
                                    )}
                                    {!connected && !continues && (
                                        <circle cx={location.x} cy={location.y} r={trendActive ? 2.4 : 3} fill={segStroke} opacity={trendActive ? 0.5 : 1} />
                                    )}
                                </g>
                            );
                        })}
                        {trendActive && trendRuns.map((run, index) => run.items.length < 2 ? null : (
                            <path
                                key={`trend-${index}`}
                                data-testid="v9-score-trend-path"
                                d={smoothPath(run.locations)}
                                fill="none"
                                stroke={pulse ? 'var(--muted)' : comparableRecalculated ? accentStroke : run.origin === 'reconstructed' ? 'var(--muted)' : accentStroke}
                                strokeWidth={pulse ? '1.6' : comparableRecalculated ? '3' : run.origin === 'reconstructed' ? '2.4' : '3'}
                                strokeDasharray={pulse || (!comparableRecalculated && run.origin === 'reconstructed') ? '6 4' : undefined}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                vectorEffect="non-scaling-stroke"
                            />
                        ))}
                    </> : <><path d={`${path} L800,226 L0,226 Z`} fill={`url(#${id})`} /><path d={path} fill="none" stroke={accentStroke} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></>}
                    <line x1={position.x} x2={position.x} y1="0" y2="226" stroke={accentStroke} strokeDasharray="4 4" opacity=".45" />
                </svg>
                {overlayData?.matched && (
                    <span
                        data-testid="benchmark-overlay-marker"
                        className={`${styles.chartDot} ${styles.chartDotBenchmark}`}
                        style={dotPos(overlayData.matched.x, overlayData.matched.y)}
                        aria-hidden="true"
                    />
                )}
                {!pulse && trendActive && selectedTrend !== undefined && (
                    <span
                        className={`${styles.chartDot} ${styles.chartDotSecondary}`}
                        style={{ ...dotPos(position.x, position.y), borderColor: 'var(--muted)' }}
                        aria-hidden="true"
                    />
                )}
                <span
                    className={`${styles.chartDot} ${styles.chartDotPrimary}`}
                    style={{
                        ...dotPos(position.x, primaryDotY),
                        borderColor: accentStroke,
                        boxShadow: `0 0 0 5px color-mix(in srgb, ${accentStroke} 22%, transparent)`,
                    }}
                    aria-hidden="true"
                />
                {pulse && <span className={pulseStyles.chartScoreLabel} style={{ ...dotPos(position.x, position.y), backgroundColor: accentStroke }} data-flip={position.x > 655} aria-hidden="true">{active.value.toFixed(0)}</span>}
                {extrema && extrema.high !== extrema.low && hoverIndex === null && Object.entries(extrema).map(([type, index]) => index !== at && (
                    <span key={type} className={pulseStyles.chartExtremum} style={dotPos(locations[index].x, locations[index].y)}
                        data-low={type === 'low'} data-edge={locations[index].x < 70 ? 'start' : locations[index].x > 730 ? 'end' : undefined} aria-hidden="true">
                        {type === 'low' ? 'Low' : 'High'} {points[index].value.toFixed(0)}
                    </span>
                ))}
                {hoverIndex !== null && (
                    <div
                        className={`${styles.chartTooltip} ${v10 ? pulseStyles.previewTip : ''}`}
                        data-flip={position.x > 460 ? 'true' : 'false'}
                        data-low={v10 && position.y < 113 || undefined}
                        style={{ left: `${((position.x + 8) / 816) * 100}%` }}
                        aria-hidden="true"
                    >
                        <div className={styles.chartTooltipDate}>{fullDate(active.date)}</div>
                        <div className={styles.chartTooltipRow}>
                            <span className={styles.chartTooltipSwatch} style={{ background: trendActive && !pulse ? 'var(--muted)' : accentStroke }} />
                            <span>{raw ? 'Reading' : 'Daily score'}</span>
                            <b>{active.value.toFixed(raw ? 2 : 0)}{raw ? '' : ' /100'}</b>
                        </div>
                        {trendReading !== undefined && (
                            <div className={styles.chartTooltipRow}>
                                <span className={styles.chartTooltipSwatch} style={{ background: pulse ? 'var(--muted)' : accentStroke }} />
                                <span>{pulse ? `${trendWindowDays}d avg` : trendLabel}</span>
                                <b>{trendReading} /100</b>
                            </div>
                        )}
                        {pulse && <span className={pulseStyles.origin}>{pulseOrigin}</span>}
                        {overlayData?.matched && (
                            <div className={styles.chartTooltipRow}>
                                <span className={styles.chartTooltipSwatch} style={{ background: 'var(--benchmark-line, var(--subtle))' }} />
                                <span>{overlayData.shortLabel}</span>
                                <b>{overlayData.unitPrefix}{overlayData.matched.close.toFixed(overlayData.matched.close >= 1000 ? 0 : 2)} ({overlayData.matched.pct >= 0 ? '+' : ''}{overlayData.matched.pct.toFixed(v10 ? 2 : 1)}%)</b>
                            </div>
                        )}
                    </div>
                )}
            </div>
            {overlayData && <div className={`${styles.axisRight}${pulse ? ` ${pulseStyles.benchmarkAxis}` : ''}`} data-testid="benchmark-overlay-axis" aria-hidden="true">{overlayData.ticks.map((tick, index) => <span key={index}>{tick}</span>)}</div>}
        </div>
        <div className={`${styles.chartDates}${overlayData ? ` ${styles.chartDatesWithRight}` : ''}${pulse ? ` ${pulseStyles.plotDates}` : ''}`} data-testid={pulse ? 'score-history-dates' : undefined}>
            <span>{fullDate(firstDate)}</span>
            {(!v10 || (middleDate !== firstDate && middleDate !== lastDate)) &&
                <span className={pulse ? pulseStyles.plotMidDate : undefined}>{fullDate(middleDate)}</span>}
            {(!v10 || lastDate !== firstDate) && <span>{fullDate(lastDate)}</span>}
        </div>
        {pulse && <div className={pulseStyles.chartMeta}>
            <div className={pulseStyles.zoneKey} aria-label="Score ranges">
                <span>{contrarian ? 'Low risk' : 'Defensive'} &lt; {MARKET_SCORE_TIER_THRESHOLDS.neutralLower}</span>
                <span>{contrarian ? 'Elevated' : 'Neutral'} {MARKET_SCORE_TIER_THRESHOLDS.neutralLower}–{MARKET_SCORE_TIER_THRESHOLDS.neutralUpper - 1}</span>
                <span>{contrarian ? 'Cautionary' : 'Constructive'} ≥ {MARKET_SCORE_TIER_THRESHOLDS.neutralUpper}</span>
            </div>
            {meetings && meetingDates.length > 0 && <details className={pulseStyles.chartSource} data-policy-meetings="">
                <summary>{meetings.label} dates ({meetingDates.length})</summary>
                <p>Top ticks mark 2026 policy meeting end dates in this range, including gaps in scores.
                    {' '}<a href={meetings.url} target="_blank" rel="noreferrer">{meetings.source} calendar ↗</a></p>
                <p>{meetingDates.map(fullDate).join(' · ')}</p>
            </details>}
            <details className={pulseStyles.chartSource}>
                <summary>{v10 ? 'Sources' : 'Source details'}</summary>
                <p>{date} · {pulseOrigin} · {pulseModel}</p>
                {overlayData?.zeroY != null && <p>The dashed {overlayData.shortLabel} guide marks 0% from the first benchmark close used for this range.</p>}
            </details>
        </div>}
        {onSelect && !pulse && <span className={styles.chartHint}>{compact
            ? onRewind ? 'Hover or use ← → to preview. Click or press Enter to rewind.' : 'Hover, click or use ← → to inspect.'
            : historyView === 'recalculated' ? 'Hover, click or use arrow keys to inspect a recalculated score.' : sourced ? replayAvailable ? 'Hover, click or use arrow keys to preview. Use Open historical snapshot to enter replay.' : 'Hover, click or use arrow keys to inspect a stored score.' : 'Select a date to investigate · keyboard: ← → then Enter'}</span>}
    </div>;
}
