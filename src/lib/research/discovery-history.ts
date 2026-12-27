import type { MarketRegion } from '../signal-config';
import { discoveryTechnicalRiskKeys, type DiscoveryDailyChanges } from '../types/research-discovery';
import { parseDiscoverySession, type DiscoverySession } from './discovery-sessions';
import { rankComponents } from './discovery-score';
import type {
    DiscoveryComparisonRow,
    DiscoveryRankedList,
    DiscoveryRankHistoryCoverage,
    DiscoveryRankHistoryRow,
    DiscoveryRankHistoryScan,
    DiscoveryRankTimeline,
    DiscoveryTimelineDay,
    DiscoveryRisk,
    DiscoveryScanComparison,
    QualityDiscoveryResult,
} from '../types/research-discovery';

export const DISCOVERY_RANKING_VERSION = '4';

type StoredDiscoveryList = DiscoveryRankedList | 'recoveryCandidates';

export type StoredDiscoveryCandidate = DiscoveryRankHistoryRow & {
    readonly discoveryScore: number;
    readonly components?: DiscoveryComparisonRow['components'];
    readonly price: number;
    readonly priceObservedAt?: string;
};

type DiscoveryScanScope = {
    readonly market: MarketRegion;
    readonly universe: readonly string[];
    readonly rankingVersion: string;
};

export type DiscoveryScanMetadata = {
    readonly scope: DiscoveryScanScope;
    readonly session?: DiscoverySession;
    readonly coveredSymbols: readonly string[];
    readonly filterEvidence?: readonly DiscoveryRankHistoryCoverage[];
};

export type DiscoveryHistorySnapshot = {
    readonly generatedAt: string;
    readonly candidates: readonly StoredDiscoveryCandidate[] | null;
    readonly earlyCandidates?: readonly StoredDiscoveryCandidate[] | null;
    readonly recoveryCandidates?: readonly StoredDiscoveryCandidate[] | null;
    readonly scannedSymbols?: ReadonlySet<string>;
    readonly scanScope?: DiscoveryScanScope;
    readonly session?: DiscoverySession;
    readonly coveredSymbols?: ReadonlySet<string>;
    readonly filterEvidence?: ReadonlyMap<string, DiscoveryRankHistoryCoverage>;
};

const rankedListMetadataKind = 'ranked-list-history';
type UnrankedCandidate = Omit<StoredDiscoveryCandidate, 'rank' | 'components'>
    & Partial<Pick<QualityDiscoveryResult, 'trendScore' | 'qualityScore' | 'earlyTrendStage'>>;

export function validDiscoveryQuoteTime(value: unknown, generatedAt?: string): value is string {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return false;
    const time = Date.parse(value);
    return Number.isFinite(time) && new Date(time).toISOString() === value.replace(/(\d{2}:\d{2}:\d{2})Z$/, '$1.000Z')
        && (generatedAt === undefined || time <= Date.parse(generatedAt));
}

const rankedSnapshotRows = (candidates: readonly UnrankedCandidate[], generatedAt?: string, limit = 0): readonly StoredDiscoveryCandidate[] =>
    candidates.map((candidate, index) => {
        const { symbol, discoveryScore, price, priceObservedAt, sector, risk } = candidate;
        const components = index < limit && rankComponents(candidate, discoveryScore);
        return {
            symbol, rank: index + 1, discoveryScore, price,
            ...(components && { components }),
            ...(validDiscoveryQuoteTime(priceObservedAt, generatedAt) && { priceObservedAt }),
            ...(sector !== undefined ? { sector } : {}),
            ...(risk !== undefined ? { risk } : {}),
        };
    });

export const encodeDiscoverySnapshot = (
    candidates: readonly UnrankedCandidate[],
    earlyCandidates: readonly UnrankedCandidate[],
    scannedSymbols: readonly string[],
    scan?: DiscoveryScanMetadata,
    recoveryCandidates?: readonly UnrankedCandidate[],
    generatedAt?: string,
) => [
    ...rankedSnapshotRows(candidates, generatedAt, 20),
    // Older readers skip this entry and retain the Trending ranks in the preceding rows.
    {
        kind: rankedListMetadataKind, earlyCandidates: rankedSnapshotRows(earlyCandidates, generatedAt, 8), scannedSymbols, scan,
        ...(recoveryCandidates && { recoveryCandidates: rankedSnapshotRows(recoveryCandidates, generatedAt) }),
    },
];

