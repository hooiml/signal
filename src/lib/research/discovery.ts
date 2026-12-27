import type { DiscoveryCandidate, DiscoveryCatalyst, DiscoveryContender, DiscoveryResponse, DiscoveryResult, DiscoveryTechnicalRiskKey, QualityDiscoveryResult } from '../types/research-discovery';
import { DISCOVERY_EARNINGS_UNAVAILABLE_WARNING } from '../types/research-discovery';
import { scoreDiscoveryQuality } from './discovery-quality';
import { discoveryScoreBreakdown, scoreDiscoveryCandidate } from './discovery-score';
import { calculateCohortPerformance, calculateHistorySignals, DISCOVERY_RANKING_VERSION, selectDiscoveryDailyChanges, selectDiscoveryRankHistory, selectDiscoveryRankTimeline, selectDiscoveryScanComparison, snapshotForPeriod, type DiscoveryScanMetadata } from './discovery-history';
import { captureDiscoverySession } from './discovery-sessions';
import { sectorForSymbol, sectorRelativeStrength } from './discovery-sectors';
import { listDiscoverySnapshots, saveDiscoverySnapshot } from './discovery-store';
import { assessDiscoveryTrend, classifyEarlyTrend, classifyValuation } from './discovery-opportunity';
import { describeContender, describeRankCutoff, rankDiscoveryTiers } from './discovery-ranking';
import { nearTermCatalyst } from './discovery-screen';
import { calculateValuation, selectSecValuationShares } from './valuation';
import { alignedBalanceSheet } from './balance-sheet';
import { earningsCoverageWarning, fetchUpcomingCatalysts } from './catalysts';
import { fetchInstitutionalOwnership } from './institutional-ownership';
import { discoveryUniverse } from './discovery-universe';
import { createScanSecReader, type fetchSecFundamentals } from './sec-edgar';
import { fetchYahooResearch, recoverYahooSplits, YahooChartRequestError, type YahooResearchResult } from './yahoo-research';

const discoveryScanScope: DiscoveryScanMetadata['scope'] = {
    market: 'US',
    universe: discoveryUniverse,
    // Bump when eligibility, ranking rules, or the meaning of the recorded filter inputs changes.
    rankingVersion: DISCOVERY_RANKING_VERSION,
};

const chartBudgetMs = 14_000;
const secBudgetMs = 12_000;
const historyReadBudgetMs = 8_000;
const historyRankWaitMs = 2_500;
const historyWriteBudgetMs = 3_000;
const ownershipBudgetMs = 10_000;
const dayMs = 86_400_000;

async function withinBudget<T>(milliseconds: number, work: (signal: AbortSignal) => Promise<T>, fallback: () => T): Promise<T> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<T>((resolve) => {
        timer = setTimeout(() => {
            controller.abort();
            resolve(fallback());
        }, milliseconds);
    });
    try {
        return await Promise.race([work(controller.signal), timeout]);
    } finally {
        clearTimeout(timer);
    }
}

async function collectObservations<T, R>(
    inputs: readonly T[],
    concurrency: number,
    milliseconds: number,
    observe: (input: T, signal: AbortSignal) => Promise<R>,
): Promise<ReadonlyMap<T, R>> {
    const observations = new Map<T, R>();
    let cursor = 0;
    return withinBudget<ReadonlyMap<T, R>>(milliseconds, async (signal) => {
        await Promise.all(Array.from({ length: Math.min(concurrency, inputs.length) }, async () => {
            while (!signal.aborted && cursor < inputs.length) {
                const input = inputs[cursor++];
                const observation = await observe(input, signal);
                if (!signal.aborted) observations.set(input, observation);
            }
        }));
        return observations;
    }, () => observations);
}

const percentChange = (current: number, prior: number | undefined): number =>
    prior === undefined || prior === 0 ? 0 : Number((((current - prior) / prior) * 100).toFixed(1));

