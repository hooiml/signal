import assert from 'node:assert/strict';
import { load, parseSecCompanyFacts, source } from './v1063-fixture.mjs';
import { cashFacts, cashFixture } from './v1083-fixture.mjs';

const { cashConversionPercent } = load('src/lib/research/v1083-cash-comparison.ts');
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const fetchedAt = '2026-09-12T00:00:00Z';
const read = (edit, state) => {
    const facts = cashFacts(state);
    const gaap = facts.facts['us-gaap'];
    const cash = gaap.NetCashProvidedByUsedInOperatingActivities.units.USD;
    const income = gaap.NetIncomeLoss.units.USD;
    edit?.({ gaap, cash, income, revenues: gaap.Revenues.units.USD });
    return parseSecCompanyFacts(facts, source).quarterly;
};
const expected = { currentNetIncome: 70, priorStart: '2024-07-01', priorOperatingCash: 36, priorNetIncome: 45 };
const q = read();
assert.deepEqual(q.cashComparison, expected);
assert.deepEqual([q.current.netIncome, q.prior.netIncome], [32, -5], 'Standalone Q2 is unchanged');
assert.equal(cashConversionPercent(q.operatingCashYtd.value, expected.currentNetIncome), 130);
assert.equal(cashConversionPercent(expected.priorOperatingCash, expected.priorNetIncome), 80);
assert.equal(cashConversionPercent(-12, 24), -50);
assert.equal(cashConversionPercent(0, 24), 0);
for (const income of [0, -5, Number.MIN_VALUE]) assert.equal(cashConversionPercent(91, income), null);
assert.deepEqual(read(({ cash, income }) => {
    cash.reverse();
    income.push({ ...income.at(-1) });
    income.reverse();
}).cashComparison, expected);
assert.deepEqual(read(({ cash, income }) => {
    income.at(-1).val = 0;
    cash[1].val = -3;
}).cashComparison, { ...expected, currentNetIncome: 0, priorOperatingCash: -3 });
const partial = read(undefined, 'quarter-only');
assert.equal(partial.cashComparison, undefined);
assert.deepEqual(partial.operatingCashYtd, q.operatingCashYtd);
assert.equal(partial.current.netIncome, 32);
assert.equal(parseSecCompanyFacts(cashFacts(), source.replace('1.json', '2.json')).quarterly, undefined);

for (const fp of ['Q1', 'Q3']) {
    const quarter = read(({ gaap, revenues, income }) => {
        if (fp === 'Q1') {
            revenues.pop(); // Q1 has only one duration.
            income.splice(0, 2);
        }
        for (const concept of Object.values(gaap)) for (const row of concept.units.USD) {
            if (row.fp !== 'Q2') continue;
            row.fp = fp;
            if (row.start.endsWith('-10-01')) row.start = fp === 'Q1' ? `${row.fy - 1}-07-01` : `${row.fy}-01-01`;
            row.end = fp === 'Q1' ? `${row.fy - 1}-09-30` : `${row.fy}-03-31`;
            row.filed = fp === 'Q1' ? `${row.fy - 1}-11-04` : `${row.fy}-05-04`;
        }
    });
    const response = cashFixture(fetchedAt);
    response.data.quarterly = quarter;
    assert.equal(quarter.fiscalPeriod, fp);
    assert.deepEqual(parseResearchSnapshotResponse(response).quarterly.cashComparison, expected);
    if (fp === 'Q1') {
        quarter.cashComparison.currentNetIncome++;
        const preserved = parseResearchSnapshotResponse(response).quarterly;
        assert.equal(preserved.cashComparison, undefined);
        assert.equal(preserved.current.netIncome, expected.currentNetIncome);
    }
}

