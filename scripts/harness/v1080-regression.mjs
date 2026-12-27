import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { makeDiscoveryRow } from './discover-rankings-fixture.mjs';
import { name, rules, scan } from './v1080-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { screenVisit, nextVisits, readVisits, visitSequence, compareScreenRules } = load('src/lib/research/discovery-screen-visits.ts');
const preset = { name, sector: 'all', lowRiskOnly: false, hideSaved: true, rules };
const none = new Set();
const scans = [0, 1, 2].map(day => parseDiscoveryResponseV6(scan(day)));
const ranked = data => [...data.candidates, ...data.contenders];
const rows = ranked(scans[2]);
const visits = scans.map(data => screenVisit(data, ranked(data), [preset]));
const [legacy, previous, current] = visits;
delete legacy.screens[0].inputGaps; // V10.66 can still contain a measured near miss.
const roundTrip = value => readVisits(JSON.stringify(value));
const history = roundTrip(visits.reduce(nextVisits, null));
assert.deepEqual(visitSequence(history), [current, previous, legacy]);
assert.deepEqual(nextVisits(history, current), history);
assert.equal(nextVisits(history, previous), null);
assert.doesNotMatch(JSON.stringify(history), /price|companyName|watchlist|ownership|qualityCoverage|reportingPeriods|partialSymbols/i);
const compare = (before, saved = none, loaded = rows) => compareScreenRules({ previous: before, current }, preset, saved, loaded);
const result = compare(history.previous);
assert.deepEqual(result.entered, ['AAPL', 'CAT']);
assert.deepEqual(result.cleared, [{ symbol: 'AAPL', label: 'Operating margin ≥ 20%', before: '19%', after: '20%' }]);
assert.deepEqual(result.changedInputs, ['CAT']);
assert.deepEqual(result.newlyRanked, ['LLY']);
assert.deepEqual(result.newCoverage, ['NVDA', 'COST']);
assert.deepEqual(result.unknown, []);
const old = compare(history.older[0]);
assert.deepEqual(old.unknown, ['AAPL', 'LLY', 'NVDA', 'CAT', 'COST']);
assert.deepEqual([...old.cleared, ...old.newlyRanked, ...old.newCoverage, ...old.changedInputs], []);
assert.deepEqual(compare(previous, none, []).unknown, old.unknown);
const hidden = compare(previous, new Set(old.unknown));
assert.deepEqual([...hidden.cleared, ...hidden.changedInputs, ...hidden.newlyRanked, ...hidden.newCoverage, ...hidden.unknown], []);
assert.equal(compare({ ...previous, scope: 'other' }), null);
assert.equal(compare(current), null);
assert.equal(compareScreenRules(history, { ...preset, rules: { minScore: 90 } }, none, rows), null);

// Every earlier state against a verified match, and every reverse transition.
const screen = { ...preset, rules: { minQuality: 80, minScore: 80 } };
function visit(day, overrides, checked = true, item = screen, retained) {
    const data = scans[day];
    const coverage = { ...data.scanCoverage, checkedSymbols: checked ? ['MSFT'] : [] };
    return screenVisit({ ...data, scanCoverage: coverage }, overrides ? [makeDiscoveryRow(overrides)] : [], [item], retained);
}
const drivers = result => ['cleared', 'changedInputs', 'newlyRanked', 'newCoverage', 'unknown'].filter(key => result[key].length);
function transition(a, b, item = screen, latest = {}) {
    const pair = roundTrip({ previous: a, current: b });
    assert.ok(pair);
    return compareScreenRules(pair, item, none, [makeDiscoveryRow(latest)]);
}
for (const [before, checked, expected] of [
    [null, false, ['newCoverage']], [null, true, ['newlyRanked']], [{}, false, ['newCoverage']], [{}, true, []],
    [{ qualityScore: null }, true, ['newCoverage']], [{ qualityScore: null, discoveryScore: 72 }, true, ['newCoverage']],
    [{ qualityScore: 71, discoveryScore: 72 }, true, ['changedInputs']], [{ qualityScore: 79 }, true, ['cleared']],
]) {
    const forward = transition(visit(0, before, checked), visit(1, {}));
    assert.deepEqual(drivers(forward), expected);
    const reverse = transition(visit(0, {}), visit(1, before, checked), screen, before ?? {});
    assert.deepEqual(drivers(reverse), []);
}
const masked = visit(0, { qualityScore: null, discoveryScore: 72 });
assert.deepEqual(masked.screens[0].inputGaps, ['MSFT']);
for (const gaps of [null, true, 'MSFT', ['MSFT', 'MSFT'], ['BAD'], ['AAPL'], [42]]) {
    const broken = structuredClone(masked);
    broken.screens[0].inputGaps = gaps;
    assert.equal(roundTrip({ current: broken }), null);
}
for (const invalid of [visit(0, {}), visit(0, { qualityScore: 79 }), visit(0, { qualityScore: null }), visit(0, {}, false)]) {
    invalid.screens[0].inputGaps = ['MSFT'];
    assert.equal(roundTrip({ current: invalid }), null);
}
const earnings = { ...preset, rules: { earningsDays: 5, minScore: 80 } };
const retained = visit(0, { discoveryScore: 70 }, true, earnings, new Map([['MSFT', previous.date]]));
assert.deepEqual(drivers(transition(retained, visit(1, {}, true, earnings), earnings)), ['newCoverage']);
const trend = { ...preset, rules: { min3m: 0, minScore: 80 } };
const flat = { momentum3MonthPercent: 0, momentum3MonthAvailable: true };
const flatVisit = visit(1, flat, true, trend);
assert.deepEqual(drivers(transition(visit(0, { discoveryScore: 70, momentum3MonthPercent: 0 }, true, trend),
    flatVisit, trend, flat)), ['newCoverage']);
assert.deepEqual(transition(visit(0, { momentum3MonthPercent: -1 }, true, trend), flatVisit, trend, flat).cleared,
    [{ symbol: 'MSFT', label: '3M ≥ 0%', before: '-1%', after: '0%' }]);

// Large histories with a masked gap in every row must stay readable by the v1 cache.
const universe = Array.from({ length: 250 }, (_, i) => String(i).padStart(15, 'X'));
const many = Array.from({ length: 12 }, (_, i) => ({ ...screen, name: name + i }));
const missing = universe.slice(0, 20).map(symbol => makeDiscoveryRow({ symbol, qualityScore: null, discoveryScore: 72 }));
let stored = null;
for (let day = 1; day <= 7; day++) {
    const next = screenVisit({ generatedAt: `2026-12-0${day}T00:00:00Z`, rankingVersion: 'fixture',
        scanCoverage: { universe, checkedSymbols: universe } }, missing, many);
    stored = nextVisits(stored, next);
    assert.ok(JSON.stringify(stored).length <= 80000);
    assert.deepEqual(roundTrip(stored), stored);
}
assert.ok(stored.previous && visitSequence(stored).length <= 5);
console.log('V10.80 measured changes, ranked entries, new coverage, legacy records and bounded history passed.');
