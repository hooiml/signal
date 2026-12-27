import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { bursaSearchFixture, customBursaFixture } from '../qa/v1081-fixture.mjs';

const { load } = isolatedSnapshot();
const { bursaSectors, compareBursa, malaysiaListings, searchMalaysia } = load('src/components/v9/malaysia-discovery.ts');
const { bursaChoices } = load('src/lib/research/v1081-bursa-pair.ts');
const examples = bursaSectors.flatMap(item => item.companies);
const sample = name => bursaSectors.find(item => item.name === name).companies;
const utilities = sample('Utilities');
const choices = (rows, pair = utilities) => bursaChoices(rows, pair, examples);
const originalFetch = globalThis.fetch, originalNow = Date.now;
const now = Date.parse('2026-09-17T08:00:00Z');
const signal = new AbortController().signal;
const requests = [];
let edit = () => {};
try {
    Date.now = () => now;
    globalThis.fetch = async (path, options) => {
        requests.push(path);
        options.signal.throwIfAborted();
        const url = new URL(path, 'http://localhost');
        if (url.pathname === '/api/research/search') return Response.json(bursaSearchFixture(url.searchParams.get('q')));
        const symbol = url.pathname.split('/').at(-1);
        const response = customBursaFixture(symbol, now);
        edit(response.data);
        return Response.json(response);
    };
    const search = async (query, pair) => {
        const rows = await searchMalaysia(query, signal);
        assert.deepEqual(requests.splice(0), ['/api/research/search?market=MY&q=' + query]);
        return choices(rows, pair);
    };
    const [north] = await search('North', utilities);
    const [south] = await search('9002.KL', utilities);
    const bank = (await search('Harbour', sample('Financial Services'))).find(item => item.symbol === '9011');
    assert.deepEqual([north.symbol, south.symbol, bank.symbol], ['9001', '9002', '9011']);
    const pair = [north, south];
    const [fund, known, row] = bursaSearchFixture('North').data;
    const saved = [{ market: 'MY', symbol: row.symbol, companyName: row.name }];
    const [listing] = malaysiaListings(saved, 'North', [row]);
    assert.equal(north.researchSymbol, listing.symbol, 'Research uses the same ticker as the saved search result');
    assert.equal(south.researchSymbol, '9002.KL');
    assert.deepEqual(choices([fund, known, row]), [north]);
    assert.deepEqual(choices([row], pair), []);
    assert.deepEqual(choices([row, { ...row, name: 'Conflicting name' }]), []);
    assert.deepEqual(choices([known], pair), [{ ...utilities[0], researchSymbol: known.symbol }]);
    assert.deepEqual(choices([{ ...known, name: 'Wrong issuer' }], pair), []);
    for (const change of [
        { market: 'US' }, { instrumentType: 'ETF' }, { name: ' ' }, { name: '9001.KL' },
        ...['9001', 'MAYBANK.KL', 'KLCI.KL', '9001.KL.KL', '.KL', '9001..KL', '9001.US'].map(symbol => ({ symbol })),
    ]) assert.deepEqual(choices([{ ...row, ...change }]), []);
    for (const invalid of [[north], [north, north], [north, south, bank], [north, { ...south, symbol: '9001.KL' }]]) {
        await assert.rejects(compareBursa('Utilities', signal, invalid), /distinct/);
    }
    await assert.rejects(compareBursa('Utilities', AbortSignal.abort(), pair));
    assert.deepEqual(requests, []);

    async function compare(change = () => {}, selected = pair, sector = 'Utilities') {
        edit = change;
        const result = await compareBursa(sector, signal, selected);
        assert.deepEqual(requests.splice(0), selected.map(item => '/api/research/symbol/' + item.symbol + '?market=MY&benchmark=defer'));
        return result;
    }
    const full = await compare();
    assert.deepEqual([...full.prices], [['9001', 11.25], ['9002', 7.125]]);
    assert.equal(full.financials.end, '2025-12-31');
    assert.deepEqual(full.financials.rows[0].values, ['12%', '-5%']);
    assert.deepEqual((await compare(undefined, [south, north])).financials.rows[0].values, ['-5%', '12%']);
    const banks = await compare(undefined, [sample('Financial Services')[0], bank], 'Financial Services');
    assert.deepEqual(banks.financials.rows.map(row => row.label), ['Revenue growth', 'Net income']);
    for (const change of [
        s => s.symbol = '9002', s => s.market = 'US', s => s.quote.name = 'South Power',
        s => s.quote.instrumentType = 'ETF', s => s.quote.classification = null,
        s => s.quote.classification.retrievedAt = '2026-09-01T08:00:00Z',
    ]) {
        const result = await compare(s => { if (s.symbol === '9001') change(s); });
        assert.match(result.gap, /identity/);
        assert.ok(!result.prices && !result.financials);
    }
    for (const [change, reason] of [
        [s => s.quote.classification.industry = 'Utilities - Water', /unsupported/],
        [s => s.quote.classification.sector = 'Energy', /sector/],
        [s => s.quote.classification.industry = null, /industry/],
        [s => { if (s.symbol === '9002') s.quote.classification.industry = 'Utilities - Diversified'; }, /Industries differ/],
        [s => s.fundamentals.history[0].currency = 'USD', /MYR/],
        [s => { if (s.symbol === '9002') s.fundamentals.reportingPeriod = s.fundamentals.history[0].reportingPeriod = '2025-06-30'; }, /ends differ/],
    ]) {
        const result = await compare(change);
        assert.equal(result.prices.size, 2);
        assert.match(result.financials.issue, reason);
        assert.equal(result.financials.rows, undefined);
    }
    for (const change of [
        s => s.quote.currency = 'USD', s => s.quote.price = null,
        s => s.quote.observedAt = '2026-09-16T04:00:00Z', s => s.quote.observedAt = '2026-09-10T04:00:00Z',
    ]) {
        const result = await compare(s => { if (s.symbol === '9002') change(s); });
        assert.ok(result.gap && !result.prices);
        assert.deepEqual(result.financials, full.financials);
    }
    const controller = new AbortController();
    const pending = [];
    globalThis.fetch = (url, options) => new Promise(resolve => pending.push({ url, resolve, signal: options.signal }));
    const late = compareBursa('Utilities', controller.signal, pair);
    assert.equal(pending.length, 2);
    controller.abort();
    for (const request of pending) {
        assert.ok(request.signal.aborted);
        request.resolve(Response.json(customBursaFixture(request.url.split('/').at(-1).split('?')[0], now)));
    }
    await assert.rejects(late, { name: 'AbortError' });
} finally {
    Date.now = originalNow;
    globalThis.fetch = originalFetch;
}
console.log('PASS V10.81 · exact MY equity choices, two bounded reads, independent annual and price gaps, bank exclusions and cancellation');
