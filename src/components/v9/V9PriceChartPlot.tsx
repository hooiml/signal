import { useMemo, type Dispatch, type SetStateAction } from 'react';
import { buildRebasedPeerOverlay } from '@/lib/research/peer-overlay';
import { resolveReviewChartAnchor, type ReviewAnchorChoice } from '@/lib/research/review-chart-anchor';
import { largestClosingDecline } from '@/lib/research/reading-display';
import type { ResearchChartPoint } from '@/lib/types/research-snapshot';
import type { ResearchReviewSnapshot } from '@/lib/types/research';
import type { PeerCharts } from './useV9PeerCharts';
import { smoothSplinePath } from './V9Primitives';
import styles from './v9-workspace.module.css';
import researchStyles from './v9-research.module.css';

export type ChartRange = '1W' | '1M' | '3M' | '1Y' | '5Y';
const axisPrice = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const axisDate = new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const axisMonth = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const axisVolume = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
export const reportedVolume = (point: ResearchChartPoint): number | null =>
    typeof point.volume === 'number' && Number.isFinite(point.volume) && point.volume >= 0 ? point.volume : null;

const isBenchmark = (symbol: string) => ['VOO', 'KLCI', '^KLSE'].includes(symbol);

export function peerChartStyle(symbol: string, selectedPeers: readonly string[]) {
    if (isBenchmark(symbol)) return { color: 'var(--caution-mark)', dash: '4 3' };
    return selectedPeers.find(peer => !isBenchmark(peer)) === symbol
        ? { color: 'var(--selected-ink)', dash: undefined }
        : { color: 'var(--benchmark-line)', dash: '1 3' };
}

function returnTicks(min: number, max: number) {
    const interval = (max - min) / 4;
    const magnitude = Math.pow(10, Math.floor(Math.log10(interval)));
    const step = ([1, 2, 2.5, 5, 10].find(unit => unit * magnitude >= interval) ?? 10) * magnitude;
    const format = new Intl.NumberFormat('en', {
        notation: step >= 100 ? 'compact' : 'standard',
        maximumFractionDigits: Math.min(20, Math.max(0, 1 - Math.floor(Math.log10(step)))),
    });
    const first = Math.ceil(min / step);
    const last = Math.floor(max / step);
    return Array.from({ length: last - first + 1 }, (_, index) => {
        const multiple = first + index;
        const value = multiple === 0 ? 0 : multiple * step;
        return { value, label: `${format.format(value)}%` };
    });
}

