import type { DiscoveryCandidate, DiscoveryCatalyst, DiscoveryContender, DiscoveryResponse, DiscoveryResult, DiscoveryTechnicalRiskKey, QualityDiscoveryResult } from '../types/research-discovery';
import { DISCOVERY_EARNINGS_UNAVAILABLE_WARNING } from '../types/research-discovery';
import { scoreDiscoveryQuality } from './discovery-quality';
import { discoveryScoreBreakdown, scoreDiscoveryCandidate } from './discovery-score';
import { calculateCohortPerformance, calculateHistorySignals, DISCOVERY_RANKING_VERSION, selectDiscoveryRankHistory, selectDiscoveryScanComparison, snapshotForPeriod, type DiscoveryScanMetadata } from './discovery-history';
import { sectorForSymbol, sectorRelativeStrength } from './discovery-sectors';
import { listDiscoverySnapshots, saveDiscoverySnapshot } from './discovery-store';
import { classifyEarlyTrend, classifyValuation } from './discovery-opportunity';
import { describeContender, rankDiscoveryTiers } from './discovery-ranking';
import { calculateValuation, selectSecValuationShares } from './valuation';
import { alignedBalanceSheet } from './balance-sheet';
import { fetchUpcomingCatalysts } from './catalysts';
import { fetchInstitutionalOwnership } from './institutional-ownership';
import { discoveryUniverse } from './discovery-universe';
import { fetchSecFundamentals } from './sec-edgar';
import { fetchYahooResearch, type YahooResearchResult } from './yahoo-research';

const discoveryScanScope: DiscoveryScanMetadata['scope'] = {
    market: 'US',
    universe: discoveryUniverse,
    // Bump when eligibility, ranking rules, or the meaning of the recorded filter inputs changes.
    rankingVersion: DISCOVERY_RANKING_VERSION,
};

const percentChange = (current: number, prior: number | undefined): number =>
    prior === undefined || prior === 0 ? 0 : Number((((current - prior) / prior) * 100).toFixed(1));

const hasMomentumBaseline = (prior: number | undefined): boolean => prior !== undefined && Number.isFinite(prior) && prior !== 0;

const annualizedVolatility = (closes: readonly number[]): number => {
    const returns = closes.slice(-61).slice(1).map((close, index) => {
        const prior = closes.slice(-61)[index];
        return prior === undefined || prior === 0 ? 0 : (close - prior) / prior;
    });
    if (returns.length === 0) return 0;
    const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
    const variance = returns.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / returns.length;
    return Number((Math.sqrt(variance) * Math.sqrt(252) * 100).toFixed(1));
};

const toCandidate = (symbol: string, data: YahooResearchResult): DiscoveryCandidate | null => {
    const closes = data.history.closes;
    const volumes = data.history.volumes;
    const price = data.price ?? closes.at(-1);
    if (price === undefined || closes.length < 126 || data.technicals.ma50 === null || data.technicals.ma200 === null) return null;
    const averageVolume = data.technicals.averageVolume20 ?? 0;
    const peakRecentVolume = Math.max(...volumes.slice(-20), averageVolume);
    const dailyMoves = closes.slice(-61).slice(1).map((close, index) => Math.abs(percentChange(close, closes.slice(-61)[index])));
    const baseline3Month = closes.at(-64);
    const baseline6Month = closes.at(-127);
    return {
        symbol,
        name: data.name ?? symbol,
        price,
        momentum3MonthPercent: percentChange(price, baseline3Month),
        momentum6MonthPercent: percentChange(price, baseline6Month),
        momentum3MonthAvailable: hasMomentumBaseline(baseline3Month),
        momentum6MonthAvailable: hasMomentumBaseline(baseline6Month),
        distanceFromMa50Percent: percentChange(price, data.technicals.ma50),
        averageDollarVolume: Math.round(averageVolume * price),
        volumeSpikeRatio: averageVolume === 0 ? 0 : Number((peakRecentVolume / averageVolume).toFixed(1)),
        maxDailyMovePercent: Number(Math.max(...dailyMoves, 0).toFixed(1)),
        annualizedVolatilityPercent: annualizedVolatility(closes),
        aboveMa50: price > data.technicals.ma50,
        aboveMa200: price > data.technicals.ma200,
    };
};

type DiscoveryObservation<T> = {
    readonly candidate: T;
    readonly coversRanking: boolean;
};

type ScanQuote = Pick<YahooResearchResult, 'observedAt' | 'currency' | 'splitDates' | 'splitCoverage'>;
type ScanObservation = DiscoveryObservation<DiscoveryResult> & { readonly quote: ScanQuote };

