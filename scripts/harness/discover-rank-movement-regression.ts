import assert from 'node:assert/strict';
import { defaultDiscoveryFilterState, discoveryRankChanges, explainDiscoveryRankMove } from '../../src/lib/research/discover-v9';
import { encodeDiscoverySnapshot, parseDiscoverySnapshot, selectDiscoveryScanComparison } from '../../src/lib/research/discovery-history';
import type { DiscoveryScanComparison } from '../../src/lib/types/research-discovery';

const universe = ['EXIT', 'PEER', 'FOCUS', 'NEW', 'OTHER', 'RECOVERY'];
const scope = { market: 'US', universe, rankingVersion: '4' } as const;
const scan = { scope, coveredSymbols: universe };
const stock = (symbol: string, discoveryScore: number) => ({
    symbol, discoveryScore, price: 50, risk: 'low' as const, sector: symbol === 'FOCUS' ? 'Energy' : 'Technology',
});
const prior = [stock('EXIT', 95), stock('PEER', 91), stock('FOCUS', 82), stock('OTHER', 79)];
const snapshot = parseDiscoverySnapshot('2026-12-21T18:00:00Z', encodeDiscoverySnapshot(
    prior, [stock('FOCUS', 82), stock('PEER', 91)], universe, scan, [stock('RECOVERY', 99)],
));
const comparison = selectDiscoveryScanComparison('2026-12-21T19:00:00Z', scan, [
    snapshot, { ...snapshot, generatedAt: '2026-12-21T18:30:00Z', scanScope: { ...scope, rankingVersion: '3' } },
]);
assert.ok(comparison);
assert.equal(comparison.previousGeneratedAt, snapshot.generatedAt);
const current = [stock('NEW', 92), stock('FOCUS', 80), stock('PEER', 79), stock('OTHER', 79)]
    .map((row, index) => ({ ...row, rank: index + 1, scoreChange1Day: 17 }));
const explain = (overrides: Partial<DiscoveryScanComparison> = {}) =>
    explainDiscoveryRankMove({ ...comparison, ...overrides }, 'candidates', current, 'FOCUS');

assert.deepEqual(discoveryRankChanges(comparison, 'candidates', current,
    { ...defaultDiscoveryFilterState, sector: 'Energy' }, new Set()), [
    { symbol: 'FOCUS', previousRank: 3, currentRank: 2, change: 'Moved up' },
]);
assert.deepEqual(explain(), {
    score: { before: 82, after: 80, delta: -2 }, passed: 1, passedBy: 0, enteredAhead: 1, leftAhead: 1, incomplete: false,
}, 'rank rises despite a lower score, with opposing peer moves across the unfiltered list');
assert.deepEqual(explainDiscoveryRankMove(comparison, 'candidates', current, 'PEER'), {
    score: { before: 91, after: 79, delta: -12 }, passed: 0, passedBy: 1, enteredAhead: 1, leftAhead: 1, incomplete: false,
});
const early = [stock('PEER', 90), stock('FOCUS', 82)].map((row, index) => ({ ...row, rank: index + 1 }));
assert.deepEqual(explainDiscoveryRankMove(comparison, 'earlyCandidates', early, 'FOCUS'), {
    score: { before: 82, after: 82, delta: 0 }, passed: 0, passedBy: 1, enteredAhead: 0, leftAhead: 0, incomplete: false,
}, 'use only the selected list, and preserve a flat score');
assert.deepEqual(explain({ partialCoverage: true, previousScannedSymbols: ['FOCUS', 'PEER'] }), {
    score: { before: 82, after: 80, delta: -2 }, passed: 1, passedBy: 0, enteredAhead: 0, leftAhead: 0, incomplete: true,
}, 'a missing check cannot prove entry and partial coverage suppresses exits');
for (const missingTarget of [{ currentScannedSymbols: ['PEER'] }, { previousScannedSymbols: ['PEER'] }]) {
    assert.deepEqual(explain(missingTarget), {
        score: null, passed: 0, passedBy: 0, enteredAhead: 0, leftAhead: 0, incomplete: true,
    }, 'an unaligned target cannot establish a peer crossing');
}
assert.equal(explain({ candidates: null }), null);
for (const discoveryScore of [undefined, NaN, -1, 101]) {
    assert.equal(explain({ candidates: prior.map((row, i) => ({ ...row, rank: i + 1, discoveryScore })) })?.score, null);
}
for (const symbol of ['NEW', 'EXIT', 'OTHER', 'RECOVERY']) {
    assert.equal(explainDiscoveryRankMove(comparison, 'candidates', current, symbol), null);
}
console.log('Discover rank movement passed stored score, list scope, peer changes and incomplete coverage checks.');
