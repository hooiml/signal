import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { makeDiscoveryRow } from './discover-rankings-fixture.mjs';

const { load } = isolatedSnapshot();
const { screenVisit, screenRuns, screenConsistency, nextVisits, readVisits } = load('src/lib/research/discovery-screen-visits.ts');
const preset = { name: 'Quality', sector: 'all', lowRiskOnly: false, hideSaved: true, rules: { minScore: 80, minQuality: 80 } };
const universe = ['MSFT', 'AAPL', 'CAT', 'NVDA', 'LLY'];
const roundTrip = history => readVisits(JSON.stringify(history));
const summarize = (history, item = preset, saved = []) => screenConsistency(screenRuns(history, item, new Set(saved)));
function visit(day, item = preset, rankingVersion = 'fixture') {
    const checkedSymbols = day === 3 ? universe.slice(1) : universe;
    const rows = [
        makeDiscoveryRow({ discoveryScore: day === 2 ? 79 : 80 }),
        makeDiscoveryRow({ symbol: 'AAPL', qualityScore: null, discoveryScore: 70 }),
        makeDiscoveryRow({ symbol: 'CAT', qualityScore: 70, discoveryScore: 70 }),
        makeDiscoveryRow({ symbol: 'NVDA', qualityScore: null }),
    ];
    if (day === 2) rows.push(makeDiscoveryRow({ symbol: 'LLY' }));
    return screenVisit({
        generatedAt: new Date(Date.UTC(2026, 11, 1, day)).toISOString(), rankingVersion,
        scanCoverage: { universe, checkedSymbols },
    }, rows, [item]);
}

const history = roundTrip([1, 2, 3, 4, 5, 6].map(day => visit(day)).reduce(nextVisits, null));
const original = structuredClone(history);
assert.deepEqual(nextVisits(history, visit(6)), history);
const stocks = summarize(history);
const [latest] = screenRuns(history, preset, new Set());
assert.deepEqual([...latest.known], ['MSFT', 'CAT']);
assert.equal(latest.unverified, 2);
assert.deepEqual(stocks.map(({ symbol, matches, verified, unknown }) => [symbol, matches, verified, unknown]), [
    ['MSFT', 3, 4, 1], // Ranked on every scan, unchecked on one, below threshold on another.
    ['LLY', 1, 1, 4], // A checked absence cannot prove a rule miss.
    ['AAPL', 0, 0, 5], // A failed score hides a missing quality input.
    ['CAT', 0, 5, 0],
    ['NVDA', 0, 0, 5],
]);
assert.deepEqual(stocks[0].scans.map(scan => scan.status), ['matches', 'matches', 'matches', 'unknown', 'outside-filters']);
assert.deepEqual(stocks[0].scans.map(scan => scan.date), [6, 5, 4, 3, 2].map(day => visit(day).date));
assert.equal(stocks[0].scans[3].checked, false);
assert.equal(stocks[1].scans[0].ranked, false);
assert.deepEqual(summarize(history, preset, ['LLY', 'MSFT']).map(stock => stock.symbol), ['AAPL', 'CAT', 'NVDA']);
assert.deepEqual(history, original);

// Pre-coverage records retain matches and measured misses, but an unqualified failure may hide gaps.
const legacy = visit(2);
delete legacy.screens[0].inputGaps;
const pair = roundTrip({ current: visit(4), previous: legacy });
const older = summarize(pair);
assert.equal(older.find(stock => stock.symbol === 'MSFT').verified, 2);
assert.equal(older.find(stock => stock.symbol === 'LLY').matches, 1);
assert.equal(older.find(stock => stock.symbol === 'CAT').unknown, 1);
delete legacy.screens[0].misses;
assert.equal(summarize(roundTrip({ current: legacy })).find(stock => stock.symbol === 'MSFT').verified, 0);

const edited = { ...preset, rules: { minScore: 81 } };
const restarted = roundTrip(nextVisits(history, visit(6, edited)));
assert.deepEqual(summarize(restarted), []);
assert.equal(summarize(restarted, edited)[0].scans.length, 1);
assert.equal(summarize(nextVisits(history, visit(7, preset, 'new-ranking')))[0].scans.length, 1);
const gap = structuredClone(history);
gap.previous.screens = [];
assert.equal(summarize(roundTrip(gap))[0].scans.length, 1);
console.log('V10.94 saved screen counts, evidence gaps, watchlist, five-scan limit, legacy visits and resets passed.');
