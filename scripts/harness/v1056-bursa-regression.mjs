import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { bursaFixture } from '../qa/v1056-fixture.mjs';

const { load } = isolatedSnapshot();
const { bursaSectors, compareBursa, malaysiaListings } = load('src/components/v9/malaysia-discovery.ts');
const { fetchYahooResearch } = load('src/lib/research/yahoo-research.ts');
const sectors = {
    'Financial Services': ['1155', '1295'],
    'Utilities': ['5347', '6742'],
    'Telecommunications & Media': ['6947', '6012'],
};
const now = Date.parse('2026-09-17T08:00:00Z');
const originalNow = Date.now;
const originalFetch = globalThis.fetch;
const requests = [];
let change = () => {};
try {
    Date.now = () => now;
    globalThis.fetch = async (url, options) => {
        requests.push(url);
        options.signal.throwIfAborted();
        const symbol = url.split('/').at(-1).split('?')[0];
        const response = bursaFixture(symbol, now);
        if (symbol === '6742') change(response.data);
        return Response.json(response);
    };
    const run = (name = 'Utilities', signal = new AbortController().signal) => compareBursa(name, signal);
    assert.deepEqual(bursaSectors.map(item => item.name), Object.keys(sectors));
    assert.deepEqual(malaysiaListings([], '', []).map(row => row.symbol), ['1155', '1295', '5347']);
    assert.equal(malaysiaListings([], 'malayan banking', [])[0].symbol, '1155');
    assert.equal(malaysiaListings([], 'maxis', [])[0].providerSymbol, '6012.KL');
    await assert.rejects(run('US'), /Unknown/);
    await assert.rejects(run('Utilities', AbortSignal.abort()));
    assert.deepEqual(requests, []);
    for (const [sector, symbols] of Object.entries(sectors)) {
        const rows = malaysiaListings([{ market: 'MY', symbol: 'OTHER', companyName: 'Unrelated' }], '', [], sector);
        assert.deepEqual(rows.map(row => row.providerSymbol), symbols.map(code => code + '.KL'));
        const pair = await run(sector);
        assert.deepEqual([...pair.prices.keys()], symbols);
        assert.equal(pair.date, '2026-09-17');
        assert.deepEqual(requests.splice(0), symbols.map(code => '/api/research/symbol/' + code + '?market=MY&benchmark=defer'));
    }
    for (const [edit, reason] of [
        [row => row.market = 'US', /identity/],
        [row => row.symbol = '5347', /identity/],
        [row => row.quote.name = 'Another company', /identity/],
        [row => row.quote.instrumentType = 'ETF', /identity/],
        [row => row.quote.classification = null, /identity/],
        [row => row.quote.classification.instrumentType = 'ETF', /identity/],
        [row => row.quote.classification.retrievedAt = '2026-09-10T00:00:00Z', /identity/],
        [row => row.quote.currency = 'USD', /MYR/],
        [row => row.quote.currency = null, /MYR/],
        [row => row.quote.price = 0, /MYR/],
        [row => row.quote.price = null, /MYR/],
        [row => row.quote.observedAt = null, /date/],
        [row => row.quote.observedAt = '2026-09-17', /date/],
        [row => row.quote.observedAt = '2026-09-17T08:00:10Z', /date/],
        [row => row.quote.observedAt = '2026-09-12T08:00:00Z', /date/],
        [row => row.fetchedAt = '2026-09-17T08:05:00Z', /date/],
        [row => row.quote.observedAt = '2026-09-16T15:59:59Z', /dates differ/],
    ]) {
        change = edit;
        const result = await run();
        assert.match(result.gap, reason);
        assert.ok(!('prices' in result));
    }
    change = row => row.quote.observedAt = '2026-09-16T16:00:00Z';
    assert.deepEqual([...(await run()).prices.values()], [11.25, 7.125], 'midnight in Kuala Lumpur');
    change = row => delete row.quote;
    await assert.rejects(run());
    requests.length = 0;
    globalThis.fetch = async url => { requests.push(url); return new Response(null, { status: 503 }); };
    await assert.rejects(run());
    assert.equal(requests.length, 2);
} finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
}

const chartRow = {
    meta: { symbol: '6742.KL', longName: 'YTL Power International Berhad', instrumentType: 'EQUITY',
        currency: 'MYR', regularMarketPrice: 7.125, regularMarketTime: now / 1000 },
    timestamp: [now / 1000],
    indicators: { quote: [{ open: [7], high: [7.2], low: [7], close: [7.125], volume: [5000] }] },
};
let providerRows = [chartRow];
let chartError = null;
try {
    globalThis.fetch = async url => {
        const request = new URL(url);
        assert.equal(request.pathname, '/v8/finance/chart/6742.KL');
        assert.equal(request.searchParams.get('range'), '1y');
        return Response.json({ chart: { result: providerRows, error: chartError } });
    };
    const valid = await fetchYahooResearch('6742', 'MY');
    assert.equal(valid.name, chartRow.meta.longName);
    assert.equal(valid.instrumentType, 'EQUITY');
    assert.equal(valid.price, 7.125);
    assert.equal(valid.chart.points.length, 1);
    for (const symbol of ['9999.KL', undefined, '6742']) {
        providerRows = [{ ...chartRow, meta: { ...chartRow.meta, symbol } }];
        await assert.rejects(fetchYahooResearch('6742', 'MY'), /listing identity/);
    }
    providerRows = [chartRow, { ...chartRow, meta: { ...chartRow.meta, symbol: '9999.KL' } }];
    await assert.rejects(fetchYahooResearch('6742', 'MY'), /listing identity/);
    providerRows = [chartRow];
    chartError = { code: 'Not Found' };
    await assert.rejects(fetchYahooResearch('6742', 'MY'), /listing identity/);
} finally {
    globalThis.fetch = originalFetch;
}
console.log('V10.56 passed · Bursa pairs, bounded reads, identity, currency, dates, gaps and cancellation');
