import assert from 'node:assert/strict';
import { researchReadFixture } from './research-read-fixture.mjs';

const { load } = researchReadFixture();
const { accountExposures, priceStress, reversePriceStress } = load('src/lib/portfolio/position-exposure.ts');
const { createPortfolioImportSnapshot, reconcilePortfolioHoldings } = load('src/lib/portfolio/holdings.ts');
const holding = (symbol, quantity, accountLabel = 'Core', market = 'MY') => ({
    accountLabel, symbol, quantity, market, currency: market === 'MY' ? 'MYR' : 'USD', averageCost: 1,
});
const book = createPortfolioImportSnapshot({ holdings: [
    holding('1155', 300), holding('1295', 100), holding('TENAGA', 100), holding('ZERO', 1),
    holding('GAP', 1), holding('1155', 10, 'Other'), holding('AAPL', 5, 'Core', 'US'),
    holding('GAP', 2, 'Missing'), holding('ZERO', 2, 'Empty'),
], cashBalances: [{ accountLabel: 'Core', currency: 'MYR', balance: 500 }] }, 'Fixture', '2026-09-14T12:00:00Z');
const quotes = new Map(book.holdings.map(({ market, symbol, currency }) => [market + ':' + symbol, {
    price: symbol === 'ZERO' ? 0 : 10, currency: symbol === 'GAP' ? 'USD' : currency,
    classification: { instrumentType: 'EQUITY', sector: symbol === 'TENAGA' ? 'Utilities' : 'Financials' },
}]));
const rows = reconcilePortfolioHoldings(book, book.holdings, quotes);
const [myr, other, usd, missing, empty] = accountExposures(rows, quotes);
const before = structuredClone(myr);
const solve = (amount, target = 'all') => reversePriceStress(myr, target, amount);
assert.deepEqual(myr.missing, ['MY:GAP']);
assert.deepEqual(solve('500'), { status: 'ready', exposed: 500000, count: 4, loss: 50000, after: 450000, decline: 10 });
assert.deepEqual(solve('500.00', 'sector:Financials'),
    { status: 'ready', exposed: 400000, count: 3, loss: 50000, after: 450000, decline: 12.5 });
assert.deepEqual(solve('1000', 'MY:TENAGA'),
    { status: 'ready', exposed: 100000, count: 1, loss: 100000, after: 400000, decline: 100 });
assert.deepEqual(solve('1000.01', 'MY:TENAGA'), { status: 'unreachable', exposed: 100000 });
assert.equal(solve('5000.01').status, 'unreachable');
assert.equal(solve('4999.99').after, 1);
assert.equal(solve('0.00').decline, 0);
assert.equal(solve('0').after, 500000);
assert.equal(solve(' .01 ').after, 499999);
assert.equal(solve('1.1').loss, 110);
assert.equal(solve('0.29').loss, 29);
assert.equal(solve('500', 'MY:1155').decline, 50000 / 300000 * 100);
assert.equal(solve('5', 'MY:ZERO').status, 'zero');
assert.equal(solve('0', 'MY:ZERO').status, 'zero');
assert.equal(solve('5', 'MY:GAP').status, 'unavailable');
assert.equal(solve('1', 'sector:Removed').status, 'unavailable');
assert.equal(reversePriceStress(missing, 'all', '1').status, 'unavailable');
assert.equal(reversePriceStress(empty, 'all', '1').status, 'zero');
assert.equal(reversePriceStress(other, 'all', '50').decline, 50);
assert.equal(reversePriceStress(usd, 'all', '50').decline, 100);
assert.equal(solve('  ').status, 'empty');
for (const invalid of ['.', '0.001', '5.000', '-1', '+1', '1,000', '1e2', '0x10', 'NaN', 'Infinity', '90071992547409.92']) {
    assert.equal(solve(invalid).status, 'invalid', invalid);
}
const tiny = { ...myr, cents: 3, priced: [{ ...myr.priced[0], cents: 3 }] };
assert.equal(reversePriceStress(tiny, 'all', '0.01').after, 2);
assert.equal(reversePriceStress(tiny, 'all', '0.04').status, 'unreachable');
assert.equal(reversePriceStress({ ...tiny, cents: Infinity }, 'all', '0').status, 'unavailable');
assert.deepEqual(priceStress(myr, 'all', 10), { exposed: 500000, count: 4, loss: 50000, after: 450000 });
assert.deepEqual(myr, before);
console.log('V10.115 reverse price stress fixtures passed.');
