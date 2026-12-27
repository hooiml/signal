import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { overlappingIdeas } from './v1075-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { filterDiscoveryRows, defaultDiscoveryFilterState } = load('src/lib/research/discover-v9.ts');
const { trendingIdeaSummary } = load('src/components/v9/trending-ideas.ts');
const data = parseDiscoveryResponseV6(overlappingIdeas());
const now = Date.parse(data.generatedAt);
const rows = [...data.candidates, ...data.contenders].map((row, index) => ({ ...row, rank: index + 1 }));
const original = structuredClone(rows);
const summary = (input, time = now, scan = data) => trendingIdeaSummary(scan, input, data.candidates.length, time);
const full = summary(rows);
assert.deepEqual(full.ideas.map(({ id, symbol, rank }) => [id, symbol, rank]), [
    ['emerging', 'AAPL', 1], ['quality', 'MSFT', 2], ['improving', 'NVDA', 4],
]);
assert.deepEqual([...full.additional.keys()], ['MSFT']);
assert.equal(full.counts.overlap, 1);

const filters = { ...defaultDiscoveryFilterState, sector: 'Technology', rules: { minQuality: 75 } };
const filtered = filterDiscoveryRows(rows, filters, new Set(), data.generatedAt);
const only = summary(filtered);
assert.equal(only.ideas.length, 1);
assert.equal(only.ideas[0].id, 'emerging');
assert.equal(only.ideas[0].rank, 2);
assert.deepEqual(only.ideas, full.additional.get('MSFT'), 'The trend evidence follows the stock when the primary changes');
assert.deepEqual(only.additional.get('MSFT'), [full.ideas[1]], 'Use the same quality reason and concern as the primary');
assert.equal(full.ideas[1].concern, 'Valuation looks expensive.');
assert.deepEqual(summary([...filtered, ...filtered]).additional, only.additional);
assert.equal(summary(rows.filter(row => row.symbol !== 'MSFT')).additional.size, 0);
assert.equal(summary(filtered, now + 3_600_000).additional.size, 0);
assert.equal(summary(filtered, now, { ...data, dailyChanges: undefined }).additional.size, 0);
assert.equal(summary([{ ...filtered[0], qualityCoverage: undefined }]).additional.size, 0);
assert.equal(summary([{ ...filtered[0], risk: 'high' }]).additional.size, 0);

const contender = { ...filtered[0], symbol: 'NVDA', rank: 4, rankChange1Week: 2, scoreChange1Week: 3 };
const triple = summary([contender, contender]);
assert.equal(triple.ideas.length, 1);
assert.equal(triple.counts.overlap, 1);
assert.deepEqual(triple.additional.get('NVDA').map(item => item.id), ['quality', 'improving']);
assert.deepEqual(triple.additional.get('NVDA')[1], full.ideas[2]);
assert.deepEqual(rows, original);
console.log('V10.75 additional Trending questions regression passed');
