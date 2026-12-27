import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { bursaAnnualFixture } from '../qa/v1069-fixture.mjs';
import { bursaHistoryFixture } from '../qa/v10100-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { bursaFinancials } = load('src/components/v9/v1069-bursa-financials.ts');
const now = Date.parse('2026-09-17T08:00:00Z');
const compare = (sector, codes, fixture, edit = () => {}) => bursaFinancials(sector, ...codes.map((symbol, index) => {
    const response = fixture(symbol, now);
    const { fundamentals, quote } = response.data;
    edit(fundamentals, quote.classification, index);
    return parseResearchSnapshotResponse(response);
}));
const banks = edit => compare('Financial Services', ['1155', '1295'], bursaHistoryFixture, edit);
const telecom = edit => compare('Telecommunications & Media', ['6947', '6012'], bursaHistoryFixture, edit);
const ends = result => result.periods.map(period => period.end);

const bank = banks();
assert.match(bank.latestDates, /1155 2025-12-31.*1295 2025-06-30/);
assert.deepEqual(ends(bank), ['2024-12-31', '2023-12-31', '2022-12-31']);
assert.equal(bank.end, bank.periods[0].end);
assert.deepEqual(bank.rows, [
    { label: 'Revenue growth', values: null },
    { label: 'Net income', values: ['MYR 5 million', 'MYR -1 million'] },
]);
assert.deepEqual(bank.periods[1].rows[1].values, ['MYR 4 million', 'MYR 0']);
for (const industry of ['Banks - Regional', ' Banks  – Regional ', 'Banks—Regional']) {
    assert.deepEqual(ends(banks((_, c, i) => { if (i) c.industry = industry; })), ends(bank));
}
assert.match(banks((_, c, i) => { if (i) c.industry = 'Banks—Diversified'; }).issue, /Industries differ/);
for (const label of ['Banks Regional', 'Banks—Regional Holdings', 'Banks/Regional']) {
    assert.match(banks((_, c) => { c.industry = label; }).issue, /unsupported/);
}
for (const edit of [
    (f, row) => { row.annualNetIncome = null; },
    (f, row) => { row.currency = 'USD'; },
    (f, row) => { row.source = 'SEC EDGAR'; },
    (f, row) => { row.reportingPeriod = '2024-12-30'; },
    (f, row) => { f.annualCurrencyMismatches = [
        { reportingPeriod: row.reportingPeriod, field: 'annualNetIncome', currency: 'USD', value: 1 },
    ]; },
]) {
    const result = banks((f, _, i) => { if (i) edit(f, f.history[1]); });
    assert.deepEqual(ends(result), ['2023-12-31', '2022-12-31', '2021-12-31']);
}
assert.match(banks((f, _, i) => { if (i) f.history.splice(1); }).issue, /ends differ/);

const ratios = telecom(f => f.history.reverse());
assert.deepEqual(ends(ratios), ['2025-12-31', '2024-12-31', '2023-12-31']);
assert.deepEqual(ratios.rows.map(row => row.values), [null, null, ['0.00×', '1.00×']]);
assert.deepEqual(ratios.periods[1].rows[2].values, ['0.50×', '1.50×']);
const oneBehind = telecom((f, _, i) => {
    if (!i) return;
    f.history.shift();
    const { reportingPeriod, debt } = f.history[0];
    Object.assign(f, { reportingPeriod, debt });
    for (const field of ['debt', 'cash']) f.metricProvenance[field].reportingPeriods = [reportingPeriod];
});
assert.match(oneBehind.latestDates, /6947 2025-12-31.*6012 2024-12-31/);
assert.equal(oneBehind.end, '2024-12-31');
assert.deepEqual(oneBehind.rows, ratios.periods[1].rows);
for (const invalid of [{ cash: 0 }, { cash: null }, { debt: null }, { debt: -1 }]) {
    assert.deepEqual(ends(telecom((f, _, i) => { if (i) Object.assign(f.history[1], invalid); })),
        ['2025-12-31', '2023-12-31', '2022-12-31']);
}
assert.equal(telecom(f => { f.metricProvenance.cash.currency = 'USD'; }).end, '2024-12-31');
assert.match(telecom(f => { for (const row of f.history) row.cash = null; }).issue, /No shared year/);

const utilities = edit => compare('Utilities', ['5347', '6742'], bursaAnnualFixture, edit);
const single = utilities();
assert.deepEqual(ends(single), ['2025-12-31'], 'A prior revenue alone supplies no paired measure');
assert.equal(single.prior, '2024-12-31');
assert.deepEqual(single.rows[0].values, ['12%', '-5%']);
const historical = edit => utilities((f, _, i) => {
    const row = f.history[1];
    const previous = { ...row, reportingPeriod: '2023-12-31' };
    f.history.push(previous);
    Object.assign(row, { comparisonPeriod: previous.reportingPeriod, comparisonRevenue: previous.annualRevenue,
        comparableAnnual: true, revenueGrowthPercent: 0, operatingMarginPercent: i ? -3 : 0 });
    if (i) edit?.(row, previous);
}).periods[1];
assert.deepEqual(historical().rows.map(row => row.values), [['0%', '0%'], ['0%', '-3%'], null]);
assert.equal(historical().prior, '2023-12-31');
for (const edit of [
    row => { row.revenueGrowthPercent = 2; },
    row => { row.comparisonRevenue = 1; },
    row => { row.comparableAnnual = false; },
    (row, previous) => { previous.currency = 'USD'; },
    (row, previous) => { row.comparisonPeriod = previous.reportingPeriod = '2023-12-30'; },
    (row, previous) => { row.comparisonPeriod = previous.reportingPeriod = '2022-12-31'; },
]) {
    const period = historical(edit);
    assert.equal(period.rows[0].values, null);
    assert.equal(period.prior, null);
}
console.log('PASS V10.100 · exact shared MYR years, sparse histories, bank industries, growth bases and latest compatibility');
