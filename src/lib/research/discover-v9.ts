import type {
    DiscoveryComparisonRow,
    DiscoveryRankedList,
    DiscoveryRankHistoryEntry,
    DiscoveryRankMove,
    DiscoveryResponse,
    DiscoveryScanComparison,
    QualityDiscoveryResult,
} from '../types/research-discovery';
import { matchRules, type ScreenMatch, type ScreenRow, type ScreenRules } from './discovery-screen';
import { rankComponents } from './discovery-score';

export type DiscoveryDeltaBadge = {
    readonly label: string;
    readonly tone: 'up' | 'down' | 'new';
    readonly title: string;
};

export type DiscoveryFilterState = {
    readonly sector: string;
    readonly lowRiskOnly: boolean;
    readonly hideSaved: boolean;
    readonly rules?: ScreenRules;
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
            label: 'New to this list',
            tone: 'new',
            title: 'Checked but unranked on this list in the previous comparable scan',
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

export const matchDiscoveryFilters = (
    row: ScreenRow,
    filters: DiscoveryFilterState,
    savedSymbols: ReadonlySet<string>,
    generatedAt?: string,
): ScreenMatch => {
    if ((filters.sector !== 'all' && row.sector !== undefined && row.sector.trim() !== filters.sector)
        || (filters.lowRiskOnly && row.risk !== undefined && row.risk !== 'low')
        || (filters.hideSaved && savedSymbols.has(row.symbol.trim().toUpperCase()))) return 'outside-filters';
    if ((filters.sector !== 'all' && row.sector === undefined) || (filters.lowRiskOnly && row.risk === undefined)) return 'unknown';
    return filters.rules ? matchRules(row, filters.rules, generatedAt) : 'matches';
};

/**
 * Applies the active screen without changing scan order or ranks.
 */
export function filterDiscoveryRows<T extends Pick<QualityDiscoveryResult, 'symbol' | 'sector' | 'risk'>>(
    rows: readonly T[],
    filters: DiscoveryFilterState,
    savedSymbols: ReadonlySet<string>,
    generatedAt?: string,
): readonly T[] {
    return rows.filter(row => matchDiscoveryFilters(row, filters, savedSymbols, generatedAt) === 'matches');
}

const sameScanFilterValue = <T>(checked: T | undefined, otherList: T | undefined): T | undefined =>
    checked === undefined || otherList === undefined || checked === otherList ? checked ?? otherList : undefined;

export function discoveryCandidateRankHistory(
    history: DiscoveryResponse['rankHistory'],
    list: DiscoveryRankedList,
    symbol: string,
    filters: DiscoveryFilterState,
    savedSymbols: ReadonlySet<string>,
    currentSessionDate?: string,
): readonly DiscoveryRankHistoryEntry[] {
    const otherList = list === 'candidates' ? 'earlyCandidates' : 'candidates';
    return (history ?? []).map((scan): DiscoveryRankHistoryEntry => {
        const rows = scan[list];
        const ranked = rows?.find((row) => row.symbol === symbol);
        const checked = scan.checkedCandidates.find((row) => row.symbol === symbol);
        const other = scan[otherList]?.find((row) => row.symbol === symbol);
        const filterMatch = matchDiscoveryFilters({
            symbol,
            sector: ranked?.sector ?? sameScanFilterValue(checked?.sector, other?.sector),
            risk: ranked?.risk ?? sameScanFilterValue(checked?.risk, other?.risk),
        }, { ...filters, rules: undefined }, savedSymbols);
        const { generatedAt, session } = scan;
        const reading = currentSessionDate && checked && rows && session?.alignedSymbols.includes(symbol)
            && session.date <= currentSessionDate
            ? { generatedAt, sessionDates: { current: currentSessionDate, earlier: session.date } }
            : { generatedAt };
        if (filterMatch === 'outside-filters') return { ...reading, status: 'outside-filters', rank: null };
        if (filterMatch === 'unknown' || rows === null) return { generatedAt, status: 'unknown', rank: null };
        if (ranked) return { ...reading, status: 'ranked', rank: ranked.rank };
        return { ...reading, status: checked ? 'unranked' : 'unknown', rank: null };
    });
}

type RankChange = {
    symbol: string;
    change: 'Entered' | 'Moved up' | 'Moved down' | 'Left';
    previousRank: number | null;
    currentRank: number | null;
};

const validScore = (score: number | undefined): score is number =>
    typeof score === 'number' && Number.isInteger(score) && score >= 0 && score <= 100;

/** Compare the published order before filters. A stock can gain places even when its score falls. */
export function explainDiscoveryRankMove(
    comparison: DiscoveryScanComparison,
    list: DiscoveryRankedList,
    currentRows: readonly DiscoveryComparisonRow[],
    symbol: string,
) {
    const previousRows = comparison[list];
    const previous = previousRows?.find(row => row.symbol === symbol);
    const current = currentRows.find(row => row.symbol === symbol);
    if (!previousRows || !previous || !current || previous.rank === current.rank) return null;

    const covered = (ticker: string) => comparison.previousScannedSymbols.includes(ticker)
        && comparison.currentScannedSymbols.includes(ticker);
    // A retained row need not have a quote aligned with both comparison sessions.
    if (!covered(symbol)) return { score: null, passed: 0, passedBy: 0, enteredAhead: 0, leftAhead: 0, incomplete: true };
    const before = previous.discoveryScore;
    const after = current.discoveryScore;
    const score = validScore(before) && validScore(after)
        ? { before, after, delta: after - before } : null;

    let passed = 0;
    let passedBy = 0;
    let enteredAhead = 0;
    let leftAhead = 0;
    let incomplete = false;
    for (const peer of previousRows) {
        if (peer.rank >= previous.rank) continue;
        const now = currentRows.find(row => row.symbol === peer.symbol);
        if (now && now.rank < current.rank) continue;
        if (!covered(peer.symbol) || (!now && comparison.partialCoverage)) incomplete = true;
        else if (now) passed++;
        else leftAhead++;
    }
    for (const peer of currentRows) {
        if (peer.rank >= current.rank) continue;
        const then = previousRows.find(row => row.symbol === peer.symbol);
        if (then && then.rank < previous.rank) continue;
        if (!covered(peer.symbol)) incomplete = true;
        else if (then) passedBy++;
        else enteredAhead++;
    }
    return { score, passed, passedBy, enteredAhead, leftAhead, incomplete };
}

/** Keep the rank observation even when the previous scan cannot explain it. */
export function discoveryRankEvidence(data: DiscoveryResponse, list: DiscoveryRankedList, symbol: string,
    filters: DiscoveryFilterState, savedSymbols: ReadonlySet<string>): readonly DiscoveryRankHistoryEntry[] {
    const currentSessionDate = data.scanCoverage?.checkedSymbols.includes(symbol) && data.dailyChanges?.alignedSymbols?.includes(symbol)
        ? data.dailyChanges.date : undefined;
    const entries = discoveryCandidateRankHistory(data.rankHistory, list, symbol, filters, savedSymbols, currentSessionDate);
    const first = entries[0];
    if (first?.status !== 'ranked') return entries;
    const rows = (list === 'candidates' ? [...data.candidates, ...data.contenders] : data.emergingCandidates)
        .map((row, i) => ({ ...row, rank: i + 1 }));
    const current = rows.find(row => row.symbol === symbol);
    if (!current || first.rank === current.rank || new Set(rows.map(row => row.symbol)).size !== rows.length) return entries;
    const observed = (evidence?: DiscoveryRankMove['evidence']): readonly DiscoveryRankHistoryEntry[] =>
        [{ ...first, move: { currentRank: current.rank, ...(evidence && { evidence }) } }, ...entries.slice(1)];

    const comparison = data.scanComparison;
    const prior = comparison?.[list];
    const scan = data.rankHistory?.[0];
    const checked = data.scanCoverage?.checkedSymbols;
    if (!comparison || !prior || !scan || !checked || !data.rankingVersion || comparison.componentVersion !== data.rankingVersion
        || comparison.previousGeneratedAt !== first.generatedAt || prior.length !== scan[list]?.length
        || !prior.every((row, i) => row.symbol === scan[list]?.[i].symbol)
        || comparison.previousScannedSymbols.length !== checked.length || comparison.currentScannedSymbols.length !== checked.length
        || scan.checkedCandidates.length !== checked.length || !scan.checkedCandidates.every(row => checked.includes(row.symbol))
        || !checked.every(ticker => comparison.previousScannedSymbols.includes(ticker) && comparison.currentScannedSymbols.includes(ticker))) {
        return observed();
    }
    const previous = prior[first.rank - 1];
    const before = rankComponents(previous.components, previous.discoveryScore);
    const after = rankComponents(current, current.discoveryScore);
    if (!before || !after || (list === 'earlyCandidates' && (!before.earlyTrendStage || !after.earlyTrendStage))) return observed();
    const move = explainDiscoveryRankMove(comparison, list, rows, symbol);
    if (!move?.score || move.incomplete) return observed();
    const { passed, passedBy, enteredAhead, leftAhead, score } = move;
    return observed({ list, before, after, score, passed, passedBy, enteredAhead, leftAhead });
}

export function discoveryRankChanges(
    comparison: DiscoveryResponse['scanComparison'],
    list: DiscoveryRankedList,
    currentRows: readonly DiscoveryComparisonRow[],
    filters: DiscoveryFilterState,
    savedSymbols: ReadonlySet<string>,
): RankChange[] | null {
    const previousRows = comparison?.[list];
    if (!comparison || !previousRows || filters.rules) return null;

    const previousRanks = new Map(previousRows.map(row => [row.symbol, row.rank]));
    const currentRanks = new Map(currentRows.map(row => [row.symbol, row.rank]));
    const visiblePrevious = filterDiscoveryRows(previousRows, filters, savedSymbols);
    const previousMatches = new Set(visiblePrevious.map(row => row.symbol));
    const changes: RankChange[] = [];
    for (const { symbol, rank } of filterDiscoveryRows(currentRows, filters, savedSymbols)) {
        const previousRank = previousRanks.get(symbol);
        if (previousRank === undefined && comparison.previousScannedSymbols.includes(symbol)) {
            changes.push({ symbol, change: 'Entered', previousRank: null, currentRank: rank });
        } else if (previousRank !== undefined && previousMatches.has(symbol) && rank !== previousRank) {
            changes.push({ symbol, change: rank < previousRank ? 'Moved up' : 'Moved down', previousRank, currentRank: rank });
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
