import { fetchVIX, fetchIndicesWithChart, fetchQuotes, fetchHistoricalCurrencyVol, MarketData as YahooMarketData } from '@/lib/yahoo-finance';
import { fetchMultipleSubreddits, getRedditOAuthConfiguration, RedditPost } from '@/lib/reddit';
import { fetchMarketNews, NewsItem } from '@/lib/rss-feeds';
import { fetchTrendingTwits, calculateStockTwitsSentiment, isStockTwitsEnabled, StockTwit } from '@/lib/stocktwits';
import { calculateSentimentScore, getScoreDescription, SentimentOutput } from '@/lib/sentiment-calculator';
import { combineAvailableSentiment } from '@/lib/social-sentiment';
import { sql } from '@/lib/db';
import { calculateCompositeScoreV2 } from './sentiment-calculator-v2';
import { IndicatorData, MarketSignal, SignalSnapshotPersistence, SignalTier } from './types/signal-v2';
import { getLatestInstitutionalData } from './institutional-service';
import { BuffettIndicatorData, fetchBuffettIndicator, fetchCboePutCallRatio, fetchNaaimExposure, normalizeKlciTrend, normalizeMyBreadth, normalizeNaaimExposure, normalizePutCallRatio, NaaimExposureData, PutCallRatioData } from './market-indicators';
import { fetchMarketContext } from './market-context';
import { getIndicatorDisplayName } from './indicator-registry';
import { calculateDriverChanges, parseStoredComponentContributions, parseStoredComponentReadings, parseStoredDriverContributions, reconcileScoreChange } from './signal-change';
import type { MarketContextData } from './types/market-context';
import { getEligibleMyEvidence, getScoredSentimentObservation, getSourceIndicatorCount, isRecentSentimentSample, MY_NEWS_ELIGIBILITY_VERSION, NEWS_SENTIMENT_HEADLINE_LIMIT, newsPublicationTime, redditPublicationTime, shouldEnableSourceIndicator } from './source-indicator';
import { getMarketCalibration } from './market-calibration-service';
import { MARKET_SCORE_MODEL_VERSION } from './market-calibration';
import { recalculateUsScoreV220 } from './market-score-history';
import { normalizeV220Aaii } from './market-score-v220';
import { AURA_CACHE_MAX_AGE_DAYS, isAuraCacheFresh } from './aura-cache';

interface AggregateMarketData {
    vixData: { price: number; change: number } | null;
    fearGauge: { value: number; isFxProxy: boolean; observedAt: Date | null };
    marketIndices: YahooMarketData[];
    popularStocks: YahooMarketData[];
    activeStocks: YahooMarketData[];
    redditPosts: RedditPost[];
    newsItems: NewsItem[];
    socialEvidenceCapturedAt: string;
    stockTwits: StockTwit[];
    putCallRatio: PutCallRatioData | null;
    naaimExposure: NaaimExposureData | null;
    buffettIndicator: BuffettIndicatorData | null;
    marketContext: MarketContextData;
    combinedSentiment: number;
    redditSentiment: number;
    stockTwitsSentiment: number;
    newsSentiment: number;
    sentimentOutput: SentimentOutput;
}

/**
 * Calculate social sentiment from Reddit posts using keyword analysis
 */
export function calculateRedditSentiment(posts: RedditPost[]): number {
    const keywords = (text: string) => {
        const t = text.toLowerCase();
        const bullish = (t.match(/bull|call|moon|buy|long|breakout|rally|surge|soar/g) || []).length;
        const bearish = (t.match(/bear|put|crash|sell|short|dump|plunge|collapse/g) || []).length;
        return bullish - bearish;
    };

    let score = 0;
    posts.forEach(p => {
        // Include both title and post body for deeper sentiment judgement
        score += keywords(p.title + ' ' + (p.selftext || ''));
    });

    // Normalize to -1 to +1, with softer scaling
    return Math.max(-1, Math.min(1, score / 15));
}

export type MarketType = 'US' | 'MY';
type MarketMode = 'standard' | 'contrarian';

type SignalTimingStage = 'providers' | 'core_inputs' | 'sentiment_inputs' | 'aura' | 'institutional' | 'snapshot_previous' | 'snapshot_history' | 'snapshot_write' | 'snapshot' | 'calibration';
export type SignalTimingObserver = (stage: SignalTimingStage, durationMs: number) => void;

async function measureSignalStage<T>(stage: SignalTimingStage, work: () => PromiseLike<T>, onTiming?: SignalTimingObserver): Promise<T> {
    const started = performance.now();
    try {
        return await work();
    } finally {
        onTiming?.(stage, performance.now() - started);
    }
}

interface SnapshotSummaryRow {
    snapshot_date: string;
    composite_score: number;
    tier: SignalTier;
    origin?: 'observed' | 'reconstructed';
    coverage_note?: string | null;
    model_version?: unknown;
    my_news_eligibility_version?: unknown;
    components?: unknown;
    score_drivers?: unknown;
    metadata_snapshot?: { scoring_model_version?: unknown; my_news_eligibility_version?: unknown } | null;
}

export const CONFIG = {
    US: {
        indices: ['^GSPC', '^IXIC', '^DJI', '^RUT'],
        popular: ['NVDA', 'TSLA', 'AAPL', 'MSFT', 'AMZN', 'META', 'GOOGL', 'NFLX', 'AMD', 'AVGO'],
        active: ['PLTR', 'COIN', 'SOFI', 'MARA', 'MSTR', 'GME', 'AMC', 'HOOD', 'ROKU', 'DKNG', 'INTC', 'PYPL', 'JPM', 'BAC'],
        subreddits: ['wallstreetbets', 'stocks', 'investing'],
        stocktwitsLimit: 20
    },
    MY: {
        indices: ['^KLSE'], // FTSE Bursa Malaysia KLCI
        popular: ['1155.KL', '1295.KL', '1023.KL', '5347.KL', '5183.KL', '6033.KL', '4065.KL'], // Maybank, Public, CIMB, Tenaga, PetChem, Digi, KLK
        active: ['7113.KL', '4677.KL', '3182.KL', '5238.KL', '5296.KL', '0166.KL', '5099.KL'], // Top Glove, YTL, Genting, AAX, MR DIY, Inari, AirAsia
        subreddits: ['bursabets', 'malaysianpf'], // Removed r/malaysia (too noisy/political)
        stocktwitsLimit: 10 // Less active for MY
    }
};

/** US reading only. Average one direction per headline so a larger feed cannot saturate a fixed divisor. */
function usHeadlineSentiment(news: NewsItem[], evaluatedAt: number): number {
    let weightedTone = 0;
    let totalWeight = 0;
    let count = 0;
    for (const item of news) {
        const published = newsPublicationTime(item.pubDate);
        if (!isRecentSentimentSample(published, evaluatedAt)) continue;
        const positive = item.title.match(/\b(?:profits?|records?|dividends?|grow\w*|surg\w+|jump\w*|gain\w*|highs?|strong\w*|buy\w*|upgrad\w+|deals?|rall(?:y|ies|ied)|ris(?:e|es|ing)|rose)\b/gi)?.length ?? 0;
        const negative = item.title.match(/\b(?:loss(?:es)?|drop\w*|fall\w*|fell|weak\w*|cuts?|debt|scandals?|crash\w*|lows?|sell\w*|downgrad\w+|risks?|fail\w*|plung\w+|slid(?:e|es|ing)?)\b/gi)?.length ?? 0;
        const weight = 2 ** (-(evaluatedAt - published) / (4 * 3_600_000));
        weightedTone += Math.sign(positive - negative) * weight;
        totalWeight += weight;
        count++;
    }
    return totalWeight ? (weightedTone / totalWeight) * Math.min(1, count / 5) : 0;
}

