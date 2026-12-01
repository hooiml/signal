import type { DiscoveryComparisonRow, DiscoveryResponse, QualityDiscoveryResult } from '../types/research-discovery';

export type DiscoveryDeltaBadge = {
    readonly label: string;
    readonly tone: 'up' | 'down' | 'new';
    readonly title: string;
};

export type DiscoveryFilterState = {
    readonly sector: string;
    readonly lowRiskOnly: boolean;
    readonly hideSaved: boolean;
};

export const defaultDiscoveryFilterState: DiscoveryFilterState = {
    sector: 'all',
    lowRiskOnly: false,
    hideSaved: false,
};

const formatChange = (change: number | null, period: string, title: string, unit = ''): DiscoveryDeltaBadge | null => {
    if (typeof change !== 'number' || !Number.isFinite(change) || change === 0) return null;
    return {
        label: `${period} ${change > 0 ? '▲ +' : '▼ '}${change}${unit}`,
        tone: change > 0 ? 'up' : 'down',
        title,
    };
};

export function formatDiscoveryBadges(row: QualityDiscoveryResult): readonly DiscoveryDeltaBadge[] {
    const badges: DiscoveryDeltaBadge[] = [];
    const rank = formatChange(row.rankChange1Week, '1W rank', '1-week rank change');
    const score = formatChange(row.scoreChange1Day, '1D score', '1-day score change', ' pts');
    if (rank) badges.push(rank);
    if (score) badges.push(score);
    if (row.isNewToRankedList === true) {
        badges.push({
            label: 'New',
            tone: 'new',
            title: 'New in discovery scan',
        });
    }
    return badges;
}

/**
 * Returns sorted unique non-empty sector names present in discovery results.
 */
export function extractDiscoverySectors(rows: readonly Pick<QualityDiscoveryResult, 'sector'>[]): readonly string[] {
    const sectors = new Set<string>();
    for (const row of rows) {
        const trimmed = row.sector.trim();
        if (trimmed) sectors.add(trimmed);
    }
    return [...sectors].sort((left, right) => left.localeCompare(right));
}

/**
 * Applies Discover V9 filter chips (sector, low-risk only, hide saved) without mutating source rows.
 */
export function filterDiscoveryRows<T extends Pick<QualityDiscoveryResult, 'symbol' | 'sector' | 'risk'>>(
    rows: readonly T[],
    filters: DiscoveryFilterState,
    savedSymbols: ReadonlySet<string>,
): readonly T[] {
    return rows.filter(row => {
        if (filters.sector !== 'all' && row.sector.trim() !== filters.sector) return false;
        if (filters.lowRiskOnly && row.risk !== 'low') return false;
        if (filters.hideSaved && savedSymbols.has(row.symbol.trim().toUpperCase())) return false;
        return true;
    });
}

type RankChange = {
    symbol: string;
    change: 'Entered' | 'Moved up' | 'Left';
    previousRank: number | null;
    currentRank: number | null;
};

export function discoveryRankChanges(
    comparison: DiscoveryResponse['scanComparison'],
    list: 'candidates' | 'earlyCandidates',
    currentRows: readonly DiscoveryComparisonRow[],
    filters: DiscoveryFilterState,
    savedSymbols: ReadonlySet<string>,
): RankChange[] | null {
    const previousRows = comparison?.[list];
    if (!comparison || !previousRows) return null;

    const previousRanks = new Map(previousRows.map(row => [row.symbol, row.rank]));
    const currentRanks = new Map(currentRows.map(row => [row.symbol, row.rank]));
    const visiblePrevious = filterDiscoveryRows(previousRows, filters, savedSymbols);
    const previousMatches = new Set(visiblePrevious.map(row => row.symbol));
    const changes: RankChange[] = [];
    for (const { symbol, rank } of filterDiscoveryRows(currentRows, filters, savedSymbols)) {
        const previousRank = previousRanks.get(symbol);
        if (previousRank === undefined && comparison.previousScannedSymbols.includes(symbol)) {
            changes.push({ symbol, change: 'Entered', previousRank: null, currentRank: rank });
        } else if (previousRank !== undefined && previousMatches.has(symbol) && rank < previousRank) {
            changes.push({ symbol, change: 'Moved up', previousRank, currentRank: rank });
        }
    }
    if (!comparison.partialCoverage) {
        for (const { symbol, rank } of visiblePrevious) {
            if (!currentRanks.has(symbol) && comparison.currentScannedSymbols.includes(symbol)) {
                changes.push({ symbol, change: 'Left', previousRank: rank, currentRank: null });
            }
        }
    }
    return changes;
}