const hasMomentumBaseline = (prior: number | undefined): boolean => prior !== undefined && Number.isFinite(prior) && prior > 0;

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

const toCandidate = (symbol: string, data: YahooResearchResult, today: number): DiscoveryCandidate | null => {
    const closes = data.history.closes;
    const volumes = data.history.volumes;
    const price = data.price ?? closes.at(-1);
    const lastObservation = data.history.observations?.at(-1);
    const chartAge = today - Date.parse(lastObservation?.date ?? '');
    const quoteAge = today - Date.parse(data.observedAt?.slice(0, 10) ?? '');
    if (data.currency !== 'USD' || price === undefined || price <= 0 || closes.length < 200
        || data.technicals.ma50 === null || data.technicals.ma50 <= 0 || data.technicals.ma200 === null || data.technicals.ma200 <= 0
        || !Number.isFinite(chartAge) || chartAge < 0 || chartAge > 7 * dayMs
        || !Number.isFinite(quoteAge) || quoteAge < 0 || quoteAge > 7 * dayMs) return null;
    const averageVolume = data.technicals.averageVolume20 ?? 0;
    const peakRecentVolume = Math.max(...volumes.slice(-20), averageVolume);
    const dailyMoves = closes.slice(-61).slice(1).map((close, index) => Math.abs(percentChange(close, closes.slice(-61)[index])));
    const start3Month = data.history.observations?.at(-64);
    const baseline3Month = start3Month?.close ?? undefined;
    const baseline6Month = data.history.observations?.at(-127)?.close ?? undefined;
    if (!hasMomentumBaseline(baseline3Month) || !hasMomentumBaseline(baseline6Month)) return null;
    return {
        symbol,
        name: data.name ?? symbol,
        price,
        priceObservedAt: data.observedAt ?? undefined,
        momentum3MonthPercent: percentChange(price, baseline3Month),
        ...(start3Month && baseline3Month !== undefined && lastObservation && data.scanPriceBasis
            && data.observedAt?.slice(0, 10) === lastObservation.date
            && (data.scanPriceBasis === 'quote' || lastObservation.close === price) && {
            momentum3MonthBasis: {
                start: start3Month.date, startClose: baseline3Month,
                end: lastObservation.date, endpoint: data.scanPriceBasis,
            },
        }),
        momentum6MonthPercent: percentChange(price, baseline6Month),
        momentum3MonthAvailable: true,
        momentum6MonthAvailable: true,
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
    readonly exclusionReason?: string;
};

type ScanQuote = Pick<YahooResearchResult, 'observedAt' | 'currency' | 'splitDates' | 'splitCoverage' | 'splitRequest'>
    & { readonly chartDate?: string; readonly previousDate?: string }
    & Pick<QualityDiscoveryResult['valuation'], 'splitSource'>;
type ScanObservation = { readonly candidate: DiscoveryResult; readonly quote: ScanQuote; readonly averages: Pick<YahooResearchResult['technicals'], 'ma50' | 'ma200'> };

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

async function readScanQuote(symbol: string, signal: AbortSignal): Promise<YahooResearchResult> {
    try {
        return await fetchYahooResearch(symbol, discoveryScanScope.market, signal, '5y', 'shortlist');
    } catch (error) {
        const retryable = error instanceof YahooChartRequestError ? error.status >= 500 && error.status <= 599
            : error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError');
        if (signal.aborted || !retryable) throw error;
        await new Promise((resolve) => setTimeout(resolve, 300));
        signal.throwIfAborted();
        return fetchYahooResearch(symbol, discoveryScanScope.market, signal, '5y', 'shortlist');
    }
}

async function scanSymbol(symbol: string, today: number, signal: AbortSignal): Promise<ScanObservation | null> {
    try {
        const data = await readScanQuote(symbol, signal);
        const candidate = toCandidate(symbol, data, today);
        if (!candidate) return null;
        const riskMissingChecks = missingTechnicalRiskChecks(candidate, data);
        if (riskMissingChecks.length !== 0) return null;
        return {
            candidate: { ...scoreDiscoveryCandidate(candidate), riskMissingChecks },
            averages: { ma50: data.technicals.ma50, ma200: data.technicals.ma200 },
            quote: { currency: data.currency, observedAt: data.observedAt, splitDates: data.splitDates,
                chartDate: data.history.observations?.at(-1)?.date, previousDate: data.history.observations?.at(-2)?.date,
                splitCoverage: data.splitCoverage, splitRequest: data.splitRequest },
        };
    } catch (error) {
        if (!(error instanceof Error)) throw error;
        return null;
    }
}

type EnrichedCandidate = DiscoveryResult & Pick<QualityDiscoveryResult,
    'qualityScore' | 'qualityCoverage' | 'discoveryScore' | 'category' | 'qualityReasons' | 'sector' | 'sectorRelativeStrengthPercent' | 'earlyTrendStage' | 'valuation'>;

const withTrendContext = (candidate: DiscoveryResult, scanned: readonly DiscoveryResult[]) => ({
    ...candidate,
    sector: sectorForSymbol(candidate.symbol),
    sectorRelativeStrengthPercent: sectorRelativeStrength(candidate.symbol, candidate.momentum3MonthPercent, scanned),
    earlyTrendStage: classifyEarlyTrend(candidate),
});
type ContextualCandidate = ReturnType<typeof withTrendContext>;

const withoutFundamentals = (candidate: ContextualCandidate): DiscoveryObservation<EnrichedCandidate> => {
    const quality = scoreDiscoveryQuality(null, candidate.trendScore);
    return {
        candidate: {
            ...candidate,
            qualityScore: quality.score,
            qualityCoverage: quality.coverage,
            discoveryScore: discoveryScoreBreakdown(candidate.trendScore, quality.score).total,
            category: quality.category,
            qualityReasons: quality.reasons,
            valuation: { guardrail: 'unavailable', gap: 'sec-unavailable', priceEarnings: null, priceSales: null, freeCashFlowYieldPercent: null },
        },
        coversRanking: false,
    };
};

const enrichCandidate = (candidate: ContextualCandidate, fundamentals: Awaited<ReturnType<typeof fetchSecFundamentals>>,
    quote?: ScanQuote): DiscoveryObservation<EnrichedCandidate> => {
    try {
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
                valuation: {
                    guardrail: classifyValuation(valuation),
                    ...(shares.gap && { gap: shares.gap }),
                    ...(quote?.splitSource && { splitSource: quote.splitSource }),
                    ...(valuation.marketCap !== null && shares.provenance && { secShare: shares.provenance }),
                    priceEarnings: valuation.priceEarnings,
                    priceSales: valuation.priceSales,
                    freeCashFlowYieldPercent: valuation.freeCashFlowYieldPercent,
                },
            },
            coversRanking: balance !== null && quality.coverage.availableCount === quality.coverage.checks.length,
            exclusionReason: quality.exclusionReason,
        };
    } catch (error) {
        if (!(error instanceof Error)) throw error;
        return withoutFundamentals(candidate);
    }
};