const objectValue = (value: unknown): Record<string, unknown> | null =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null;

const parseSymbols = (value: unknown): readonly string[] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const symbols = Array.from<unknown>(value);
    return symbols.every((symbol): symbol is string => typeof symbol === 'string' && symbol.length > 0)
        && new Set(symbols).size === symbols.length ? symbols : undefined;
};

const parseScanScope = (value: unknown): DiscoveryScanScope | undefined => {
    const scope = objectValue(value);
    if (!scope || (scope.market !== 'US' && scope.market !== 'MY')
        || typeof scope.rankingVersion !== 'string' || scope.rankingVersion.length === 0) return undefined;
    const universe = parseSymbols(scope.universe);
    return universe?.length ? { market: scope.market, universe, rankingVersion: scope.rankingVersion } : undefined;
};

const isRisk = (value: unknown): value is DiscoveryRisk => value === 'low' || value === 'moderate' || value === 'high';

const parseFilterEvidence = ({ sector, risk }: Record<string, unknown>) => ({
    ...(typeof sector === 'string' && sector.trim() ? { sector } : {}),
    ...(isRisk(risk) ? { risk } : {}),
});

export const parseDiscoveryRankCoverage = (value: unknown): readonly DiscoveryRankHistoryCoverage[] | undefined => {
    if (!Array.isArray(value)) return undefined;
    const candidates = Array.from(value, (item): DiscoveryRankHistoryCoverage | null => {
        const candidate = objectValue(item);
        if (!candidate || typeof candidate.symbol !== 'string' || !candidate.symbol.trim()) return null;
        return { symbol: candidate.symbol, ...parseFilterEvidence(candidate) };
    });
    if (!candidates.every((candidate): candidate is DiscoveryRankHistoryCoverage => candidate !== null)) return undefined;
    return new Set(candidates.map(({ symbol }) => symbol)).size === candidates.length ? candidates : undefined;
};

const parseSnapshotRows = (value: unknown, generatedAt: string): readonly StoredDiscoveryCandidate[] | null => {
    if (!Array.isArray(value)) return null;
    const candidates = Array.from(value, (item, index): StoredDiscoveryCandidate | null => {
        const candidate = objectValue(item);
        const components = rankComponents(candidate?.components, candidate?.discoveryScore);
        return candidate && typeof candidate.symbol === 'string' && candidate.symbol.length > 0
            && candidate.rank === index + 1
            && typeof candidate.discoveryScore === 'number' && Number.isFinite(candidate.discoveryScore)
            && typeof candidate.price === 'number' && Number.isFinite(candidate.price)
            ? {
                symbol: candidate.symbol, rank: candidate.rank, discoveryScore: candidate.discoveryScore, price: candidate.price,
                ...(components && { components }),
                ...(validDiscoveryQuoteTime(candidate.priceObservedAt, generatedAt) && { priceObservedAt: candidate.priceObservedAt }),
                ...parseFilterEvidence(candidate),
            }
            : null;
    });
    if (!candidates.every((candidate): candidate is StoredDiscoveryCandidate => candidate !== null)) return null;
    return new Set(candidates.map(({ symbol }) => symbol)).size === candidates.length ? candidates : null;
};

