import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { bursaHistoryFixture } from '../qa/v10100-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { bursaFinancials } = load('src/components/v9/v1069-bursa-financials.ts');
const now = Date.parse('2026-09-17T08:00:00Z');

const { parseYahooFundamentalTimeseries } = load('src/lib/research/yahoo-fundamentals.ts');
for (const [a, b, expected] of [[100, 200, null], [200, 100, null], [100, 100, 100]]) {
    const annualNetIncome = [a, b, 300].map((raw, i) => ({
        asOfDate: i === 2 ? '2024-12-31' : '2023-12-31', periodType: '12M', currencyCode: 'MYR', reportedValue: { raw },
    }));
    const result = [{ meta: { type: ['annualNetIncome'] }, annualNetIncome }];
    const { history } = parseYahooFundamentalTimeseries({ timeseries: { result } }, 'MYR');
    assert.deepEqual(history.map(row => row.annualNetIncome), [300, expected]);
}

function compare(edit = () => {}, sector = 'Financial Services', codes = ['1155', '1295']) {
    return bursaFinancials(sector, ...codes.map((code, i) => {
        const payload = bursaHistoryFixture(code, now);
        edit(payload.data.fundamentals, i, payload.data.quote.classification);
        return parseResearchSnapshotResponse(payload);
    }));
}

const result = compare(f => f.history.reverse());
const { points } = result.growth;
assert.equal(result.periods.length, 3);
assert.deepEqual(points.map(point => point.end), ['2021-12-31', '2022-12-31', '2023-12-31', '2024-12-31']);
assert.deepEqual(points.map(point => point.indices), [[100, 100], [150, 50], [200, 0], [250, -50]]);
assert.deepEqual(points.map(point => point.connected), [false, true, true, true]);
assert.deepEqual(points.at(-1).amounts, [5_000_000, -1_000_000]);
assert.match(result.latestDates, /2025-12-31.*2025-06-30/);

const full = compare((f, i) => {
    f.history[0].reportingPeriod = f.reportingPeriod = '2025-12-31';
    f.history[0].annualNetIncome = f.annualNetIncome = i ? 2_120_000 : 1_180_000.25;
    if (!i) f.history.at(-1).annualNetIncome = 1_000_000;
}).growth.points;
assert.equal(full.length, 5);
assert.deepEqual(full.at(-1).amounts, [1_180_000.25, 2_120_000]);
assert.ok(Math.abs(full.at(-1).indices[0] - 118.000025) < 1e-9);
assert.equal(full.at(-1).indices[1], 106);

for (const value of [0, -25, null]) {
    const growth = compare((f, i) => { if (i) f.history.at(-1).annualNetIncome = value; }).growth;
    assert.equal(growth.points[0].end, '2022-12-31');
    assert.deepEqual(growth.points[0].indices, [100, 100]);
    assert.equal(growth.earlier.length, value === null ? 0 : 1);
}
const noBase = compare((f, i) => {
    for (const [j, row] of f.history.entries()) if (j && j % 2 === i) row.annualNetIncome = -10;
}).growth;
assert.equal(noBase.points.length, 0);
assert.equal(noBase.earlier.length, 4);
assert.equal(compare(f => { f.history.splice(1, 3); }).growth.points.length, 1);

for (const edit of [
    row => { row.annualNetIncome = null; },
    row => { row.currency = 'USD'; },
    row => { row.source = 'SEC EDGAR'; },
    row => { row.reportingPeriod = '2023-12-30'; },
    (_, f) => f.history.splice(2, 1),
    (row, f) => { f.annualCurrencyMismatches = [
        { reportingPeriod: row.reportingPeriod, field: 'annualNetIncome', currency: 'USD', value: 2 },
    ]; },
]) {
    const gap = compare((f, i) => { if (i) edit(f.history[2], f); }).growth;
    assert.deepEqual(gap.points.map(point => point.end), ['2021-12-31', '2022-12-31', '2024-12-31']);
    assert.deepEqual(gap.points.map(point => point.connected), [false, true, false]);
}
const missing = compare(f => { f.history.splice(2, 1); }).growth;
assert.equal(missing.points.at(-1).connected, false, 'Neither bank reported the intervening year');
const inconsistent = compare((f, i) => {
    f.history[0].reportingPeriod = f.reportingPeriod = '2025-12-31';
    if (i) f.annualNetIncome = 99;
});
assert.equal(inconsistent.growth.points.at(-1).end, '2024-12-31');
assert.match(compare((f, i) => { if (i) f.history.splice(1); }).issue, /ends differ/);
assert.match(compare((_, i, classification) => { if (i) classification.industry = 'Banks - Diversified'; }).issue, /Industries differ/);
assert.equal(compare(undefined, 'Telecommunications & Media', ['6947', '6012']).growth, null);
console.log('PASS V10.113 · shared bank income bases, raw MYR, zero, losses, gaps, mismatches and annual selector limits');
