import type { DiscoveryRankedList, DiscoveryResponse, DiscoveryTimelineDay, DiscoveryTimelineRow } from '../types/research-discovery';
import { discoveryCandidateRankHistory, type DiscoveryFilterState } from './discover-v9';
import { discoveryUtcDay, validDiscoveryQuoteTime } from './discovery-history';

export const rankWindows = [7, 30, 90] as const;

function sectorCounts(rows: readonly DiscoveryTimelineRow[] | null) {
    if (!rows) return null;
    const counts = new Map<string, number>();
    for (const row of rows) {
        const sector = row.sector?.trim();
        if (!sector) return null;
        counts.set(sector, (counts.get(sector) ?? 0) + 1);
    }
    return counts;
}

function sectorRotation(first: DiscoveryTimelineDay, current: DiscoveryTimelineDay, list: DiscoveryRankedList, size: number) {
    if (first === current || first.checkedCandidates.length !== size || current.checkedCandidates.length !== size) return null;
    const before = sectorCounts(first[list]);
    const after = sectorCounts(current[list]);
    if (!before || !after) return null;
    return [...new Set([...before.keys(), ...after.keys()])].sort().flatMap(sector => {
        const from = before.get(sector) ?? 0;
        const to = after.get(sector) ?? 0;
        return from === to ? [] : [{ sector, from, to }];
    });
}

export function discoveryRankWindow(
    data: DiscoveryResponse, list: DiscoveryRankedList, symbol: string, window: typeof rankWindows[number],
    filters: DiscoveryFilterState, savedSymbols: ReadonlySet<string>,
) {
    const timeline = data.rankTimeline;
    if (!timeline || !data.scanCoverage || filters.rules) return null;
    const current: DiscoveryTimelineDay = {
        generatedAt: data.generatedAt,
        candidates: [...data.candidates.slice(0, 10), ...data.contenders.slice(0, 10)].map((row, index) => ({ ...row, rank: index + 1 })),
        earlyCandidates: data.emergingCandidates.map((row, index) => ({ ...row, rank: index + 1 })),
        checkedCandidates: data.scanCoverage.checkedSymbols.map(ticker => ({ symbol: ticker })),
    };
    const start = discoveryUtcDay(data.generatedAt) - window + 1;
    const scans = [current, ...timeline.days.filter(day => discoveryUtcDay(day.generatedAt) >= start)];
    const history = discoveryCandidateRankHistory(scans, list, symbol, filters, savedSymbols);
    const points = history.map((entry, index) => {
        const scan = scans[index];
        const covered = scan.checkedCandidates.some(item => item.symbol === symbol);
        const ranked = covered && entry.status === 'ranked' ? scan[list]?.find(row => row.symbol === symbol) : undefined;
        const price = ranked?.price;
        const score = ranked?.discoveryScore;
        return {
            ...entry, covered,
            priceObservedAt: ranked?.priceObservedAt,
            price: price !== undefined && Number.isFinite(price) && price > 0 ? price : undefined,
            score: score !== undefined && Number.isInteger(score) && score >= 0 && score <= 100 ? score : undefined,
        };
    });
    const [now, previous, earlier] = points;
    // Normalize by actual UTC day gaps. Never jump over a recorded exclusion or a coverage gap.
    const pace = now.rank !== null && previous?.rank != null && earlier?.rank != null
        && now.covered && previous.covered && earlier.covered ? {
            prior: (earlier.rank - previous.rank) / (discoveryUtcDay(previous.generatedAt) - discoveryUtcDay(earlier.generatedAt)),
            latest: (previous.rank - now.rank) / (discoveryUtcDay(now.generatedAt) - discoveryUtcDay(previous.generatedAt)),
        } : null;
    const first = scans[scans.length - 1];
    const base = points.findLast(point => point.price !== undefined);
    // The earlier quote must already exist at the first scan, and the later quote must be new since that scan.
    const outcome = base && base !== now && base.price && now.price
        && validDiscoveryQuoteTime(base.priceObservedAt, base.generatedAt)
        && validDiscoveryQuoteTime(now.priceObservedAt, now.generatedAt)
        && Date.parse(now.priceObservedAt) > Date.parse(base.generatedAt)
        ? { since: base.priceObservedAt, through: now.priceObservedAt, from: base.price, to: now.price,
            percent: (now.price / base.price - 1) * 100 } : null;
    return {
        points, missing: window - points.length, pace, outcome,
        rotationSince: first.generatedAt,
        rotation: sectorRotation(first, current, list, data.universeSize),
    };
}
