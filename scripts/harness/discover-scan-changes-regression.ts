import assert from 'node:assert/strict';
import { defaultDiscoveryFilterState, discoveryRankChanges } from '../../src/lib/research/discover-v9';
import type { DiscoveryComparisonRow, DiscoveryResponse } from '../../src/lib/types/research-discovery';

const row = (symbol: string, rank: number, risk: DiscoveryComparisonRow['risk'] = 'low', sector = 'Technology') =>
    ({ symbol, rank, risk, sector });
const prior = [row('EXIT', 1), row('HOLD', 2), row('UP', 3), row('RISK', 4), row('SECTOR', 5)];
const current = [row('UP', 1), row('NEW', 2), row('HOLD', 3), row('RISK', 4, 'moderate'), row('SECTOR', 5, 'low', 'Energy'), row('GAP', 6)];
const baseline = {
    previousGeneratedAt: '2026-11-28T12:00:00Z',
    candidates: prior, earlyCandidates: [row('UP', 1)],
    previousScannedSymbols: ['EXIT', 'HOLD', 'UP', 'NEW', 'RISK', 'SECTOR'],
    currentScannedSymbols: ['EXIT', 'HOLD', 'UP', 'NEW', 'RISK', 'SECTOR', 'GAP'],
    partialCoverage: false,
};
const changes = (comparison: DiscoveryResponse['scanComparison'], filters = defaultDiscoveryFilterState, saved = new Set<string>()) =>
    discoveryRankChanges(comparison, 'candidates', current, filters, saved);
const up = { symbol: 'UP', change: 'Moved up', previousRank: 3, currentRank: 1 };
const entered = { symbol: 'NEW', change: 'Entered', previousRank: null, currentRank: 2 };
const down = { symbol: 'HOLD', change: 'Moved down', previousRank: 2, currentRank: 3 };
const left = { symbol: 'EXIT', change: 'Left', previousRank: 1, currentRank: null };

assert.deepEqual(changes(baseline), [up, entered, down, left]);
assert.deepEqual(changes({ ...baseline, partialCoverage: true }), [up, entered, down]);
assert.deepEqual(changes({ ...baseline, currentScannedSymbols: [] }), [up, entered, down]);
assert.deepEqual(changes({ ...baseline, previousScannedSymbols: [] }), [up, down, left]);
assert.equal(changes(null), null);
assert.equal(changes({ ...baseline, candidates: null }), null);
assert.deepEqual(changes(baseline, { sector: 'Technology', lowRiskOnly: true, hideSaved: true }, new Set(['NEW'])), [up, down, left]);
assert.deepEqual(changes(baseline, { ...defaultDiscoveryFilterState, hideSaved: true }, new Set(['UP', 'NEW', 'EXIT'])), [down]);
assert.deepEqual(changes(baseline, { ...defaultDiscoveryFilterState, sector: 'Energy' }), []);
assert.deepEqual(discoveryRankChanges(baseline, 'earlyCandidates', [row('UP', 1)], defaultDiscoveryFilterState, new Set()), []);
assert.deepEqual(discoveryRankChanges({ ...baseline, earlyCandidates: [row('HOLD', 2)] }, 'earlyCandidates',
    [row('HOLD', 8)], defaultDiscoveryFilterState, new Set()), [{ ...down, currentRank: 8 }]);
assert.deepEqual(discoveryRankChanges(baseline, 'candidates', [], defaultDiscoveryFilterState, new Set()),
    prior.map(({ symbol, rank }) => ({ symbol, change: 'Left', previousRank: rank, currentRank: null })));