export const parseDiscoverySnapshot = (generatedAt: string, stored: unknown): DiscoveryHistorySnapshot => {
    const metadata = Array.isArray(stored) ? objectValue(stored.at(-1)) : null;
    if (metadata?.kind !== rankedListMetadataKind || !Array.isArray(stored)) {
        return { generatedAt, candidates: parseSnapshotRows(stored, generatedAt) };
    }
    const scannedSymbols = parseSymbols(metadata.scannedSymbols);
    const scan = objectValue(metadata.scan);
    const scanScope = parseScanScope(scan?.scope);
    const coveredSymbols = parseSymbols(scan?.coveredSymbols);
    const filterEvidence = parseDiscoveryRankCoverage(scan?.filterEvidence);
    return {
        generatedAt,
        candidates: parseSnapshotRows(stored.slice(0, -1), generatedAt),
        earlyCandidates: parseSnapshotRows(metadata.earlyCandidates, generatedAt),
        recoveryCandidates: parseSnapshotRows(metadata.recoveryCandidates, generatedAt),
        scannedSymbols: scannedSymbols && new Set(scannedSymbols),
        scanScope,
        session: parseDiscoverySession(scan?.session, generatedAt, scannedSymbols),
        coveredSymbols: coveredSymbols && new Set(coveredSymbols),
        filterEvidence: filterEvidence && new Map(filterEvidence.map((candidate) => [candidate.symbol, candidate])),
    };
};

const scopesMatch = (current: DiscoveryScanScope, previous: DiscoveryScanScope | undefined): boolean =>
    previous !== undefined && current.market === previous.market && current.rankingVersion === previous.rankingVersion
    && current.universe.length === previous.universe.length
    && current.universe.every((symbol, index) => symbol === previous.universe[index]);

const comparablePriorSnapshots = (
    generatedAt: string,
    scope: DiscoveryScanScope,
    snapshots: readonly DiscoveryHistorySnapshot[],
): readonly DiscoveryHistorySnapshot[] => {
    const currentTime = Date.parse(generatedAt);
    return snapshots.filter((snapshot) => Date.parse(snapshot.generatedAt) < currentTime && scopesMatch(scope, snapshot.scanScope));
};

const validatedRankRows = (
    candidates: readonly StoredDiscoveryCandidate[] | null | undefined,
    universe: ReadonlySet<string>,
    scanned: ReadonlySet<string> | undefined,
) => candidates?.every(({ symbol }) => universe.has(symbol) && (scanned === undefined || scanned.has(symbol))) ? candidates : null;

const toRankHistoryRows = (
    candidates: readonly StoredDiscoveryCandidate[] | null | undefined,
    universe: ReadonlySet<string>,
    scanned: ReadonlySet<string> | undefined,
): readonly DiscoveryRankHistoryRow[] | null => {
    return validatedRankRows(candidates, universe, scanned)?.map(({ symbol, rank, sector, risk }) => ({
        symbol, rank,
        ...(sector !== undefined ? { sector } : {}),
        ...(risk !== undefined ? { risk } : {}),
    })) ?? null;
};

const getSnapshotCoverage = (snapshot: DiscoveryHistorySnapshot, universe: ReadonlySet<string>) => {
    const scanned = snapshot.scannedSymbols && [...snapshot.scannedSymbols].every((symbol) => universe.has(symbol))
        ? snapshot.scannedSymbols : undefined;
    const recordedCoverage = snapshot.coveredSymbols ? [...snapshot.coveredSymbols] : [];
    const checked = recordedCoverage.every((symbol) => scanned?.has(symbol)) ? recordedCoverage : [];
    return { scanned, checked };
};

export const recentDiscoveryRankHistory = <T extends { readonly generatedAt: string }>(
    generatedAt: string,
    scans: readonly T[],
): readonly T[] => {
    const currentTime = Date.parse(generatedAt);
    const byTime = new Map<number, T>();
    for (const scan of scans) {
        const time = Date.parse(scan.generatedAt);
        if (time < currentTime && !byTime.has(time)) byTime.set(time, scan);
    }
    return [...byTime.entries()].sort(([left], [right]) => right - left).slice(0, 5).map(([, scan]) => scan);
};