function missingTechnicalRiskChecks(candidate: DiscoveryCandidate, data: YahooResearchResult): readonly DiscoveryTechnicalRiskKey[] {
    const missing: DiscoveryTechnicalRiskKey[] = [];
    // A chart point can be omitted for a missing OHLC value. Its indicator window can then reach an older session.
    const hasDatedChartWindow = (length: number, hasVolume = false) => {
        const observations = data.history.observations?.slice(-length);
        const points = data.chart.points.slice(-length);
        return observations?.length === length && points.length === length && points.every(({ time, volume }, index) =>
            time === observations[index].date && (!hasVolume || (volume !== null && volume >= 0)));
    };
    const averageVolume = data.technicals.averageVolume20;
    const hasVolumeEvidence = averageVolume !== null && hasDatedChartWindow(20, true);
    const positivePrice = candidate.price > 0;
    if (!hasVolumeEvidence || !positivePrice || data.currency !== 'USD') missing.push('averageDollarVolume');
    if (!hasVolumeEvidence || (averageVolume ?? 0) <= 0) missing.push('volumeSpikeRatio');

    // The score uses numeric closes, while the dated observations retain gaps in the provider window.
    const hasCloseWindow = (length: number) => {
        const recentCloses = data.history.observations?.slice(-length);
        return recentCloses?.length === length && recentCloses.every(({ close }) => close !== null && close > 0);
    };
    const chartMa50 = data.chart.points.at(-1)?.ma50;
    if (!positivePrice || (data.technicals.ma50 ?? 0) <= 0 || !hasCloseWindow(50)
        || (chartMa50 != null && !hasDatedChartWindow(50))) missing.push('distanceFromMa50Percent');
    if (!hasCloseWindow(61)) missing.push('maxDailyMovePercent', 'annualizedVolatilityPercent');
    return missing;
}

const scanBatch = async (symbols: readonly string[]): Promise<readonly (ScanObservation | null)[]> =>
    Promise.all(symbols.map(async (symbol) => {
        try {
            const data = await fetchYahooResearch(symbol, discoveryScanScope.market);
            const candidate = toCandidate(symbol, data);
            if (!candidate) return null;
            const recentBars = data.chart.points.slice(-20);
            const hasRecentVolume = data.technicals.averageVolume20 !== null && recentBars.length === 20
                && recentBars.every(({ volume }) => volume !== null);
            return {
                candidate: {
                    ...scoreDiscoveryCandidate(candidate),
                    riskMissingChecks: missingTechnicalRiskChecks(candidate, data),
                },
                quote: { currency: data.currency, observedAt: data.observedAt, splitDates: data.splitDates, splitCoverage: data.splitCoverage },
                coversRanking: candidate.price > 0 && candidate.momentum3MonthAvailable === true && candidate.momentum6MonthAvailable === true
                    && hasRecentVolume,
            };
        } catch (error) {
            if (error instanceof Error) return null;
            throw error;
        }
    }));

type EnrichedCandidate = DiscoveryResult & Pick<QualityDiscoveryResult,
    'qualityScore' | 'qualityCoverage' | 'discoveryScore' | 'category' | 'qualityReasons' | 'sector' | 'sectorRelativeStrengthPercent' | 'earlyTrendStage' | 'valuation'>;

const enrichCandidate = async (candidate: DiscoveryResult, scanned: readonly DiscoveryResult[], quote?: ScanQuote): Promise<DiscoveryObservation<EnrichedCandidate>> => {
    const sector = sectorForSymbol(candidate.symbol);
    const sectorRelativeStrengthPercent = sectorRelativeStrength(candidate.symbol, candidate.momentum3MonthPercent, scanned);
    try {
        const fundamentals = await fetchSecFundamentals(candidate.symbol);
        const balance = alignedBalanceSheet(fundamentals);
        const quality = scoreDiscoveryQuality(fundamentals, candidate.trendScore, balance ? null : fundamentals.balanceSheet?.netCashGap ?? 'basis');
        const shares = selectSecValuationShares(fundamentals, quote ?? null);
        const valuation = calculateValuation({
            price: quote?.currency === 'USD' ? candidate.price : null,
            shares: shares.count,
            annualRevenue: fundamentals.annualRevenue,
            annualNetIncome: fundamentals.annualNetIncome,
            freeCashFlow: fundamentals.freeCashFlow,
            netCash: balance?.netCash ?? null,
        });
        return {
            candidate: {
                ...candidate,
                qualityScore: quality.score,
                qualityCoverage: quality.coverage,
                discoveryScore: discoveryScoreBreakdown(candidate.trendScore, quality.score).total,
                category: quality.category,
                qualityReasons: quality.reasons,
                sector,
                sectorRelativeStrengthPercent,
                earlyTrendStage: classifyEarlyTrend(candidate),
                valuation: {
                    guardrail: classifyValuation(valuation),
                    ...(valuation.marketCap !== null && shares.provenance && { secShare: shares.provenance }),
                    priceEarnings: valuation.priceEarnings,
                    priceSales: valuation.priceSales,
                    freeCashFlowYieldPercent: valuation.freeCashFlowYieldPercent,
                },
            },
            coversRanking: balance !== null && quality.coverage.availableCount === quality.coverage.checks.length,
        };
    } catch (error) {
        if (!(error instanceof Error)) throw error;
        const quality = scoreDiscoveryQuality(null, candidate.trendScore);
        return {
            candidate: {
                ...candidate,
                qualityScore: quality.score,
                qualityCoverage: quality.coverage,
                discoveryScore: discoveryScoreBreakdown(candidate.trendScore, quality.score).total,
                category: quality.category,
                qualityReasons: quality.reasons,
                sector,
                sectorRelativeStrengthPercent,
                earlyTrendStage: classifyEarlyTrend(candidate),
                valuation: { guardrail: 'unavailable', priceEarnings: null, priceSales: null, freeCashFlowYieldPercent: null },
            },
            coversRanking: false,
        };
    }
};

