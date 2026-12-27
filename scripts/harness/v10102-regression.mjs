import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { provider, scanFixture } from './v10102-fixture.mjs';

const { load } = isolatedSnapshot();
const { discoveryOrigin, researchScan, releaseResearchScan } = load('src/components/v9/discover-research-origin.ts');
const { matchScanDates: match } = load('src/components/v9/match-scan-dates.ts');
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { scan, snapshot } = scanFixture();
const { generatedAt, candidates: [row] } = parseDiscoveryResponseV6(scan);
const matchScanDates = (origin, snapshot) => match(origin, snapshot, Date.parse(generatedAt));
const reading = { generatedAt, list: 'Trending', rank: 1, group: 'Leaders', warnings: [], gaps: [], earningsPending: false };
const origin = discoveryOrigin({ row, ...reading });
const data = load('src/lib/research/snapshot-input.ts').parseResearchSnapshotResponse(snapshot);
const usual = data.chart.points.slice(-66);
const percent = prices => ((prices.at(-1).close / prices[0].close - 1) * 100).toFixed(2);
assert.equal(usual[0].time, '2026-09-23');
assert.equal(percent(usual), '27.37');

// Exercise the private scan mapper without loading providers, storage or the scan job.
const source = readFileSync('src/lib/research/discovery.ts', 'utf8') + '\nexport { toCandidate };';
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
const mapper = {};
new Function('require', 'exports', compiled.outputText)(() => ({}), mapper);
const candidate = changes => mapper.toCandidate('AAPL', provider(changes), Date.parse('2026-12-24'));
assert.deepEqual(candidate().momentum3MonthBasis, row.momentum3MonthBasis);
assert.equal(candidate().momentum3MonthPercent, 33.7);
for (const mismatch of [{ symbol: 'MSFT' }, { dataGranularity: '1wk' }, { range: '1mo' }]) {
    assert.equal(candidate(mismatch).momentum3MonthBasis, undefined);
    assert.equal(candidate(mismatch).momentum3MonthPercent, 33.7);
}
const fallback = candidate({ regularMarketPrice: null });
assert.equal(fallback.momentum3MonthBasis.endpoint, 'close');
assert.equal(matchScanDates(discoveryOrigin({ ...reading, row: { ...row, ...fallback } }),
    { ...data, quote: { currency: 'USD', price: fallback.price, observedAt: fallback.priceObservedAt } }).endpoint, 'close');

discoveryOrigin.remember('scope', { ...origin });
assert.equal(researchScan('scope', 'MY', 'AAPL'), undefined);
assert.equal(researchScan('other', 'US', 'AAPL'), undefined);
const incoming = researchScan('scope', 'US', 'AAPL');
const matched = matchScanDates(incoming, data);
assert.equal(matched.points.length, 64);
assert.equal(matched.start, '2026-09-25');
assert.equal(matched.end, '2026-12-24');
assert.equal(matched.endpoint, 'quote');
assert.equal(matched.endPrice, 500.95);
assert.equal(matched.percent, 33.7);
assert.equal(percent(matched.points), '33.68');
assert.equal(percent(data.chart.points.slice(-66)), '27.37');
releaseResearchScan(incoming);
assert.equal(matchScanDates(researchScan('scope', 'US', 'AAPL'), data), undefined);
assert.equal(matchScanDates(origin, { ...data, symbol: 'MSFT' }), undefined);
assert.equal(matchScanDates(origin, { ...data, market: 'MY' }), undefined);
assert.match(matchScanDates(JSON.parse(JSON.stringify(origin)), data).reason, /lacks verified/);
assert.match(matchScanDates({ symbol: 'AAPL' }, data).reason, /Reopen/);
assert.ok(match(origin, data, Date.parse(generatedAt) - 3600000).reason);
assert.ok(matchScanDates(origin, { ...data, fetchedAt: '2026-12-24T20:59:00Z' }).reason);

const testQuote = changes => matchScanDates(origin, { ...data, quote: { ...data.quote, ...changes } });
assert.match(testQuote({ observedAt: '2026-12-24T21:01:00Z' }).reason, /newer/);
for (const changes of [{ observedAt: null }, { price: 501 }, { currency: 'MYR' }]) assert.ok(testQuote(changes).reason);
const testPoints = points => matchScanDates(origin, { ...data, chart: { points } });
assert.match(testPoints(usual.filter((_, i) => i !== 2)).reason, /2026-09-25 starting close is missing/);
const gap = testPoints(usual.filter((_, i) => i !== 12));
assert.equal(gap.points.length, 63);
assert.equal(gap.points[0].time, matched.start);
const different = testPoints(usual.map((point, i) => i === 65 ? { ...point, close: 500.85 } : point));
assert.equal(different.endPrice, 500.95);
assert.equal(different.endClose, 500.85);
assert.equal(different.percent, 33.7);
assert.ok(matchScanDates(discoveryOrigin({ ...reading, row: { ...row, ...fallback } }), {
    ...data, chart: { points: different.points },
    quote: { currency: 'USD', price: fallback.price, observedAt: fallback.priceObservedAt },
}).reason);
assert.match(testPoints(usual.slice(0, -1)).reason, /does not end on 2026-12-24/);
for (const [index, changes] of [[1, { time: usual[2].time }], [2, { close: 374.74 }], [6, { close: 0 }],
    [7, { time: usual[6].time }], [8, { time: '2026-11-31' }]]) {
    assert.ok(testPoints(usual.map((point, i) => i === index ? { ...point, ...changes } : point)).reason);
}
const basis = row.momentum3MonthBasis;
for (const changes of [{ momentum3MonthAvailable: false }, { priceObservedAt: '2026-12-24T23:00:00Z' },
    { momentum3MonthPercent: 33.6 }, { momentum3MonthBasis: undefined },
    ...[{ start: '2026-02-30' }, { start: 'x'.repeat(1000) }, { startClose: Infinity },
        { endpoint: 'unknown' }, { end: '2026-12-23' }].map(patch => ({ momentum3MonthBasis: { ...basis, ...patch } }))]) {
    assert.ok(matchScanDates(discoveryOrigin({ ...reading, row: { ...row, ...changes } }), data).reason);
}
row.momentum3MonthBasis.startClose = 1;
assert.equal(matchScanDates(origin, data).percent, 33.7);
console.log('V10.102 scan evidence, price basis, chart dates and mismatch checks passed.');
