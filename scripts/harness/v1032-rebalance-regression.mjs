import assert from 'node:assert/strict';
import { researchReadFixture } from './research-read-fixture.mjs';

const { load } = researchReadFixture();
const { createPortfolioImportSnapshot, reconcilePortfolioHoldings } = load('src/lib/portfolio/holdings.ts');
const { createResearchRecord } = load('src/lib/research/records.ts');
const { rebalanceGroups, previewRebalance } = load('src/lib/portfolio/rebalance.ts');
const holding = (symbol, quantity, accountLabel = 'Core', market = 'US', currency = 'USD') =>
    ({ symbol, quantity, accountLabel, market, currency, averageCost: 99 });
const snapshot = createPortfolioImportSnapshot({
    holdings: [holding('AAA', 4), holding('BBB', 5), holding('AAA', 3, 'Other'), holding('AAA', 2, 'Core', 'MY', 'MYR')],
    cashBalances: [{ accountLabel: 'Core', currency: 'USD', balance: 10 }, { accountLabel: 'Core', currency: 'MYR', balance: 70 }],
}, 'Fixture', '2026-09-15T00:00:00Z');
const records = snapshot.holdings.map(({ symbol, market }) => createResearchRecord({ symbol, market, companyName: symbol }));
const quotes = new Map([['US:AAA', { price: 10, currency: 'USD' }], ['US:BBB', { price: 10, currency: 'USD' }],
    ['MY:AAA', { price: 15, currency: 'MYR' }]]);
const originals = structuredClone({ snapshot, records, quotes });
const groups = (prices = quotes, saved = records) => rebalanceGroups(snapshot, reconcilePortfolioHoldings(snapshot, saved, prices));
const [core, other, myr] = groups();
const mixed = createPortfolioImportSnapshot({
    holdings: [holding('AAA', 10), holding('BBB', 5, 'CORE')],
    cashBalances: [{ accountLabel: 'core', currency: 'USD', balance: 50 }],
}, 'Fixture');
const mixedBefore = structuredClone(mixed);
const mixedGroups = rebalanceGroups(mixed, reconcilePortfolioHoldings(mixed, records, quotes));
assert.equal(mixedGroups.length, 1);
const [combined] = mixedGroups;
assert.equal(combined.accountLabel, 'Core');
assert.equal(combined.summary.totalKnownValue, 200);
const unchanged = previewRebalance(combined, { 'US:AAA': { target: '50' } });
assert.deepEqual([unchanged.rows[0].afterQuantity, unchanged.cashAfter, unchanged.cashDelta], [10, 50, 0]);
const buy = previewRebalance(combined, { 'US:BBB': { target: '50' } });
assert.deepEqual([buy.rows[1].afterQuantity, buy.rows[1].afterWeight, buy.cashAfter], [10, 50, 0]);
assert.deepEqual(mixed, mixedBefore);
const fractionalBook = createPortfolioImportSnapshot({
    holdings: [holding('AAA', 1.234567895), holding('BBB', 5)], cashBalances: [],
}, 'Fixture');
const [fractional] = rebalanceGroups(fractionalBook, reconcilePortfolioHoldings(fractionalBook, records, quotes));
assert.equal(previewRebalance(fractional, {}).rows[0].afterQuantity, 1.234567895);
const smallOrders = previewRebalance(groups(new Map(['AAA', 'BBB'].map(symbol =>
    ['US:' + symbol, { price: 4.008, currency: 'USD' }])))[0], {
    'US:AAA': { quantity: '4.5' }, 'US:BBB': { quantity: '5.5' },
});
assert.deepEqual(smallOrders.rows.map(row => row.cashDelta), [-2.004, -2.004]);
assert.equal(smallOrders.cashDelta, -4.01);
assert.deepEqual(groups().map(group => group.summary.totalKnownValue), [100, 30, 100]);
const preview = previewRebalance(core, { 'US:AAA': { target: '60', quantity: '5.5' }, 'US:BBB': { target: '40' } });
assert.equal(preview.error, '');
assert.deepEqual([preview.cashDelta, preview.cashAfter], [-5, 5]);
assert.deepEqual(preview.rows.map(row => [row.afterQuantity, row.cashDelta, row.weight, row.afterWeight, row.beforeDrift, row.afterDrift]),
    [[5.5, -15, 40, 55, -20, -5], [4, 10, 50, 40, 10, 0]]);
const exit = previewRebalance(core, { 'US:AAA': { target: '0' }, 'US:BBB': { quantity: '0' } });
assert.deepEqual(exit.rows.map(row => row.afterWeight), [0, 0]);
assert.equal(exit.cashAfter, 100);
assert.equal(previewRebalance(other, { 'US:AAA': { quantity: '5' } }).cashAfter, -20);
assert.equal(previewRebalance(myr, { 'MY:AAA': { target: '75' } }).cashAfter, 25);
assert.equal(previewRebalance(myr, { 'MY:AAA': { target: '50' } }).rows[0].afterQuantity, 3.33333333);

const missing = new Map(quotes);
missing.delete('US:BBB');
for (const partial of [groups(missing)[0], groups(quotes, records.filter(r => r.symbol !== 'BBB'))[0],
    groups(new Map(quotes).set('US:BBB', { price: 100, currency: 'MYR' }))[0]]) {
    const result = previewRebalance(partial, { 'US:AAA': { quantity: '3' } });
    assert.equal(result.complete, false);
    assert.equal(result.cashAfter, 20);
    assert.equal(result.rows[1].currentPrice, null);
    assert.ok(result.rows.every(row => row.weight === null && row.afterWeight === null && row.afterDrift === null));
    assert.equal(previewRebalance(partial, { 'US:BBB': { quantity: '1' } }).cashAfter, null);
    assert.equal(previewRebalance(partial, { 'US:AAA': { target: '20' } }).cashAfter, null);
}
const zero = groups(new Map(quotes).set('US:AAA', { price: 0, currency: 'USD' }))[1];
assert.equal(previewRebalance(zero, {}).complete, false);
assert.equal(previewRebalance(zero, { 'US:AAA': { quantity: '1' } }).cashAfter, null);
for (const invalid of [{ target: '101' }, { target: '-1' }, { target: '60.1' }, { target: 'NaN' },
    { quantity: '-1' }, { quantity: '2e3' }, { quantity: '0.000000001' }, { quantity: 'Infinity' }]) {
    const result = previewRebalance(core, { 'US:AAA': invalid, 'US:BBB': { target: '40' } });
    assert.ok(result.error);
    assert.equal(result.cashDelta, null);
    assert.ok(result.rows.every(row => row.afterQuantity === null && row.afterWeight === null && row.cashDelta === null));
}
const large = createPortfolioImportSnapshot({
    holdings: Array.from({ length: 21 }, (_, index) => holding('S' + index, 1)), cashBalances: [],
}, 'Fixture');
const saved = large.holdings.map(({ symbol, market }) => createResearchRecord({ symbol, market, companyName: symbol }));
const prices = new Map(saved.map(record => ['US:' + record.symbol, { price: 1, currency: 'USD' }]));
const [many] = rebalanceGroups(large, reconcilePortfolioHoldings(large, saved, prices));
const overLimit = previewRebalance(many, Object.fromEntries([...prices.keys()].map(id => [id, { quantity: '0' }])));
assert.match(overLimit.error, /at most 20/);
assert.equal(overLimit.cashAfter, null);
assert.deepEqual({ snapshot, records, quotes }, originals);
console.log('V10.32 rebalance passed for quantities, targets, drift, cash, coverage, isolation and immutable inputs.');