export const selectDiscoveryRankHistory = (
    generatedAt: string,
    scan: DiscoveryScanMetadata,
    snapshots: readonly DiscoveryHistorySnapshot[],
): readonly DiscoveryRankHistoryScan[] => {
    const universe = new Set(scan.scope.universe);
    return recentDiscoveryRankHistory(generatedAt, comparablePriorSnapshots(generatedAt, scan.scope, snapshots))
        .map((snapshot) => {
            const { scanned, checked } = getSnapshotCoverage(snapshot, universe);
            const session = scan.scope.market === 'US' ? snapshot.session : undefined;
            const alignedSymbols = session?.alignedSymbols.filter(symbol => checked.includes(symbol)) ?? [];
            return {
                generatedAt: snapshot.generatedAt,
                ...(session && alignedSymbols.length > 0 && {
                    session: { date: session.date, previousDate: session.previousDate, alignedSymbols },
                }),
                candidates: toRankHistoryRows(snapshot.candidates, universe, scanned),
                earlyCandidates: toRankHistoryRows(snapshot.earlyCandidates, universe, scanned),
                checkedCandidates: checked.map((symbol) => snapshot.filterEvidence?.get(symbol) ?? { symbol }),
            };
        });
};

export const discoveryUtcDay = (timestamp: string) => Math.floor(Date.parse(timestamp) / 86_400_000);

/** The current scan supplies today's point. Do not substitute an earlier, more complete list on a damaged day. */
export function selectDiscoveryRankTimeline(
    generatedAt: string,
    scan: DiscoveryScanMetadata,
    snapshots: readonly DiscoveryHistorySnapshot[],
): DiscoveryRankTimeline | undefined {
    if (scan.scope.market !== 'US') return undefined;
    const today = discoveryUtcDay(generatedAt);
    const byDay = new Map<number, DiscoveryHistorySnapshot>();
    for (const snapshot of comparablePriorSnapshots(generatedAt, scan.scope, snapshots)) {
        const day = discoveryUtcDay(snapshot.generatedAt);
        if (day >= today || day <= today - 90) continue;
        const saved = byDay.get(day);
        if (!saved || Date.parse(saved.generatedAt) < Date.parse(snapshot.generatedAt)) byDay.set(day, snapshot);
    }
    const universe = new Set(scan.scope.universe);
    const days = [...byDay.values()].sort((a, b) => Date.parse(b.generatedAt) - Date.parse(a.generatedAt))
        .map((snapshot): DiscoveryTimelineDay => {
            const { scanned, checked } = getSnapshotCoverage(snapshot, universe);
            return {
                generatedAt: snapshot.generatedAt,
                candidates: validatedRankRows(snapshot.candidates, universe, scanned),
                earlyCandidates: validatedRankRows(snapshot.earlyCandidates, universe, scanned),
                checkedCandidates: checked.map(symbol => snapshot.filterEvidence?.get(symbol) ?? { symbol }),
            };
        });
    return { ...scan.scope, market: 'US', days };
}

export const selectDiscoveryScanComparison = (
    generatedAt: string,
    scan: DiscoveryScanMetadata,
    snapshots: readonly DiscoveryHistorySnapshot[],
    scannedSymbols?: readonly string[],
): DiscoveryScanComparison | null => {
    let previous: DiscoveryHistorySnapshot | undefined;
    for (const snapshot of comparablePriorSnapshots(generatedAt, scan.scope, snapshots)) {
        if (previous === undefined || Date.parse(snapshot.generatedAt) > Date.parse(previous.generatedAt)) previous = snapshot;
    }
    if (!previous) return null;

    const universe = new Set(scan.scope.universe);
    const { scanned: previousScanned, checked: previousScannedSymbols } = getSnapshotCoverage(previous, universe);
    const currentScannedSymbols = [...new Set(scan.coveredSymbols)].filter((symbol) => universe.has(symbol));
    // Price coverage and complete ranking evidence are separate sets. Neither count alone proves comparability.
    const comparable = previousScanned && scannedSymbols && previousScanned.size === scannedSymbols.length
        && scannedSymbols.every(symbol => previousScanned.has(symbol))
        && previousScannedSymbols.length === currentScannedSymbols.length
        && currentScannedSymbols.every(symbol => previousScannedSymbols.includes(symbol));
    const comparisonRows = (stored: readonly StoredDiscoveryCandidate[] | null | undefined) => {
        const rows = toRankHistoryRows(stored, universe, previousScanned);
        if (!stored || !rows?.every((row): row is DiscoveryComparisonRow => row.sector !== undefined && row.risk !== undefined)) return null;
        // The rank projection preserves snapshot order. Keep scores off the separate five-scan history.
        return rows.map((row, index) => ({
            ...row, discoveryScore: stored[index].discoveryScore,
            ...(comparable && stored[index].components && { components: stored[index].components }),
        }));
    };
    return {
        previousGeneratedAt: previous.generatedAt,
        ...(comparable && { componentVersion: scan.scope.rankingVersion }),
        candidates: comparisonRows(previous.candidates),
        earlyCandidates: comparisonRows(previous.earlyCandidates),
        previousScannedSymbols,
        currentScannedSymbols,
        partialCoverage: previousScannedSymbols.length !== universe.size || currentScannedSymbols.length !== universe.size,
    };
};

