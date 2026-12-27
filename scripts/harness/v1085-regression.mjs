import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { sensitivityFixture } from '../qa/v1085-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { impliedGrowthBasis, earningsGrowthSensitivity, requiredEarningsGrowth } = load('src/lib/research/v1059-implied-growth.ts');
const fetched = '2026-02-09T08:00:00Z';
const basis = scenario => impliedGrowthBasis(parseResearchSnapshotResponse(sensitivityFixture(fetched, scenario)), Date.parse(fetched));
const full = basis('full');
const short = basis('short');
const my = basis('MY');
assert.deepEqual(full.history.map(item => item.years), [3, 5]);
assert.deepEqual(short.history, [full.history[0]]);
assert.deepEqual(my.history, []);
assert.match(basis('split-gap'), /Split coverage/);
assert.equal(my.shares, 100);
assert.equal(my.price, 12);

function verifyGrid(data, multiple, years, multiples, horizons) {
    const grid = earningsGrowthSensitivity(data.marketCap, data.income, multiple, years);
    assert.deepEqual(grid.horizons, horizons);
    assert.deepEqual(grid.rows.map(row => row.multiple), multiples);
    assert.deepEqual(grid.selected, requiredEarningsGrowth(data.marketCap, data.income, multiple, years));
    assert.equal(grid.rows.flatMap(row => row.cells).filter(cell => cell.current).length, 1);
    for (const row of grid.rows) {
        assert.deepEqual(row.cells.map(cell => cell.years), horizons);
        for (const cell of row.cells) {
            assert.equal(cell.current, row.multiple === multiple && cell.years === years);
            if (cell.current) assert.equal(cell.annualPercent, grid.selected.annualPercent);
            const endIncome = data.income * (1 + cell.annualPercent / 100) ** cell.years;
            assert.ok(Math.abs(endIncome * row.multiple / data.shares - data.price) < 1e-10);
        }
    }
    return grid;
}

const original = structuredClone(full);
const defaults = verifyGrid(full, 15, 5, [10, 15, 20], [3, 5, 10]);
assert.deepEqual(defaults.rows.map(row => row.cells.map(cell => Number(cell.annualPercent.toFixed(2)))), [
    [7.72, 4.56, 2.26], [-5.9, -3.58, -1.81], [-14.5, -8.97, -4.59],
]);
assert.deepEqual(verifyGrid(short, 15, 5, [10, 15, 20], [3, 5, 10]), defaults);
const flat = verifyGrid(full, 12.5, 2, [10, 12.5, 15, 20], [2, 3, 5]);
assert.ok(flat.rows[1].cells.every(cell => cell.annualPercent === 0));
verifyGrid(full, 1, 1, [1, 10, 15, 20], [1, 3, 5]);
verifyGrid(full, 100, 10, [10, 15, 20, 100], [3, 5, 10]);
verifyGrid(full, 15.125, 4, [10, 15, 15.125, 20], [3, 4, 5]);
assert.deepEqual(full, original);
assert.equal(verifyGrid(my, 15, 3, [10, 15, 20], [3, 5, 10]).selected.annualPercent, 0);

for (const args of [[1000, 80, 0, 5], [1000, 80, 101, 5], [1000, 80, NaN, 5],
    [1000, 80, 15, 0], [1000, 80, 15, 1.5], [1000, 80, 15, 11], [0, 80, 15, 5], [1000, -80, 15, 5]]) {
    assert.equal(earningsGrowthSensitivity(...args), null);
}
console.log('V10.85 passed fixed-price scenarios, selected inputs, US/MY history coverage and invalid cases.');