export function useV9PriceChartPlot(
    points: readonly ResearchChartPoint[],
    range: ChartRange,
    reviewHistory: readonly ResearchReviewSnapshot[] | undefined,
    selectedPeers: readonly string[],
    peerCharts: PeerCharts,
    choice: ReviewAnchorChoice | null,
    width: number,
    provisionalDay?: string,
    expanded = false,
    showVolume = true,
) {
    const windowPoints = useMemo(() => {
        if (!points.length) return [];
        const counts: Record<ChartRange, number> = { '1W': 5, '1M': 22, '3M': 66, '1Y': 252, '5Y': 1260 };
        return points.slice(-counts[range]);
    }, [points, range]);

    const overlayActive = selectedPeers.length > 0;
    const loadedPeerInputs = useMemo(() => selectedPeers.flatMap(peer => {
        const entry = peerCharts[peer];
        return Array.isArray(entry) ? [{ symbol: peer, points: entry }] : [];
    }), [peerCharts, selectedPeers]);
    const anchor = useMemo(() => resolveReviewChartAnchor(choice, reviewHistory, windowPoints, loadedPeerInputs),
        [choice, reviewHistory, windowPoints, loadedPeerInputs]);
    const baselineDay = anchor?.baseline?.time.slice(0, 10);
    const sliced = useMemo(() => baselineDay ? windowPoints.filter(point => Number.isFinite(point.close) && point.close > 0)
        : windowPoints, [baselineDay, windowPoints]);
    const drawdown = useMemo(() => largestClosingDecline(
        provisionalDay && sliced.at(-1)?.time === provisionalDay ? sliced.slice(0, -1) : sliced
    ), [sliced, provisionalDay]);
    const milestones = drawdown?.kind === 'decline' ? [
        { kind: 'Peak', label: 'Before drop', index: drawdown.peak, glyph: '▲', path: 'M 0 -5 L 5 4 H -5 Z' },
        { kind: 'Trough', label: 'Low after drop', index: drawdown.trough, glyph: '▼', path: 'M 0 5 L 5 -4 H -5 Z' },
        { kind: 'Recovery', label: 'Recovered', index: drawdown.recovery, glyph: '■', path: 'M -4 -4 H 4 V 4 H -4 Z' },
    ].flatMap(mark => mark.index === null ? [] : [{ ...mark, point: sliced[mark.index], index: mark.index }]) : [];

    const rebased = useMemo(
        () => (!anchor?.reason && (overlayActive || baselineDay) ? buildRebasedPeerOverlay(sliced, loadedPeerInputs, baselineDay) : null),
        [anchor?.reason, baselineDay, loadedPeerInputs, overlayActive, sliced],
    );

    const bounds = useMemo(() => {
        if (!sliced.length) return { min: 0, max: 1 };
        const closes = sliced.map(p => p.close);
        const min = Math.min(...closes);
        const max = Math.max(...closes);
        return { min, max: max === min ? min + 1 : max };
    }, [sliced]);

    const reviewPins = useMemo(() => {
        if (!sliced.length || !reviewHistory?.length || overlayActive) return [];
        const firstDay = sliced[0].time.slice(0, 10);
        const lastDay = sliced[sliced.length - 1].time.slice(0, 10);
        const byDay = new Map<string, ResearchReviewSnapshot>();
        for (const entry of reviewHistory) {
            const day = entry.reviewedAt.slice(0, 10);
            if (day >= firstDay && day <= lastDay) byDay.set(day, entry);
        }
        const pins: { readonly id: string; readonly index: number; readonly day: string; readonly entry: ResearchReviewSnapshot }[] = [];
        byDay.forEach((entry, day) => {
            let bestIdx = 0;
            let bestGap = Infinity;
            const targetMs = Date.parse(`${day}T00:00:00Z`);
            if (!Number.isFinite(targetMs)) return;
            sliced.forEach((pt, idx) => {
                const gap = Math.abs(Date.parse(pt.time) - targetMs);
                if (Number.isFinite(gap) && gap < bestGap) { bestGap = gap; bestIdx = idx; }
            });
            pins.push({ id: entry.id, index: bestIdx, day, entry });
        });
        return pins.sort((a, b) => a.index - b.index);
    }, [overlayActive, reviewHistory, sliced]);

    const hasPins = reviewPins.length > 0;
    const w = width;
    const priceHeight = (expanded ? Math.max(295, Math.round(w * .38)) : w < 420 ? 176 : 230) + (hasPins ? 14 : 0);
    const padTop = hasPins ? 38 : 24;
    const padBottom = 24;
    const plotLeft = 7;
    const priceAxisWidth = Math.max(axisPrice.format(bounds.min).length, axisPrice.format(bounds.max).length) * 7 + 16;
    const plotRight = w - (rebased ? 56 : Math.max(58, priceAxisWidth));
    const plotBottom = priceHeight - padBottom;

    const coords = useMemo(() => {
        if (!sliced.length) return [];
        const plotH = plotBottom - padTop;
        if (rebased) {
            const pctSpan = rebased.maxPct - rebased.minPct || 1;
            const validPoints = sliced.filter(point => Number.isFinite(point.close) && point.close > 0);
            return rebased.subject.map((pt, index) => {
                const ratio = rebased.subject.length === 1 ? 0.5 : index / (rebased.subject.length - 1);
                const x = plotLeft + ratio * (plotRight - plotLeft);
                const y = padTop + ((rebased.maxPct - pt.pct) / pctSpan) * plotH;
                return { x, y, point: validPoints[index]!, pct: pt.pct };
            });
        }
        return sliced.map((point, index) => {
            const ratio = sliced.length === 1 ? 0.5 : index / (sliced.length - 1);
            const x = plotLeft + ratio * (plotRight - plotLeft);
            const y = padTop + ((bounds.max - point.close) / (bounds.max - bounds.min)) * plotH;
            return { x, y, point, pct: null as number | null };
        });
    }, [bounds.max, bounds.min, padTop, plotBottom, plotRight, rebased, sliced]);

    const volume = useMemo(() => {
        const previousCloses = new Map(sliced.map((point, index) => [point, sliced[index - 1]?.close]));
        const values = coords.flatMap(({ x, point }) => {
            const value = reportedVolume(point);
            return value === null ? [] : [{ x, value, point }];
        });
        const max = Math.max(0, ...values.map(({ value }) => value));
        const barWidth = Math.min(10, (plotRight - plotLeft) / Math.max(1, coords.length - 1) * 0.72);
        // Leave room for the low label when the drop reaches the bottom of the plot.
        const top = plotBottom + (drawdown?.kind === 'decline' ? 24 : 17);
        const bottom = top + 36;
        const paths = { up: [] as string[], down: [] as string[], flat: [] as string[] };
        for (const { x, value, point } of values) {
            if (value === 0) continue;
            const previous = previousCloses.get(point);
            const change = previous !== undefined && previous > 0 ? point.close - previous : 0;
            const direction = change > 0 ? 'up' : change < 0 ? 'down' : 'flat';
            const height = (value / max) * (bottom - top);
            paths[direction].push(`M${(x - barWidth / 2).toFixed(2)} ${bottom}v-${height.toFixed(2)}h${barWidth.toFixed(2)}V${bottom}Z`);
        }
        return { count: values.length, max, top, bottom, paths };
    }, [coords, drawdown?.kind, plotBottom, plotRight, sliced]);
    const visibleVolume = showVolume && volume.count > 0;
    const h = (visibleVolume ? volume.bottom : plotBottom + 9) + padBottom;

    const rebasedPeerPaths = useMemo(() => {
        if (!rebased || !coords.length) return [];
        const plotH = plotBottom - padTop;
        const pctSpan = rebased.maxPct - rebased.minPct || 1;
        const denom = Math.max(1, rebased.subject.length - 1);
        return rebased.peers.map(series => {
            const pts = series.points.map(pt => ({
                x: plotLeft + (pt.index / denom) * (plotRight - plotLeft),
                y: padTop + ((rebased.maxPct - pt.pct) / pctSpan) * plotH,
                pct: pt.pct,
                index: pt.index,
            }));
            const d = smoothSplinePath(pts);
            return {
                symbol: series.symbol,
                available: series.available,
                latestPct: series.latestPct,
                pts,
                d,
                ...peerChartStyle(series.symbol, selectedPeers),
            };
        });
    }, [coords.length, padTop, plotBottom, plotRight, rebased, selectedPeers]);

    const linePath = smoothSplinePath(coords);
    const areaPath = !overlayActive && coords.length > 1
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${plotBottom} L ${coords[0].x.toFixed(1)} ${plotBottom} Z`
        : '';

    return {
        sliced, drawdown, milestones, rebased, reviewPins, hasPins, overlayActive, anchor,
        w, h, padTop, plotLeft, plotRight, plotBottom, bounds, coords, rebasedPeerPaths, linePath, areaPath, volume, visibleVolume,
    };
}

type PriceChartPlot = ReturnType<typeof useV9PriceChartPlot>;
type ChartCoordinate = PriceChartPlot['coords'][number];

export function V9PriceChartLayers({
    plot, gradId, range, latestProvisional, spanLeft, spanRight, activeCoord,
    validSpan, activeReviewId, setActiveReviewId, syncIndex,
}: {
    readonly plot: PriceChartPlot;
    readonly gradId: string;
    readonly range: ChartRange;
    readonly latestProvisional: boolean;
    readonly spanLeft: ChartCoordinate | null;
    readonly spanRight: ChartCoordinate | null;
    readonly activeCoord: ChartCoordinate | null;
    readonly validSpan: boolean;
    readonly syncIndex?: number;
    readonly activeReviewId: string | null;
    readonly setActiveReviewId: Dispatch<SetStateAction<string | null>>;
}) {
    const {
        w, h, padTop, plotLeft, plotRight, plotBottom, bounds, coords, overlayActive, rebased,
        areaPath, rebasedPeerPaths, linePath, hasPins, reviewPins, milestones, volume, visibleVolume,
    } = plot;
    const stroke = 'var(--chart-line)';
    const latest = coords.at(-1);
    const latestLabel = !rebased && latest && !latestProvisional && w >= 260 ? axisPrice.format(latest.point.close) : null;
    const axisBounds = rebased ? { min: rebased.minPct, max: rebased.maxPct } : bounds;
    const axisSpan = axisBounds.max - axisBounds.min;
    const yTicks = rebased ? returnTicks(axisBounds.min, axisBounds.max) : [0, 1 / 3, 2 / 3, 1].map(tick => {
        const value = axisBounds.max - axisSpan * tick;
        return { value, label: axisPrice.format(value) };
    });
    const dateFractions = w >= 470 && coords.length >= 5 ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.5, 1];
    const dateTicks = dateFractions.map(fraction => Math.round((coords.length - 1) * fraction))
        .filter((index, i, indexes) => indexes.indexOf(index) === i)
        .map(index => {
            const coord = coords[index];
            const date = Date.parse(rebased?.subject[index]?.date ?? coord?.point.time ?? '');
            return coord && Number.isFinite(date) ? { x: coord.x, date, index } : null;
        });

    return (
        <>
            <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={stroke} stopOpacity="0.24" />
                    <stop offset="100%" stopColor={stroke} stopOpacity="0" />
                </linearGradient>
            </defs>
            <g aria-hidden="true" pointerEvents="none" fill="var(--muted)" fontSize="11">
                {yTicks.map(({ value, label }) => {
                    const y = padTop + (axisBounds.max - value) / axisSpan * (plotBottom - padTop);
                    const zero = !!rebased && value === 0;
                    return <g key={value}>
                        <line className={zero ? researchStyles.priceZeroLine : researchStyles.priceGridLine}
                            x1={plotLeft} x2={plotRight} y1={y} y2={y} />
                        {(!latestLabel || !latest || Math.abs(y - latest.y) >= 17) &&
                            <text x={w - 2} y={y + 4} textAnchor="end">{label}</text>}
                    </g>;
                })}
                {dateTicks.map(tick => tick && <text key={tick.index} x={tick.x} y={h - 3}
                    textAnchor={tick.index === 0 ? 'start' : tick.index === coords.length - 1 ? 'end' : 'middle'}>
                    {(range === '5Y' ? axisMonth : axisDate).format(tick.date)}
                </text>)}
            </g>
            {spanLeft && spanRight && (
                <>
                    <rect
                        x={spanLeft.x.toFixed(1)}
                        y={padTop - 4}
                        width={Math.max(2, spanRight.x - spanLeft.x).toFixed(1)}
                        height={plotBottom - padTop + 4}
                        fill="var(--brand)"
                        fillOpacity="0.14"
                    />
                    <line x1={spanLeft.x.toFixed(1)} y1={padTop - 4} x2={spanLeft.x.toFixed(1)} y2={plotBottom} stroke="var(--brand)" strokeWidth="1.5" strokeDasharray="3 3" />
                    <line x1={spanRight.x.toFixed(1)} y1={padTop - 4} x2={spanRight.x.toFixed(1)} y2={plotBottom} stroke="var(--brand)" strokeWidth="1.5" strokeDasharray="3 3" />
                </>
            )}
            {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
            {rebasedPeerPaths.map(peer => {
                const end = peer.pts.at(-1);
                const inspected = syncIndex === undefined ? undefined : peer.pts.find(point => point.index === syncIndex);
                return peer.available && end ? (
                    <g key={peer.symbol} data-testid={`v9-peer-overlay-line-${peer.symbol}`} aria-hidden="true" pointerEvents="none">
                        <path
                            d={peer.d}
                            data-chart-peer={peer.symbol}
                            fill="none"
                            stroke={peer.color}
                            strokeWidth="2"
                            strokeDasharray={peer.dash}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                        />
                        <circle cx={end.x} cy={end.y} r="3" fill="var(--surface)" stroke={peer.color} strokeWidth="1.5" />
                        {inspected && <circle data-peer-point={peer.symbol} cx={inspected.x} cy={inspected.y}
                            r="4" fill="var(--surface)" stroke={peer.color} strokeWidth="2" />}
                    </g>
                ) : null;
            })}
            <path key={`${range}-${overlayActive ? 'ov' : 'px'}`} d={linePath} fill="none" stroke={stroke} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" className={styles.chartLineReveal} />
            {latest && (
                <g aria-hidden="true" pointerEvents="none">
                    <circle cx={latest.x} cy={latest.y} r="7" fill={stroke} opacity="0.18" />
                    <circle cx={latest.x} cy={latest.y} r="3.5" fill="var(--surface)" stroke={stroke} strokeWidth="2" />
                    {latestLabel && <>
                        <rect x={plotRight + 6} y={latest.y - 9} width={w - plotRight - 6} height="18" rx="4" fill={stroke} />
                        <text x={(plotRight + 6 + w) / 2} y={latest.y + 4} textAnchor="middle"
                            className={researchStyles.latestPriceLabel}>{latestLabel}</text>
                    </>}
                </g>
            )}
            {spanLeft && spanRight && (
                <>
                    <circle cx={spanLeft.x.toFixed(1)} cy={spanLeft.y.toFixed(1)} r="4.5" fill="var(--surface)" stroke="var(--brand)" strokeWidth="2.5" />
                    <circle cx={spanRight.x.toFixed(1)} cy={spanRight.y.toFixed(1)} r="4.5" fill="var(--surface)" stroke="var(--brand)" strokeWidth="2.5" />
                </>
            )}
            {hasPins && (
                <g aria-label="Saved review markers" data-chart-private="">
                    <line x1="0" y1="14" x2={w} y2="14" stroke="var(--line)" strokeWidth="1" />
                    {reviewPins.map(pin => {
                        const pt = coords[pin.index];
                        if (!pt) return null;
                        const isSelected = activeReviewId === pin.id;
                        const cx = pt.x;
                        const cy = 14;
                        return (
                            <g
                                key={pin.id}
                                style={{ cursor: 'pointer' }}
                                onPointerEnter={() => setActiveReviewId(pin.id)}
                                onPointerLeave={() => setActiveReviewId(null)}
                                onClick={event => { event.stopPropagation(); setActiveReviewId(current => current === pin.id ? null : pin.id); }}
                            >
                                <line x1={cx.toFixed(1)} y1={cy + 6} x2={cx.toFixed(1)} y2={pt.y.toFixed(1)} stroke="var(--brand)" strokeDasharray="2 3" opacity={isSelected ? '0.9' : '0.45'} />
                                <polygon
                                    points={`${cx.toFixed(1)},${cy - 6} ${(cx + 6).toFixed(1)},${cy} ${cx.toFixed(1)},${cy + 6} ${(cx - 6).toFixed(1)},${cy}`}
                                    fill={isSelected ? 'var(--brand)' : 'var(--surface)'}
                                    stroke="var(--brand)"
                                    strokeWidth="2"
                                >
                                    <title>{`Saved review ${pin.day} · ${pin.entry.decisionJournal.decision}`}</title>
                                </polygon>
                            </g>
                        );
                    })}
                </g>
            )}
            {visibleVolume && (
                <g aria-hidden="true" pointerEvents="none" data-testid="v9-volume-histogram">
                    <line x1={plotLeft} x2={plotRight} y1={volume.bottom} y2={volume.bottom} stroke="var(--line-strong)" />
                    <path d={volume.paths.flat.join(' ')} fill="var(--muted)" fillOpacity=".48" />
                    <path d={volume.paths.up.join(' ')} fill="var(--up-mark)" fillOpacity=".56" />
                    <path d={volume.paths.down.join(' ')} fill="var(--down-mark)" fillOpacity=".56" />
                    <text x={plotRight + 7} y={volume.top + 9} fill="var(--muted)" fontSize="11">Vol</text>
                    <text x={plotRight + 7} y={volume.top + 23} fill="var(--muted)" fontSize="11">
                        <title>Maximum reported volume in this range</title>
                        {axisVolume.format(volume.max)}
                    </text>
                </g>
            )}
            {activeCoord && (!validSpan || syncIndex !== undefined) && (
                <>
                    <line x1={activeCoord.x.toFixed(1)} y1={padTop - 4} x2={activeCoord.x.toFixed(1)} y2={visibleVolume ? volume.bottom : plotBottom} stroke="var(--line-strong)" strokeDasharray="3 4" />
                    {syncIndex !== undefined && visibleVolume && reportedVolume(activeCoord.point) !== null &&
                        <circle data-volume-point={syncIndex} cx={activeCoord.x} r="3.5" fill="var(--surface)" stroke={stroke} strokeWidth="2"
                            cy={volume.bottom - (activeCoord.point.volume ?? 0) / (volume.max || 1) * (volume.bottom - volume.top)} />}
                    <circle cx={activeCoord.x.toFixed(1)} cy={activeCoord.y.toFixed(1)} r="8" fill={stroke} opacity="0.2" />
                    <circle cx={activeCoord.x.toFixed(1)} cy={activeCoord.y.toFixed(1)} r="4.5" fill="var(--surface)" stroke={stroke} strokeWidth="2.5" />
                </>
            )}
            <g aria-hidden="true" pointerEvents="none" fill="var(--ink)" stroke="var(--surface)" strokeWidth="1.5">
                {milestones.map(mark => {
                    // The overlay can omit a zero close when rebasing the subject.
                    const index = rebased ? rebased.subject.findIndex(point => point.date === mark.point.time) : mark.index;
                    const coord = coords[index];
                    if (!coord) return null;
                    const labelHalfWidth = mark.label.length * 3.5;
                    const showLabel = !rebased && !activeCoord && !spanLeft && mark.kind !== 'Recovery'
                        && labelHalfWidth * 2 < plotRight - plotLeft;
                    const labelX = Math.max(plotLeft + labelHalfWidth, Math.min(plotRight - labelHalfWidth, coord.x));
                    return <g key={mark.kind}>
                        <path data-drawdown-point={mark.kind} d={mark.path} transform={`translate(${coord.x} ${coord.y})`} />
                        {showLabel && <text x={labelX} y={coord.y + (mark.kind === 'Peak' ? -10 : 17)}
                            textAnchor="middle" className={researchStyles.priceMilestone}>{mark.label}</text>}
                    </g>;
                })}
            </g>
        </>
    );
}
