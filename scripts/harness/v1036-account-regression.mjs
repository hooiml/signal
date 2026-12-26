import assert from 'node:assert/strict';
import { researchReadFixture } from './research-read-fixture.mjs';

const { load } = researchReadFixture();
const { createPortfolioImportSnapshot, portfolioAccountLabels, reconcilePortfolioHoldings } = load('src/lib/portfolio/holdings.ts');
const { accountExposures, dividendProjection, priceStress } = load('src/lib/portfolio/position-exposure.ts');
const { riskBasket } = load('src/lib/portfolio/portfolio-risk.ts');
const { accountValuation } = load('src/lib/portfolio/account-valuation.ts');
const { buildPortfolioFactorExposure } = load('src/lib/research/factor-exposure.ts');
const { createResearchRecord } = load('src/lib/research/records.ts');
const { defaultInvestmentPolicy: policy } = load('src/lib/research/investment-policy.ts');
const { simulatePortfolioScenario } = load('src/lib/portfolio/simulation.ts');
const { buildPortfolioSimulationPreviews } = load('src/lib/portfolio/simulation-preview.ts');
const { planFreshCash } = load('src/lib/portfolio/fresh-cash.ts');
const { rebalanceGroups } = load('src/lib/portfolio/rebalance.ts');
const day = '2026-09-14';
const row = (accountLabel, symbol, quantity, currency = 'USD', market = 'US') =>
    ({ accountLabel, symbol, quantity, market, currency, averageCost: 8 });
const book = createPortfolioImportSnapshot({
    holdings: [row('Core', 'AAPL', 3), row('CORE', 'MSFT', 1), row('Other', 'MSFT', 10),
        row('core', 'MSFT', 2, 'MYR', 'MY')],
    cashBalances: [{ accountLabel: 'core', currency: 'USD', balance: 15 }],
}, 'Mixed case', day + 'T12:00:00Z');
const original = structuredClone(book);
const records = book.holdings.map(({ market, symbol }) => createResearchRecord({ market, symbol, companyName: symbol }));
const quotes = new Map(book.holdings.map(item => [item.market + ':' + item.symbol, { price: 10, currency: item.currency }]));
const research = records.map(record => ({ record, quote: quotes.get(record.market + ':' + record.symbol), sector: 'Tech' }));
const rows = reconcilePortfolioHoldings(book, records, quotes);
const accounts = accountExposures(rows, quotes);
assert.deepEqual([...portfolioAccountLabels([...book.holdings, ...book.cashBalances])], [['core', 'Core'], ['other', 'Other']]);
assert.deepEqual(accounts.map(item => [item.key, item.cents]), [['USD:Core', 4000], ['USD:Other', 10000], ['MYR:core', 2000]]);
assert.deepEqual(riskBasket(accounts[0]).members.map(item => item.weight), [0.75, 0.25]);
assert.equal(priceStress(accounts[0], 'all', 10).loss, 400);
assert.equal(rebalanceGroups(book, rows)[0].summary.totalKnownValue, 55);
const view = accountValuation(book, rows, ' cOrE ', 'USD', null);
assert.equal(view.positions.length, 3);
assert.deepEqual(view.exposure.map(item => item.native).sort(), [20, 55]);
assert.equal(buildPortfolioFactorExposure(rows).find(group => group.accountLabel === 'Core').knownValue, 40);
const payment = { kind: 'dividend', id: '1', symbol: 'MSFT', market: 'US', currency: 'USD',
    accountLabel: ' cOrE ', paymentDate: day, amountPerShare: 2 };
const events = [payment, { ...payment, id: '2', accountLabel: 'CORE' }, { ...payment, id: '3', currency: 'MYR' },
    { ...payment, id: '4', accountLabel: 'Other', amountPerShare: 5 }];
const projection = account => dividendProjection(account, book, events, day);
assert.deepEqual(accounts.map(item => projection(item).gross), [200, 5000, null]);
assert.match(projection(accounts[0]).excluded[0], /possible duplicate/);
const leg = { ...row('core', 'MSFT', 1), id: 'sell', assumedPrice: 10, side: 'sell' };
const scenario = simulatePortfolioScenario(book, [leg], research, policy, day);
assert.equal(scenario.status, 'ready');
assert.equal(scenario.after.buckets.length, 3);
const [usd] = scenario.after.buckets.filter(b => b.accountLabel === 'Core' && b.currency === 'USD');
assert.deepEqual([usd.knownInvestedValue, usd.cashBalance], [30, 25]);
const preview = buildPortfolioSimulationPreviews(scenario, research, policy).find(p => p.accountLabel === 'Core' && p.currency === 'USD');
assert.deepEqual([preview.before.positionCount, preview.after.positionCount], [2, 1]);
assert.equal(simulatePortfolioScenario(book, [leg, { ...leg, id: 'second', accountLabel: 'CORE' }], research, policy, day).status, 'invalid');
assert.equal(simulatePortfolioScenario(book, [{ ...leg, accountLabel: 'Unknown' }], research, policy, day).status, 'invalid');
const plan = planFreshCash(book, research, policy, 'Core', 'USD', '50',
    ['AAPL', 'MSFT'].map(symbol => ({ listing: 'US:' + symbol, amount: '20', price: '10' })));
assert.equal(plan.error, '');
assert.equal(plan.result.after.buckets.find(b => b.accountLabel === 'Core' && b.currency === 'USD').cashBalance, 25);
assert.deepEqual(book, original);
console.log('V10.36 mixed account exposure, risk, factors, dividends, scenario previews, cash and label preservation passed.');
