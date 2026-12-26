import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { ideaFixture } from './v1050-ideas-fixture.mjs';
import { peerFixture } from '../qa/v1067-fixture.mjs';

const { load } = isolatedSnapshot();
const { ideaPeerPool, checkIdeaPeers } = load('src/components/v9/v1067-idea-peer.ts');
const { candidates, contenders, generatedAt } = ideaFixture.data;
const rows = [...candidates, ...contenders];
const row = (symbol, sector = 'Technology') => ({ symbol, sector });
const pool = ideaPeerPool('AAPL', [...rows, ...rows, row('1234.KL'), row('../bad')]);
assert.deepEqual(pool.map(item => item.symbol), ['MSFT', 'NVDA']);
assert.deepEqual(ideaPeerPool('CAT', rows), []);
assert.deepEqual(ideaPeerPool('AAPL', contenders), []);
assert.deepEqual(ideaPeerPool('A', [row('A', 'Other'), row('B', 'Other')]), []);
const dated = structuredClone(candidates[1]);
dated.symbol = 'DIFF';
dated.qualityCoverage.checks.find(check => check.key === 'operatingMarginPercent').reportingPeriods = ['2024-06-30'];
assert.equal(ideaPeerPool('MSFT', [candidates[1], dated])[0].symbol, 'DIFF');

const originalFetch = globalThis.fetch;
const originalNow = Date.now;
const reads = [];
let edit;
try {
    Date.now = () => Date.parse(generatedAt);
    globalThis.fetch = async url => {
        const target = new URL(url, 'http://localhost');
        const symbol = target.pathname.split('/').at(-1);
        reads.push(symbol);
        assert.equal(target.pathname, '/api/research/symbol/' + symbol);
        assert.equal(target.search, '?market=US&benchmark=defer');
        const response = peerFixture(symbol, generatedAt);
        edit?.(response.data);
        return Response.json(response);
    };
    const check = (list, offset = 0, signal = new AbortController().signal) => {
        reads.length = 0;
        return checkIdeaPeers('AAPL', list, offset, signal);
    };
    const match = await check(pool);
    assert.equal(match.peer, 'NVDA');
    assert.match(match.message, /Same industry · Test equipment · 2024-07-01 to 2025-06-30 · SEC EDGAR/);
    assert.deepEqual(reads, ['AAPL', 'NVDA'], 'prioritize current periods');
    assert.equal((await check([pool[0]])).peer, 'MSFT', 'authoritative current periods supersede scan dates');

    const list = ideaPeerPool('AAPL', ['AAPL', 'ONE', 'TWO', 'THREE', 'FOUR'].map(symbol => row(symbol)));
    edit = data => { if (data.symbol === 'ONE') data.quote.classification.industry = 'Software'; };
    assert.equal((await check(list)).peer, 'TWO');
    assert.deepEqual(reads, ['AAPL', 'ONE', 'TWO']);
    for (const change of [
        data => { data.quote.classification.industry = null; },
        data => { data.quote.classification.industry = 'Other industry'; },
        data => { data.quote.classification.sector = 'Healthcare'; },
        data => { data.quote.classification.retrievedAt = '2024-01-01T00:00:00Z'; },
        data => { data.quote.instrumentType = data.quote.classification.instrumentType = 'ETF'; },
        data => { data.fundamentals.history[0].netIncomePeriodStart = '2024-07-02'; },
        data => { data.fundamentals.history[0].reportingPeriod = '2025-05-31'; },
        data => { data.fundamentals.history = []; },
        data => { data.symbol = 'WRONG'; },
        data => { data.market = 'MY'; },
    ]) {
        edit = data => { if (data.symbol !== 'AAPL') change(data); };
        const rejected = await check(list);
        assert.equal(rejected.peer, undefined, String(change));
        assert.equal(rejected.next, 3);
        assert.deepEqual(reads, ['AAPL', 'ONE', 'TWO', 'THREE']);
    }
    edit = undefined;
    assert.equal((await check(list, 3)).peer, 'FOUR');
    assert.deepEqual(reads, ['AAPL', 'FOUR']);
    edit = data => { data.quote.classification.industry = 'REIT'; };
    assert.match((await check(list)).message, /industry-specific/);
    assert.deepEqual(reads, ['AAPL']);
    edit = data => { data.symbol = 'WRONG'; };
    await assert.rejects(check(list), /did not match/);
    const controller = new AbortController();
    edit = data => { if (data.symbol === 'ONE') controller.abort(); };
    await assert.rejects(check(list, 0, controller.signal), { name: 'AbortError' });
    assert.deepEqual(reads, ['AAPL', 'ONE']);
} finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
}
console.log('V10.67 filtered peers, industry, instrument, annual periods, identity, read limits and cancellation passed.');
