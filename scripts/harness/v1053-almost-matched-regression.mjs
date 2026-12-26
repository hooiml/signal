import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { fixture, rules as fixtureRules } from './v1053-fixture.mjs';
import { makeDiscoveryRow, fixtureTime } from './discover-rankings-fixture.mjs';

const { load } = isolatedSnapshot();
const { almostMatched } = load('src/lib/research/discovery-almost-matched.ts');
const { defaultDiscoveryFilterState, filterDiscoveryRows } = load('src/lib/research/discover-v9.ts');
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const data = parseDiscoveryResponseV6(fixture);
const active = { ...defaultDiscoveryFilterState, hideSaved: true, rules: fixtureRules };
const leaders = almostMatched(data.candidates, active, new Set(['AAPL']), data.generatedAt);
assert.deepEqual(leaders.matches.map(m => m.row.symbol), ['LLY']);
assert.equal(leaders.unknown, 1);
const scan = fixtureTime.toISOString();
const hidden = new Set(['SAVED']);
function stock(symbol, margin, overrides = {}) {
    const values = { operatingMarginPercent: margin, revenueGrowthPercent: -1.2, grossMarginPercent: 33, shareChangePercent: 0 };
    const checks = Object.entries(values).map(([key, value]) => ({ key, value }));
    return makeDiscoveryRow({ symbol, riskMissingChecks: [], qualityCoverage: { checks, availableCount: margin === null ? 3 : 4 }, ...overrides });
}
const near = stock('NEAR', 18);
const rows = [stock('EXACT', 20), near, stock('MISSING', null), stock('BOTH', 18, { discoveryScore: 77 }),
    stock('GAP', null, { discoveryScore: 77 }), stock(' saved ', 18), stock('RISK', 18, { risk: 'high' }),
    stock('SECTOR', 18, { sector: 'Energy' }), stock('SCORE', 20, { discoveryScore: 79 })];
const filters = { sector: 'Technology', lowRiskOnly: true, hideSaved: true, rules: { minScore: 80, minOperatingMargin: 20 } };
const before = structuredClone({ rows, filters });
const result = almostMatched(rows, filters, hidden, scan);
assert.deepEqual(result.matches.map(({ row, reason }) => [row.symbol, reason]), [
    ['NEAR', 'Operating margin 18% · 20% minimum · 2 percentage points short'],
    ['SCORE', 'Score 79 · 80 minimum · 1 point short'],
]);
assert.equal(result.matches[0].row, near);
assert.equal(result.unknown, 2);
assert.deepEqual({ rows, filters }, before);
assert.deepEqual(filterDiscoveryRows(rows, filters, hidden, scan).map(r => r.symbol), ['EXACT']);
assert.deepEqual(almostMatched(rows, defaultDiscoveryFilterState, hidden, scan), { matches: [], unknown: 0 });
assert.deepEqual(almostMatched(rows, { ...filters, hideSaved: false }, hidden, scan).matches.map(m => m.row.symbol),
    ['NEAR', ' saved ', 'SCORE']);

function evaluate(rules, overrides, retainedAt) {
    return almostMatched([{ ...near, ...overrides }], { ...defaultDiscoveryFilterState, rules }, hidden, scan, retainedAt);
}
for (const [rules, reason] of [
    [{ minGrossMargin: 34 }, /Gross margin 33% .*1 percentage point short/],
    [{ minRevenueGrowth: -0.9 }, /Revenue growth -1.2% .*0.3 percentage points short/],
    [{ maxShareChange: -2 }, /Share count change 0% .*2 percentage points over/],
    [{ min3m: 20, max3m: 25 }, /3M change 18.4% .*1.6 percentage points short/],
    [{ min3m: 0, max3m: 18 }, /3M change 18.4% .*0.4 percentage points over/],
    [{ min6m: 30 }, /6M change 28.2% .*1.8 percentage points short/],
    [{ max6m: 28 }, /6M change 28.2% .*0.2 percentage points over/],
    [{ minQuality: 91 }, /Quality 88 .*3 points short/],
    [{ minCustomScore: 90, trendWeight: 50 }, /Custom score 87 .*3 points short/],
    [{ earningsDays: 3 }, /Days to earnings 4 .*1 day over/],
    [{ stage: 'emerging' }, /Trend stage · Uptrend · requires Early uptrend/],
    [{ valuation: 'attractive' }, /Valuation · Fair · requires Attractive/],
    [{ coverage: 'partial' }, /Coverage · Complete · requires Incomplete/],
]) {
    const { matches, unknown } = evaluate(rules);
    assert.equal(unknown, 0);
    assert.equal(matches.length, 1);
    assert.match(matches[0].reason, reason);
}
for (const [rules, overrides] of [
    [{ min3m: 2 }, { momentum3MonthPercent: 0 }],
    [{ min6m: 2 }, { momentum6MonthAvailable: false }],
    [{ stage: 'emerging' }, { riskMissingChecks: ['distanceFromMa50Percent'] }],
    [{ valuation: 'attractive' }, { valuation: { guardrail: 'unavailable' } }],
    [{ coverage: 'full' }, { riskMissingChecks: undefined }],
    [{ trendWeight: 20, minCustomScore: 90 }, { qualityScore: null }],
    [{ earningsDays: 0 }, { catalyst: { date: '2026-11-31' } }],
    [{ minOperatingMargin: 20 }, { qualityCoverage: undefined }],
]) {
    assert.deepEqual(evaluate({ minScore: 90, ...rules }, overrides), { matches: [], unknown: 1 });
}
assert.deepEqual(evaluate({ earningsDays: 1 }, {}, new Map([['NEAR', scan]])), { matches: [], unknown: 1 });
assert.equal(evaluate({ min3m: 2 }, { momentum3MonthPercent: 0, momentum3MonthAvailable: true }).matches.length, 1);
assert.equal(evaluate({ trendWeight: 100, minCustomScore: 87 }, { qualityScore: null }).matches.length, 1);
assert.deepEqual(evaluate({ trendWeight: 50, minCustomScore: 87 }), { matches: [], unknown: 0 });
console.log('V10.53 single-rule gaps, unknown evidence, exclusions and unchanged rankings passed.');