/** Preserve Malaysia's existing headline and snippet scoring policy. */
export function calculateNewsSentiment(news: NewsItem[]): number {
    const keywords = (text: string) => {
        const t = text.toLowerCase();
        // Weighted keywords for financial news
        const bullish = (t.match(/profit|record|dividend|grow|surge|jump|gain|high|strong|buy|upgrade|deal|agong/g) || []).length;
        const bearish = (t.match(/loss|drop|fall|weak|cut|debt|scandal|crash|low|sell|downgrade|risk|fail|court|suit/g) || []).length;
        return bullish - bearish;
    };

    let score = 0;
    const now = Date.now();

    // Analyze last 10 headlines
    news.slice(0, NEWS_SENTIMENT_HEADLINE_LIMIT).forEach(n => {
        const sentiment = keywords(n.title + (n.contentSnippet || ''));

        // AGE DECAY: Headlines older than 4h lose half their weight. (Quant Audit Recommendation)
        let weight = 1.0;
        if (n.pubDate) {
            const pubDate = new Date(n.pubDate).getTime();
            const ageHours = (now - pubDate) / (1000 * 60 * 60);
            if (ageHours > 0) {
                // Half-life: 4 hours
                weight = Math.pow(2, -(ageHours / 4));
            }
        }

        score += (sentiment * weight);
    });

    // CONFIDENCE ADJUSTMENT: Dampen score if headlines are sparse (Quant Audit Recommendation)
    // Threshold: 5 headlines for 100% confidence.
    const confidence = Math.min(1.0, news.length / 5);
    const finalScore = score * confidence;

    // Normalize: News is usually more neutral, so any signal is significant.
    // Scale slightly more aggressively than reddit.
    return Math.max(-1, Math.min(1, finalScore / 8));
}

/**
 * Step 1a: Fetch CORE market data (Tiered Strategy)
 * - Priority: Indices + Top 4 Popular = Full chart data (sparklines)
 * - Deferred: Rest of stocks = Batch API (fast, no sparklines)
 */
export const fetchCoreMarketData = async (market: MarketType) => {
    const config = CONFIG[market];

    // Split into priority (sparklines) and deferred (batch) groups
    const prioritySymbols = [...config.indices, ...config.popular.slice(0, 4)];
    const deferredSymbols = [...config.popular.slice(4), ...config.active];

    // MY uses local FX volatility first; optional US VIX context has a bounded request budget.
    const vixRequest = market === 'MY'
        ? fetchVIX(AbortSignal.timeout(3_000)).then(data =>
            Number.isFinite(data.price) && data.price > 0 && Number.isFinite(data.change) ? data : null,
        ).catch(error => {
            console.warn('Optional US VIX is unavailable for MY:', error);
            return null;
        })
        : fetchVIX();
    // Fetch independent provider inputs in parallel.
    const [vixData, priorityQuotes, deferredQuotes, myrVol, putCallRatio, naaimExposure, buffettIndicator, marketContext] = await Promise.all([
        vixRequest,
        fetchIndicesWithChart(prioritySymbols),  // Full chart data
        fetchQuotes(deferredSymbols),            // Fast batch (no sparklines)
        market === 'MY' ? fetchHistoricalCurrencyVol('USDMYR=X').catch(error => {
            console.warn('USD/MYR volatility is unavailable:', error);
            return null;
        }) : Promise.resolve(null),
        market === 'US' ? fetchCboePutCallRatio() : Promise.resolve(null),
        market === 'US' ? fetchNaaimExposure() : Promise.resolve(null),
        market === 'US' ? fetchBuffettIndicator() : Promise.resolve(null),
        fetchMarketContext(market)
    ]);

    // Combine and categorize
    const allQuotes = [...priorityQuotes, ...deferredQuotes];
    const indicesData = allQuotes.filter((q: YahooMarketData) => config.indices.includes(q.symbol));
    const popularData = allQuotes.filter((q: YahooMarketData) => config.popular.includes(q.symbol));
    const activeData = allQuotes.filter((q: YahooMarketData) => config.active.includes(q.symbol));

    return { vixData, indicesData, popularData, activeData, config, myrVol, putCallRatio, naaimExposure, buffettIndicator, marketContext };
};

/**
 * Step 1b: Fetch SOCIAL data (Slower - Reddit, RSS, StockTwits)
 */
export const fetchSocialData = async (market: MarketType) => {
    const config = CONFIG[market];

    const [redditPosts, newsItems, stockTwits] = await Promise.all([
        fetchMultipleSubreddits(config.subreddits, 10),
        fetchMarketNews(market, 'sentiment'),
        // StockTwits is only relevant for US market
        market === 'US' ? fetchTrendingTwits(config.stocktwitsLimit) : Promise.resolve([])
    ]) as [RedditPost[], NewsItem[], StockTwit[]];


    return { redditPosts, newsItems, stockTwits };
};

// Different score modes can request identical inputs at once. Never reuse completed reads.
function shareMarketRead<T>(read: (market: MarketType) => Promise<T>) {
    const pending = new Map<MarketType, Promise<T>>();
    return (market: MarketType) => {
        const active = pending.get(market);
        if (active) return active;
        const request = read(market).finally(() => pending.delete(market));
        pending.set(market, request);
        return request;
    };
}

const readCore = shareMarketRead(fetchCoreMarketData);
const readSentiment = shareMarketRead(fetchSocialData);

export const fetchRawMarketData = async (
    market: MarketType,
    enableSocial = true,
    loadSocialData = enableSocial,
    onTiming?: SignalTimingObserver,
): Promise<AggregateMarketData> => {

    // FETCH CORE + SOCIAL IN PARALLEL
    const [coreData, socialData] = await Promise.all([
        measureSignalStage('core_inputs', () => readCore(market), onTiming),
        loadSocialData
            ? measureSignalStage('sentiment_inputs', () => enableSocial
                ? readSentiment(market)
                : readSentiment(market).catch(error => {
                    console.warn('Counterfactual social fetch failed:', error);
                    return { redditPosts: [], newsItems: [], stockTwits: [] };
                }), onTiming)
            : Promise.resolve({ redditPosts: [], newsItems: [], stockTwits: [] })
    ]);

    const { vixData, indicesData, popularData, activeData, myrVol, putCallRatio, naaimExposure, buffettIndicator, marketContext } = coreData;
    const { redditPosts, newsItems, stockTwits } = socialData;

    // Calculate sentiment scores
    const socialEvidenceCapturedAt = new Date().toISOString();
    const eligibleMyEvidence = market === 'MY'
        ? getEligibleMyEvidence(newsItems, redditPosts, Date.parse(socialEvidenceCapturedAt))
        : null;
    const redditInputs = eligibleMyEvidence?.reddit ?? redditPosts;
    const redditSentiment = calculateRedditSentiment(redditInputs);
    const stockTwitsSentiment = market === 'US' ? calculateStockTwitsSentiment(stockTwits) : 0;
    const newsSentiment = eligibleMyEvidence
        ? calculateNewsSentiment(eligibleMyEvidence.news)
        : usHeadlineSentiment(newsItems, Date.parse(socialEvidenceCapturedAt));

    // Weighted combination
    let combinedSentiment: number;

    if (market === 'US') {
        // US: Tech-heavy, retail-heavy. Balanced Reddit/StockTwits.
        combinedSentiment = combineAvailableSentiment([
            { score: redditSentiment, weight: 0.5, available: redditPosts.length > 0 },
            { score: stockTwitsSentiment, weight: 0.5, available: stockTwits.length > 0 },
        ]);
    } else {
        // MY: News is the primary driver (earnings, politics, macro).
        // Reddit (BursaBets) is a secondary retail signal.
        // Keep the documented MY 20/80 blend; stale or undated inputs are omitted
        // from their source sentiment and therefore contribute no evidence here.
        combinedSentiment = (redditSentiment * 0.2) + (newsSentiment * 0.8);
    }

    // Select a usable observation before scoring; missing inputs never become a neutral observation.
    const isFxProxy = market === 'MY' && myrVol !== null
        && Number.isFinite(myrVol.vol20d) && myrVol.vol20d > 0
        && Number.isFinite(myrVol.currentPrice) && myrVol.currentPrice > 0
        && Number.isFinite(myrVol.change);
    let fearGaugeValue: number;
    let fearGaugeChangePct: number;
    let fearGaugeObservedAt: Date | null;
    if (isFxProxy && myrVol) {
        // Scale FX Vol to VIX-equivalent (e.g. 0.005 std-dev * 4000 = 20 VIX)
        // High FX vol = Higher fearGaugeValue = Lower sentiment score
        fearGaugeValue = myrVol.vol20d * 4000;
        fearGaugeChangePct = myrVol.currentPrice > 0 ? (myrVol.change / myrVol.currentPrice) * 100 : 0;

        // Clamp proxy to reasonable VIX-like bounds (10 to 80)
        fearGaugeValue = Math.max(10, Math.min(80, fearGaugeValue));
        fearGaugeObservedAt = myrVol.observedAt ?? null;
    } else if (vixData) {
        fearGaugeValue = vixData.price;
        fearGaugeChangePct = vixData.price > 0 ? (vixData.change / vixData.price) * 100 : 0;
        fearGaugeObservedAt = vixData.observedAt ?? null;
    } else {
        throw new Error('Malaysia fear gauge is unavailable: USD/MYR volatility and US VIX are unavailable.');
    }

    const sentimentOutput = calculateSentimentScore({
        vix: fearGaugeValue,
        social: combinedSentiment,
        vixChangePct: fearGaugeChangePct,
    }, {
        // Optimized weights: US is VIX-anchored, MY is News-anchored.
        vixBaseWeight: market === 'MY' ? 0.30 : 0.60,
        socialBaseWeight: market === 'MY' ? 0.70 : 0.40,
    });

    return {
        vixData,
        fearGauge: { value: fearGaugeValue, isFxProxy, observedAt: fearGaugeObservedAt },
        marketIndices: indicesData,
        popularStocks: popularData,
        activeStocks: activeData,
        redditPosts,
        newsItems,
        socialEvidenceCapturedAt,
        stockTwits,
        putCallRatio,
        naaimExposure,
        buffettIndicator,
        marketContext,
        combinedSentiment,
        redditSentiment,
        stockTwitsSentiment,
        newsSentiment,
        sentimentOutput,
    };
};