export const getTrendDiscovery = async (onRanked?: (result: DiscoveryResponse) => void): Promise<DiscoveryResponse> => {
    const today = Date.parse(new Date().toISOString().slice(0, 10));
    // Give a cold database the overlapping chart and SEC time, but never
    // spend that entire allowance waiting once the rankings are ready.
    const historyController = new AbortController();
    const readHistory = listDiscoverySnapshots(AbortSignal.any([
        historyController.signal, AbortSignal.timeout(historyReadBudgetMs),
    ]), discoveryScanScope).catch(() => null);
    const attempted = new Set<string>();
    const results = await collectObservations(discoveryUniverse, 8, chartBudgetMs, (symbol, signal) => {
        attempted.add(symbol);
        return scanSymbol(symbol, today, signal);
    });
    const observations = discoveryUniverse.flatMap((symbol) => results.get(symbol) ?? []);
    if (observations.length === 0) {
        historyController.abort();
        throw new Error('Trend discovery is temporarily unavailable. No symbols returned usable price and trading data.');
    }
    const scanned = observations.map(({ candidate }) => candidate);
    const missingSymbols = discoveryUniverse.filter((symbol) => !results.get(symbol));
    const timedOut = missingSymbols.filter(symbol => attempted.has(symbol) && !results.has(symbol));
    const skipped = missingSymbols.filter(symbol => !attempted.has(symbol));
    const quotes = new Map(observations.map(({ candidate, quote }) => [candidate.symbol, quote]));
    const assessed = observations.map(({ candidate, averages }) => ({
        candidate: withTrendContext(candidate, scanned),
        ...assessDiscoveryTrend(candidate, averages),
    })).sort((left, right) => right.candidate.trendScore - left.candidate.trendScore);
    const trending = assessed.filter(({ trend }) => trend === 'trending').map(({ candidate }) => candidate);
    const shortlist = trending.slice(0, 25);
    const recoveryShortlist = assessed.filter(({ trend }) => trend === 'recovery').slice(0, 10).map(({ candidate }) => candidate);
    const earlyStageOrder = (candidate: ContextualCandidate) => candidate.earlyTrendStage === 'emerging' ? 0 : 1;
    const earlyShortlist = trending.filter(({ earlyTrendStage }) => earlyTrendStage === 'emerging' || earlyTrendStage === 'confirmed')
        .sort((left, right) => earlyStageOrder(left) - earlyStageOrder(right)).slice(0, 12);
    const pool = new Set<ContextualCandidate>();
    // Interleave the lists so a slow SEC phase can make progress on each list before the deadline.
    for (let index = 0; index < Math.max(shortlist.length, earlyShortlist.length, recoveryShortlist.length); index++) {
        for (const candidate of [shortlist[index], earlyShortlist[index], recoveryShortlist[index]]) {
            if (candidate) pool.add(candidate);
        }
    }
    // Optional history cannot consume SEC workers or delay individual ranking inputs.
    const pending = [...pool].flatMap(({ symbol }) => quotes.get(symbol)?.splitRequest ?? []);
    const readFundamentals = createScanSecReader();
    const [fundamentals, recovered] = await Promise.all([
        collectObservations([...pool], 3, secBudgetMs, candidate => readFundamentals(candidate.symbol).catch(() => null)),
        collectObservations(pending, 4, 6_500, recoverYahooSplits),
    ]);
    const enriched = new Map([...pool].map(candidate => {
        const facts = fundamentals.get(candidate);
        const quote = quotes.get(candidate.symbol);
        const history = quote?.splitRequest && recovered.get(quote.splitRequest);
        const resolved = quote && history ? { ...quote, splitDates: history.splitDates, splitCoverage: history.splitCoverage,
            splitSource: 'source' in history.splits ? history.splits.source : undefined } : quote;
        return [candidate, facts ? enrichCandidate(candidate, facts, resolved) : withoutFundamentals(candidate)];
    }));
    const enrichedCandidates = (list: readonly ContextualCandidate[]) => list.map((candidate) =>
        (enriched.get(candidate) ?? withoutFundamentals(candidate)).candidate);
    const ranked = rankDiscoveryTiers(enrichedCandidates(shortlist));
    const generatedAt = new Date().toISOString();
    const storedHistory = await withinBudget(historyRankWaitMs, () => readHistory, () => {
        historyController.abort();
        return null;
    });
    const history = storedHistory?.filter(snapshot => !snapshot.timelineOnly) ?? [];
    const rankedRow = (candidate: EnrichedCandidate, index: number, list?: 'earlyCandidates' | 'recoveryCandidates'): QualityDiscoveryResult => ({
        ...candidate,
        ...calculateHistorySignals(candidate.symbol, candidate.discoveryScore, index + 1, generatedAt, discoveryScanScope, history, list),
        catalyst: null,
        ownership: null,
    });
    const candidates = ranked.leaders.map((candidate, index) => rankedRow(candidate, index));
    const contenders: DiscoveryContender[] = ranked.contenders.map((candidate, index) => ({
        ...rankedRow(candidate, candidates.length + index),
        contenderReason: describeContender(candidate),
    }));
    const unrankedReasons: Record<string, string> = {};
    const displayed = [...ranked.leaders, ...ranked.contenders];
    const lastDisplayed = displayed.at(-1);
    const lastShortlisted = shortlist.at(-1);
    for (const { candidate, reason } of assessed) {
        const review = enriched.get(candidate);
        if (reason) unrankedReasons[candidate.symbol] = reason;
        else if (lastShortlisted && !shortlist.includes(candidate)) {
            unrankedReasons[candidate.symbol] = describeRankCutoff('trend', candidate.trendScore, lastShortlisted.trendScore, shortlist.length);
        } else if (review?.exclusionReason) unrankedReasons[candidate.symbol] = review.exclusionReason;
        else if (review && lastDisplayed && !displayed.includes(review.candidate)) {
            unrankedReasons[candidate.symbol] = describeRankCutoff('combined', review.candidate.discoveryScore, lastDisplayed.discoveryScore, displayed.length);
        }
    }
    const eligibleScoreOrder = (list: readonly ContextualCandidate[]) => enrichedCandidates(list)
        .filter((candidate) => candidate.category !== 'fundamentally unsupported')
        .sort((left, right) => right.discoveryScore - left.discoveryScore);
    const emergingCandidates = eligibleScoreOrder(earlyShortlist)
        .sort((left, right) => earlyStageOrder(left) - earlyStageOrder(right)).slice(0, 8)
        .map((candidate, index) => rankedRow(candidate, index, 'earlyCandidates'));
    const recoveryCandidates = eligibleScoreOrder(recoveryShortlist).slice(0, 8)
        .map((candidate, index) => rankedRow(candidate, index, 'recoveryCandidates'));
    const currentPrices = new Map(scanned.map((candidate) => [candidate.symbol, candidate.price]));
    const performance = [
        calculateCohortPerformance('1D', snapshotForPeriod(generatedAt, 1, discoveryScanScope, history), currentPrices),
        calculateCohortPerformance('1W', snapshotForPeriod(generatedAt, 7, discoveryScanScope, history), currentPrices),
        calculateCohortPerformance('1M', snapshotForPeriod(generatedAt, 30, discoveryScanScope, history), currentPrices),
    ];
    const incompleteEnrichment = new Set([...enriched.values()].filter(({ coversRanking }) => !coversRanking).map(({ candidate }) => candidate.symbol));
    const scannedSymbols = scanned.map(({ symbol }) => symbol);
    const coveredCandidates = scanned.filter(({ symbol }) => !incompleteEnrichment.has(symbol))
        .map(({ symbol, risk }) => ({ symbol, risk, sector: sectorForSymbol(symbol) }));
    const scan: DiscoveryScanMetadata = {
        scope: discoveryScanScope,
        session: captureDiscoverySession(generatedAt, quotes, [...candidates, ...contenders, ...emergingCandidates, ...recoveryCandidates]),
        coveredSymbols: coveredCandidates.map(({ symbol }) => symbol),
        filterEvidence: coveredCandidates,
    };
    const scanComparison = selectDiscoveryScanComparison(generatedAt, scan, history, scannedSymbols);
    const rankHistory = selectDiscoveryRankHistory(generatedAt, scan, history);
    const rankingWarnings = [
        storedHistory === null ? 'Discovery history could not be loaded. Current rankings are still live.' : null,
        missingSymbols.length > 0 ? `The ranking excludes ${missingSymbols.length} of ${discoveryUniverse.length} symbols with missing price or trading data.` : null,
        timedOut.length ? `Price requests still pending at the scan deadline: ${timedOut.join(', ')}.` : null,
        skipped.length ? `Not checked before the scan deadline: ${skipped.join(', ')}.` : null,
        incompleteEnrichment.size > 0 ? `SEC ranking evidence is incomplete for ${incompleteEnrichment.size} shortlisted symbols.` : null,
    ].filter((warning): warning is string => warning !== null);
    const rankedResponse: DiscoveryResponse = {
        generatedAt,
        rankingVersion: discoveryScanScope.rankingVersion,
        universeSize: discoveryUniverse.length,
        scannedCount: scanned.length,
        scanCoverage: { universe: scan.scope.universe, checkedSymbols: scan.coveredSymbols, missingSymbols, partialSymbols: [...incompleteEnrichment], unrankedReasons },
        candidates,
        contenders,
        emergingCandidates,
        recoveryCandidates,
        performance,
        historySnapshotCount: history.length,
        scanComparison,
        dailyChanges: selectDiscoveryDailyChanges(generatedAt, scan, history),
        rankHistory,
        warnings: rankingWarnings,
    };
    onRanked?.(rankedResponse);

    const catalystSymbols = [...new Set([...candidates, ...contenders, ...emergingCandidates, ...recoveryCandidates].map(({ symbol }) => symbol))];
    const readOwnership = collectObservations(catalystSymbols, 8, ownershipBudgetMs, async (symbol) => {
        try {
            return await fetchInstitutionalOwnership(symbol);
        } catch (error) {
            if (!(error instanceof Error)) throw error;
            return null;
        }
    });
    const readCatalysts = withinBudget(ownershipBudgetMs, async () => {
        try {
            const result = await fetchUpcomingCatalysts(catalystSymbols, 90, new Date(generatedAt));
            return { catalysts: result.catalysts, warning: earningsCoverageWarning(result.coverage) };
        } catch (error) {
            if (!(error instanceof Error)) throw error;
            return null;
        }
    }, () => null);
    const [ownershipResults, catalystResult] = await Promise.all([readOwnership, readCatalysts]);
    const catalysts: ReadonlyMap<string, DiscoveryCatalyst> = catalystResult?.catalysts ?? new Map();
    const ownershipUnavailableCount = catalystSymbols.filter((symbol) => !ownershipResults.get(symbol)).length;
    const withEnrichment = <T extends QualityDiscoveryResult>(candidate: T): T => ({
        ...candidate,
        catalyst: nearTermCatalyst(catalysts.get(candidate.symbol) ?? null, generatedAt),
        nextEarnings: catalysts.get(candidate.symbol) ?? null,
        ownership: ownershipResults.get(candidate.symbol) ?? null,
    });
    const historySaved = await withinBudget(historyWriteBudgetMs, (signal) =>
        saveDiscoverySnapshot(generatedAt, [...candidates, ...contenders], emergingCandidates, scannedSymbols, scan, recoveryCandidates, signal)
            .then(() => true, () => false), () => false);
    const enrichmentWarnings = [
        !historySaved ? 'Could not confirm that this scan was saved to Discovery history.' : null,
        catalystResult ? catalystResult.warning : DISCOVERY_EARNINGS_UNAVAILABLE_WARNING,
        ownershipUnavailableCount > 0 ? `${ownershipUnavailableCount} candidates have no current institutional-ownership coverage.` : null,
    ].filter((warning): warning is string => warning !== null);
    return {
        ...rankedResponse,
        rankTimeline: storedHistory ? selectDiscoveryRankTimeline(generatedAt, scan, storedHistory) : undefined,
        candidates: candidates.map(withEnrichment),
        contenders: contenders.map(withEnrichment),
        emergingCandidates: emergingCandidates.map(withEnrichment),
        recoveryCandidates: recoveryCandidates.map(withEnrichment),
        warnings: [...rankingWarnings, ...enrichmentWarnings],
    };
};