for (const field of ['currentCash', 'priorCash', 'currentIncome', 'priorIncome']) {
    for (const patch of [
        { start: '2024-07-02' }, { end: '2024-12-30' }, { fp: 'Q1' }, { fy: 2020 },
        { form: '10-Q/A' }, { filed: '2026-02-06' }, { accn: '0000000001-26-000055' },
        { cik: 2 }, { dimensions: {} }, { segment: 'West' }, { val: Infinity },
    ]) {
        const result = read(({ cash, income }) => {
            const rows = { currentCash: cash[0], priorCash: cash[1], currentIncome: income.at(-1), priorIncome: income.at(-2) };
            Object.assign(rows[field], patch);
        });
        assert.equal(result?.cashComparison, undefined, field + JSON.stringify(patch));
    }
}
for (const edit of [
    ({ income }) => income.splice(-2, 1),
    ({ cash }) => cash.pop(),
    ({ revenues }) => revenues.splice(1, 1),
    ({ income }) => income.push({ ...income.at(-2), val: 200 }),
    ({ cash }) => cash.push({ ...cash[0], val: 200 }),
    ({ cash, income }) => { cash[1].start = income.at(-2).start = '2024-07-02'; },
    ({ cash, income }) => { cash[0].start = income.at(-1).start = '2025-10-01'; },
    ({ gaap, income }) => { gaap.ProfitLoss = { units: { USD: [income.pop()] } }; },
    ({ gaap, cash }) => { gaap.NetCashProvidedByUsedInOperatingActivities.units.EUR = [cash.pop()]; },
    ({ gaap, cash }) => { gaap.NetCashProvidedByUsedInOperatingActivitiesContinuingOperations = { units: { USD: [cash.pop()] } }; },
]) assert.equal(read(edit).cashComparison, undefined, String(edit));

// A comparative in the new filing supersedes the old filing, even if it is incomplete.
function restate({ revenues, cash, income }, complete) {
    const row = { ...revenues[0], start: revenues[1].start, end: revenues[1].end, val: 240 };
    revenues.push(row);
    cash.push({ ...row, start: cash[1].start, val: 51 });
    if (complete) income.push({ ...cash.at(-1), val: 50 });
}
assert.equal(read(rows => restate(rows, false)).cashComparison, undefined);
const revised = read(rows => restate(rows, true));
assert.equal(revised.current.accession, revised.prior.accession);
assert.deepEqual(revised.cashComparison, { ...expected, priorOperatingCash: 51, priorNetIncome: 50 });

for (const state of ['matched', 'loss', 'quarter-only', 'annual']) {
    const data = parseResearchSnapshotResponse(cashFixture(fetchedAt, state));
    assert.deepEqual(data.quarterly, read(undefined, state));
    if (state === 'annual') {
        assert.equal(data.quarterly.fiscalPeriod, 'Q4');
        assert.equal(data.quarterly.current.netIncome, 38);
        assert.deepEqual(data.quarterly.cashComparison, { ...expected, currentNetIncome: 100, priorOperatingCash: 90, priorNetIncome: 80 });
    }
    if (state === 'loss') assert.equal(data.quarterly.cashComparison.currentNetIncome, -13);
}
for (const edit of [
    row => { row.cashComparison.currentNetIncome = NaN; },
    row => { row.cashComparison.priorNetIncome = null; },
    row => { row.cashComparison.priorOperatingCash = '36'; },
    row => { row.cashComparison.priorStart = '2024-07-02'; },
    row => { row.cashComparison.priorStart = row.prior.start; },
    row => { row.operatingCashYtd = null; },
    row => { row.prior = null; },
]) {
    const response = cashFixture(fetchedAt);
    edit(response.data.quarterly);
    const parsed = parseResearchSnapshotResponse(response);
    const { cashComparison, ...standalone } = response.data.quarterly;
    assert.ok(cashComparison);
    assert.deepEqual(parsed.quarterly, standalone);
    assert.equal(parsed.fundamentals.annualRevenue, 1000);
}
for (const state of ['matched', 'annual']) {
    const facts = cashFacts(state);
    const rows = facts.facts['us-gaap'].Revenues.units.USD;
    rows.push({ ...rows[state === 'annual' ? 5 : 2], val: 850 });
    const { quarterly, quarterlyTrend, ...fundamentals } = parseSecCompanyFacts(facts, source);
    assert.equal(quarterly.cashComparison, undefined, 'Ambiguous prior annual evidence blocks only the cash comparison');
    const response = cashFixture(fetchedAt, state);
    const cached = response.data.quarterly.cashComparison;
    Object.assign(response.data, { quarterly: { ...quarterly, cashComparison: cached }, quarterlyTrend, fundamentals });
    const parsed = parseResearchSnapshotResponse(response);
    assert.deepEqual(parsed.quarterly, quarterly, 'Keep a valid reported quarter when the cached comparison loses its anchor');
    assert.equal(parsed.quarterly.current.revenue, state === 'annual' ? 380 : 320);
    assert.ok(parsed.quarterly.operatingCashYtd);
}
console.log('V10.83 matched cash, earnings, comparative filings and snapshot checks passed.');