type SnapshotOptions = { market: MarketType; mode: MarketMode; enableSocial: boolean };

async function readSnapshotContext(options: SnapshotOptions, onTiming?: SignalTimingObserver) {
    const day = new Date().toISOString().slice(0, 10);
    const includeRecalculatedHistory = options.market === 'US' && options.mode === 'standard' && !options.enableSocial;
    try {
        const [previousRows, historyBefore] = await Promise.all([
            measureSignalStage('snapshot_previous', () => sql`
            SELECT snapshot_date::text as snapshot_date, composite_score, tier, components, score_drivers, metadata_snapshot
            FROM signal_snapshots
            WHERE market_type = ${options.market}
              AND mode = ${options.mode}
              AND enable_social = ${options.enableSocial}
              AND snapshot_date < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date
            ORDER BY snapshot_date DESC
            LIMIT 1
        `, onTiming) as Promise<SnapshotSummaryRow[]>,
            measureSignalStage('snapshot_history', () => sql`
            SELECT snapshot_date::text as snapshot_date, composite_score, tier, origin, coverage_note,
                metadata_snapshot->'scoring_model_version' AS model_version,
                metadata_snapshot->'my_news_eligibility_version' AS my_news_eligibility_version,
                CASE WHEN ${includeRecalculatedHistory} THEN components END AS components
            FROM signal_snapshots
            WHERE market_type = ${options.market}
              AND mode = ${options.mode}
              AND enable_social = ${options.enableSocial}
            ORDER BY snapshot_date DESC
            LIMIT ${includeRecalculatedHistory ? null : 366}
        `, onTiming) as Promise<SnapshotSummaryRow[]>,
        ]);

        return { day, previousRows, historyBefore, includeRecalculatedHistory };
    } catch (error) {
        // Reads can finish before providers. A database failure must not discard the live score.
        return { day, error };
    }
}

async function persistSignalSnapshot(
    signal: MarketSignal,
    options: SnapshotOptions,
    onTiming?: SignalTimingObserver,
    pending?: ReturnType<typeof readSnapshotContext>,
) {
    let persistence: SignalSnapshotPersistence = { status: 'unavailable', snapshot_date: null };
    try {
        let contextRows = await (pending ?? readSnapshotContext(options, onTiming));
        // Yesterday's "today" becomes the comparison point across UTC midnight.
        if (contextRows.day !== new Date().toISOString().slice(0, 10)) {
            contextRows = await readSnapshotContext(options, onTiming);
        }
        if ('error' in contextRows) throw contextRows.error;
        const { previousRows, historyBefore, includeRecalculatedHistory } = contextRows;
        const componentsSnapshot = Object.fromEntries(
            Object.entries(signal.components).map(([key, component]) => [
                key,
                {
                    raw_value: component.value,
                    score: component.score,
                    weight: component.weight,
                    signal: component.signal,
                    last_updated: component.last_updated,
                    timestamp_basis: component.metadata?.timestamp_basis ?? null,
                    retrieved_at: component.metadata?.retrieved_at ?? null,
                    ...(component.metadata?.evaluated_at ? { evaluated_at: component.metadata.evaluated_at } : {}),
                    unit: component.metadata?.unit ?? null,
                    display_name: component.display_name,
                }
            ])
        );
        const metadataSnapshot = {
            scoring_model_version: MARKET_SCORE_MODEL_VERSION,
            ...(options.market === 'MY' ? { my_news_eligibility_version: MY_NEWS_ELIGIBILITY_VERSION } : {}),
            data_freshness: signal.metadata.data_freshness,
            weight_distribution: signal.metadata.weight_distribution,
            mode_note: signal.metadata.interpretation_context?.mode_note,
            article_feed_role: signal.metadata.interpretation_context?.article_feed_role,
            counterfactuals: signal.metadata.counterfactuals,
            valuation_backdrop: signal.metadata.valuation_backdrop,
            market_context: signal.metadata.market_context,
        };

        const writtenRows = await measureSignalStage('snapshot_write', () => sql`
            INSERT INTO signal_snapshots (
                market_type, mode, enable_social, snapshot_date, composite_score, tier,
                confidence_level, agreement_pct, majority_signal, components, score_drivers,
                index_trend, signal_quality, interpretation_context, metadata_snapshot
            ) VALUES (
                ${options.market},
                ${options.mode},
                ${options.enableSocial},
                (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date,
                ${signal.composite_score},
                ${signal.tier},
                ${signal.confidence.level},
                ${signal.confidence.agreement_pct},
                ${signal.confidence.majority_signal},
                ${JSON.stringify(componentsSnapshot)},
                ${JSON.stringify(signal.metadata.score_drivers || [])},
                ${JSON.stringify(signal.metadata.index_trend || [])},
                ${JSON.stringify(signal.metadata.signal_quality || {})},
                ${JSON.stringify(signal.metadata.interpretation_context || {})},
                ${JSON.stringify(metadataSnapshot)}
            )
            ON CONFLICT (market_type, mode, enable_social, snapshot_date)
            DO UPDATE SET
                composite_score = EXCLUDED.composite_score,
                tier = EXCLUDED.tier,
                confidence_level = EXCLUDED.confidence_level,
                agreement_pct = EXCLUDED.agreement_pct,
                majority_signal = EXCLUDED.majority_signal,
                components = EXCLUDED.components,
                score_drivers = EXCLUDED.score_drivers,
                index_trend = EXCLUDED.index_trend,
                signal_quality = EXCLUDED.signal_quality,
                interpretation_context = EXCLUDED.interpretation_context,
                metadata_snapshot = EXCLUDED.metadata_snapshot,
                origin = 'observed',
                coverage_note = NULL,
                updated_at = NOW()
            RETURNING snapshot_date::text AS snapshot_date, updated_at::text AS updated_at
        `, onTiming);
        const today = writtenRows[0]?.snapshot_date;
        if (typeof today !== 'string') throw new Error('Signal snapshot write acknowledgement unavailable');
        const updatedAt = Date.parse(writtenRows[0].updated_at);
        persistence = {
            status: 'persisted', snapshot_date: today,
            ...(Number.isFinite(updatedAt) ? { updated_at: new Date(updatedAt).toISOString() } : {}),
        };

        const previous = previousRows[0];
        const delta = previous ? signal.composite_score - Number(previous.composite_score) : null;
        const previousContributions = previous
            ? parseStoredComponentContributions(previous.components)
                ?? parseStoredDriverContributions(previous.score_drivers)
            : null;
        const driverChangesAvailable = previous !== undefined && previousContributions !== null;
        const driverChanges = driverChangesAvailable
            ? calculateDriverChanges(signal.metadata.score_drivers ?? [], previousContributions)
            : [];
        const previousReadings = previous ? parseStoredComponentReadings(previous.components) : null;
        const currentReadings = parseStoredComponentReadings(componentsSnapshot);
        const previousModelVersion = typeof previous?.metadata_snapshot?.scoring_model_version === 'string'
            ? previous.metadata_snapshot.scoring_model_version
            : null;
        const storedNewsVersion = previous?.metadata_snapshot?.my_news_eligibility_version;
        const changeReconciliation = previous && previousReadings && currentReadings
            ? reconcileScoreChange({
                current: currentReadings,
                previous: previousReadings,
                currentScore: signal.composite_score,
                previousScore: Number(previous.composite_score),
                currentModelVersion: MARKET_SCORE_MODEL_VERSION,
                previousModelVersion,
                ...(options.market === 'MY' ? {
                    currentNewsEligibilityVersion: signal.metadata.my_news_eligibility_version ?? null,
                    previousNewsEligibilityVersion: typeof storedNewsVersion === 'number' && Number.isSafeInteger(storedNewsVersion) && storedNewsVersion > 0
                        ? storedNewsVersion
                        : null,
                } : {}),
            })
            : null;
        const history: SnapshotSummaryRow[] = [
            { snapshot_date: today, composite_score: signal.composite_score, tier: signal.tier, components: componentsSnapshot,
                model_version: MARKET_SCORE_MODEL_VERSION, my_news_eligibility_version: signal.metadata.my_news_eligibility_version },
            ...historyBefore.filter(row => row.snapshot_date !== today)
        ];

        const context = {
            scoreDelta: {
                previous_score: previous ? Number(previous.composite_score) : null,
                delta,
                previous_date: previous?.snapshot_date ?? null,
                snapshot_date: today,
                label: delta === null
                    ? 'Baseline snapshot logged today'
                    : delta === 0
                        ? `No change since ${previous.snapshot_date}`
                        : `${delta >= 0 ? '+' : ''}${delta} since ${previous.snapshot_date}`
            },
            driverChanges,
            driverChangesAvailable,
            changeReconciliation,
            changeReconciliationNote: changeReconciliation ? null
                : !previous ? 'No earlier snapshot is available for comparison.'
                : 'The earlier snapshot did not archive per-component score and weight, so a complete accounting is unavailable.',
            // A prior-year comparison needs 365 earlier dates plus today's score.
            // Keep the existing full series for the recalculable US profile.
            history: (includeRecalculatedHistory ? history : history.slice(0, 366))
                .reverse()
                .map(row => ({
                    date: row.snapshot_date,
                    score: Number(row.composite_score),
                    tier: row.tier,
                    origin: row.origin ?? 'observed',
                    coverage_note: row.coverage_note ?? null,
                    model_version: typeof row.model_version === 'string' ? row.model_version : null,
                    ...(options.market === 'MY' && options.enableSocial && typeof row.my_news_eligibility_version === 'number'
                        && Number.isSafeInteger(row.my_news_eligibility_version) && row.my_news_eligibility_version > 0
                        ? { my_news_eligibility_version: row.my_news_eligibility_version } : {}),
                    ...(includeRecalculatedHistory ? {
                        recalculated_v220: recalculateUsScoreV220(row.snapshot_date, row.components),
                    } : {}),
                }))
        };
        return { persistence, context };
    } catch (error) {
        console.error(persistence.status === 'persisted' ? 'Signal snapshot context failed:' : 'Signal snapshot logging failed:', error);
        return { persistence, context: null };
    }
}

