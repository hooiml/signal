import assert from 'node:assert/strict';
import { discoveryTrendText } from '../../src/components/v9/discovery-evidence-text';
import { defaultDiscoveryFilterState, discoveryCandidateRankHistory } from '../../src/lib/research/discover-v9';
import { encodeDiscoverySnapshot, parseDiscoverySnapshot, selectDiscoveryRankHistory, selectDiscoveryScanComparison, type DiscoveryScanMetadata } from '../../src/lib/research/discovery-history';

const universe = ['MSFT', 'NVDA'];
assert.equal(discoveryTrendText(0, undefined), 'Unavailable', 'legacy zero may be a missing-baseline fallback');
assert.equal(discoveryTrendText(0, true), '0.0%', 'a confirmed flat trend remains visible');
assert.equal(discoveryTrendText(2.5, undefined), '+2.5%', 'older nonzero readings retain their value');
const scope = { market: 'US', universe, rankingVersion: '1' } as const;
const msft = { symbol: 'MSFT', discoveryScore: 90, price: 440, sector: 'Technology', risk: 'low' } as const;
const nvda = { symbol: 'NVDA', discoveryScore: 92, price: 130, sector: 'Semiconductors', risk: 'moderate' } as const;
const fullScan: DiscoveryScanMetadata = { scope, coveredSymbols: universe, filterEvidence: [msft, nvda] };
const date = (day: number) => `2026-11-${String(day).padStart(2, '0')}T13:00:00.000Z`;
const snapshot = (day: number, candidates: Parameters<typeof encodeDiscoverySnapshot>[0] = [nvda, msft],
    earlyCandidates: Parameters<typeof encodeDiscoverySnapshot>[1] = [nvda], scan = fullScan) =>
    parseDiscoverySnapshot(date(day), encodeDiscoverySnapshot(candidates, earlyCandidates, universe, scan));

const msftWithModerateRisk = { ...msft, risk: 'moderate' } as const;
const archive = [
    snapshot(17, [nvda], [msft], { scope, coveredSymbols: universe }),
    snapshot(18),
    snapshot(15, [msftWithModerateRisk], [nvda], { ...fullScan, filterEvidence: [msftWithModerateRisk, nvda] }),
    snapshot(16, [nvda], [], { scope, coveredSymbols: ['NVDA'] }),
    snapshot(19, [msft], [], { ...fullScan, scope: { ...scope, market: 'MY' } }),
    snapshot(20, [msft], [], { ...fullScan, scope: { ...scope, universe: ['MSFT', 'AAPL'] } }),
    snapshot(21, [msft], [], { ...fullScan, scope: { ...scope, universe: ['NVDA', 'MSFT'] } }),
    snapshot(22, [msft], [], { ...fullScan, scope: { ...scope, rankingVersion: '2' } }),
    parseDiscoverySnapshot(date(23), encodeDiscoverySnapshot([msft], [], universe)),
    snapshot(24),
    snapshot(25),
    snapshot(13, []),
    snapshot(18, []),
    snapshot(14, [nvda], [], { scope, coveredSymbols: universe }),
];
const history = selectDiscoveryRankHistory(date(24), fullScan, archive);
assert.deepEqual(history.map(({ generatedAt }) => generatedAt), [18, 17, 16, 15, 14].map(date));
assert.deepEqual(selectDiscoveryRankHistory(date(24), fullScan, [archive[0]]).map(({ generatedAt }) => generatedAt), [date(17)]);
assert.deepEqual(selectDiscoveryRankHistory(date(24), fullScan, []), []);

const technology = { ...defaultDiscoveryFilterState, sector: 'Technology', lowRiskOnly: true };
const saved = new Set<string>();
const results = (list: 'candidates' | 'earlyCandidates', filters = technology) =>
    discoveryCandidateRankHistory(history, list, 'MSFT', filters, saved).map(({ status, rank }) => [status, rank]);
assert.deepEqual(results('candidates'), [
    ['ranked', 2], ['unranked', null], ['unknown', null], ['outside-filters', null], ['unknown', null],
], 'filters show published ranks, known absence, unknown coverage, and observed historical filter mismatches');
assert.equal(results('candidates')[1][0], 'unranked', 'a checked absence uses known same-scan filter evidence from the other list');
assert.deepEqual(results('candidates', defaultDiscoveryFilterState), [
    ['ranked', 2], ['unranked', null], ['unknown', null], ['ranked', 1], ['unranked', null],
]);
assert.deepEqual(results('earlyCandidates'), [
    ['unranked', null], ['ranked', 1], ['unknown', null], ['outside-filters', null], ['unknown', null],
], 'each scan uses its selected ranked list independently');
saved.add('MSFT');
assert.deepEqual(results('candidates', { ...technology, hideSaved: true }).map(([status]) => status), Array(5).fill('outside-filters'));
assert.deepEqual(discoveryCandidateRankHistory(undefined, 'candidates', 'MSFT', technology, saved), []);

const brokenList = parseDiscoverySnapshot(date(18), [
    { ...msft, rank: 2 },
    { kind: 'ranked-list-history', earlyCandidates: [{ ...msft, rank: 1 }], scannedSymbols: universe, scan: fullScan },
]);
const broken = selectDiscoveryRankHistory(date(24), fullScan, [brokenList]);
assert.equal(discoveryCandidateRankHistory(broken, 'candidates', 'MSFT', technology, saved)[0]?.status, 'unknown');
assert.equal(discoveryCandidateRankHistory(broken, 'earlyCandidates', 'MSFT', technology, saved)[0]?.rank, 1);

const incompleteFilters = parseDiscoverySnapshot(date(18), [
    { ...msft, rank: 1 },
    { ...nvda, rank: 2, risk: null },
    { kind: 'ranked-list-history', earlyCandidates: [], scannedSymbols: universe, scan: { scope, coveredSymbols: universe } },
]);
assert.equal(selectDiscoveryScanComparison(date(24), fullScan, [incompleteFilters])?.candidates, null, 'scan changes still require complete filter inputs');
const incompleteHistory = selectDiscoveryRankHistory(date(24), fullScan, [incompleteFilters]);
const singleReading = (symbol: string, filters = defaultDiscoveryFilterState) =>
    discoveryCandidateRankHistory(incompleteHistory, 'candidates', symbol, filters, new Set())[0];
assert.equal(singleReading('MSFT', technology)?.rank, 1, 'a different stock missing risk cannot erase a complete rank');
assert.equal(singleReading('NVDA')?.rank, 2, 'an unfiltered rank does not need risk');
assert.equal(singleReading('NVDA', { ...defaultDiscoveryFilterState, sector: 'Semiconductors' })?.rank, 2, 'the recorded sector is preserved independently');
assert.equal(singleReading('NVDA', { ...defaultDiscoveryFilterState, lowRiskOnly: true })?.status, 'unknown');

const conflicting = selectDiscoveryRankHistory(date(24), fullScan, [snapshot(17, [], [msftWithModerateRisk])]);
assert.equal(discoveryCandidateRankHistory(conflicting, 'candidates', 'MSFT', technology, saved)[0]?.status, 'unknown',
    'contradictory risk records cannot establish absence under an active risk filter');
