import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { makeDiscoveryRow } from './discover-rankings-fixture.mjs';
import { name, rules, scan } from './v1091-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { screenVisit, readVisits, nextVisits, compareScreenRules } = load('src/lib/research/discovery-screen-visits.ts');
const preset = { name, sector: 'all', lowRiskOnly: false, hideSaved: true, rules };
const none = new Set();
const scans = [0, 1, 2].map(day => parseDiscoveryResponseV6(scan(day)));
const ranked = data => [...data.candidates, ...data.contenders];
const visits = scans.map(data => screenVisit(data, ranked(data), [preset]));
const raw = JSON.stringify(visits.reduce(nextVisits, null));
const history = readVisits(raw);
const { current, previous, older } = history;
const rows = ranked(scans[2]);
const result = compareScreenRules(history, preset, none, rows);
const reason = symbol => result.exitReasons.find(item => item.symbol === symbol);
assert.deepEqual(result.exited, ['AAPL', 'CAT']);
assert.deepEqual(result.ranking, ['LLY']);
assert.deepEqual(result.missing, ['NVDA']);
assert.deepEqual(reason('AAPL'), { symbol: 'AAPL', kind: 'rule', text: '19% now · Operating margin ≥ 20%' });
assert.match(reason('CAT').text, /76 now · Score ≥ 80.*15% now · Operating margin ≥ 20%/);
assert.equal(reason('LLY').kind, 'ranking');
assert.match(reason('LLY').text, /Checked but no longer ranked/);
assert.equal(reason('NVDA').kind, 'unknown');
assert.equal(reason('MSFT'), undefined);
assert.equal(JSON.stringify(history), raw);
assert.deepEqual(compareScreenRules(history, preset, new Set(['AAPL', 'LLY', 'CAT', 'NVDA']), rows).exitReasons, []);
assert.equal(compareScreenRules(history, { ...preset, rules: { minScore: 81 } }, none, rows), null);
assert.equal(compareScreenRules({ previous: current, current }, preset, none, rows), null);
assert.equal(compareScreenRules({ previous: { ...previous, scope: 'different' }, current }, preset, none, rows), null);

const partialCurrent = screenVisit({ ...scans[2], scanCoverage: scans[0].scanCoverage }, rows, [preset]);
for (const pair of [{ previous: older[0], current }, { previous, current: partialCurrent }]) {
    const partial = compareScreenRules(readVisits(JSON.stringify(pair)), preset, none, rows);
    assert.deepEqual(partial.exited, []);
    assert.deepEqual(partial.ranking, []);
    assert.equal(partial.exitReasons.length, 4);
    assert.ok(partial.exitReasons.every(item => item.kind === 'unknown' && /partial scan/.test(item.text)));
}

function transition(rules, overrides, { filters, before = {}, retained, loaded } = {}) {
    const screen = { ...preset, ...filters, rules };
    const row = makeDiscoveryRow(overrides);
    const prior = screenVisit(scans[1], [makeDiscoveryRow(before)], [screen]);
    const latest = screenVisit(scans[2], [row], [screen], retained);
    const pair = readVisits(JSON.stringify({ previous: prior, current: latest }));
    return compareScreenRules(pair, screen, none, loaded ?? [row]).exitReasons;
}
assert.equal(transition({ min3m: 1 }, { momentum3MonthPercent: 0, momentum3MonthAvailable: true })[0].text, '0% now · 3M ≥ 1%');
assert.equal(transition({ min3m: 1 }, { momentum3MonthPercent: 0 })[0].kind, 'unknown');
assert.equal(transition({ max3m: 20 }, { momentum3MonthPercent: 21 })[0].text, '21% now · 3M ≤ 20%');
assert.equal(transition({ trendWeight: 50, minCustomScore: 87 }, { qualityScore: 84 })[0].text, '85 now · Custom score ≥ 87');
assert.equal(transition({ valuation: 'fair' }, { valuation: { guardrail: 'extreme' } })[0].text, 'Extreme now · Fair valuation');
assert.match(transition({}, { sector: 'Energy' }, { filters: { sector: 'Technology' } })[0].text, /Energy.*Technology/);
assert.match(transition({}, { risk: 'moderate' }, { filters: { lowRiskOnly: true } })[0].text, /moderate.*Low risk/);
assert.equal(transition({ minScore: 80, minQuality: 70 }, { discoveryScore: 75, qualityScore: null })[0].kind, 'unknown');
assert.equal(transition({ minScore: 80, earningsDays: 5 }, { discoveryScore: 75 },
    { retained: new Map([['MSFT', previous.date]]) })[0].kind, 'unknown');
assert.equal(transition({ minScore: 80 }, { discoveryScore: 75 }, { loaded: [] })[0].kind, 'unknown');
assert.equal(transition({ minScore: 80 }, { discoveryScore: 75 }, { loaded: [makeDiscoveryRow({})] })[0].kind, 'unknown');
assert.deepEqual(transition({ minQuality: 70 }, { qualityScore: 60 }, { before: { qualityScore: null } }), []);
console.log('V10.91 saved rule misses, ranking exits, incomplete comparisons and watchlist exclusions passed.');
