import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { scan, filters, reading } from './v1076-fixture.mjs';

const { load } = isolatedSnapshot();
const { outsideIdeaPeers, ideaPeerPool, checkIdeaPeers } = load('src/components/v9/v1067-idea-peer.ts');
const { filterDiscoveryRows } = load('src/lib/research/discover-v9.ts');
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { trendingIdeaSummary } = load('src/components/v9/trending-ideas.ts');
const { writeScanFilters, scanReturn } = load('src/components/v9/discover-scan-navigation.ts');
const data = parseDiscoveryResponseV6(scan);
const { candidates, contenders, generatedAt } = data;
const rows = [...candidates, ...contenders];
const saved = new Set(['IBM']);
const screen = filters(85);
const before = structuredClone({ rows, screen, saved });
const matched = filterDiscoveryRows(rows, screen, saved, generatedAt);
const outside = outsideIdeaPeers(rows, screen, saved, generatedAt);
const pool = ideaPeerPool('AAPL', matched, outside);
const symbols = items => items.map(item => item.symbol);
assert.deepEqual(symbols(matched), ['AAPL', 'MSFT']);
for (const min of [85, 86]) {
    const ranked = filterDiscoveryRows(rows.map((row, i) => ({ ...row, rank: i + 1 })), filters(min), saved, generatedAt);
    const ideas = trendingIdeaSummary(data, ranked, candidates.length, Date.parse(generatedAt)).ideas;
    assert.ok(ideas.some(idea => idea.id === 'emerging' && idea.symbol === 'AAPL' && idea.rank === 1));
    const params = new URLSearchParams({ fromScan: 'trending', scanMarket: 'MY', scanRow: 'AAPL',
        compareFirst: 'US:AAPL', comparePeer: 'US:NVDA' });
    writeScanFilters(params, 'trending', filters(min));
    assert.deepEqual(scanReturn(params, 'US', 'AAPL', true).discover, {
        discover: 'trending', market: 'MY', scanRow: 'AAPL', sector: 'Technology', lowRisk: '1', hideSaved: '1',
        screen: JSON.stringify(filters(min).rules),
    });
}
assert.deepEqual(symbols(ideaPeerPool('AAPL', matched)), ['MSFT']);
assert.deepEqual(symbols(pool), ['AMD', 'INTC', 'ORCL', 'NVDA']);
assert.deepEqual(ideaPeerPool('AAPL', matched, [...outside, ...outside, ...matched]), pool);
assert.deepEqual(ideaPeerPool('AAPL', filterDiscoveryRows(rows, filters(86), saved, generatedAt)), []);
assert.ok(!symbols(outside).includes('IBM'));
assert.deepEqual(outsideIdeaPeers([contenders[0]], screen, saved, generatedAt), []);
assert.ok(symbols(outsideIdeaPeers(rows, { ...screen, hideSaved: false }, saved, generatedAt)).includes('IBM'));
assert.deepEqual(outsideIdeaPeers(rows, { ...screen, rules: {}, lowRiskOnly: false }, saved, generatedAt), []);
const nvda = outside.find(row => row.symbol === 'NVDA');
assert.deepEqual(nvda.misses, ['Risk · moderate · requires low', 'Score 73 · 85 minimum · 12 points short']);
assert.deepEqual(nvda.unknown, ['3M ≥ 5%']);
const explain = (row, rules, retained) => outsideIdeaPeers([row], { ...screen, rules, lowRiskOnly: false },
    saved, generatedAt, retained)[0];
const apple = candidates[0];
assert.deepEqual(explain(apple, { minOperatingMargin: 5 }).misses, []);
assert.deepEqual(explain(apple, { minOperatingMargin: 5 }).unknown, ['Operating margin ≥ 5%']);
assert.equal(explain(apple, { minScore: 86, min3m: 5 }), undefined);
assert.match(explain(apple, { trendWeight: 50, minCustomScore: 90 }).misses[0], /Custom score 73 · 90 minimum/);
assert.match(explain(apple, { max3m: 10 }).misses[0], /3M change 18.4% · 10% maximum/);
const dated = { ...apple, catalyst: { date: '2026-12-01' } };
assert.match(explain(dated, { earningsDays: 2 }).misses[0], /Days to earnings 5 · 2 maximum/);
assert.deepEqual(explain(dated, { earningsDays: 2 }, new Map([['AAPL', generatedAt]])).unknown, ['Earnings within 2 days']);

const originalFetch = globalThis.fetch, originalNow = Date.now;
const reads = [];
try {
    Date.now = () => Date.parse(generatedAt);
    globalThis.fetch = async url => {
        const target = new URL(url, 'http://localhost');
        const symbol = target.pathname.split('/').at(-1);
        reads.push(symbol);
        assert.equal(target.pathname + target.search, '/api/research/symbol/' + symbol + '?market=US&benchmark=defer');
        return Response.json(reading(symbol));
    };
    const signal = new AbortController().signal;
    const initial = await checkIdeaPeers('AAPL', ideaPeerPool('AAPL', matched), 0, signal);
    assert.equal(initial.exhausted, true);
    assert.deepEqual(reads.splice(0), ['AAPL', 'MSFT']);
    const batch = await checkIdeaPeers('AAPL', pool, 0, signal);
    assert.equal(batch.peer, undefined);
    assert.equal(batch.exhausted, false);
    assert.equal(batch.next, 3);
    assert.deepEqual(reads.splice(0), ['AAPL', 'AMD', 'INTC', 'ORCL']);
    const match = await checkIdeaPeers('AAPL', pool, batch.next, signal);
    assert.equal(match.peer, 'NVDA');
    assert.match(match.message, /Same industry · Test equipment · 2024-07-01 to 2025-06-30 · SEC EDGAR/);
    assert.deepEqual(reads, ['AAPL', 'NVDA']);
    const one = filters(86);
    const onlyApple = filterDiscoveryRows(rows, one, saved, generatedAt);
    const extended = ideaPeerPool('AAPL', onlyApple, outsideIdeaPeers(rows, one, saved, generatedAt));
    reads.length = 0;
    const first = await checkIdeaPeers('AAPL', extended, 0, signal);
    assert.equal(first.next, 3);
    assert.deepEqual(reads.splice(0), ['AAPL', 'AMD', 'INTC', 'ORCL']);
    assert.equal((await checkIdeaPeers('AAPL', extended, first.next, signal)).peer, 'NVDA');
    assert.deepEqual(reads, ['AAPL', 'NVDA'], 'stop before MSFT when the first eligible peer is confirmed');
    assert.deepEqual({ rows, screen, saved }, before);
} finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
}
console.log('V10.76 peer pools, measured misses, missing evidence, saved exclusions and bounded checks passed.');
