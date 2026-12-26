import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { growthFixture } from '../qa/v1070-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { businessQuality } = load('src/lib/research/business-quality.ts');
const { growthPerShare } = load('src/lib/research/v1070-growth-per-share.ts');
const fetchedAt = '2026-01-15T00:00:00.000Z';
const now = Date.parse(fetchedAt);
const read = market => parseResearchSnapshotResponse(growthFixture(fetchedAt, market));
const report = snapshot => growthPerShare(snapshot, businessQuality(snapshot, now).rows);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≈ ${expected}`);

for (const market of ['US', 'MY']) {
    const snapshot = read(market);
    const original = structuredClone(snapshot);
    const [latest, earlier] = report(snapshot);
    assert.deepEqual(snapshot, original);
    assert.equal(latest.currency, market === 'US' ? 'USD' : 'MYR');
    assert.equal(latest.end, '2025-06-30');
    assert.equal(latest.count.change, 25);
    assert.equal(latest.income.percent, true);
    near(latest.income.company, 50);
    near(latest.income.perShare, 20);
    near(latest.income.effect, -30);
    assert.equal(latest.flow.percent, false);
    near(latest.flow.company, 100);
    near(latest.flow.perShare, 0.9);
    near(latest.flow.effect, -0.1);
    assert.equal(earlier.start, '2023-06-30');
    assert.equal(earlier.count.change, -20);
    near(earlier.income.company, 0);
    near(earlier.income.perShare, 25);
    near(earlier.income.effect, 25);
    assert.equal(earlier.flow.percent, false);
    near(earlier.flow.company, -150);
    near(earlier.flow.perShare, -1.3);
    near(earlier.flow.effect, -0.1);
}

for (const [before, after, delta, perShare, effect] of [
    [-100, -50, 50, 0.6, 0.1], [0, 50, 50, 0.4, -0.1], [100, 0, -100, -1, 0], [0, 0, 0, 0, 0],
]) {
    const snapshot = read();
    const f = snapshot.fundamentals;
    f.annualNetIncome = f.history[0].annualNetIncome = after;
    f.history[1].annualNetIncome = before;
    const { income } = report(snapshot)[0];
    assert.equal(income.percent, false);
    near(income.company, delta);
    near(income.perShare, perShare);
    near(income.effect, effect);
}

for (const edit of [
    (row, prior) => { prior.shareBasis = 'outstanding'; },
    (row, prior) => { row.shareBasis = prior.shareBasis = 'outstanding'; },
    row => { delete row.secShare; },
    row => { row.secShare.filedDate = '2026-01-16'; },
    row => { row.secShare.periodStart = '2024-07-02'; },
    row => { row.shares = 0; },
    row => { row.comparisonShares = 99; },
    row => { row.shareChangePercent = 26; },
    row => { row.comparableAnnual = false; },
    row => { row.comparisonPeriod = '2023-06-30'; },
    (row, prior) => { prior.currency = 'MYR'; },
    (row, prior) => { prior.source = 'Yahoo Finance'; },
    (row, prior, s) => { s.quote.currency = 'EUR'; },
    (row, prior, s) => { s.fundamentals.history.splice(1, 1); },
    (row, prior, s) => { s.fundamentals.annualCurrencyMismatches = [{ reportingPeriod: '2025-02-28' }]; },
    (row, prior, s) => { s.chart.provenance.currency = 'MYR'; },
    (row, prior, s) => { s.chart.provenance.splits.coverage = null; },
    (row, prior, s) => { s.chart.provenance.splits.coverage.startDate = '2024-07-01'; },
    (row, prior, s) => { s.chart.provenance.splits.coverage.endDate = '2025-08-14'; },
]) {
    const s = read();
    const [current, prior] = s.fundamentals.history;
    edit(current, prior, s);
    assert.ok(!report(s)[0]?.income, String(edit));
}

const flat = read('MY');
const current = flat.fundamentals.history[0];
current.shares = current.comparisonShares;
current.shareChangePercent = 0;
assert.equal(report(flat)[0].income.effect, 0);
assert.equal(report(flat)[0].flow.effect, 0);
const split = read();
split.chart.provenance.splits.dates.push('2025-01-01');
assert.equal(report(split)[0].issue, 'Split reported 2025-01-01');
assert.equal(report(split)[1].issue, null);
const postCloseSplit = read();
postCloseSplit.chart.provenance.splits.dates.push('2025-07-15');
assert.equal(report(postCloseSplit)[0].issue, 'Split reported 2025-07-15');
assert.equal(report(postCloseSplit)[1].issue, null);
const newerPriorFiling = read();
newerPriorFiling.fundamentals.history[1].secShare.filedDate = '2025-08-20';
assert.equal(report(newerPriorFiling)[0].issue, 'Split coverage incomplete');
const sameFiling = read();
const [currentSec, priorSec] = sameFiling.fundamentals.history;
priorSec.secShare.accession = currentSec.secShare.accession;
priorSec.secShare.filedDate = currentSec.secShare.filedDate;
sameFiling.chart.provenance.splits.coverage.endDate = currentSec.reportingPeriod;
assert.equal(report(sameFiling)[0].issue, null);
for (const [currentConcept, priorConcept] of [
    ['NetIncomeLossAvailableToCommonStockholdersBasic', 'NetIncomeLoss'],
    ['NetIncomeLoss', undefined], [undefined, undefined],
]) {
    const snapshot = read();
    const [currentRow, priorRow] = snapshot.fundamentals.history;
    currentRow.netIncomeConcept = currentConcept;
    priorRow.netIncomeConcept = priorConcept;
    assert.equal(report(snapshot)[0].income, null);
    assert.ok(report(snapshot)[0].flow);
}
const mismatched = read();
mismatched.fundamentals.history[0].netIncomePeriodStart = '2024-07-03';
assert.equal(report(mismatched)[0].income, null);
assert.ok(report(mismatched)[0].flow);
const partial = read();
partial.fundamentals.history[1].cashFlowInputs.capitalStart = '2023-07-05';
assert.equal(report(partial)[0].flow, null);
assert.ok(report(partial)[0].income);
const currency = read('MY');
currency.fundamentals.annualCurrencyMismatches = [{ reportingPeriod: '2024-06-30', field: 'freeCashFlow', currency: 'USD', value: 25 }];
assert.equal(report(currency)[0].flow, null);
assert.ok(report(currency)[0].income);
console.log('V10.70 annual growth per diluted share checks passed.');
