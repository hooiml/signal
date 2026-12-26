import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { fillTemplate, qualityFixture } from '../qa/v1044-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { financialQuality } = load('src/lib/research/v10-financial-quality.ts');
const fetchedAt = '2026-01-15T00:00:00.000Z';
const now = Date.parse(fetchedAt);
const read = (market = 'US') => parseResearchSnapshotResponse(qualityFixture(fetchedAt, market));
const report = (snapshot, input = '') => financialQuality(snapshot, now, input);
const metric = (year, label) => year.metrics.find(x => x.label === label).value;
const us = read();
const original = structuredClone(us);
const baseline = report(us);
assert.equal(baseline.issue, null);
assert.doesNotMatch(baseline.template, /operatingCashFlow|longTermDebt/);
assert.equal(baseline.years[0].score, null);
assert.equal(metric(baseline.years[0], 'FCF yield'), null);
assert.equal(baseline.years[0].tests[7][1], false);
const filled = fillTemplate(baseline.template);
const full = report(us, filled);
assert.equal(full.error, '');
assert.deepEqual(full.years.map(y => y.end), ['2025-06-30', '2024-06-30']);
const [year, prior] = full.years;
assert.equal(prior.score, null);
assert.equal(prior.tests[2][1], null);
assert.equal(prior.tests[4][1], null);
assert.equal(prior.tests[8][1], null);
assert.equal(year.score, 4);
assert.deepEqual(year.tests.map(([, pass]) => pass), [true, true, false, false, false, true, true, false, false]);
for (const [label, expected] of Object.entries({
    'Altman Z': 1970 / 1200 + 2, ROIC: 15, 'FCF yield': 2.5, 'Interest coverage': 5,
    Accruals: 3, 'Sales growth': 100 / 9, 'Inventory growth': 50, 'Receivables growth': -20,
    'Inventory vs sales': 50 - 100 / 9, 'Receivables vs sales': -20 - 100 / 9,
})) {
    assert.ok(Math.abs(metric(year, label) - expected) < 1e-9, label);
}
assert.equal(metric(year, 'Dilution proxy'), null);
assert.deepEqual(us, original);
const improved = read();
const latest = improved.fundamentals.history[0];
latest.annualNetIncome = improved.fundamentals.annualNetIncome = 120;
latest.annualRevenue = improved.fundamentals.annualRevenue = 1100;
latest.freeCashFlow = improved.fundamentals.freeCashFlow = 150;
latest.cashFlowInputs.operatingCashFlow = 160;
latest.grossMarginPercent = improved.fundamentals.grossMarginPercent = 45;
latest.debt = latest.balanceSheet.reportedDebt.value = 80;
assert.equal(report(improved, filled).years[0].score, 9);
assert.equal(report(improved, filled.replace('commonEquityIssued=0', 'commonEquityIssued=1')).years[0].score, 8);
for (const [from, to] of [
    ['USD', 'MYR'], ['AAPL', 'MSFT'], ['2025-06-30', '2025-07-01'], ['assets=1200', 'assets=0'],
    ['assets=1200', 'assets=100'], ['assets=1200', 'assets=1e400'], ['assets=1200', 'assets=NaN'],
    ['interestExpense=20', 'interestExpense=-1'], ['ebit=100', 'ebit=100\nebit=50'],
    ['ebit=100', 'annualRevenue=100'], ['commonEquityIssued=0', 'commonEquityIssued=2'],
    ['effectiveTaxPercent=25', 'effectiveTaxPercent=101'], ['Synthetic annual report 0', ''],
    ['commonMarketValue=1600', 'commonMarketValue=2001'],
]) {
    const bad = report(us, filled.replace(from, to));
    assert.ok(bad.error, to);
    assert.deepEqual(bad.years, baseline.years);
    assert.deepEqual(bad.references, []);
}
const gaps = report(us, filled.replace('interestExpense=20', 'interestExpense=0')
    .replace('incomeBasisConfirmed=1', 'incomeBasisConfirmed=0').replace('inventory=100', 'inventory=0')).years[0];
for (const label of ['Interest coverage', 'Accruals', 'Inventory vs sales']) assert.equal(metric(gaps, label), null);
assert.equal(gaps.score, null);
assert.equal(metric(gaps, 'ROIC'), 15);
const my = read('MY');
const local = fillTemplate(report(my).template);
const malaysia = report(my, local).years[0];
assert.equal(malaysia.score, 4);
assert.equal(metric(malaysia, 'Altman Z'), null);
assert.equal(metric(malaysia, 'Dilution proxy'), 5);
my.chart.provenance.splits.dates.push('2025-03-01');
assert.equal(metric(report(my, local).years[0], 'Dilution proxy'), null);
assert.equal(report(my, local.replace('commonEquityIssued=0', 'commonEquityIssued=')).years[0].score, null);
for (const edit of [
    s => { s.quote.classification.sector = 'Financial Services'; },
    s => { s.quote.classification.industry = 'REIT - Retail'; },
    s => { s.quote.classification.industry = null; },
    s => { s.quote.instrumentType = 'ETF'; },
    s => { s.fundamentals.history[1].currency = 'EUR'; },
    s => { s.fundamentals.history[1].source = 'Yahoo Finance'; },
    s => { s.fundamentals.history[0].comparisonPeriod = '2024-01-31'; },
    s => { s.fundamentals.annualCurrencyMismatches = [{ reportingPeriod: '2024-12-01' }]; },
    s => { s.fundamentals.history.splice(1, 1); },
]) {
    const snapshot = read();
    edit(snapshot);
    assert.ok(report(snapshot, filled).issue);
}
const service = read();
service.quote.classification.industry = 'Software - Application';
assert.equal(metric(report(service, filled).years[0], 'Altman Z'), null);
service.quote.classification.industry = 'Auto Manufacturers';
service.quote.classification.sector = 'Technology';
assert.equal(metric(report(service, filled).years[0], 'Altman Z'), null);
const mismatch = read();
const row = mismatch.fundamentals.history[0];
row.cashFlowInputs.operatingStart = row.cashFlowInputs.capitalStart = '2024-07-02';
const invalidFlow = report(mismatch, filled).years[0];
assert.equal(invalidFlow.score, null);
assert.equal(metric(invalidFlow, 'Accruals'), null);
assert.equal(metric(invalidFlow, 'FCF yield'), null);
row.netIncomePeriodStart = '2024-07-02';
assert.equal(metric(report(mismatch, filled).years[0], 'Altman Z'), null);
console.log('V10.44 financial quality regression passed.');