export function selectDiscoveryDailyChanges(generatedAt: string, scan: DiscoveryScanMetadata,
    snapshots: readonly DiscoveryHistorySnapshot[]): DiscoveryDailyChanges | undefined {
    const current = scan.session;
    if (!current || scan.scope.market !== 'US') return undefined;
    const { date, previousDate, alignedSymbols } = current;
    // An older quote can arrive after a newer one. Keep the latest read of each session.
    const byDate = new Map<string, DiscoveryHistorySnapshot>();
    for (const snapshot of comparablePriorSnapshots(generatedAt, scan.scope, snapshots)) {
        const session = snapshot.session;
        if (!session) continue;
        if (session.date > date) return undefined; // The live quotes have regressed.
        const saved = byDate.get(session.date);
        if (!saved || Date.parse(saved.generatedAt) < Date.parse(snapshot.generatedAt)) byDate.set(session.date, snapshot);
    }
    // Only follow consecutive chart links, which always point to an earlier date.
    const history: DiscoveryHistorySnapshot[] = [];
    let snapshot = byDate.get(previousDate);
    while (snapshot?.session) {
        history.push(snapshot);
        snapshot = byDate.get(snapshot.session.previousDate);
    }
    const previous = history[0];
    if (!previous?.session) return { date, previousDate, alignedSymbols, comparison: null, warningHistory: [] };
    const previousAligned = new Set(previous.session.alignedSymbols);
    const comparison = selectDiscoveryScanComparison(generatedAt, {
        ...scan, coveredSymbols: scan.coveredSymbols.filter(symbol => alignedSymbols.includes(symbol)),
    }, [{
        ...previous, coveredSymbols: new Set([...(previous.coveredSymbols ?? [])].filter(symbol => previousAligned.has(symbol))),
    }]);
    // SEC gaps limit rank comparisons, but the five trading checks only use chart and quote evidence.
    const warningHistory = current.checks.flatMap(({ symbol, flags }) => {
        const earlier = history.map(snapshot => snapshot.session?.checks.find(row => row.symbol === symbol)?.flags);
        const last = earlier[0];
        if (!last) return [];
        const warnings: DiscoveryDailyChanges['warningHistory'][number]['warnings'] = discoveryTechnicalRiskKeys
            .filter(key => flags[key] || last[key]).map(key => {
                let sessions = flags[key] ? 1 : 0;
                for (const checks of earlier) {
                    if (!checks?.[key]) break;
                    sessions++;
                }
                return { key, status: !flags[key] ? 'resolved' : last[key] ? 'persistent' : 'new', sessions };
            });
        return [{ symbol, warnings }];
    });
    return { date, previousDate, alignedSymbols, comparison, warningHistory };
}

export type DiscoveryHistorySignals = {
    readonly scoreChange1Day: number | null;
    readonly scoreChange1Week: number | null;
    readonly scoreChange1Month: number | null;
    readonly rankChange1Week: number | null;
    readonly firstSeenAt: string;
    readonly isNewToRankedList: boolean;
};

export type CohortPerformance = {
    readonly period: '1D' | '1W' | '1M';
    readonly averageReturnPercent: number | null;
    readonly trackedCount: number;
    readonly winnerCount: number;
};