/**
 * Step 2: Get AI Analysis (Expensive - Check Cache First)
 */
export const getAuraAnalysis = async (marketData: AggregateMarketData, market: MarketType) => {
    // 1. Try to read LATEST analysis from DB (regardless of date, just get the last known good state)
    try {
        const cached = await sql`
      SELECT * FROM market_signals 
      WHERE market_type = ${market} 
      ORDER BY updated_at DESC, signal_date DESC
      LIMIT 1
    `;

        // Cached prose may mention VIX in any field; without a live VIX reading use the selected-input fallback.
        if (marketData.vixData && cached.length > 0 && isAuraCacheFresh(cached[0].signal_date)) {
            return injectLiveAuraData({
                // Use the DB's stored level/score if available, or current live calculation?
                // Ideally, "Aura" (Text) matches the stored record, but "Score" (Number) is live.
                // Hybrid approach: Live score, Stored Text.
                auraLevel: marketData.sentimentOutput.auraLevel,
                auraScore: marketData.sentimentOutput.score,

                // Text content from DB
                summary: cached[0].summary,
                keyDrivers: typeof cached[0].key_drivers === 'string' ? JSON.parse(cached[0].key_drivers) : cached[0].key_drivers,
                outlook: cached[0].outlook || "Market conditions are evolving. Monitor key drivers for changes.",
                generatedAt: cached[0].updated_at || cached[0].created_at || cached[0].signal_date
            }, marketData);
        }
        if (cached.length > 0 && !isAuraCacheFresh(cached[0].signal_date)) {
            console.warn(`Ignoring AI analysis older than ${AURA_CACHE_MAX_AGE_DAYS} days for ${market}.`);
        }
    } catch (e) {
        console.error('DB Read failed:', e);
    }

    // 2. Fallback if DB is empty or fails (DO NOT generate fresh on render)
    console.warn(`Using current-input Aura fallback for ${market}.`);

    const fallbackAura = {
        auraLevel: marketData.sentimentOutput.auraLevel,
        auraScore: marketData.sentimentOutput.score,
        summary: "Market intelligence is currently compiling. Live data suggests " + marketData.sentimentOutput.auraLevel.replace('_', ' ') + " conditions.",
        keyDrivers: [
            marketData.fearGauge.isFxProxy
                ? { factor: "USD/MYR volatility proxy", impact: "neutral", description: `20-day USD/MYR volatility is ${marketData.fearGauge.value.toFixed(2)} scaled model points (daily-return volatility × 4000, clamped to 10–80).` }
                : { factor: "VIX Index", impact: "neutral", description: `VIX is at ${marketData.fearGauge.value.toFixed(2)}` },
            { factor: "Social Volume", impact: "neutral", description: "Analyzing current social chatter intensity." }
        ],
        outlook: "Awaiting updated analysis. Check back shortly."
    };

    return injectLiveAuraData(fallbackAura, marketData);
};

interface AuraData {
    auraLevel: string;
    auraScore: number;
    summary: string;
    keyDrivers: Array<{ factor: string; impact: string; description: string }>;
    outlook: string;
    generatedAt?: string;
}

/**
 * Trust Layer: Inject live data into potentially stale AI text
 */
function injectLiveAuraData(aura: AuraData, marketData: AggregateMarketData) {
    if (!aura || !aura.summary) return aura;

    // 1. Sync VIX numbers
    let updatedSummary = aura.summary;
    if (marketData.vixData) {
        const liveVix = marketData.vixData.price.toFixed(2);
        // Permissive regex for VIX mentions (VIX at 20, VIX of 20, VIX is 20, etc.)
        updatedSummary = updatedSummary.replace(
            /(?:VIX Index|VIX|volatility index) (?:at|is|level of|of|around)?\s*\d+\.?\d*/gi,
            `VIX at ${liveVix}`
        );
    }

    // 2. Sync Sentiment Levels (e.g., replace stale 'GREED' with live 'FEAR')
    if (marketData.sentimentOutput.auraLevel) {
        const liveLevel = marketData.sentimentOutput.auraLevel.replace(/_/g, ' ');
        // List of all possible levels to search and replace
        const allLevels = ['EXTREME GREED', 'GREED', 'NEUTRAL', 'ANXIETY', 'FEAR', 'EXTREME FEAR'];

        allLevels.forEach(level => {
            if (level !== liveLevel) {
                const levelRegex = new RegExp(`\\b${level}\\b`, 'gi');
                updatedSummary = updatedSummary.replace(levelRegex, liveLevel);
            }
        });
    }

    return {
        ...aura,
        summary: updatedSummary
    };
}


/**
 * Main Orchestrator
 */
