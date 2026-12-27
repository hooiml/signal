import assert from 'node:assert/strict';
import { discoveryFixture } from './discover-rankings-fixture.mjs';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { captureDiscoverySession } = load('src/lib/research/discovery-sessions.ts');
const { encodeDiscoverySnapshot, parseDiscoverySnapshot, selectDiscoveryDailyChanges, selectDiscoveryRankHistory } =
    load('src/lib/research/discovery-history.ts');
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { discoveryRankEvidence, defaultDiscoveryFilterState } = load('src/lib/research/discover-v9.ts');
const { rankConsistency } = load('src/components/v9/discovery-rank-consistency.ts');
const { data } = discoveryFixture;
const universe = ['AAPL', 'LLY', 'NVDA', 'CAT', 'COST', 'IBM', 'MSFT'];
const scope = { market: 'US', universe, rankingVersion: 'fixture' };
const friday = '2026-11-20';
const monday = '2026-11-23';
const tuesday = '2026-11-24';
const currentTime = '2026-11-25T02:00:00Z';
function scan(generatedAt, date, previousDate, coveredSymbols = universe) {
    const quotes = new Map(universe.map(symbol => [symbol, { observedAt: date + 'T20:00:00Z', chartDate: date, previousDate }]));
    return { scope, coveredSymbols, session: captureDiscoverySession(generatedAt, quotes, []) };
}
const live = scan(currentTime, tuesday, monday);
function snapshot(time, date, prior, covered, candidates = data.candidates) {
    const metadata = date && scan(time, date, prior, covered);
    const stored = encodeDiscoverySnapshot(candidates, data.emergingCandidates, universe, metadata ?? { scope, coveredSymbols: universe });
    return parseDiscoverySnapshot(time, JSON.parse(JSON.stringify(stored)));
}
const archive = [
    snapshot('2026-11-24T22:00:00Z', tuesday, monday),
    snapshot('2026-11-24T02:00:00Z', monday, friday, ['AAPL', 'NVDA']),
    snapshot('2026-11-23T22:00:00Z', monday, friday, universe, []),
    snapshot('2026-11-22T22:00:00Z', friday, '2026-11-19'),
    snapshot('2026-11-20T22:00:00Z'), // Older scan is visible in the table only.
];
const payload = {
    ...data, generatedAt: currentTime, rankingVersion: scope.rankingVersion, scanComparison: null,
    scanCoverage: { universe, checkedSymbols: universe },
    dailyChanges: selectDiscoveryDailyChanges(currentTime, live, archive),
    rankHistory: selectDiscoveryRankHistory(currentTime, live, archive),
};
const parse = value => parseDiscoveryResponseV6({ success: true, data: value });
const summary = (value, symbol = 'AAPL', list = 'candidates') =>
    rankConsistency(discoveryRankEvidence(parse(value), list, symbol, defaultDiscoveryFilterState, new Set()));
assert.deepEqual(parse(payload).rankHistory, payload.rankHistory);
assert.deepEqual(payload.rankHistory[1].session.alignedSymbols, ['AAPL', 'NVDA']);
assert.deepEqual(summary(payload), {
    scans: 5, sessions: 3, appearances: 4, longest: 3, unranked: 1, unknown: 0, outside: 0, entered: false,
});
assert.equal(summary(payload, 'NVDA', 'earlyCandidates').sessions, 3);
assert.equal(summary(payload, 'LLY').sessions, undefined, 'A published rank alone cannot establish coverage');
assert.equal(summary({ ...payload, rankHistory: payload.rankHistory.slice(0, 1) }).sessions, 1);
assert.equal(summary({ ...payload, rankHistory: payload.rankHistory.slice(1, 3) }).sessions, 2, 'Include the current session');
assert.equal(summary({ ...payload, rankHistory: [] }).sessions, undefined);

const legacy = structuredClone(payload);
for (const row of legacy.rankHistory) delete row.session;
const scanOnly = summary(legacy);
assert.deepEqual(parse(legacy).rankHistory, legacy.rankHistory);
assert.deepEqual(scanOnly, { scans: 5, appearances: 4, longest: 3, unranked: 1, unknown: 0, outside: 0, entered: false });
for (const edit of [
    value => { delete value.dailyChanges; },
    value => { delete value.dailyChanges.alignedSymbols; },
    value => { value.dailyChanges.alignedSymbols = ['LLY']; },
    value => { value.scanCoverage.checkedSymbols = ['LLY']; },
    value => { delete value.rankHistory[2].session; },
    value => { value.rankHistory[0].session.date = '2026-11-25'; },
    value => { value.rankHistory[0].session.previousDate = tuesday; },
    value => { value.rankHistory[0].session.alignedSymbols = ['LLY']; },
    value => { value.rankHistory[0].session.alignedSymbols = ['AAPL', 'AAPL']; },
    value => { value.rankHistory[0].session.alignedSymbols = ['AAPL', 'OTHER']; },
]) {
    const changed = structuredClone(payload);
    edit(changed);
    assert.deepEqual(summary(changed), scanOnly, String(edit));
}
const damaged = structuredClone(payload);
damaged.rankHistory[0].candidates = null;
assert.equal(summary(damaged).unknown, 1);
assert.equal(summary(damaged).sessions, undefined);
const oldRows = parseDiscoverySnapshot(archive[0].generatedAt, [{ symbol: 'AAPL', rank: 1, discoveryScore: 80, price: 100 }]);
assert.equal(oldRows.candidates[0].rank, 1);
assert.deepEqual(selectDiscoveryRankHistory(currentTime, live, [oldRows]), []);
assert.equal('session' in payload.rankHistory[4], false);
console.log('V10.105 verified rank sessions, repeated reads, partial coverage and legacy history passed.');
