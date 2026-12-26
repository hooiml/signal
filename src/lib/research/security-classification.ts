import { revalidateTag, unstable_cache } from 'next/cache';
import { searchSecurities } from './security-search';
import { toYahooSymbol } from './listing-identity';
import { listingCheckWarnings } from './v10-research-reading';
import type { ResearchMarket } from '../types/research';
import type { ResearchSnapshot } from '../types/research-snapshot';

type Classification = NonNullable<ResearchSnapshot['quote']['classification']>;
const dailyCacheSeconds = 86_400;
const retryWindowMs = 30_000;
const maxRetryKeys = 16;

/** Resolve metadata server-side by exact provider identity, never by a name or browser selection. */
async function lookup(canonical: string, market: ResearchMarket): Promise<Classification | null> {
    const rows = await searchSecurities(canonical, market);
    const match = rows.find(row => row.symbol === canonical && row.market === market);
    if (!match) return null;
    return { source: 'Yahoo Finance', instrumentType: match.instrumentType, sector: match.sector,
        industry: match.industry, retrievedAt: new Date(Date.now()).toISOString() };
}

// Only the throttle and active requests are local. All workers use the tagged cache for ordinary reads.
type RetryEntry = { until: number; pending?: ReturnType<typeof lookup> };
const retries = new Map<string, RetryEntry>();

export async function getSecurityClassification(symbol: string, market: ResearchMarket, retry = false) {
    const canonical = toYahooSymbol(symbol, market).toUpperCase();
    const key = `${market}:${canonical}`;
    const tag = 'research-classification:' + key;
    const now = Date.now();
    if (!retry) {
        return unstable_cache(lookup, ['research-security-classification-v3'], {
            revalidate: dailyCacheSeconds, tags: [tag],
        })(canonical, market);
    }

    for (const [key, entry] of retries) if (!entry.pending && entry.until <= now) retries.delete(key);
    const previous = retries.get(key);
    if (previous?.pending) return previous.pending;
    if (previous) throw new Error(listingCheckWarnings.throttled);
    if (retries.size >= maxRetryKeys) throw new Error(listingCheckWarnings.saturated);

    const entry: RetryEntry = { until: now + retryWindowMs };
    entry.pending = lookup(canonical, market).then(classification => {
        // Expire only this listing in the shared Data Cache after a completed provider check.
        revalidateTag(tag, { expire: 0 });
        return classification;
    }).finally(() => { delete entry.pending; });
    retries.set(key, entry);
    return entry.pending;
}