export const getSmartSignal = async (market: MarketType = 'US', mode: 'standard' | 'contrarian' = 'standard', enableSocial: boolean = true, onTiming?: SignalTimingObserver, options: { includeAura?: boolean } = {}) => {
    const fetchStart = Date.now();

    try {
        // The interactive endpoint needs the same archive regardless of provider results.
        // Only read ahead. Writes and calibration still require a successful score.
        const pendingContext = options.includeAura === false
            ? readSnapshotContext({ market, mode, enableSocial }, onTiming) : undefined;
        const [marketData, institutionalData] = await Promise.all([
            measureSignalStage('providers', () => fetchRawMarketData(market, enableSocial, true, onTiming), onTiming),
            measureSignalStage('institutional', () => getLatestInstitutionalData(), onTiming),
        ]);
        const retrievedAt = new Date().toISOString();
        const aura = options.includeAura === false ? null : await measureSignalStage('aura', () => getAuraAnalysis(marketData, market), onTiming);

        const fetchDurationMs = Date.now() - fetchStart;

        // Assess data quality
        const socialEvidenceAt = marketData.socialEvidenceCapturedAt;
        const evidenceEvaluationTime = Date.parse(socialEvidenceAt);
        const eligibleMyEvidence = market === 'MY'
            ? getEligibleMyEvidence(marketData.newsItems, marketData.redditPosts, evidenceEvaluationTime)
            : null;
        const hasNews = eligibleMyEvidence
            ? (eligibleMyEvidence.news.length + eligibleMyEvidence.reddit.length) > 0
            : marketData.newsItems.length > 0;
        const hasFearGauge = Number.isFinite(marketData.fearGauge.value) && marketData.fearGauge.value > 0;
        const dataQuality = hasNews && hasFearGauge ? 'GOOD' : (!hasFearGauge ? 'DEGRADED' : 'LIMITED');

        // V2 INTEGRATION (Hybrid Phase)
        // -----------------------------
        // Fetch Phase 2 Institutional Data
        const institutionalRaw = institutionalData.filter(entry =>
            !(entry.indicator_name === 'naaim' && marketData.naaimExposure)
        );

        // Normalize Institutional Scores (0-100)
        // Higher score = More Bullish/Greedy (Sell signal in contrarian logic)
        const normalizeInst = (name: string, val: number): number => {
            if (name === 'aaii') {
                // AAII Bullish %: 20% (Fear) to 50% (Greed)
                return normalizeV220Aaii(val);
            }
            if (name === 'naaim') {
                // NAAIM Exposure: 40% (Fear) to 90% (Greed)
                return normalizeNaaimExposure(val);
            }
            if (name === 'bofa') {
                // BofA SSI: Standardized score (placeholder range 50-60)
                return Math.min(Math.max((val - 50) / (60 - 50) * 100, 0), 100);
            }
            return 50;
        };

        const instIndicators: IndicatorData[] = institutionalRaw.map(entry => {
            const score = normalizeInst(entry.indicator_name, entry.value);
            return {
                name: entry.indicator_name,
                display_name: entry.indicator_name.toUpperCase(),
                value: entry.value,
                score: score,
                weight: 0,
                signal: getSignalFromScore(score),
                enabled: true,
                last_updated: entry.report_date,
                metadata: {
                    timestamp_basis: 'observed',
                    // Stored institutional rows do not record their original retrieval time.
                    ...(entry.indicator_name === 'aaii' ? { unit: '% bullish' }
                        : entry.indicator_name === 'naaim' ? { unit: '% exposure' } : {}),
                },
            };
        });

        // Construct IndicatorData for V2 calculator. last_updated is the provider observation
        // time when supplied; retrieval time is kept separately and never presented as observation.
        const vixRetrievedAt = retrievedAt;
        const vixObservedAt = marketData.fearGauge.observedAt?.toISOString() ?? null;
        const vixTimestampNote = vixObservedAt ? 'Timestamp is the provider observation time.' : 'Timestamp is retrieval time; observation time is unavailable.';
        const vixIndicator: IndicatorData = {
            name: 'vix',
            display_name: market === 'MY' ? marketData.fearGauge.isFxProxy ? 'USD/MYR volatility proxy (scaled)' : 'US VIX (FX proxy unavailable)' : 'VIX Index',
            value: marketData.fearGauge.value,
            score: marketData.sentimentOutput.components.vixScore,
            weight: 0, // Will be calculated by V2
            signal: getSignalFromScore(marketData.sentimentOutput.components.vixScore),
            enabled: true,
            last_updated: vixObservedAt ?? vixRetrievedAt,
            metadata: {
                timestamp_basis: vixObservedAt ? 'observed' : 'retrieved',
                retrieved_at: vixRetrievedAt,
                unit: marketData.fearGauge.isFxProxy ? 'scaled model points' : 'VIX points',
                cadence: marketData.fearGauge.isFxProxy ? 'Daily closes / tactical' : 'Latest returned quote / tactical',
                mode_note: marketData.fearGauge.isFxProxy
                    ? 'USD/MYR daily-return volatility × 4000, clamped to 10–80. This scaled model input is not an exchange rate or a volatility percentage. ' + vixTimestampNote
                    : market === 'MY' ? 'US VIX fallback: local FX volatility was unavailable. ' + vixTimestampNote : 'US VIX index points. ' + vixTimestampNote,
                source_url: marketData.fearGauge.isFxProxy ? 'https://finance.yahoo.com/quote/USDMYR=X/' : 'https://finance.yahoo.com/quote/%5EVIX/',
            },
        };

        const sourceName = market === 'MY' ? 'news' as const : 'social' as const;
        const sourceCounts = {
            reddit: marketData.redditPosts.length,
            stockTwits: marketData.stockTwits.length,
            news: marketData.newsItems.length,
        };
        const eligibleNewsCount = eligibleMyEvidence?.news.length ?? marketData.newsItems.length;
        const eligibleRedditCount = eligibleMyEvidence?.reddit.length ?? 0;
        const scoredSourceCounts = eligibleMyEvidence
            ? { ...sourceCounts, news: eligibleNewsCount, reddit: eligibleRedditCount } : sourceCounts;
        const sourceEnabled = shouldEnableSourceIndicator(enableSocial, sourceName, scoredSourceCounts);
        const observationAt = sourceEnabled ? getScoredSentimentObservation(market, {
            news: eligibleMyEvidence?.news ?? [],
            reddit: eligibleMyEvidence?.reddit ?? marketData.redditPosts,
            stockTwits: marketData.stockTwits,
        }, evidenceEvaluationTime) : null;
        const newsDates = marketData.newsItems.flatMap(item => {
            if (!item.pubDate) return [];
            const timestamp = market === 'US' ? newsPublicationTime(item.pubDate) : Date.parse(item.pubDate);
            return Number.isFinite(timestamp) ? [timestamp] : [];
        });
        const recentNewsCount = newsDates.filter(timestamp => isRecentSentimentSample(timestamp, evidenceEvaluationTime)).length;
        const newsEvidence = {
            count: marketData.newsItems.length,
            dated_count: newsDates.length,
            unknown_date_count: marketData.newsItems.length - newsDates.length,
            within_24h_count: recentNewsCount,
            ...(market === 'US' && {
                headline_sentiment_score: recentNewsCount ? Math.round((marketData.newsSentiment + 1) * 50) : null,
            }),
            ...(market === 'MY' ? { eligible_count: eligibleNewsCount } : {}),
            future_date_count: newsDates.filter(timestamp => timestamp > evidenceEvaluationTime).length,
            evaluated_at: socialEvidenceAt,
            newest_published_at: newsDates.length ? new Date(Math.max(...newsDates)).toISOString() : null,
            oldest_published_at: newsDates.length ? new Date(Math.min(...newsDates)).toISOString() : null,
        };
        const socialIndicator: IndicatorData = {
            name: sourceName,
            display_name: market === 'MY' ? 'News Sentiment' : 'Social Sentiment',
            value: marketData.combinedSentiment, // -1 to +1
            score: marketData.sentimentOutput.components.socialScore,
            weight: 0, // Will be calculated by V2
            signal: getSignalFromScore(marketData.sentimentOutput.components.socialScore),
            enabled: sourceEnabled,
            last_updated: observationAt ?? retrievedAt,
            metadata: {
                timestamp_basis: observationAt ? 'observed' : 'retrieved',
                retrieved_at: retrievedAt,
                evaluated_at: socialEvidenceAt,
                unit: 'sentiment (−1 to +1)',
                source_breakdown: market === 'MY'
                    ? { news: marketData.newsSentiment, reddit: marketData.redditSentiment }
                    : { reddit: marketData.redditSentiment, stocktwits: marketData.stockTwitsSentiment },
                cadence: 'Daily / tactical',
                horizon: '1-5 trading days',
                mode_note: market === 'MY'
                    ? 'News sentiment blends market news at 80% with Bursa-focused Reddit sentiment at 20%.'
                    : 'Social sentiment blends Reddit and StockTwits sentiment equally.'
            }
        };
        const putCallIndicator: IndicatorData | null = market === 'US' && marketData.putCallRatio
            ? {
                name: 'put_call',
                display_name: getIndicatorDisplayName('put_call'),
                value: marketData.putCallRatio.ratio,
                score: normalizePutCallRatio(marketData.putCallRatio.ratio),
                weight: 0,
                signal: getSignalFromScore(normalizePutCallRatio(marketData.putCallRatio.ratio)),
                enabled: true,
                last_updated: marketData.putCallRatio.reportDate ?? marketData.putCallRatio.retrievedAt,
                metadata: {
                    timestamp_basis: marketData.putCallRatio.reportDate ? 'observed' : 'retrieved',
                    retrieved_at: marketData.putCallRatio.retrievedAt,
                    unit: 'put/call ratio',
                    source_url: marketData.putCallRatio.sourceUrl,
                    cadence: 'Daily / tactical',
                    horizon: '1-5 trading days',
                    mode_note: 'Options positioning. High put/call can indicate fear or hedging; low put/call can indicate complacency.'
                        + (marketData.putCallRatio.reportDate ? '' : ' Observation date is unavailable; the timestamp records retrieval only.')
                }
            }
            : null;
        const naaimIndicator: IndicatorData | null = market === 'US' && marketData.naaimExposure
            ? {
                name: 'naaim',
                display_name: getIndicatorDisplayName('naaim'),
                value: marketData.naaimExposure.exposure,
                score: normalizeNaaimExposure(marketData.naaimExposure.exposure),
                weight: 0,
                signal: getSignalFromScore(normalizeNaaimExposure(marketData.naaimExposure.exposure)),
                enabled: true,
                last_updated: marketData.naaimExposure.reportDate ?? marketData.naaimExposure.retrievedAt,
                metadata: {
                    timestamp_basis: marketData.naaimExposure.reportDate ? 'observed' : 'retrieved',
                    retrieved_at: marketData.naaimExposure.retrievedAt,
                    unit: '% exposure',
                    source_url: marketData.naaimExposure.sourceUrl,
                    cadence: 'Weekly / positioning',
                    horizon: '1-4 weeks',
                    mode_note: 'Weekly active-manager exposure. High exposure can confirm momentum but may also flag crowding in contrarian mode.'
                        + (marketData.naaimExposure.reportDate ? '' : ' Observation date is unavailable; the timestamp records retrieval only.')
                }
            }
            : null;

        const klciIndex = market === 'MY'
            ? marketData.marketIndices.find(idx => idx.symbol === '^KLSE') ?? marketData.marketIndices[0] ?? null
            : null;
        const klciTrendNorm = klciIndex ? normalizeKlciTrend(klciIndex) : null;
        const klciObservedAt = klciIndex?.observedAt?.toISOString() ?? null;
        const klciTrendIndicator: IndicatorData | null = market === 'MY' && klciIndex && klciTrendNorm
            ? {
                name: 'klci_trend',
                display_name: getIndicatorDisplayName('klci_trend'),
                value: klciTrendNorm.rawValue,
                score: klciTrendNorm.score,
                weight: 0,
                signal: getSignalFromScore(klciTrendNorm.score),
                enabled: true,
                last_updated: klciObservedAt ?? retrievedAt,
                metadata: {
                    timestamp_basis: klciObservedAt ? 'observed' : 'retrieved',
                    retrieved_at: retrievedAt,
                    unit: '% of 52w range',
                    source_url: 'https://finance.yahoo.com/quote/%5EKLSE/',
                    cadence: 'Daily / tactical',
                    horizon: '1-4 weeks',
                    mode_note: 'FBM KLCI position within its 52-week range (80%) blended with daily momentum (20%).',
                },
            }
            : null;

        const myTrackedStocks = market === 'MY' ? [...marketData.popularStocks, ...marketData.activeStocks] : [];
        const myBreadthNorm = market === 'MY' ? normalizeMyBreadth(myTrackedStocks) : null;
        const myBreadthObservedAt = myTrackedStocks
            .map(stock => stock.observedAt?.getTime() ?? Number.NaN)
            .filter(Number.isFinite)
            .reduce<number | null>((latest, ts) => (latest === null || ts > latest ? ts : latest), null);
        const myBreadthIndicator: IndicatorData | null = market === 'MY' && myBreadthNorm
            ? {
                name: 'my_breadth',
                display_name: getIndicatorDisplayName('my_breadth'),
                value: myBreadthNorm.rawValue,
                score: myBreadthNorm.score,
                weight: 0,
                signal: getSignalFromScore(myBreadthNorm.score),
                enabled: true,
                last_updated: myBreadthObservedAt ? new Date(myBreadthObservedAt).toISOString() : retrievedAt,
                metadata: {
                    timestamp_basis: myBreadthObservedAt ? 'observed' : 'retrieved',
                    retrieved_at: retrievedAt,
                    unit: '% advancing',
                    cadence: 'Daily / tactical',
                    horizon: '1-5 trading days',
                    mode_note: `Share of ${myBreadthNorm.count} tracked Bursa blue-chip and active stocks advancing today (flat counted at 50%).`,
                },
            }
            : null;

        const signalInputs = [
            vixIndicator,
            socialIndicator,
            ...(putCallIndicator ? [putCallIndicator] : []),
            ...(naaimIndicator ? [naaimIndicator] : []),
            ...(klciTrendIndicator ? [klciTrendIndicator] : []),
            ...(myBreadthIndicator ? [myBreadthIndicator] : []),
            ...instIndicators
        ];
        const v2Signal = calculateCompositeScoreV2(signalInputs, { market, mode, enableSocial });
        v2Signal.metadata.scoring_model_version = MARKET_SCORE_MODEL_VERSION;
        v2Signal.metadata.counterfactuals = {
            source_toggle: buildSourceToggleCounterfactual(
                signalInputs,
                sourceName,
                socialIndicator.display_name,
                { market, mode, enableSocial },
                enableSocial,
                marketData,
                scoredSourceCounts,
            )
        };

        // Populate stock data in metadata
        v2Signal.metadata.stocks = market === 'US'
            ? marketData.popularStocks.slice(0, 10).map(s => ({
                symbol: s.symbol,
                price: s.price,
                change: s.change,
                changePercent: s.changePercent
            }))
            : marketData.activeStocks.slice(0, 10).map(s => ({
                symbol: s.symbol,
                price: s.price,
                change: s.change,
                changePercent: s.changePercent
            }));
        if (marketData.buffettIndicator) {
            v2Signal.metadata.valuation_backdrop = {
                name: 'Buffett Indicator',
                ratio_pct: marketData.buffettIndicator.ratioPct,
                market_value_billions: marketData.buffettIndicator.marketValueBillions,
                gdp_billions: marketData.buffettIndicator.gdpBillions,
                report_date: marketData.buffettIndicator.reportDate,
                label: marketData.buffettIndicator.label,
                detail: marketData.buffettIndicator.detail,
                source_url: marketData.buffettIndicator.sourceUrl,
            };
        }
        v2Signal.metadata.market_context = marketData.marketContext;

        // Populate contextual news headlines regardless of whether social/news is scored;
        // social Reddit chatter remains gated by enableSocial.
        const oneMonthAgo = Date.now() - (30 * 24 * 60 * 60 * 1000); // 30 days in milliseconds

        const articlesData = [
            ...marketData.newsItems
                .filter(n => {
                    if (!n.pubDate) return true; // Include if no date
                    const newsDate = new Date(n.pubDate).getTime();
                    return newsDate >= oneMonthAgo;
                })
                .slice(0, 6)
                .map(n => ({
                    title: n.title,
                    source: n.source || 'News',
                    url: n.link || undefined,
                    pubDate: n.pubDate || undefined,
                    sentiment: undefined as 'bullish' | 'bearish' | 'neutral' | undefined
                })),
            ...(enableSocial ? marketData.redditPosts
                .map(post => ({ post, publishedAt: redditPublicationTime(post) }))
                .filter(({ publishedAt }) => publishedAt >= oneMonthAgo && publishedAt <= evidenceEvaluationTime)
                .slice(0, 5)
                .map(({ post: p, publishedAt }) => ({
                    title: p.title,
                    source: p.subreddit,
                    url: `https://reddit.com${p.permalink}`,
                    pubDate: new Date(publishedAt).toISOString(),
                    sentiment: undefined as 'bullish' | 'bearish' | 'neutral' | undefined
                })) : [])
        ];

        v2Signal.metadata.articles = articlesData;
        v2Signal.metadata.source_availability = {
            ...(market === 'US' ? {
                reddit: {
                    status: !getRedditOAuthConfiguration() ? 'unconfigured' as const : sourceCounts.reddit > 0 ? 'available' as const : 'no-results' as const,
                    count: sourceCounts.reddit,
                },
                stocktwits: {
                    status: !isStockTwitsEnabled() ? 'disabled' as const : sourceCounts.stockTwits > 0 ? 'available' as const : 'no-results' as const,
                    count: sourceCounts.stockTwits,
                },
            } : {}),
            news: {
                status: eligibleNewsCount + eligibleRedditCount > 0
                    ? 'available'
                    : market === 'MY' && sourceCounts.news + sourceCounts.reddit > 0
                        ? 'no-fresh-evidence'
                        : 'no-results',
                count: sourceCounts.news,
                ...(market === 'MY' ? {
                    eligible_count: eligibleNewsCount,
                    reddit_count: sourceCounts.reddit,
                    eligible_reddit_count: eligibleRedditCount,
                    eligibility_version: MY_NEWS_ELIGIBILITY_VERSION,
                } : {}),
            },
            ...(market === 'US' ? {
                naaim: { status: marketData.naaimExposure ? 'available' as const : 'no-current-reading' as const },
                bofa: { status: institutionalRaw.some(entry => entry.indicator_name === 'bofa') ? 'available' as const : 'manual-reading-unavailable' as const },
            } : {}),
        };
        v2Signal.metadata.news_evidence = newsEvidence;
        if (market === 'MY') v2Signal.metadata.my_news_eligibility_version = MY_NEWS_ELIGIBILITY_VERSION;
        v2Signal.metadata.index_trend = marketData.marketIndices.map(index => ({
            symbol: index.symbol,
            price: index.price,
            changePercent: index.changePercent,
            trend: index.changePercent > 0.15 ? 'positive' : index.changePercent < -0.15 ? 'negative' : 'flat'
        }));

        const componentEntries = Object.values(v2Signal.components);
        const staleComponents = componentEntries.filter(component => {
            const updatedAt = new Date(component.last_updated).getTime();
            if (Number.isNaN(updatedAt)) return true;
            const ageDays = (Date.now() - updatedAt) / (24 * 60 * 60 * 1000);
            return ageDays > 14;
        });

        const freshness = staleComponents.length === 0
            ? 'fresh'
            : staleComponents.length === componentEntries.length ? 'stale' : 'mixed';

        const sourceCoverage = componentEntries.length >= 4
            ? 'strong'
            : componentEntries.length >= 3 ? 'moderate' : 'limited';

        const socialAbs = Math.abs(marketData.combinedSentiment);
        const socialVolume = marketData.redditPosts.length + marketData.stockTwits.length;
        const noiseLevel = !enableSocial || socialVolume === 0
            ? 'low'
            : socialAbs > 0.75 || socialVolume < 5 ? 'elevated' : 'moderate';

        const positiveIndexCount = marketData.marketIndices.filter(index => index.changePercent > 0).length;
        const negativeIndexCount = marketData.marketIndices.filter(index => index.changePercent < 0).length;
        // Preserve the existing VIX context when available; the local gauge covers MY VIX outages.
        const regimeVolatility = marketData.vixData?.price ?? marketData.fearGauge.value;
        const marketRegime = regimeVolatility >= 30
            ? 'High-Volatility Stress'
            : v2Signal.composite_score >= 65 && positiveIndexCount >= negativeIndexCount
                ? 'Risk-On Momentum'
                : v2Signal.composite_score <= 35 && negativeIndexCount > positiveIndexCount
                    ? 'Risk-Off Negative'
                    : 'Mixed / Neutral';

        const qualityWarnings = [
            ...(market === 'MY' && !marketData.vixData ? ['US VIX context is unavailable; USD/MYR volatility supplies the fear gauge.'] : []),
            ...(market === 'MY' && !marketData.fearGauge.isFxProxy ? ['USD/MYR volatility is unavailable; US VIX supplies the fallback fear gauge.'] : []),
            ...staleComponents.map(component => `${component.display_name} data is stale (${component.last_updated}).`),
            ...(sourceCoverage === 'limited' ? ['Source coverage is limited; treat signal alignment as directional only.'] : []),
            ...(noiseLevel === 'elevated' ? ['Social signal is elevated or sparse; retail sentiment may be noisy.'] : []),
            ...(marketData.marketIndices.length === 0 ? ['Index trend data is unavailable for this market.'] : [])
        ];

        const majoritySignal = v2Signal.confidence.majority_signal;
        const getComponentAction = (signal: string) => {
            if (signal === 'strong-buy' || signal === 'buy') return 'BUY';
            if (signal === 'strong-sell' || signal === 'sell') return 'SELL';
            return 'NEUTRAL';
        };
        const readAction = getComponentAction(v2Signal.tier);
        const agreeingSignals = componentEntries
            .filter(component => getComponentAction(component.signal) === majoritySignal)
            .map(component => component.display_name);
        const conflictingSignals = componentEntries
            .filter(component => getComponentAction(component.signal) !== majoritySignal)
            .map(component => component.display_name);
        const breadthAction = positiveIndexCount > negativeIndexCount
            ? 'BUY'
            : negativeIndexCount > positiveIndexCount ? 'SELL' : 'NEUTRAL';
        const breadthConflicts = breadthAction !== 'NEUTRAL' && breadthAction !== majoritySignal;
        const aaiiComponent = componentEntries.find(component => component.name === 'aaii');
        const aaiiNote = aaiiComponent
            ? mode === 'contrarian'
                ? `AAII is read contrarian in this mode: ${aaiiComponent.value.toFixed(1)}% bullish is treated as ${aaiiComponent.score >= 65 ? 'crowding risk' : aaiiComponent.score <= 35 ? 'fear/opportunity context' : 'neutral sentiment context'}. Survey date: ${aaiiComponent.last_updated}.`
                : `AAII is read as momentum confirmation in this mode, but extreme bullishness can still signal crowding. Latest bullish reading: ${aaiiComponent.value.toFixed(1)}% on ${aaiiComponent.last_updated}.`
            : undefined;
        const disagreementNote = conflictingSignals.length > 0
            ? `${conflictingSignals.join(', ')} ${conflictingSignals.length === 1 ? 'does' : 'do'} not align with the majority ${majoritySignal} read.`
            : breadthConflicts
                ? `Index breadth points ${breadthAction.toLowerCase()} while the component majority is ${majoritySignal.toLowerCase()}.`
                : undefined;
        const breadthNote = marketData.marketIndices.length > 0
            ? `${positiveIndexCount} of ${marketData.marketIndices.length} tracked indexes ${positiveIndexCount === 1 ? 'is' : 'are'} positive and ${negativeIndexCount} ${negativeIndexCount === 1 ? 'is' : 'are'} negative as of this request.`
            : undefined;

        v2Signal.metadata.signal_quality = {
            freshness,
            source_coverage: sourceCoverage,
            noise_level: noiseLevel,
            market_regime: marketRegime,
            warnings: [
                ...qualityWarnings,
                ...(disagreementNote ? [disagreementNote] : [])
            ],
            confidence_explanation: v2Signal.confidence.cap_reason
                ? `Signal alignment measures indicator agreement, not forecast accuracy. ${v2Signal.confidence.cap_reason}`
                : 'Signal alignment measures indicator agreement, not forecast accuracy.'
        };

        v2Signal.metadata.score_drivers = componentEntries
            .map(component => {
                const componentAction = getComponentAction(component.signal);
                const impact = componentAction === 'NEUTRAL' || readAction === 'NEUTRAL'
                    ? 'neutral' as const
                    : componentAction === readAction ? 'positive' as const : 'negative' as const;

                return {
                    key: component.name,
                    name: component.display_name,
                    impact,
                    contribution: component.score * component.weight,
                    score: component.score,
                    weight: component.weight,
                    raw_value: component.value,
                    last_updated: component.last_updated,
                    detail: `${component.score.toFixed(0)} score at ${(component.weight * 100).toFixed(0)}% weight`,
                    mode_note: component.metadata?.mode_note ?? (component.name === 'aaii' ? aaiiNote : undefined)
                };
            })
            .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));

        v2Signal.metadata.interpretation_context = {
            regime: marketRegime,
            agreeing_signals: agreeingSignals,
            conflicting_signals: conflictingSignals,
            disagreement_note: disagreementNote,
            limitation: v2Signal.confidence.cap_reason
                ? `${v2Signal.confidence.cap_reason} Signal alignment reflects indicator agreement only; it is not a probability forecast or trading advice.`
                : 'Signal alignment reflects indicator agreement only; it is not a probability forecast or trading advice.',
            mode_note: mode === 'standard'
                ? 'Standard mode reads high scores as momentum/trend confirmation.'
                : 'Contrarian mode reads high scores as crowding risk and low scores as fear/opportunity context.',
            aaii_note: aaiiNote,
            article_feed_role: 'Context feed; articles are not individually weighted as score components.',
            breadth_note: breadthNote
        };

        v2Signal.metadata.trend_context = {
            score_trend: 'Not tracked yet',
            last_signal_change: 'Not tracked yet',
            note: 'Historical score snapshots are needed before this dashboard can show signal changes and hit-rate evidence.'
        };

        const snapshotResult = await measureSignalStage('snapshot', () => persistSignalSnapshot(v2Signal, { market, mode, enableSocial }, onTiming, pendingContext), onTiming);
        v2Signal.metadata.snapshot_persistence = snapshotResult.persistence;
        const snapshotState = snapshotResult.context;
        if (snapshotState) {
            v2Signal.metadata.score_delta = snapshotState.scoreDelta;
            v2Signal.metadata.score_history = snapshotState.history;
            v2Signal.metadata.driver_changes = snapshotState.driverChanges;
            v2Signal.metadata.driver_changes_available = snapshotState.driverChangesAvailable;
            v2Signal.metadata.change_reconciliation = snapshotState.changeReconciliation;
            v2Signal.metadata.change_reconciliation_note = snapshotState.changeReconciliationNote;
            v2Signal.metadata.trend_context = {
                score_trend: snapshotState.scoreDelta.label,
                last_signal_change: snapshotState.scoreDelta.previous_date
                    ? `Compared with ${snapshotState.scoreDelta.previous_date}`
                    : 'Baseline snapshot created',
                note: snapshotState.history.length > 1
                    ? `${snapshotState.history.length} daily snapshots are available for this market/mode.`
                    : 'Daily snapshot logging has started. Trend context will become more useful as history accumulates.'
            };
            try {
                v2Signal.metadata.historical_validation = await measureSignalStage('calibration', () => getMarketCalibration({ market, mode, enableSocial }), onTiming);
            } catch (error) {
                console.warn('Market calibration is temporarily unavailable:', error instanceof Error ? error.message : String(error));
            }
        }

        return {
            // METADATA (Production-grade additions)
            meta: {
                market,
                lastUpdated: new Date().toISOString(),
                fetchDurationMs,
                status: 'OK',
                dataQuality,
                vixSource: marketData.fearGauge.isFxProxy ? 'USD/MYR_VOL_PROXY' : 'CBOE_VIX',
                vixDisclaimer: marketData.fearGauge.isFxProxy
                    ? 'Using 20-day rolling USD/MYR volatility as the local fear gauge in scaled model points.'
                    : market === 'MY' ? 'USD/MYR volatility is unavailable; using US VIX as the fallback fear gauge.' : null,
                sentimentVelocity: marketData.sentimentOutput.components.vixScore > 0 ? (marketData.sentimentOutput.components.socialScore / marketData.sentimentOutput.components.vixScore).toFixed(2) : 'N/A', // Simple ratio as proxy for velocity for now
            },
            marketAura: aura,
            marketPulse: {
                indices: marketData.marketIndices,
                popular: marketData.popularStocks,
                active: marketData.activeStocks
            },
            rawMetrics: {
                vix: marketData.vixData?.price ?? null,
                vixChange: marketData.vixData?.change ?? null,
                vixAuraLevel: marketData.sentimentOutput.auraLevel,
                socialSentiment: parseFloat(marketData.combinedSentiment.toFixed(3)),
                scoreDescription: getScoreDescription(marketData.sentimentOutput.score),
                breakdown: {
                    reddit: parseFloat(marketData.redditSentiment.toFixed(3)),
                    stocktwits: parseFloat(marketData.stockTwitsSentiment.toFixed(3)),
                },
                components: marketData.sentimentOutput.components,
            },
            sources: {
                reddit: marketData.redditPosts,
                news: marketData.newsItems,
                stocktwits: marketData.stockTwits.slice(0, 10).map((t: StockTwit) => `${t.body.substring(0, 80)} [${t.sentiment || 'N/A'}]`),
            },
            v2: v2Signal,
        };
    } catch (error) {
        // Defensive: Return graceful error state instead of crashing
        console.error('getSmartSignal failed:', error);
        return {
            meta: {
                market,
                lastUpdated: new Date().toISOString(),
                fetchDurationMs: Date.now() - fetchStart,
                status: 'ERROR',
                dataQuality: 'UNAVAILABLE',
                error: error instanceof Error ? error.message : 'Unknown error',
            },
            marketAura: null,
            marketPulse: null,
            rawMetrics: null,
            sources: null,
        };
    }
};

