import type { DiscoveryRankedList, DiscoveryResponse } from '../../lib/types/research-discovery';

type RankedVisit = {
    generatedAt: string;
    rankingVersion: string;
    universe: string[];
    checked: string[];
    ranked: string[];
};

const symbolPattern = /^[A-Z0-9.-]{1,15}$/;

function validSymbols(input: unknown, limit: number): input is string[] {
    return Array.isArray(input) && input.length <= limit && new Set(input).size === input.length
        && input.every(symbol => typeof symbol === 'string' && symbolPattern.test(symbol));
}

function validVisit(input: unknown): input is RankedVisit {
    if (!input || typeof input !== 'object') return false;
    const { generatedAt, rankingVersion, universe, checked, ranked } = input as Partial<RankedVisit>;
    return typeof generatedAt === 'string' && generatedAt.length <= 32 && Number.isFinite(Date.parse(generatedAt))
        && typeof rankingVersion === 'string' && !!rankingVersion.trim() && rankingVersion.length <= 100
        && validSymbols(universe, 250) && universe.length > 0
        && validSymbols(checked, universe.length) && checked.every(symbol => universe.includes(symbol))
        && validSymbols(ranked, 20) && ranked.every(symbol => universe.includes(symbol));
}

export function rankedVisit(data: DiscoveryResponse, rows: readonly { symbol: string }[]): RankedVisit | null {
    const visit = {
        generatedAt: data.generatedAt,
        rankingVersion: data.rankingVersion,
        universe: data.scanCoverage?.universe,
        checked: data.scanCoverage?.checkedSymbols,
        ranked: rows.map(({ symbol }) => symbol),
    };
    if (!validVisit(visit)) return null;
    return { ...visit, universe: [...visit.universe].sort() };
}

export function readRankedVisit(raw: string | null): RankedVisit | null {
    if (!raw || raw.length > 12000) return null;
    try {
        const visit: unknown = JSON.parse(raw);
        if (!validVisit(visit)) return null;
        // Keep only the public scan fields used for comparisons.
        const { generatedAt, rankingVersion, universe, checked, ranked } = visit;
        return { generatedAt, rankingVersion, universe: universe.sort(), checked, ranked };
    } catch {
        return null;
    }
}

export function newlyRankedSinceVisit(previous: RankedVisit | null, current: RankedVisit | null): string[] {
    if (!previous || !current || previous.rankingVersion !== current.rankingVersion
        || Date.parse(previous.generatedAt) >= Date.parse(current.generatedAt)
        || previous.universe.length !== current.universe.length
        || previous.universe.some((symbol, index) => symbol !== current.universe[index])) return [];
    const previouslyChecked = new Set(previous.checked);
    const previouslyRanked = new Set(previous.ranked);
    const currentlyChecked = new Set(current.checked);
    return current.ranked.filter(symbol => previouslyChecked.has(symbol) && currentlyChecked.has(symbol) && !previouslyRanked.has(symbol));
}

export function priorScanRank(data: DiscoveryResponse, list: DiscoveryRankedList, symbol: string, rank: number,
    rows: readonly { symbol: string; rank: number }[]) {
    const comparison = data.scanComparison;
    const previous = comparison?.[list];
    if (!comparison || !previous || !(Date.parse(comparison.previousGeneratedAt) < Date.parse(data.generatedAt))) return null;
    const previousRank = previous.find(row => row.symbol === symbol)?.rank;
    if (previousRank === undefined && !comparison.previousScannedSymbols.includes(symbol)) return null;
    if (previousRank !== undefined && (!Number.isSafeInteger(previousRank) || previousRank < 1)) return null;
    // A rank is relative. Only name peers whose order actually reversed between
    // the two published lists. A missing or newly covered peer proves no crossover.
    const peers = previousRank === undefined || previousRank === rank ? [] : rows.filter(row => {
        const prior = previous.find(item => item.symbol === row.symbol)?.rank;
        if (row.symbol === symbol || prior === undefined || !Number.isSafeInteger(prior) || prior < 1) return false;
        return previousRank > rank ? prior < previousRank && row.rank > rank : prior > previousRank && row.rank < rank;
    }).map(row => row.symbol);
    return { at: comparison.previousGeneratedAt, previousRank: previousRank ?? null, rank, peers, partial: comparison.partialCoverage };
}
