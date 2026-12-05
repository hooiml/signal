import { useMemo, type Dispatch, type SetStateAction } from 'react';
import { buildRebasedPeerOverlay } from '@/lib/research/peer-overlay';
import { resolveReviewChartAnchor, type ReviewAnchorChoice } from '@/lib/research/review-chart-anchor';
import { largestClosingDecline } from '@/lib/research/reading-display';
import type { ResearchChartPoint } from '@/lib/types/research-snapshot';
import type { ResearchReviewSnapshot } from '@/lib/types/research';
import type { PeerCharts } from './useV9PeerCharts';
import { smoothSplinePath } from './V9Primitives';
import styles from './v9-workspace.module.css';

export type ChartRange = '1M' | '3M' | '1Y' | '5Y';
export const PEER_COLORS = ['var(--caution-mark)', 'var(--subtle)'] as const;

export function useV9PriceChartPlot(
    points: readonly ResearchChartPoint[],
    range: ChartRange,
    reviewHistory: readonly ResearchReviewSnapshot[] | undefined,
    selectedPeers: readonly string[],
    peerCharts: PeerCharts,
    choice: ReviewAnchorChoice | null,
) {
    const windowPoints = useMemo(() => {
        if (!points.length) return [];
        const counts: Record<ChartRange, number> = { '1M': 22, '3M': 66, '1Y': 252, '5Y': 1260 };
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
    const drawdown = useMemo(() => largestClosingDecline(sliced), [sliced]);
    const milestones = drawdown?.kind === 'decline' ? [
        { label: 'Peak', index: drawdown.peak, glyph: '▲', path: 'M 0 -5 L 5 4 H -5 Z' },
        { label: 'Trough', index: drawdown.trough, glyph: '▼', path: 'M 0 5 L 5 -4 H -5 Z' },
        { label: 'Recovery', index: drawdown.recovery, glyph: '■', path: 'M -4 -4 H 4 V 4 H -4 Z' },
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
    const w = 640;
    const h = hasPins ? 210 : 196;
    const padTop = hasPins ? 30 : 14;
    const padBottom = 14;
    const plotRight = overlayActive || baselineDay ? w - 58 : w;

    const coords = useMemo(() => {
        if (!sliced.length) return [];
        const plotH = h - padTop - padBottom;
        if (rebased) {
            const pctSpan = rebased.maxPct - rebased.minPct || 1;
            return rebased.subject.map((pt, index) => {
                const x = rebased.subject.length === 1 ? plotRight / 2 : (index / (rebased.subject.length - 1)) * plotRight;
                const y = padTop + ((rebased.maxPct - pt.pct) / pctSpan) * plotH;
                return { x, y, point: sliced[index]!, pct: pt.pct };
            });
        }
        return sliced.map((point, index) => {
            const x = sliced.length === 1 ? plotRight / 2 : (index / (sliced.length - 1)) * plotRight;
            const y = padTop + ((bounds.max - point.close) / (bounds.max - bounds.min)) * plotH;
            return { x, y, point, pct: null as number | null };
        });
    }, [bounds.max, bounds.min, h, padTop, plotRight, rebased, sliced]);

    const rebasedPeerPaths = useMemo(() => {
        if (!rebased || !coords.length) return [];
        const plotH = h - padTop - padBottom;
        const pctSpan = rebased.maxPct - rebased.minPct || 1;
        const denom = Math.max(1, rebased.subject.length - 1);
        return rebased.peers.map((series, idx) => {
            const pts = series.points.map(pt => ({
                x: (pt.index / denom) * plotRight,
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
                color: PEER_COLORS[idx % PEER_COLORS.length],
                dashed: idx === 1,
            };
        });
    }, [coords.length, h, padTop, plotRight, rebased]);

    const zeroBaselineY = rebased
        ? padTop + ((rebased.maxPct - 0) / (rebased.maxPct - rebased.minPct || 1)) * (h - padTop - padBottom)
        : null;

    const linePath = smoothSplinePath(coords);
    const areaPath = !overlayActive && coords.length > 1 ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${h} L ${coords[0].x.toFixed(1)} ${h} Z` : '';

    return {
        sliced, drawdown, milestones, rebased, reviewPins, hasPins, overlayActive, anchor,
        w, h, padTop, plotRight, coords, rebasedPeerPaths, zeroBaselineY, linePath, areaPath,
    };
}

type PriceChartPlot = ReturnType<typeof useV9PriceChartPlot>;
type ChartCoordinate = PriceChartPlot['coords'][number];

export function V9PriceChartLayers({
    plot, gradId, stroke, range, symbol, spanLeft, spanRight, activeCoord,
    validSpan, activeReviewId, setActiveReviewId,
}: {
    readonly plot: PriceChartPlot;
    readonly gradId: string;
    readonly stroke: string;
    readonly range: ChartRange;
    readonly symbol: string;
    readonly spanLeft: ChartCoordinate | null;
    readonly spanRight: ChartCoordinate | null;
    readonly activeCoord: ChartCoordinate | null;
    readonly validSpan: boolean;
    readonly activeReviewId: string | null;
    readonly setActiveReviewId: Dispatch<SetStateAction<string | null>>;
}) {
    const {
        w, h, padTop, plotRight, coords, overlayActive, rebased, zeroBaselineY,
        areaPath, rebasedPeerPaths, linePath, hasPins, reviewPins, milestones,
    } = plot;

    return (
        <>
            <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={stroke} stopOpacity="0.22" />
                    <stop offset="100%" stopColor={stroke} stopOpacity="0" />
                </linearGradient>
            </defs>
            {zeroBaselineY !== null && (
                <>
                    <line x1="0" y1={zeroBaselineY.toFixed(1)} x2={plotRight.toFixed(1)} y2={zeroBaselineY.toFixed(1)} stroke="var(--line-strong)" strokeWidth="1" strokeDasharray="4 4" />
                    <text x={(plotRight + 6).toFixed(1)} y={(zeroBaselineY + 4).toFixed(1)} fill="var(--muted)" fontSize="11">0%</text>
                </>
            )}
            {spanLeft && spanRight && (
                <>
                    <rect
                        x={spanLeft.x.toFixed(1)}
                        y={padTop - 4}
                        width={Math.max(2, spanRight.x - spanLeft.x).toFixed(1)}
                        height={h - padTop + 4}
                        fill="var(--brand)"
                        fillOpacity="0.14"
                    />
                    <line x1={spanLeft.x.toFixed(1)} y1={padTop - 4} x2={spanLeft.x.toFixed(1)} y2={h} stroke="var(--brand)" strokeWidth="1.5" strokeDasharray="3 3" />
                    <line x1={spanRight.x.toFixed(1)} y1={padTop - 4} x2={spanRight.x.toFixed(1)} y2={h} stroke="var(--brand)" strokeWidth="1.5" strokeDasharray="3 3" />
                </>
            )}
            {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
            {rebasedPeerPaths.map(peer => peer.available && peer.d ? (
                <g key={peer.symbol} data-testid={`v9-peer-overlay-line-${peer.symbol}`}>
                    <path
                        d={peer.d}
                        fill="none"
                        stroke={peer.color}
                        strokeWidth="2"
                        strokeDasharray={peer.dashed ? '5 4' : undefined}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                    />
                    {peer.pts.at(-1) && (
                        <text
                            x={(plotRight + 6).toFixed(1)}
                            y={(peer.pts.at(-1)!.y + 4).toFixed(1)}
                            fill={peer.color}
                            fontSize="11"
                            fontWeight="700"
                        >
                            {peer.symbol}
                        </text>
                    )}
                </g>
            ) : null)}
            <path key={`${range}-${overlayActive ? 'ov' : 'px'}`} d={linePath} fill="none" stroke={stroke} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" className={styles.chartLineReveal} />
            {overlayActive && coords.at(-1) && (
                <text
                    x={(plotRight + 6).toFixed(1)}
                    y={(coords.at(-1)!.y + 4).toFixed(1)}
                    fill="var(--brand)"
                    fontSize="11"
                    fontWeight="700"
                >
                    {symbol}
                </text>
            )}
            {spanLeft && spanRight && (
                <>
                    <circle cx={spanLeft.x.toFixed(1)} cy={spanLeft.y.toFixed(1)} r="4.5" fill="var(--surface)" stroke="var(--brand)" strokeWidth="2.5" />
                    <circle cx={spanRight.x.toFixed(1)} cy={spanRight.y.toFixed(1)} r="4.5" fill="var(--surface)" stroke="var(--brand)" strokeWidth="2.5" />
                </>
            )}
            {hasPins && (
                <g aria-label="Saved review markers">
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
            {activeCoord && !validSpan && (
                <>
                    <line x1={activeCoord.x.toFixed(1)} y1={padTop - 4} x2={activeCoord.x.toFixed(1)} y2={h - 4} stroke="var(--line-strong)" strokeDasharray="3 4" />
                    <circle cx={activeCoord.x.toFixed(1)} cy={activeCoord.y.toFixed(1)} r="8" fill={stroke} opacity="0.2" />
                    <circle cx={activeCoord.x.toFixed(1)} cy={activeCoord.y.toFixed(1)} r="4.5" fill="var(--surface)" stroke={stroke} strokeWidth="2.5" />
                </>
            )}
            <g aria-hidden="true" pointerEvents="none" fill="var(--ink)" stroke="var(--surface)" strokeWidth="1.5">
                {milestones.map(mark => {
                    // The overlay can omit a zero close when rebasing the subject.
                    const index = rebased ? rebased.subject.findIndex(point => point.date === mark.point.time) : mark.index;
                    const coord = coords[index];
                    return coord && <path key={mark.label} data-drawdown-point={mark.label} d={mark.path} transform={`translate(${coord.x} ${coord.y})`} />;
                })}
            </g>
        </>
    );
}
