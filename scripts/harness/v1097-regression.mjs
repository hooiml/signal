import assert from 'node:assert/strict';
import { load, parseSecCompanyFacts, source } from './v1063-fixture.mjs';
import { cashFacts, cashFixture } from './v1083-fixture.mjs';

const { cashEarningsChanges, cashConversionPercent } = load('src/lib/research/v1083-cash-comparison.ts');
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const fetchedAt = '2026-09-12T00:00:00Z';
function quarter(state = 'matched', edit) {
    const response = cashFixture(fetchedAt, state);
    edit?.(response.data.quarterly);
    return parseResearchSnapshotResponse(response).quarterly;
}

const matched = quarter();
assert.equal(matched.current.netIncome, 32, 'Standalone quarter differs from the six-month income');
assert.deepEqual(cashEarningsChanges(matched), {
    cashChange: 55, incomeChange: 25, currentGap: 21, priorGap: -9, gapChange: 30, opposite: false,
});
assert.deepEqual(cashEarningsChanges(quarter('annual')), {
    cashChange: 52, incomeChange: 20, currentGap: 42, priorGap: 10, gapChange: 32, opposite: false,
});
const loss = quarter('loss');
assert.deepEqual(cashEarningsChanges(loss), {
    cashChange: 55, incomeChange: -58, currentGap: 104, priorGap: -9, gapChange: 113, opposite: true,
});
assert.equal(cashConversionPercent(loss.operatingCashYtd.value, loss.cashComparison.currentNetIncome), null);
assert.equal(cashConversionPercent(91, 0), null);
assert.equal(cashConversionPercent(36, 45), 80);

function changes(cash, income, priorCash, priorIncome) {
    return cashEarningsChanges(quarter('matched', row => {
        row.operatingCashYtd.value = cash;
        Object.assign(row.cashComparison, { currentNetIncome: income, priorOperatingCash: priorCash, priorNetIncome: priorIncome });
    }));
}
assert.deepEqual(changes(1_000_000_000.125, 1_000_000_000.25, 1_000_000_000.5, 1_000_000_000), {
    cashChange: -0.375, incomeChange: 0.25, currentGap: -0.125, priorGap: 0.5, gapChange: -0.625, opposite: true,
});
assert.deepEqual(changes(-10, 0, -5, -3), {
    cashChange: -5, incomeChange: 3, currentGap: -10, priorGap: -2, gapChange: -8, opposite: true,
});
assert.deepEqual(changes(0, 0, 0, 0), {
    cashChange: 0, incomeChange: 0, currentGap: 0, priorGap: 0, gapChange: 0, opposite: false,
});
for (const values of [[0, 1, 0, 3], [1, 0, 2, 0], [1, 2, 4, 5]]) {
    assert.equal(changes(...values).opposite, false);
}
assert.equal(changes(Number.MAX_VALUE, 0, -Number.MAX_VALUE, 1), null);
assert.equal(cashEarningsChanges(quarter('quarter-only')), null);
assert.equal(cashEarningsChanges(quarter('matched', row => { row.cashComparison.priorStart = '2024-07-02'; })), null);
const shorter = quarter('matched', row => { row.prior.end = '2024-12-30'; });
assert.ok(shorter.cashComparison, 'The existing table allows a one-day difference');
assert.equal(cashEarningsChanges(shorter), null);
for (const patch of [{ start: '2025-07-02' }, { end: '2025-12-30' }, { accn: '0000000001-26-000099' }]) {
    const facts = cashFacts('loss');
    Object.assign(facts.facts['us-gaap'].NetIncomeLoss.units.USD.at(-1), patch);
    const { quarterly } = parseSecCompanyFacts(facts, source);
    assert.equal(quarterly.operatingCashYtd.value, 91);
    assert.equal(cashEarningsChanges(quarterly), null);
}
console.log('V10.97 matched cash and net income changes, signed gaps and evidence limits passed.');