function getSignalFromScore(score: number): SignalTier {
    if (score < 20) return 'strong-buy';
    if (score < 40) return 'buy';
    if (score < 65) return 'neutral';
    if (score < 85) return 'sell';
    return 'strong-sell';
}

function buildSourceToggleCounterfactual(
    indicators: IndicatorData[],
    sourceName: 'social' | 'news',
    sourceLabel: string,
    config: { market: MarketType; mode: MarketMode; enableSocial: boolean },
    active: boolean,
    marketData: AggregateMarketData,
    eligibleSourceCounts = {
        reddit: marketData.redditPosts.length,
        stockTwits: marketData.stockTwits.length,
        news: marketData.newsItems.length,
    },
): NonNullable<MarketSignal['metadata']['counterfactuals']>['source_toggle'] {
    const socialDataCount = getSourceIndicatorCount(sourceName, eligibleSourceCounts);

    if (socialDataCount === 0) {
        return {
            source: sourceName,
            source_label: sourceLabel,
            active,
            current_score: calculateCompositeScoreV2(indicators, config).composite_score,
            with_source_score: null,
            without_source_score: null,
            delta_without_source: null,
            summary: config.market === 'MY'
                ? `${sourceLabel} comparison unavailable because no news or Reddit evidence is eligible within the last 24 hours.`
                : `${sourceLabel} comparison unavailable because no current source data was fetched.`,
            unavailable_reason: config.market === 'MY'
                ? 'No eligible news or Reddit evidence within the last 24 hours.'
                : 'No current source data available.'
        };
    }

    const withSource = calculateCompositeScoreV2(
        indicators.map(indicator => indicator.name === sourceName ? { ...indicator, enabled: true } : indicator),
        { market: config.market, mode: config.mode, enableSocial: true }
    );
    const withoutSource = calculateCompositeScoreV2(
        indicators.map(indicator => indicator.name === sourceName ? { ...indicator, enabled: false } : indicator),
        { market: config.market, mode: config.mode, enableSocial: false }
    );
    const deltaWithoutSource = withoutSource.composite_score - withSource.composite_score;

    return {
        source: sourceName,
        source_label: sourceLabel,
        active,
        current_score: active ? withSource.composite_score : withoutSource.composite_score,
        with_source_score: withSource.composite_score,
        without_source_score: withoutSource.composite_score,
        delta_without_source: deltaWithoutSource,
        summary: `${sourceLabel} impact: ${withSource.composite_score} with source vs ${withoutSource.composite_score} without (${deltaWithoutSource >= 0 ? '+' : ''}${deltaWithoutSource}).`
    };
}
