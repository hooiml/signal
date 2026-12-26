import assert from 'node:assert/strict';
import { marketRequestFixture } from './market-request-fixture.mjs';
import { emptyEarningsCalendarFixture, researchSnapshotFixture } from './research-read-fixture.mjs';

const snapshotTime = researchSnapshotFixture.data.fetchedAt;

export function v9PlatformReadFixture(origin, { ownerWatchlist, onScore, holdingsSymbols } = {}) {
    const marketFixture = marketRequestFixture({ providerOverrides: { fetchVIX: () => ({
        price: 30.4, change: 0, observedAt: new Date('2026-09-11T20:00:00Z'),
    }) } });
    const scores = new Map();

    return async route => {
        const request = route.request();
        const url = new URL(request.url());
        const { pathname, searchParams } = url;
        if (url.origin !== origin) return route.abort();
        if (!pathname.startsWith('/api/')) return route.continue();
        if (pathname === '/api/research/calendar' && request.method() === 'POST') {
            if (holdingsSymbols && !searchParams.has('ticker')) {
                assert.equal(url.search, '?range=30&type=earnings&market=US');
                assert.deepEqual(request.postDataJSON(), holdingsSymbols.map(symbol => ({
                    symbol, market: 'US', nextReviewAt: null, lastReviewedAt: null, reviewAgeDays: null, earningsWithinDays: 30,
                })));
                return route.fulfill({ json: { success: true, data: { generatedAt: new Date().toISOString(),
                    rangeDays: 30, timezone: 'UTC', events: [], macroEvents: [], warnings: [] } } });
            }
            return route.fulfill({ json: emptyEarningsCalendarFixture(request, url) });
        }
        if (ownerWatchlist && pathname === '/api/research/quotes' && request.method() === 'POST') {
            const { symbol, market, quote, fetchedAt } = researchSnapshotFixture.data;
            assert.deepEqual(request.postDataJSON(), [{ symbol, market }]);
            const items = [{ success: true, data: { symbol, market, providerSymbol: symbol, fetchedAt, quote } }];
            return route.fulfill({ json: { success: true, data: { fetchedAt, items } } });
        }
        if (request.method() !== 'GET') return route.abort();

        const market = searchParams.get('market') ?? 'US';
        const mode = searchParams.get('mode') ?? 'standard';
        const enableSocial = searchParams.get('enableSocial') === 'true';
        if (pathname === '/api/signals/v2') {
            const key = `${market}:${mode}:${enableSocial}`;
            if (!scores.has(key)) {
                const score = marketFixture.route.GET(marketFixture.request(`market=${market}&mode=${mode}&enableSocial=${enableSocial}`))
                    .then(response => response.json()).then(payload => {
                        assert.equal(payload.success, true, `Fixture could not make a ${key} reading`);
                        return payload;
                    });
                scores.set(key, score);
            }
            const json = structuredClone(await scores.get(key));
            const response = onScore?.(key, json) ?? { json };
            return route.fulfill(response);
        }
        if (pathname === '/api/owner/session') {
            return route.fulfill({ json: { success: true, data: { configured: Boolean(ownerWatchlist), unlocked: Boolean(ownerWatchlist) } } });
        }
        if (pathname === '/api/research/watchlist' && ownerWatchlist) {
            const response = await ownerWatchlist();
            return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
        }
        if (pathname === '/api/research/symbol/AAPL') {
            return route.fulfill({ json: researchSnapshotFixture });
        }
        if (pathname.startsWith('/api/research/chart/')) {
            return route.fulfill({ json: { success: true, data: {
                market: pathname.endsWith('/KLCI') ? 'MY' : 'US', symbol: pathname.split('/').at(-1), fetchedAt: snapshotTime,
                chart: researchSnapshotFixture.data.chart,
            } } });
        }
        if (pathname === '/api/research/discovery') {
            return route.fulfill({ json: { success: true, data: {
                generatedAt: snapshotTime, universeSize: 0, scannedCount: 0, candidates: [], contenders: [],
                emergingCandidates: [], performance: [], historySnapshotCount: 0, warnings: [],
            } } });
        }
        if (pathname === '/api/signals/internals') {
            return route.fulfill({ json: { success: true, data: { market, available: false, updatedAt: null, items: [] } } });
        }
        if (pathname === '/api/signals/fear-greed') {
            return route.fulfill({ json: { success: true, data: {
                available: true, score: 31, rating: 'fear', previousClose: 35, oneWeekAgo: 44,
                oneMonthAgo: 56, updatedAt: snapshotTime, history: [],
            } } });
        }
        if (pathname === '/api/signals/replay' || pathname === '/api/signals/intraday') {
            return route.fulfill({ json: { success: true, data: {
                market, mode, enableSocial, summaries: [], day: searchParams.get('day') ?? snapshotTime.slice(0, 10),
                entries: [], hasEarlierCaptures: false,
            } } });
        }
        return route.fulfill({ json: { success: false, error: `Fixture excludes ${pathname}.` } });
    };
}
