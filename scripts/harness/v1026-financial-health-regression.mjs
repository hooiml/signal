import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { healthFixture } from '../qa/v1026-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { financialHealth } = load('src/lib/research/v10-financial-health.ts');
const retrieved = '2026-01-15T00:00:00.000Z';
const now = Date.parse(retrieved);
const read = market => parseResearchSnapshotResponse(healthFixture(retrieved, market));
const report = snapshot => financialHealth(snapshot, now);
const metric = (snapshot, label) => report(snapshot).metrics.find(item => item.label === label);

for (const market of ['MY', 'US']) {
    const snapshot = read(market);
    snapshot.fundamentals.history.reverse();
    const result = report(snapshot);
    assert.deepEqual([result.start, result.end, result.currency], ['2024-06-30', '2025-06-30', market === 'MY' ? 'MYR' : 'USD']);
    assert.equal(result.debtUpIncomeDown, true);
    assert.deepEqual(result.metrics.map(item => item.change), [30, -20, -50, -5, -10, market === 'MY' ? 5 : undefined]);
    assert.equal(financialHealth(snapshot, now - 15 * 60_000), null);
}

for (const edit of [
    f => { f.history.pop(); },
    f => { f.history[1].reportingPeriod = '2023-06-30'; },
    f => { f.history[1].currency = 'USD'; },
    f => { f.history[1].source = 'SEC EDGAR'; },
    f => { f.history[0].comparisonPeriod = '2024-07-31'; },
    f => { f.history[0].comparableAnnual = false; },
    f => { f.history.push(f.history[1]); },
    f => { f.reportingPeriod = '2026-06-30'; },
    f => { f.annualCurrencyMismatches = [{ reportingPeriod: '2024-12-31', field: 'freeCashFlow', currency: 'GBP', value: 42 }]; },
]) {
    const snapshot = read('MY');
    edit(snapshot.fundamentals);
    assert.equal(report(snapshot), null);
}

const us = read('US');
for (const i of [0, 1]) {
    const shortYear = read('US');
    shortYear.fundamentals.history[i].netIncomePeriodStart = i ? '2023-08-01' : '2024-08-01';
    assert.ok(metric(shortYear, 'Gross margin').issue);
    assert.ok(metric(shortYear, 'Operating margin').issue);
}
const [latest, prior] = us.fundamentals.history;
us.fundamentals.debt = 999; // Current debt may belong to a quarterly filing.
assert.equal(metric(us, 'Debt').after, 120);
prior.balanceSheet.reportedDebt.concept = 'LongTermDebtAndFinanceLeaseObligations';
assert.match(metric(us, 'Debt').issue, /definition/);
assert.equal(report(us).debtUpIncomeDown, false);
latest.balanceSheet.reportedDebt.filed = '2026-01-16';
assert.match(metric(us, 'Debt').issue, /unavailable/);
latest.cashFlowInputs.operatingStart = latest.cashFlowInputs.capitalStart = '2024-07-02';
assert.match(metric(us, 'Cash conversion').issue, /matching/);
assert.equal(metric(us, 'Net income').change, -20);
latest.netIncomePeriodStart = '2024-07-02';
assert.ok(metric(us, 'Net income').issue);
assert.ok(metric(us, 'Cash conversion').issue);

const my = read('MY');
const f = my.fundamentals;
f.freeCashFlow = f.history[0].freeCashFlow = -40;
assert.equal(metric(my, 'Cash conversion').change, -150);
for (const earnings of [0, -10, null]) {
    f.annualNetIncome = f.history[0].annualNetIncome = earnings;
    assert.match(metric(my, 'Cash conversion').issue, /positive earnings/);
    assert.equal(report(my).debtUpIncomeDown, earnings !== null);
}
f.history[1].annualRevenue = 0;
assert.ok(metric(my, 'Operating margin').issue);
f.history[1].annualRevenue = 1000;
f.history[0].comparisonRevenue = 975;
assert.ok(metric(my, 'Gross margin').issue);
f.history[1].debt = -1;
assert.ok(metric(my, 'Debt').issue);
my.chart.provenance.splits.dates.push('2024-10-01');
assert.match(metric(my, 'Share count').issue, /Split reported/);
my.chart.provenance.splits = { dates: [], coverage: null };
assert.match(metric(my, 'Share count').issue, /incomplete/);
f.history[1].shareBasis = 'outstanding';
assert.match(metric(my, 'Share count').issue, /counts unavailable/);
console.log('V10.26 financial health regression passed.');