export const getTrendDiscovery = async (onRanked?: (result: DiscoveryResponse) => void): Promise<DiscoveryResponse> => {
    const results: (ScanObservation | null)[] = [];
    for (let index = 0; index < discoveryUniverse.length; index += 6) {
        results.push(...await scanBatch(discoveryUniverse.slice(index, index + 6)));
    }
    const observations = results.filter((result) => result !== null);
    const scanned = observations.map(({ candidate }) => candidate);
    const quotes = new Map(observations.map(({ candidate, quote }) => [candidate.symbol, quote]));
    const shortlist = scanned
        .filter((candidate) => candidate.price >= 5 && candidate.averageDollarVolume >= 20_000_000 && candidate.risk !== 'high')
        .sort((left, right) => right.trendScore - left.trendScore)
        .slice(0, 25);
    const earlyShortlist = scanned
        .filter((candidate) => {
            const stage = classifyEarlyTrend(candidate);
            return stage === 'emerging' || stage === 'confirmed';
        })
        .sort((left, right) => right.trendScore - left.trendScore)
        .slice(0, 8);
    const enrichmentPool = [...shortlist, ...earlyShortlist.filter((candidate) => !shortlist.some((leader) => leader.symbol === candidate.symbol))];
    const enrichment: DiscoveryObservation<EnrichedCandidate>[] = [];
    for (let index = 0; index < enrichmentPool.length; index += 3) {
        enrichment.push(...await Promise.all(enrichmentPool.slice(index, index + 3).map((candidate) => enrichCandidate(candidate, scanned, quotes.get(candidate.symbol)))));
    }
    const enriched = enrichment.map(({ candidate }) => candidate);
    const leaderSymbols = new Set(shortlist.map((candidate) => candidate.symbol));
    const ranked = rankDiscoveryTiers(enriched.filter((candidate) => leaderSymbols.has(candidate.symbol)));
    const generatedAt = new Date().toISOString();
    const historyWarning = 'Discovery history storage is unavailable; current rankings are still live.';
    let historyUnavailable = false;
    const history = await listDiscoverySnapshots().catch((error): readonly [] => {
        if (!(error instanceof Error)) throw error;
        historyUnavailable = true;
        return [];
    });
    const candidates: QualityDiscoveryResult[] = ranked.leaders.map((candidate, index) => ({
        ...candidate,
        ...calculateHistorySignals(candidate.symbol, candidate.discoveryScore, index + 1, generatedAt, discoveryScanScope, history),
        catalyst: null,
        ownership: null,
    }));
    const contenders: DiscoveryContender[] = ranked.contenders.map((candidate, index) => ({
        ...candidate,
        ...calculateHistorySignals(candidate.symbol, candidate.discoveryScore, candidates.length + index + 1, generatedAt, discoveryScanScope, history),
        catalyst: null,
        ownership: null,
        contenderReason: describeContender(candidate),
    }));
    const emergingCandidates: QualityDiscoveryResult[] = enriched
        .filter((candidate) => (candidate.earlyTrendStage === 'emerging' || candidate.earlyTrendStage === 'confirmed')
            && candidate.category !== 'fundamentally unsupported')
        .sort((left, right) => (left.earlyTrendStage === 'emerging' ? 0 : 1) - (right.earlyTrendStage === 'emerging' ? 0 : 1)
            || right.discoveryScore - left.discoveryScore)
        .slice(0, 8)
        .map((candidate, index) => ({
            ...candidate,
            ...calculateHistorySignals(candidate.symbol, candidate.discoveryScore, index + 1, generatedAt, discoveryScanScope, history, 'earlyCandidates'),
            catalyst: null,
            ownership: null,
        }));
    const currentPrices = new Map(scanned.map((candidate) => [candidate.symbol, candidate.price]));
    const performance = [
        calculateCohortPerformance('1D', snapshotForPeriod(generatedAt, 1, discoveryScanScope, history), currentPrices),
        calculateCohortPerformance('1W', snapshotForPeriod(generatedAt, 7, discoveryScanScope, history), currentPrices),
        calculateCohortPerformance('1M', snapshotForPeriod(generatedAt, 30, discoveryScanScope, history), currentPrices),
    ];
    const incompleteEnrichment = new Set(enrichment.filter(({ coversRanking }) => !coversRanking).map(({ candidate }) => candidate.symbol));
    const unconfirmedCount = enriched.filter((candidate) => candidate.category === 'unconfirmed').length;
    const scannedSymbols = scanned.map(({ symbol }) => symbol);
    const coveredCandidates = observations.filter(({ candidate, coversRanking }) => coversRanking && !incompleteEnrichment.has(candidate.symbol))
        .map(({ candidate: { symbol, risk } }) => ({ symbol, risk, sector: sectorForSymbol(symbol) }));
    const scan: DiscoveryScanMetadata = {
        scope: discoveryScanScope,
        coveredSymbols: coveredCandidates.map(({ symbol }) => symbol),
        filterEvidence: coveredCandidates,
    };
    const scanComparison = selectDiscoveryScanComparison(generatedAt, scan, history);
    const rankHistory = selectDiscoveryRankHistory(generatedAt, scan, history);
    const rankingWarnings = [
        scanned.length < discoveryUniverse.length ? `${discoveryUniverse.length - scanned.length} symbols were unavailable and excluded.` : null,
        unconfirmedCount > 0 ? `${unconfirmedCount} shortlisted symbols could not be confirmed with SEC fundamentals.` : null,
    ].filter((warning): warning is string => warning !== null);
    const rankedResponse: DiscoveryResponse = {
        generatedAt,
        rankingVersion: discoveryScanScope.rankingVersion,
        universeSize: discoveryUniverse.length,
        scannedCount: scanned.length,
        scanCoverage: { universe: scan.scope.universe, checkedSymbols: scan.coveredSymbols },
        candidates,
        contenders,
        emergingCandidates,
        performance,
        historySnapshotCount: history.length,
        scanComparison,
        rankHistory,
        warnings: historyUnavailable ? [...rankingWarnings, historyWarning] : rankingWarnings,
    };
    onRanked?.(rankedResponse);

    const catalystSymbols = [...new Set([...ranked.leaders, ...ranked.contenders, ...earlyShortlist].map((candidate) => candidate.symbol))];
    const ownershipCandidates = catalystSymbols.slice(0, 28);
    const ownershipBatch = await Promise.all(ownershipCandidates.map(async (symbol) => {
        try {
            return { symbol, ownership: await fetchInstitutionalOwnership(symbol) };
        } catch (error) {
            if (!(error instanceof Error)) throw error;
            return { symbol, ownership: null };
        }
    }));
    const ownershipResults = new Map(ownershipBatch.map(({ symbol, ownership }) => [symbol, ownership]));
    const ownershipUnavailableCount = ownershipBatch.filter(({ ownership }) => ownership === null).length;
    let catalysts: ReadonlyMap<string, DiscoveryCatalyst> = new Map();
    let catalystWarning: string | null = null;
    try {
        catalysts = new Map(await fetchUpcomingCatalysts(catalystSymbols));
    } catch (error) {
        if (!(error instanceof Error)) throw error;
        catalystWarning = DISCOVERY_EARNINGS_UNAVAILABLE_WARNING;
    }
    const withEnrichment = <T extends QualityDiscoveryResult>(candidate: T): T => ({
        ...candidate,
        catalyst: catalysts.get(candidate.symbol) ?? null,
        ownership: ownershipResults.get(candidate.symbol) ?? null,
    });
    const completedCandidates = candidates.map(withEnrichment);
    const completedContenders = contenders.map(withEnrichment);
    const completedEarly = emergingCandidates.map(withEnrichment);
    let historySnapshotCount = history.length;
    try {
        await saveDiscoverySnapshot(generatedAt, [...completedCandidates, ...completedContenders], completedEarly, scannedSymbols, scan);
    } catch (error) {
        if (!(error instanceof Error)) throw error;
        historyUnavailable = true;
        historySnapshotCount = 0;
    }
    const enrichmentWarnings = [
        historyUnavailable ? historyWarning : null,
        catalystWarning,
        ownershipUnavailableCount > 0 ? `${ownershipUnavailableCount} candidates have no current institutional-ownership coverage.` : null,
    ].filter((warning): warning is string => warning !== null);
    return {
        ...rankedResponse,
        candidates: completedCandidates,
        contenders: completedContenders,
        emergingCandidates: completedEarly,
        historySnapshotCount,
        warnings: [...rankingWarnings, ...enrichmentWarnings],
    };
};
