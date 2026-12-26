import assert from 'node:assert/strict';
import { newlyRankedSinceVisit, priorScanRank, rankedVisit, readRankedVisit } from '../../src/components/v9/discover-ranked-visit';
import type { DiscoveryResponse } from '../../src/lib/types/research-discovery';

const before = '2026-12-20T00:00:00.000Z';
const after = '2026-12-21T00:00:00.000Z';
const universe = ['AAPL', 'AMD', 'CAT', 'NVDA'];
const scan = (generatedAt: string, checkedSymbols = universe): DiscoveryResponse => ({
    generatedAt, rankingVersion: '4', universeSize: universe.length, scannedCount: checkedSymbols.length,
    scanCoverage: { universe, checkedSymbols },
    candidates: [], contenders: [], emergingCandidates: [], performance: [], historySnapshotCount: 0, warnings: [],
});
const visit = (data: DiscoveryResponse, ...symbols: string[]) => rankedVisit(data, symbols.map(symbol => ({ symbol })));
const previous = visit(scan(before, ['AAPL', 'AMD', 'CAT']), 'AAPL', 'CAT');
const current = visit(scan(after, ['AAPL', 'AMD', 'NVDA']), 'AMD', 'NVDA', 'AAPL');
assert.ok(previous && current);
assert.deepEqual(newlyRankedSinceVisit(previous, current), ['AMD'], 'Confirmed entry requires checks in both visits; missing coverage and rank rearrangement do not qualify');
assert.deepEqual(newlyRankedSinceVisit(previous, visit(scan(after, ['AAPL']), 'AMD')), [], 'Missing checks in the current visit do not qualify');
assert.deepEqual(newlyRankedSinceVisit(previous, { ...current, rankingVersion: '5' }), []);
assert.deepEqual(newlyRankedSinceVisit(previous, { ...current, universe: ['AAPL', 'AMD', 'COST', 'NVDA'] }), []);
assert.deepEqual(newlyRankedSinceVisit(null, current), []);
assert.deepEqual(newlyRankedSinceVisit(current, current), []);
assert.deepEqual(newlyRankedSinceVisit(current, previous), []);
assert.deepEqual(readRankedVisit(JSON.stringify({ ...previous, universe: [...previous.universe].reverse(), privateField: 'discarded' })), previous);
assert.equal(readRankedVisit('{invalid JSON}'), null);
assert.equal(readRankedVisit(JSON.stringify({ ...previous, checked: ['AAPL', 'AAPL'] })), null);
assert.equal(readRankedVisit(JSON.stringify({ ...previous, ranked: ['NOT-COVERED'] })), null);
assert.equal(visit({ ...scan(before), rankingVersion: undefined }, 'AAPL'), null);
assert.equal(visit({ ...scan(before), scanCoverage: undefined }, 'AAPL'), null);
assert.equal(visit(scan(before), 'AAPL', 'AAPL'), null);

const comparison = {
    previousGeneratedAt: before,
    candidates: [{ symbol: 'AAPL', rank: 2, sector: 'Technology', risk: 'low' },
        { symbol: 'CAT', rank: 1, sector: 'Industrials', risk: 'low' }],
    earlyCandidates: null,
    previousScannedSymbols: ['AAPL', 'AMD', 'CAT'],
    currentScannedSymbols: ['AAPL', 'AMD', 'NVDA'],
    partialCoverage: true,
} as const;
const ranked = { ...scan(after), scanComparison: comparison };
const rows = ['AAPL', 'AMD', 'NVDA', 'CAT'].map((symbol, index) => ({ symbol, rank: index + 1 }));
assert.deepEqual(priorScanRank(ranked, 'candidates', 'AAPL', 1, rows), { at: before, previousRank: 2, rank: 1, peers: ['CAT'], partial: true });
assert.deepEqual(priorScanRank(ranked, 'candidates', 'CAT', 4, rows)?.peers, ['AAPL']);
assert.deepEqual(priorScanRank(ranked, 'candidates', 'AMD', 2, rows), { at: before, previousRank: null, rank: 2, peers: [], partial: true });
assert.equal(priorScanRank(ranked, 'candidates', 'NVDA', 3, rows), null);
assert.equal(priorScanRank(ranked, 'earlyCandidates', 'AMD', 1, rows), null);
assert.equal(priorScanRank({ ...ranked, generatedAt: before }, 'candidates', 'AAPL', 1, rows), null);

console.log('Discover ranked visit evidence regression passed');
