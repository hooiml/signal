import Parser from 'rss-parser';
import { newsPublicationTime } from './source-indicator';

export interface NewsItem {
    title: string;
    link: string;
    pubDate: string;
    contentSnippet?: string;
    source: string;
}

const parser = new Parser();
const myParser = new Parser({ timeout: 8_000 });

const US_FEEDS = [
    { url: 'https://feeds.content.dowjones.io/public/rss/mw_bulletins', source: 'MarketWatch' },
    { url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664', source: 'CNBC Finance' },
    { url: 'https://news.google.com/rss/search?q=US+stock+market+S%26P+500+when%3A1d&hl=en-US&gl=US&ceid=US:en', source: 'Google News (US)' },
];

const PERSONAL_ADVICE_PATTERN = /(?:\b(?:my husband|my wife|my brother|my sister|my mother|my father|my parents|is he being fair|is she being fair|should i ask|am i wrong|should i accept a lower pension|stay-at-home (?:mom|dad))\b|\bwhat can i do\b|\braid (?:his|her|my) 401\(k\))/i;

function isPersonalAdviceHeadline(title: string): boolean {
    return PERSONAL_ADVICE_PATTERN.test(title);
}

const MY_FEEDS = [
    { url: 'https://news.google.com/rss/search?q=business+finance+malaysia+when%3A1d&hl=en-MY&gl=MY&ceid=MY:en', source: 'Google News (MY)' }
];

const NEWS_ITEM_LIMIT = 12;

/** Validate, deduplicate and order a feed before limiting the retained items. */
export function normalizeNewsItems(items: readonly NewsItem[], limit = NEWS_ITEM_LIMIT, now = Date.now()): NewsItem[] {
    const unique = new Map<string, NewsItem>();
    const keysByUrl = new Map<string, string>();
    const keysByTitle = new Map<string, string>();

    for (const item of items) {
        if (!item || typeof item.title !== 'string') continue;
        const title = item.title.trim();
        if (!title) continue;

        const titleKey = title.toLowerCase().replace(/\s+/g, ' ');
        let link = typeof item.link === 'string' ? item.link.trim() : '';
        try {
            const url = new URL(link);
            if (url.protocol !== 'http:' && url.protocol !== 'https:') link = '';
            else {
                url.hash = '';
                for (const key of [...url.searchParams.keys()]) {
                    if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
                }
                link = url.toString();
            }
        } catch {
            link = '';
        }

        const pubDate = typeof item.pubDate === 'string' ? item.pubDate : '';
        const normalized = { ...item, title, link, pubDate };
        const key = (link ? keysByUrl.get(link) : undefined) ?? keysByTitle.get(titleKey) ?? `item:${unique.size}`;
        const existing = unique.get(key);
        const nextDate = Date.parse(normalized.pubDate);
        const existingDate = existing ? Date.parse(existing.pubDate) : Number.NaN;
        const nextRank = !Number.isFinite(nextDate) ? 2 : nextDate > now ? 1 : 0;
        const existingRank = !Number.isFinite(existingDate) ? 2 : existingDate > now ? 1 : 0;
        if (!existing || nextRank < existingRank || (nextRank === existingRank && nextDate > existingDate)) {
            unique.set(key, normalized);
        }
        if (link) keysByUrl.set(link, key);
        keysByTitle.set(titleKey, key);
    }

    return [...unique.values()]
        .sort((left, right) => {
            const leftDate = Date.parse(left.pubDate);
            const rightDate = Date.parse(right.pubDate);
            const leftValid = Number.isFinite(leftDate);
            const rightValid = Number.isFinite(rightDate);
            const leftRank = !leftValid ? 2 : leftDate > now ? 1 : 0;
            const rightRank = !rightValid ? 2 : rightDate > now ? 1 : 0;
            if (leftRank !== rightRank) return leftRank - rightRank;
            return leftValid ? rightDate - leftDate : 0;
        })
        .slice(0, Math.max(0, limit));
}

export const fetchMarketNews = async (market: 'US' | 'MY', scope: 'preview' | 'sentiment' = 'preview'): Promise<NewsItem[]> => {
    const feeds = market === 'US' ? US_FEEDS : MY_FEEDS;
    const fullUsFeed = market === 'US' && scope === 'sentiment';

    const promises = feeds.map(async (feed) => {
        try {
            const feedData = await (market === 'MY' ? myParser : parser).parseURL(feed.url);
            const rows = market === 'MY' || fullUsFeed ? feedData.items : feedData.items.slice(0, NEWS_ITEM_LIMIT);
            const items = rows.map(item => ({
                title: item.title || '',
                link: item.link || '',
                // A loose date must not displace a verified duplicate during normalization.
                pubDate: fullUsFeed && !Number.isFinite(newsPublicationTime(item.pubDate ?? '')) ? '' : item.pubDate || '',
                contentSnippet: item.contentSnippet,
                source: feed.source
            }));
            return market === 'MY'
                ? normalizeNewsItems(items)
                : items.filter(item => !isPersonalAdviceHeadline(item.title));
        } catch (error) {
            console.error(`Error fetching RSS ${feed.source}:`, error);
            return [];
        }
    });

    const results = await Promise.all(promises);
    return market === 'MY'
        ? results.flat()
        : normalizeNewsItems(results.flat(), fullUsFeed ? Infinity : NEWS_ITEM_LIMIT);
};
