import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { warningFixture, warningInput } from './v1058-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { financialQualityWithWarnings } = load('src/lib/research/v1058-financial-warnings.ts');
const fetchedAt = '2026-01-15T00:00:00.000Z';
const read = (market = 'US') => parseResearchSnapshotResponse(warningFixture(fetchedAt, market));
const report = (snapshot, input = '', open = true) => financialQualityWithWarnings(snapshot, Date.parse(fetchedAt), input, open);
const us = read();
const original = structuredClone(us);
const baseline = report(us);
assert.equal(report(us, '', false).timeline, null);
assert.deepEqual(baseline.timeline.coverage.map(item => item.count), [0, 0, 2]);
assert.deepEqual(baseline.timeline.runs.map(run => run.check), ['Profit']);
const input = warningInput(baseline.template);
const full = report(us, input);
assert.equal(full.error, '');
assert.deepEqual(us, original);
assert.deepEqual(full.timeline.runs.map(run => [run.check, run.first, run.last, run.pairs.length]), [
    ['Inventory', '2024-06-30', '2025-06-30', 2],
    ['Profit', '2024-06-30', '2025-06-30', 2],
    ['Receivables', '2024-06-30', '2024-06-30', 1],
]);
const [first, last] = full.timeline.runs[0].pairs;
assert.equal(first.before.date, '2023-06-30');
assert.equal(first.before.Inventory, '80');
assert.equal(first.after.reference, '2024-06-30 · Synthetic annual report 1');
assert.equal(first.Inventory.spread, 25);
assert.equal(last.Inventory.spread, full.years[0].metrics.find(m => m.label === 'Inventory vs sales').value);
assert.deepEqual(last.after.cash, { income: 120, flow: 40 });
assert.equal(last.after.source.href, us.fundamentals.history[0].sourceUrl);
assert.deepEqual(report(us, input.replaceAll('\n', '\r\n')).timeline, full.timeline);
assert.deepEqual(report(us, input.replace('USD', 'MYR')).timeline, baseline.timeline);
assert.deepEqual(report(us, input.replace('Synthetic annual report 0', '')).timeline, baseline.timeline);
assert.deepEqual(report(us, input.replace('inventory=100', 'inventory=')).timeline.coverage.map(x => x.count), [2, 0, 2]);
assert.equal(report(us, input.replace('inventory=100', 'inventory=0')).timeline.runs.some(r => r.check === 'Inventory'), false);

const my = read('MY');
const local = report(my, warningInput(report(my).template)).timeline;
assert.equal(local.currency, 'MYR');
assert.equal(local.runs[0].pairs[0].before.source.href, 'https://finance.yahoo.com/quote/1155.KL/financials/');
const fallback = read();
fallback.fundamentals.history[0].sourceUrl = 'https://data.sec.gov.invalid/api/xbrl/companyfacts/CIK0000000001.json';
assert.equal(report(fallback).timeline.runs[0].pairs[1].after.source.label, 'SEC EDGAR search');

for (const edit of [
    s => { s.quote.classification.sector = 'Financial Services'; },
    s => { s.quote.classification.industry = 'REIT - Retail'; },
    s => { s.quote.classification.industry = null; },
    s => { s.quote.instrumentType = 'ETF'; },
    s => { s.fundamentals.history[1].currency = 'EUR'; },
    s => { s.fundamentals.history.splice(1, 1); },
]) {
    const snapshot = read();
    edit(snapshot);
    assert.ok(report(snapshot, input).issue);
    assert.equal(report(snapshot, input).timeline, undefined);
}

for (const edit of [
    f => { f.annualNetIncome = 130; },
    f => { f.freeCashFlow = null; },
    f => { f.history[0].cashFlowInputs.operatingStart = '2024-07-02'; },
    f => { f.history[0].cashFlowInputs.operatingCashFlow = 70; },
    f => { f.history[0].netIncomePeriodStart = '2024-07-02'; },
]) {
    const snapshot = read();
    edit(snapshot.fundamentals);
    const timeline = report(snapshot).timeline;
    assert.equal(timeline.coverage[2].count, 1);
    assert.equal(timeline.runs[0].last, '2024-06-30');
}
const falling = read();
falling.fundamentals.history[0].annualRevenue = falling.fundamentals.annualRevenue = 600;
// Receivables fell less than sales. A positive spread alone is insufficient.
assert.equal(report(falling, input).timeline.runs.find(r => r.check === 'Receivables').last, '2024-06-30');
const tie = read();
tie.fundamentals.history[0].annualNetIncome = tie.fundamentals.annualNetIncome = 100;
assert.equal(report(tie).timeline.runs[0].last, '2024-06-30');

// A recovery or a missing observation breaks the run, even when both ends are flagged.
const history = my.fundamentals.history;
for (const [year, income, flow] of [[2022, 80, 100], [2021, 50, 150]]) {
    history.push({ ...history[2], reportingPeriod: year + '-06-30', annualNetIncome: income, freeCashFlow: flow });
}
assert.deepEqual(report(my).timeline.runs.map(r => r.pairs.length), [2, 1]);
history[2].freeCashFlow = null;
assert.deepEqual(report(my).timeline.runs.map(r => [r.first, r.pairs.length]), [['2025-06-30', 1], ['2022-06-30', 1]]);
console.log('V10.58 financial warning timeline regression passed.');
