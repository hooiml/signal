import { parseResearchQuoteBatchResponse } from '@/lib/research/snapshot-input';
import type { ResearchQuoteBatchResult, ResearchQuoteRequest } from '@/lib/types/research-quote';

const reuseMs = 60_000;

export function quoteBody(records: readonly ResearchQuoteRequest[] | null) {
    const unique = new Map<string, ResearchQuoteRequest>();
    for (const record of records ?? []) {
        const symbol = record.symbol.trim().toUpperCase();
        unique.set(`${record.market}:${symbol}`, { symbol, market: record.market });
    }
    const targets = [...unique.values()]
        .sort((left, right) => left.market.localeCompare(right.market) || left.symbol.localeCompare(right.symbol))
        .slice(0, 50);
    return targets.length ? JSON.stringify(targets) : '';
}

export function quoteGaps(results: readonly ResearchQuoteBatchResult[]) {
    return results.flatMap(item => {
        const { market, symbol } = item.success ? item.data : item;
        const quote = item.success ? item.data.quote : null;
        const reason = !quote ? 'Quote source unavailable'
            : quote.price == null || quote.price <= 0 ? 'No usable price supplied'
            : !quote.currency ? 'Currency missing'
            : !quote.observedAt || !Number.isFinite(Date.parse(quote.observedAt)) ? 'Observation date missing'
            : quote.dailyChangePercent == null ? 'Daily change missing'
            : null;
        return reason ? [`${market} ${symbol} · ${reason}`] : [];
    });
}

async function loadQuotes(body: string, signal: AbortSignal, validateListings: boolean) {
    const response = await fetch('/api/research/quotes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal,
    });
    if (!response.ok) throw new Error('Quote request failed.');
    const payload = await response.json();
    signal.throwIfAborted();
    const results = parseResearchQuoteBatchResponse(payload);
    if (validateListings) {
        const requested: ResearchQuoteRequest[] = JSON.parse(body);
        const expected = new Set(requested.map(item => item.market + ':' + item.symbol));
        const matches = results.every(item => {
            const listing = item.success ? item.data : item;
            return expected.delete(listing.market + ':' + listing.symbol);
        });
        if (!matches || expected.size) throw new Error('Quote response does not match the requested listings.');
    }
    const fetchedAt: string = payload.data.fetchedAt;
    return { results, fetchedAt };
}

type Batch = Awaited<ReturnType<typeof loadQuotes>> & { expires: number };
type Pending = { controller: AbortController; users: number; promise: Promise<Batch> };

// One reader per mounted workspace. Keep only the public sidebar and full batch reads.
export function createQuoteReader(reuse: boolean) {
    const completed = new Map<string, Batch>();
    const pending = new Map<string, Pending>();
    function clear() {
        completed.clear();
        for (const read of pending.values()) read.controller.abort();
        pending.clear();
    }
    function read(body: string) {
        const now = Date.now();
        for (const [key, batch] of completed) if (batch.expires <= now) completed.delete(key);
        const cached = completed.get(body);
        if (cached) {
            return { promise: Promise.resolve(cached), release() {} };
        }
        let entry = pending.get(body);
        if (!entry) {
            const controller = new AbortController();
            const start = Date.now();
            const timeout = reuse ? setTimeout(() => controller.abort(), 30_000) : undefined;
            const promise = loadQuotes(body, controller.signal, reuse).then(value => {
                controller.signal.throwIfAborted();
                const checked = Date.parse(value.fetchedAt);
                const expires = Number.isFinite(checked) ? Math.min(start, checked) + reuseMs : 0;
                const batch = { ...value, expires };
                if (reuse && expires > Date.now() && quoteGaps(value.results).length === 0) {
                    if (completed.size >= 2) completed.delete(completed.keys().next().value!);
                    completed.set(body, batch);
                }
                return batch;
            }).finally(() => {
                clearTimeout(timeout);
                if (pending.get(body)?.controller === controller) pending.delete(body);
            });
            entry = { controller, users: 0, promise };
            pending.set(body, entry);
        }
        const request = entry;
        request.users++;
        return { promise: request.promise, release() {
            request.users--;
            // Let a replacement effect take over the same request within this commit.
            queueMicrotask(() => {
                if (!request.users && pending.get(body) === request) {
                    pending.delete(body);
                    request.controller.abort();
                }
            });
        } };
    }
    return { read, clear };
}
