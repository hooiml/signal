import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { makeDiscoveryRow } from './discover-rankings-fixture.mjs';
import { name, rules, scan } from './v1066-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { screenVisit, nextVisits, readVisits, compareScreenRules } = load('src/lib/research/discovery-screen-visits.ts');
const preset = { name, sector: 'all', lowRiskOnly: false, hideSaved: true, rules };
const none = new Set();
const scans = [0, 1, 2].map(day => parseDiscoveryResponseV6(scan(day)));
const original = structuredClone(scans);
const visits = scans.map(data => screenVisit(data, [...data.candidates, ...data.contenders], [preset]));
const [first, second, current] = visits;
const history = readVisits(JSON.stringify(visits.reduce(nextVisits, null)));
const rows = [...scans[2].candidates, ...scans[2].contenders];
const compare = (previous, saved = none, latest = rows) =>
    compareScreenRules({ previous, current }, preset, saved, latest);
assert.deepEqual(history, { current, previous: second, older: [first] });
assert.deepEqual(compare(history.previous).cleared, [
    { symbol: 'AAPL', label: 'Operating margin ≥ 20%', before: '19%', after: '20%' },
    { symbol: 'LLY', label: 'Operating margin ≥ 20%', before: '19.5%', after: '21%' },
]);
assert.deepEqual(compare(first).entered, ['AAPL', 'LLY', 'CAT']); // CAT previously failed two rules.
assert.deepEqual(compare(first).missing, ['NVDA']);
assert.equal(compare(first, new Set(['AAPL'])).cleared[0].before, '18%');
assert.deepEqual(compare(first, none, rows.filter(row => row.symbol === 'CAT')).cleared, []);
assert.deepEqual(scans, original);
assert.doesNotMatch(JSON.stringify(history), /companyName|Apple Inc|ownership|qualityCoverage|reasons|reportingPeriods|price|watchlist/i);
assert.equal(compare(current), null);
assert.equal(compare({ ...first, scope: 'different ranking' }), null);
assert.equal(nextVisits(history, first), null);
assert.deepEqual(nextVisits(history, current), history);
const edited = { ...preset, rules: { ...rules, minScore: 81 } };
const reset = nextVisits(history, screenVisit(scans[2], rows, [edited]));
assert.equal(compareScreenRules(reset, edited, none, rows), null);
assert.deepEqual(reset.previous.screens, []);
assert.deepEqual(reset.older[0].screens, []);
const legacy = structuredClone(first);
delete legacy.screens[0].misses;
assert.deepEqual(compare(readVisits(JSON.stringify({ current: legacy })).current).cleared, []);
for (const invalid of [['AAPL', 'stage', 'unknown'], ['AAPL', 'minScore', null], ['AAPL', 'trendWeight', 50],
    ['AAPL', 'minQuality', 500], ['AAPL', 'unknown', 1], ['NVDA', 'minScore', 10], ['XXX', 'minScore', 1]]) {
    const broken = structuredClone(first);
    broken.screens[0].misses[0] = invalid;
    assert.equal(readVisits(JSON.stringify({ current: broken })), null);
}
const inconsistent = structuredClone(first);
inconsistent.screens[0].misses[0][2] = 20;
assert.deepEqual(compare(inconsistent).cleared.map(item => item.symbol), ['LLY']);

function transition(rules, prior, latest, options = {}) {
    const screen = { ...preset, rules, ...options.filters };
    const a = makeDiscoveryRow(prior);
    const b = makeDiscoveryRow(latest);
    const before = screenVisit(scans[0], [a], [screen], options.retained);
    const after = screenVisit(scans[1], [b], [screen]);
    const pair = readVisits(JSON.stringify({ previous: before, current: after }));
    return compareScreenRules(pair, screen, none, [b]).cleared;
}
for (const [criteria, prior, latest, from, to] of [
    [{ minScore: 80 }, { discoveryScore: 79 }, { discoveryScore: 80 }, '79', '80'],
    [{ minQuality: 80 }, { qualityScore: 78 }, { qualityScore: 84 }, '78', '84'],
    [{ min3m: -2, max3m: 2 }, {}, { momentum3MonthPercent: 0, momentum3MonthAvailable: true }, '18.4%', '0%'],
    [{ min6m: 2 }, { momentum6MonthPercent: -1 }, {}, '-1%', '28.2%'],
    [{ trendWeight: 50, minCustomScore: 87 }, { qualityScore: 84 }, {}, '85', '87'],
    [{ earningsDays: 3 }, {}, {}, '4 days', '3 days'],
    [{ stage: 'confirmed' }, { earlyTrendStage: 'extended' }, {}, 'Extended', 'Uptrend'],
    [{ valuation: 'fair' }, { valuation: { guardrail: 'extreme' } }, {}, 'Extreme', 'Fair'],
    [{ coverage: 'full' }, { riskMissingChecks: ['distanceFromMa50Percent'], qualityCoverage: { checks: [], availableCount: 0 } },
        { riskMissingChecks: [], qualityCoverage: { checks: [], availableCount: 0 } }, 'Incomplete', 'Complete'],
]) {
    const [change] = transition(criteria, prior, latest);
    assert.deepEqual([change.before, change.after], [from, to]);
}
assert.deepEqual(transition({ minScore: 80, minQuality: 70 }, { discoveryScore: 79, qualityScore: null }, {}), []);
assert.deepEqual(transition({ minScore: 80 }, { discoveryScore: 79 }, { symbol: 'AAPL' }), []);
assert.deepEqual(transition({ minScore: 80 }, { discoveryScore: 79, sector: 'Energy' }, {}, { filters: { sector: 'Technology' } }), []);
assert.deepEqual(transition({ min3m: 1 }, { momentum3MonthPercent: 0 }, {}), []);
assert.deepEqual(transition({ earningsDays: 3 }, {}, {}, { retained: new Map([['MSFT', first.date]]) }), []);
assert.deepEqual(transition({ minQuality: 80 }, { qualityScore: 79 }, { qualityScore: null }), []);
const partial = { ...scans[0], scanCoverage: { ...scans[0].scanCoverage, checkedSymbols: ['LLY'] } };
const unchecked = screenVisit(partial, scans[0].candidates, [preset]);
assert.deepEqual(compare(unchecked).cleared.map(item => item.symbol), ['LLY']);
assert.equal(screenVisit(scans[0], [rows[0], rows[0]], [preset]), null);
console.log('V10.66 dated near misses, exact crossings, exclusions and local history passed.');
