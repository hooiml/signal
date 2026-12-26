import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { ideaFixture } from './v1050-ideas-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { filterDiscoveryRows, defaultDiscoveryFilterState } = load('src/lib/research/discover-v9.ts');
const { trendingIdeaSummary, trendingIdeas } = load('src/components/v9/trending-ideas.ts');
const data = parseDiscoveryResponseV6(ideaFixture);
const now = Date.parse(data.generatedAt);
const rows = [...data.candidates, ...data.contenders].map((row, i) => ({ ...row, rank: i + 1 }));
const original = structuredClone(rows);
const [trend, quality, weak, contender] = rows;
const summary = (input = rows, time = now, scan = data) =>
    trendingIdeaSummary(scan, input, scan.candidates.length, time);
const full = summary();
assert.equal(full.status, 'ready');
assert.equal(full.counts.returned, 4, 'The six symbols in scan coverage are not the ranked list');
assert.equal(full.counts.incomplete, 1, 'Missing financials do not disqualify an eligible trend or contender');
assert.deepEqual(full.ideas, trendingIdeas(data, rows, 3, now));
assert.deepEqual(full.ideas.map(item => item.symbol), ['AAPL', 'MSFT', 'NVDA']);
assert.equal(summary([...rows, { ...quality, symbol: 'AMD' }]).counts.alternatives, 0);
const beforeExpiry = summary(rows, now + 3_599_999);
assert.equal(beforeExpiry.ageMinutes, 59);
assert.equal(beforeExpiry.remaining, 1);
assert.deepEqual(beforeExpiry.ideas, full.ideas);
const expired = summary(rows, now + 3_600_000);
assert.equal(expired.status, 'expired');
assert.equal(expired.remaining, 0);
assert.deepEqual(expired.ideas, []);
assert.equal(expired.counts.incomplete, 0, 'An expired scan does not establish a row-level evidence failure');
for (const invalid of [summary(rows, now - 1), summary(rows, now, { ...data, generatedAt: 'bad' })]) {
    assert.equal(invalid.status, 'unknown');
    assert.equal(invalid.ageMinutes, null);
    assert.deepEqual(invalid.ideas, []);
}
assert.equal(summary(rows, now, { ...data, dailyChanges: undefined }).status, 'session');
assert.equal(summary([], now, { ...data, candidates: [], contenders: [] }).counts.returned, 0);

const both = { ...quality, earlyTrendStage: 'emerging', distanceFromMa50Percent: 3 };
const only = summary([both, both]);
assert.deepEqual(only.counts, { returned: 4, filtered: 3, incomplete: 0, highRisk: 0, missed: 0, overlap: 1, alternatives: 0 });
assert.deepEqual(only.ideas.map(item => [item.id, item.symbol, item.rank]), [['emerging', 'MSFT', 2]]);
const alternative = summary([both, trend, contender]);
assert.equal(alternative.counts.overlap, 1);
assert.deepEqual(alternative.ideas, full.ideas, 'Try a different trend before dropping a question');
const sameSlot = summary([trend, { ...weak, earlyTrendStage: 'emerging', distanceFromMa50Percent: 2 }]);
assert.equal(sameSlot.counts.alternatives, 1);
assert.equal(sameSlot.counts.overlap, 0);
assert.deepEqual(sameSlot.ideas, [full.ideas[0]]);

const filters = { ...defaultDiscoveryFilterState, rules: { minScore: 99 } };
const filtered = filterDiscoveryRows(rows, filters, new Set(), data.generatedAt);
const none = summary(filtered);
assert.equal(none.counts.filtered, 4);
assert.equal(none.counts.missed, 0);
const gaps = trendingIdeaSummary(data, [], data.candidates.length, now, new Set([...rows.map(row => row.symbol), 'OTHER']));
assert.equal(gaps.filterGaps, 4);
assert.equal(gaps.counts.filtered, 0);
assert.equal(gaps.counts.incomplete, 4);
assert.deepEqual(none.ideas, []);
assert.equal(filters.rules.minScore, 99);
const mixed = summary([{ ...trend, risk: 'high' }, { ...quality, qualityScore: 74 }, weak,
    { ...contender, priceObservedAt: undefined }]);
assert.deepEqual(mixed.ideas, []);
assert.deepEqual(mixed.counts, { returned: 4, filtered: 0, incomplete: 2, highRisk: 1, missed: 1, overlap: 0, alternatives: 0 });
for (const patch of [{ qualityCoverage: undefined }, { riskMissingChecks: ['averageDollarVolume'] },
    { priceObservedAt: '2026-11-24T21:00:00Z' }, { qualityCoverage: { ...quality.qualityCoverage,
        checks: quality.qualityCoverage.checks.map(check => ({ ...check, reportingPeriods: ['2022-12-31'] })) } }]) {
    assert.equal(summary([{ ...quality, ...patch }]).counts.incomplete, 1);
}
assert.equal(summary([quality], now, { ...data, scanCoverage: undefined }).counts.incomplete, 1);
assert.deepEqual(rows, original);
console.log('V10.62 missing Trending ideas regression passed');
