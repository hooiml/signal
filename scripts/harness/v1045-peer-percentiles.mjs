import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { healthFixture } from '../qa/v1026-fixture.mjs';
import { peerFixture } from '../qa/v1045-fixture.mjs';

const { load } = isolatedSnapshot();
const { peerPercentiles } = load('src/lib/research/v1045-peer-percentiles.ts');
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const fetched = '2026-02-09T08:00:00.000Z';
const now = Date.parse(fetched);
const read = symbol => parseResearchSnapshotResponse(peerFixture(symbol, fetched));
const subject = read('1111');
const peers = ['2222', '3333', '4444'].map(read);
const compare = (group, sector = false) => peerPercentiles(subject, group, sector, now);
const metric = (report, label) => report.rows.find(row => row.label === label);
const report = compare(peers);
assert.equal(report.included, 3);
assert.deepEqual(report.rows.map(row => row.value), [12.5, 0.91, 4, 10, 35, 10, 2, 50, 2, -50]);
assert.ok(report.rows.every(row => row.percentile === 50));
const sector = compare(peers, true);
assert.match(sector.excluded[0], /3333 · different sector/);
assert.equal(metric(sector, 'Operating margin').median, 7.5);
assert.equal(metric(sector, 'Price / earnings').median, 13.75);
assert.equal(metric(sector, 'Price / earnings').percentile, 75);
assert.equal(metric(sector, 'Operating margin change').percentile, 75);
assert.equal(metric(sector, 'Cash conversion change').percentile, 50);
assert.equal(metric(compare([peers[0]]), 'Price / sales').percentile, null);
assert.ok(compare([]).rows.every(row => row.median === null && row.percentile === null));
assert.equal(compare([subject, read('1111.KL'), read('1155'), read('MAYBANK')]).included, 1);
assert.match(peerPercentiles(subject, peers, false, now + 3 * 86400000), /classification/);

for (const edit of [
    p => { p.market = 'US'; },
    p => { p.quote.classification.industry = 'REIT - Retail'; },
    p => { p.quote.classification.sector = 'Financial Services'; },
    p => { p.quote.classification.industry = 'Banks - Regional'; },
    p => { p.quote.classification.industry = null; },
    p => { p.quote.instrumentType = p.quote.classification.instrumentType = 'ETF'; },
    p => { p.fundamentals.history[0].currency = 'USD'; },
    p => { p.fundamentals.history[0].source = 'SEC EDGAR'; },
    p => { p.fundamentals.history[0].reportingPeriod = p.fundamentals.reportingPeriod = '2025-07-01'; },
    p => { p.fundamentals.history.push(p.fundamentals.history[0]); },
    p => { p.fetchedAt = new Date(now + 11 * 60_000).toISOString(); },
]) {
    const bad = read('5555');
    edit(bad);
    const group = compare([...peers, bad]);
    assert.equal(group.included, 3, String(edit));
    assert.match(group.excluded[0], /^5555/);
}

for (const [label, edit] of [
    ['Price / earnings', p => { p.quote.currency = 'USD'; }],
    ['Price / earnings', p => { p.valuation.priceEarnings = -1; }],
    ['Price / sales', p => { p.valuation.reportingPeriod = '2024-06-30'; }],
    ['Price / sales', p => { p.quote.observedAt = '2026-02-08T00:00:00Z'; }],
    ['Price / sales', p => { p.quote.observedAt = '2026-02-01T00:00:00Z'; }],
    ['Price / earnings', p => { p.valuation.shareDate = null; }],
    ['Price / earnings', p => { p.chart.provenance.splits.dates = ['2025-11-01']; }],
    ['Price / sales', p => { p.chart.provenance.splits.coverage.endDate = '2025-12-31'; }],
    ['Free cash flow yield', p => { p.valuation.shareBasis = 'Yahoo quote outstanding shares'; }],
    ['Debt / cash', p => { p.fundamentals.history[0].cash = 0; }],
    ['Cash conversion', p => { p.fundamentals.history[0].annualNetIncome = p.fundamentals.annualNetIncome = -2; }],
    ['Gross margin', p => { p.fundamentals.grossMarginPercent = Infinity; }],
    ['Revenue growth', p => { p.fundamentals.history[1].annualRevenue = 0; }],
    ['Revenue growth', p => { p.fundamentals.history[0].comparisonRevenue = 800; }],
    ['Operating margin change', p => { p.fundamentals.history[1].reportingPeriod = '2024-06-29'; }],
    ['Operating margin change', p => { p.fundamentals.history[0].comparableAnnual = false; }],
    ['Cash conversion change', p => { p.fundamentals.history.pop(); }],
    ['Cash conversion change', p => { p.fundamentals.annualCurrencyMismatches = [{ reportingPeriod: '2025-01-31' }]; }],
]) {
    const bad = read('5555');
    edit(bad);
    const group = compare([peers[0], bad]);
    const row = metric(group, label);
    assert.equal(row.sample.length, 1, String(edit));
    assert.match(row.omitted[0], /5555/);
    assert.equal(row.percentile, null);
    assert.equal(metric(group, 'Operating margin').sample.length, 2);
}

const us = parseResearchSnapshotResponse(healthFixture(fetched, 'US'));
Object.assign(us.quote.classification, { sector: 'Technology', industry: 'Hardware' });
const other = structuredClone(us);
other.symbol = 'XYZ';
other.fundamentals.history[0].cashFlowInputs.capitalStart = '2024-07-02';
const sec = peerPercentiles(us, [other], true, now);
assert.equal(metric(sec, 'Cash conversion').value, 50);
assert.equal(metric(sec, 'Cash conversion').sample.length, 0);
assert.equal(metric(sec, 'Operating margin').sample.length, 1);
other.fundamentals.history[0].netIncomePeriodStart = '2024-08-01';
assert.match(peerPercentiles(us, [other], true, now).excluded[0], /irregular fiscal period/);
const dated = read('5555');
dated.quote.observedAt = '2026-02-01T00:00:00Z';
assert.equal(metric(peerPercentiles(dated, peers, false, now), 'Price / sales').value, null);
const cheaper = read('3333');
assert.equal(metric(peerPercentiles(cheaper, [subject, peers[0]], false, now), 'Price / earnings').percentile, 100);
assert.equal(metric(peerPercentiles(peers[0], [subject, cheaper], false, now), 'Price / earnings').percentile, 0);
console.log('V10.45 peer percentiles, annual changes, sector selection and exclusions passed.');
