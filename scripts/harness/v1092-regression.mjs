import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { fixture, rules } from './v1053-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { defaultDiscoveryFilterState: defaults, filterDiscoveryRows } = load('src/lib/research/discover-v9.ts');
const { almostMatched, limitingFilters } = load('src/lib/research/discovery-almost-matched.ts');
const data = parseDiscoveryResponseV6(fixture);
const { generatedAt, candidates: rows } = data;
const saved = new Set(['AAPL']);
const original = structuredClone({ data, rules, saved });

function inspect(group, checks = rules, scope = defaults, retainedAt) {
    const { matches, unknown } = almostMatched(group, { ...scope, rules: checks }, saved, generatedAt, retainedAt);
    const limits = limitingFilters(checks, matches);
    return {
        counts: limits.map(limit => [limit.label, limit.matches.map(match => match.row.symbol)]),
        unknown,
    };
}

// MSFT qualifies already. CAT misses both. NVDA has no verified operating margin.
const margin = 'Operating margin ≥ 20%';
const score = 'Score ≥ 80';
assert.deepEqual(inspect(rows), { counts: [[margin, ['AAPL', 'LLY']], [score, []]], unknown: 1 });
assert.deepEqual(inspect(data.contenders), { counts: [[score, ['COST']], [margin, []]], unknown: 0 });
assert.deepEqual(inspect(data.recoveryCandidates).counts, [[margin, ['IBM']], [score, []]]);
assert.deepEqual(inspect(data.emergingCandidates).counts, [[margin, ['LLY']], [score, []]]);
assert.deepEqual(inspect(rows, rules, { ...defaults, hideSaved: true }).counts[0], [margin, ['LLY']]);
assert.deepEqual(inspect(rows, rules, { ...defaults, sector: 'Technology' }).counts[0], [margin, ['AAPL']]);
assert.deepEqual(inspect(rows, rules, { sector: 'Technology', hideSaved: true, lowRiskOnly: true }),
    { counts: [[score, []], [margin, []]], unknown: 0 });
const [apple, , nvidia, , microsoft] = rows;
assert.deepEqual(inspect([{ ...apple, risk: 'high' }], rules, { ...defaults, lowRiskOnly: true }).counts,
    [[score, []], [margin, []]]);
assert.deepEqual(inspect([apple, { ...microsoft, discoveryScore: 79 }, { ...nvidia, discoveryScore: 70 }]),
    { counts: [[score, ['MSFT']], [margin, ['AAPL']]], unknown: 1 });
assert.deepEqual(inspect([apple, microsoft], { earningsDays: 3 }, defaults, new Map([['AAPL', generatedAt]])),
    { counts: [['Earnings within 3 days', ['MSFT']]], unknown: 1 });
assert.deepEqual(inspect([apple, microsoft], { trendWeight: 100, minCustomScore: 90, valuation: 'fair' }).counts,
    [['100% trend / 0% quality ≥ 90', ['MSFT']], ['Fair valuation', []]]);
assert.deepEqual(inspect([apple], { stage: 'emerging' }).counts, [['Early uptrend', ['AAPL']]]);
const moves = [{ ...apple, momentum3MonthPercent: 0, momentum3MonthAvailable: true }, microsoft,
    { ...nvidia, momentum3MonthPercent: 0, momentum3MonthAvailable: false }];
assert.deepEqual(inspect(moves, { min3m: 1, max3m: 18 }),
    { counts: [['3M ≥ 1%', ['AAPL']], ['3M ≤ 18%', ['MSFT']]], unknown: 1 });
assert.deepEqual(inspect(rows, {}), { counts: [], unknown: 0 });
assert.deepEqual(filterDiscoveryRows(rows, { ...defaults, rules }, saved, generatedAt).map(row => row.symbol), ['MSFT']);
assert.deepEqual({ data, rules, saved }, original);
console.log('V10.92 limiting filters, ties, single misses, scope, unknowns and unchanged inputs passed.');
