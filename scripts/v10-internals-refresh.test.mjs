import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import ts from 'typescript';
import { researchSnapshotFixture } from './harness/research-read-fixture.mjs';

const require = createRequire(import.meta.url);
const code = ts.transpileModule(readFileSync('src/app/api/signals/internals/route.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const start = Date.parse(researchSnapshotFixture.data.fetchedAt);
const ttl = 15 * 60 * 1000;
const points = Array.from({ length: 150 }, (_, i) => ({
    time: new Date(start - (149 - i) * 86_400_000).toISOString().slice(0, 10),
    close: 100 + i,
}));

// Use the real request handler and response serialization with an isolated cache per test.
function fixture() {
    const state = { now: start, calls: [], unavailable: new Set(), hold: null, points };
    const resolve = id => {
        if (id === 'next/server') return require(id);
        assert.equal(id, '@/lib/research/yahoo-research');
        return { fetchYahooResearchChart: async (symbol, market, range) => {
            state.calls.push([symbol, market, range]);
            await state.hold;
            if (state.unavailable.has(symbol)) throw new Error('Unavailable chart');
            return { ...researchSnapshotFixture.data.chart, points: state.points };
        } };
    };
    const route = {};
    new Function('require', 'exports', 'Date', code)(resolve, route, class extends Date {
        static now() { return state.now; }
    });
    const get = market => route.GET(new Request('http://fixture.invalid/api/signals/internals?market=' + market));
    const read = async market => {
        const response = await get(market);
        assert.equal(response.status, 200);
        const body = await response.json();
        assert.equal(body.success, true);
        return body.data;
    };
    return { state, get, read };
}

for (const [market, symbols, items] of [
    ['US', ['SPY', 'TLT', 'HYG', 'LQD', 'RSP'], ['credit', 'breadth', 'safe_haven']],
    ['MY', ['KLCI', 'MYR=X', 'HYG', 'LQD'], ['klci_trend', 'myr_fx', 'global_credit']],
]) {
    test(market + ' overlaps share one refresh without extending its lifetime', async () => {
        const { state, read } = fixture();
        let release;
        state.hold = new Promise(resolve => { release = resolve; });
        const first = read(market);
        state.now += 500;
        const second = read(market.toLowerCase());
        release();
        const [a, b] = await Promise.all([first, second]);
        assert.equal(state.calls.length, symbols.length);
        assert.deepEqual(state.calls, symbols.map(symbol => [symbol, symbol === 'KLCI' ? 'MY' : 'US', '1y']));
        assert.deepEqual(a, b);
        assert.equal(a.market, market);
        assert.equal(a.updatedAt, new Date(start).toISOString());
        assert.deepEqual(a.items.map(item => item.id), items);
        for (const item of a.items) {
            assert.deepEqual(item.points.map(point => point.date), points.slice(-60).map(point => point.time));
        }
        state.now = start + ttl - 1;
        assert.deepEqual(await read(market), a);
        assert.equal(state.calls.length, symbols.length);
        state.now++;
        const renewed = await Promise.all([read(market), read(market)]);
        assert.equal(state.calls.length, 2 * symbols.length);
        assert.equal(renewed[0].updatedAt, new Date(start + ttl).toISOString());
        assert.deepEqual(renewed[0], renewed[1]);
    });
}

test('markets stay separate and partial results retain all available series', async () => {
    const { state, get, read } = fixture();
    assert.equal((await get('invalid')).status, 400);
    assert.equal(state.calls.length, 0);
    state.unavailable.add('HYG');
    const [us, my] = await Promise.all([read('US'), read('MY')]);
    assert.deepEqual(us.items.map(item => item.id), ['breadth', 'safe_haven']);
    assert.deepEqual(my.items.map(item => item.id), ['klci_trend', 'myr_fx']);
    assert.deepEqual(await read('MY'), my);
    assert.deepEqual(await read('US'), us);
    assert.equal(state.calls.length, 9);
});

test('an empty refresh is shared only until it settles and can be retried immediately', async () => {
    const { state, read } = fixture();
    state.unavailable = new Set(['KLCI', 'MYR=X', 'HYG', 'LQD']);
    const [a, b] = await Promise.all([read('MY'), read('MY')]);
    assert.equal(a.available, false);
    assert.deepEqual(a, b);
    assert.equal(state.calls.length, 4);
    state.unavailable.clear();
    assert.equal((await read('MY')).items.length, 3);
    assert.equal(state.calls.length, 8);
});

test('a preparation error releases the pending refresh for a fresh attempt', async () => {
    const { state, read } = fixture();
    state.points = [null];
    const failed = await Promise.all([read('US'), read('US')]);
    for (const result of failed) {
        assert.deepEqual(result, { market: 'US', available: false, updatedAt: null, items: [] });
    }
    assert.equal(state.calls.length, 5);
    state.points = points;
    assert.equal((await read('US')).items.length, 3);
    assert.equal(state.calls.length, 10);
});
