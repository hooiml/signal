import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { ideaFixture } from './v1050-ideas-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { filterDiscoveryRows, defaultDiscoveryFilterState } = load('src/lib/research/discover-v9.ts');
const { trendingIdeas, ideaQuestions } = load('src/components/v9/trending-ideas.ts');
const data = parseDiscoveryResponseV6(ideaFixture);
const now = Date.parse(data.generatedAt);
const rows = [...data.candidates, ...data.contenders].map((row, i) => ({ ...row, rank: i + 1 }));
const [emerging, quality, weak, contender] = rows;
const original = structuredClone(rows);
const ideas = (input = rows, time = now, scan = data) => trendingIdeas(scan, input, data.candidates.length, time);
const ids = list => list.map(item => [item.id, item.symbol, item.rank]);
const expected = [['emerging', 'AAPL', 1], ['quality', 'MSFT', 2], ['improving', 'NVDA', 4]];
assert.deepEqual(ids(ideas()), expected);
assert.deepEqual(rows, original);
for (const pick of ideas()) {
    assert.ok(pick.reason && pick.concern && ideaQuestions[pick.id].endsWith('?'));
}
assert.deepEqual(ids(ideas(rows, now + 3_599_999)), expected);
for (const time of [now + 3_600_000, now - 1, NaN]) assert.deepEqual(ideas(rows, time), []);
for (const changed of [{ generatedAt: 'bad' }, { dailyChanges: undefined },
    { dailyChanges: { date: '2026-11-15', previousDate: '2026-11-14' } }]) {
    assert.deepEqual(ideas(rows, now, { ...data, ...changed }), []);
}
for (const changed of [{ priceObservedAt: undefined }, { priceObservedAt: '2026-11-24T20:00:00Z' },
    { priceObservedAt: '2026-11-26T02:01:00Z' }, { riskMissingChecks: ['averageDollarVolume'] },
    { risk: 'high' }, { riskMissingChecks: undefined }]) {
    assert.deepEqual(ideas(rows.map(row => ({ ...row, ...changed }))), []);
}
for (const changed of [{ momentum3MonthAvailable: false }, { momentum6MonthPercent: 0 },
    { distanceFromMa50Percent: 7 }, { earlyTrendStage: 'confirmed' }, { aboveMa200: false }]) {
    assert.deepEqual(ideas([{ ...emerging, ...changed }]), []);
}
const coverage = quality.qualityCoverage;
for (const changed of [{ qualityScore: 74 }, { qualityScore: null }, { qualityCoverage: undefined },
    { qualityCoverage: { ...coverage, balanceComparisonGap: 'date' } },
    { qualityCoverage: { ...coverage, availableCount: 6 } },
    ...[{ reportingPeriods: ['2023-01-01'] }, { reportingPeriods: [] }, { reportingPeriods: ['2027-01-01'] },
        { value: -1 }, { value: null }].map(patch => ({ qualityCoverage: { ...coverage,
        checks: coverage.checks.map(check => check.key === 'freeCashFlow' ? { ...check, ...patch } : check) } }))]) {
    assert.deepEqual(ideas([{ ...quality, ...changed }]), []);
}
for (const changed of [{ rank: 3 }, { rankChange1Week: 0 }, { rankChange1Week: 17 }, { scoreChange1Week: null },
    { scoreChange1Week: 0 }, { rankChange1Week: null }, { rankChange1Week: 1.5 }]) {
    assert.deepEqual(ideas([{ ...contender, ...changed }]), []);
}
assert.deepEqual(ideas([weak]), []);
assert.deepEqual(ideas([contender, quality], now, { ...data, scanCoverage: undefined }), []);
const both = { ...quality, earlyTrendStage: 'emerging', distanceFromMa50Percent: 3, rank: 1 };
assert.equal(ideas([both, both]).length, 1);
assert.deepEqual(ids(ideas([both, { ...emerging, rank: 2 }, contender])),
    [['emerging', 'AAPL', 2], ['quality', 'MSFT', 1], expected[2]]);
const filtered = filterDiscoveryRows(rows, { ...defaultDiscoveryFilterState, sector: 'Technology',
    hideSaved: true, rules: { minScore: 80 } }, new Set(['AAPL']), data.generatedAt);
assert.deepEqual(ids(ideas(filtered)), [expected[1]]);
assert.deepEqual(rows, original);
console.log('V10.50 Trending ideas regression passed');
