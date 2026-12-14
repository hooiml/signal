import { marketClockTime, SCORED_SENTIMENT_WINDOW_MS } from './market-observation-date';

type SourceIndicatorCounts = {
    readonly reddit: number;
    readonly stockTwits: number;
    readonly news: number;
};

export const MY_NEWS_ELIGIBILITY_VERSION = 1;
export const MY_NEWS_FRESHNESS_WINDOW_MS = SCORED_SENTIMENT_WINDOW_MS;
export const NEWS_SENTIMENT_HEADLINE_LIMIT = 10;

type DatedNewsItem = { readonly pubDate: string };
type RedditEvidence = { readonly created_utc: number | null };
type StockTwitsEvidence = { readonly created_at: string; readonly sentiment?: string };

export const isRecentSentimentSample = (timestamp: number, now: number) => Number.isFinite(timestamp)
    && timestamp <= now
    && now - timestamp <= SCORED_SENTIMENT_WINDOW_MS;

export function redditPublicationTime(post: RedditEvidence): number {
    return typeof post.created_utc === 'number' && post.created_utc > 0 ? post.created_utc * 1000 : Number.NaN;
}

export function getEligibleMyEvidence<T extends DatedNewsItem, R extends RedditEvidence>(
    news: readonly T[],
    reddit: readonly R[],
    now = Date.now(),
) {
    return {
        news: news.filter(item => isRecentSentimentSample(Date.parse(item.pubDate), now)),
        reddit: reddit.filter(post => isRecentSentimentSample(redditPublicationTime(post), now)),
    };
}

const rfcMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function newsPublicationTime(value: string): number {
    const iso = marketClockTime(value);
    if (Number.isFinite(iso)) return iso;
    // RSS publication times generally use RFC 822. Require a complete clock and explicit zone.
    const match = /^(?:[A-Z][a-z]{2}, )?(\d{1,2}) ([A-Z][a-z]{2}) (\d{4}) (\d{2}:\d{2}:\d{2}) (?:GMT|UT|UTC|[ECMP][SD]T|[+-]\d{4})$/.exec(value);
    if (!match) return Number.NaN;
    const month = rfcMonths.indexOf(match[2]) + 1;
    const day = match[1].padStart(2, '0');
    const date = `${match[3]}-${String(month).padStart(2, '0')}-${day}T${match[4]}Z`;
    return Number.isFinite(marketClockTime(date)) ? Date.parse(value) : Number.NaN;
}

/** Requires a valid timestamp inside the window for every scored sample. */
export function getScoredSentimentObservation(
    market: 'US' | 'MY',
    inputs: { readonly news: readonly DatedNewsItem[]; readonly reddit: readonly RedditEvidence[]; readonly stockTwits: readonly StockTwitsEvidence[] },
    now: number,
): string | null {
    const reddit = inputs.reddit.map(redditPublicationTime);
    const stockTwits = inputs.stockTwits
        .filter(post => post.sentiment === 'Bullish' || post.sentiment === 'Bearish')
        .map(post => marketClockTime(post.created_at));
    // An available StockTwits source without rated posts contributes a neutral score with no dated sample.
    if (market === 'US' && inputs.stockTwits.length > 0 && stockTwits.length === 0) return null;
    const timestamps = market === 'MY'
        ? [...reddit, ...inputs.news.slice(0, NEWS_SENTIMENT_HEADLINE_LIMIT).map(item => newsPublicationTime(item.pubDate))]
        : [...reddit, ...stockTwits];
    return timestamps.length > 0 && timestamps.every(timestamp => isRecentSentimentSample(timestamp, now))
        ? new Date(Math.max(...timestamps)).toISOString() : null;
}

export const getSourceIndicatorCount = (source: 'social' | 'news', counts: SourceIndicatorCounts) =>
    source === 'news' ? counts.news + counts.reddit : counts.reddit + counts.stockTwits;

export const shouldEnableSourceIndicator = (
    requested: boolean,
    source: 'social' | 'news',
    counts: SourceIndicatorCounts,
) => requested && getSourceIndicatorCount(source, counts) > 0;