const nearestSnapshot = (now: string, days: number, snapshots: readonly DiscoveryHistorySnapshot[]) => {
    const target = Date.parse(now) - days * 86_400_000;
    const nearest = [...snapshots].sort((left, right) =>
        Math.abs(Date.parse(left.generatedAt) - target) - Math.abs(Date.parse(right.generatedAt) - target)
    )[0] ?? null;
    const toleranceDays = days === 1 ? 0.75 : days === 7 ? 3 : 7;
    return nearest && Math.abs(Date.parse(nearest.generatedAt) - target) <= toleranceDays * 86_400_000 ? nearest : null;
};

const priorCandidate = (
    symbol: string,
    now: string,
    days: number,
    snapshots: readonly DiscoveryHistorySnapshot[],
    list: StoredDiscoveryList,
) => nearestSnapshot(now, days, snapshots)?.[list]?.find((candidate) => candidate.symbol === symbol) ?? null;

export const calculateHistorySignals = (
    symbol: string,
    currentScore: number,
    currentRank: number,
    generatedAt: string,
    scope: DiscoveryScanScope,
    snapshots: readonly DiscoveryHistorySnapshot[],
    list: StoredDiscoveryList = 'candidates',
): DiscoveryHistorySignals => {
    const priorScans = comparablePriorSnapshots(generatedAt, scope, snapshots);
    const previous = priorScans.reduce<DiscoveryHistorySnapshot | null>((latest, snapshot) =>
        !latest || Date.parse(snapshot.generatedAt) > Date.parse(latest.generatedAt) ? snapshot : latest, null);
    const listSnapshots = priorScans.filter((snapshot) => snapshot[list] != null);
    const priorDay = priorCandidate(symbol, generatedAt, 1, listSnapshots, list);
    const priorWeek = priorCandidate(symbol, generatedAt, 7, listSnapshots, list);
    const priorMonth = priorCandidate(symbol, generatedAt, 30, listSnapshots, list);
    const seenDates = listSnapshots
        .filter((snapshot) => snapshot[list]?.some((candidate) => candidate.symbol === symbol))
        .map((snapshot) => snapshot.generatedAt);
    const previousCandidates = previous?.[list];
    return {
        scoreChange1Day: priorDay ? currentScore - priorDay.discoveryScore : null,
        scoreChange1Week: priorWeek ? currentScore - priorWeek.discoveryScore : null,
        scoreChange1Month: priorMonth ? currentScore - priorMonth.discoveryScore : null,
        rankChange1Week: priorWeek ? priorWeek.rank - currentRank : null,
        firstSeenAt: [...seenDates, generatedAt].sort()[0] ?? generatedAt,
        isNewToRankedList: previous?.scannedSymbols?.has(symbol) === true
            && previous.coveredSymbols?.has(symbol) === true
            && previousCandidates?.some((candidate) => candidate.symbol === symbol) === false,
    };
};

export const calculateCohortPerformance = (
    period: CohortPerformance['period'],
    snapshot: DiscoveryHistorySnapshot | null,
    currentPrices: ReadonlyMap<string, number>,
): CohortPerformance => {
    const returns = snapshot?.candidates?.filter((candidate) => candidate.rank <= 10).flatMap((candidate) => {
        const current = currentPrices.get(candidate.symbol);
        return current === undefined || candidate.price <= 0 ? [] : [((current - candidate.price) / candidate.price) * 100];
    }) ?? [];
    const average = returns.length === 0 ? null : returns.reduce((sum, value) => sum + value, 0) / returns.length;
    return {
        period,
        averageReturnPercent: average === null ? null : Number(average.toFixed(1)),
        trackedCount: returns.length,
        winnerCount: returns.filter((value) => value > 0).length,
    };
};

export const snapshotForPeriod = (now: string, days: number, scope: DiscoveryScanScope, snapshots: readonly DiscoveryHistorySnapshot[]) =>
    nearestSnapshot(now, days, comparablePriorSnapshots(now, scope, snapshots).filter((snapshot) => snapshot.candidates !== null));
