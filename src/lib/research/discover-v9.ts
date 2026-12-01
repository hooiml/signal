import type { QualityDiscoveryResult } from '../types/research-discovery';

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
export function extractDiscoverySectors(rows: readonly QualityDiscoveryResult[]): readonly string[] {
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
export function filterDiscoveryRows<T extends QualityDiscoveryResult>(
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
