import assert from 'node:assert/strict';
import { researchReadFixture } from './research-read-fixture.mjs';

const { load } = researchReadFixture();
const { importHealth } = load('src/lib/portfolio/import-health.ts');
const { buildPortfolioActualSummary, createPortfolioImportSnapshot, mergePortfolioHoldingsSnapshots, reconcilePortfolioHoldings } = load('src/lib/portfolio/holdings.ts');
const { earningsExposure } = load('src/lib/portfolio/earnings-exposure.ts');
const { repeatedDirections } = load('src/lib/research/recorded-price-changes.ts');
const storage = load('src/lib/portfolio/holdings-client.ts');
const first = '2026-09-01T12:00:00.000Z';
const second = '2026-09-10T12:00:00.000Z';
const row = (symbol, quantity, accountLabel = 'Core', market = 'US', currency = 'USD') =>
    ({ accountLabel, market, currency, symbol, quantity, averageCost: 5 });
const snapshot = (holdings, balance, at) => createPortfolioImportSnapshot({
    holdings, cashBalances: [{ accountLabel: 'Core', currency: 'USD', balance }],
}, 'Fixture', at);
const before = snapshot([row('AAA', 2), row('BBB', 3), row('AAA', 9, 'Other'), row('AAA', 2, 'Core', 'MY', 'MYR')], 110, first);
const incoming = snapshot([row('AAA', 5, 'CORE'), row('CCC', 1), row('DDD', 1), row('EEE', 2), row('FFF', 1)], 210, second);
const after = mergePortfolioHoldingsSnapshots(before, incoming, 'replace-matching', true);
const quote = (price, observedAt, currency = 'USD') => ({ price, observedAt, currency });
const quotes = new Map([['US:AAA', quote(20, '2026-09-06')], ['MY:AAA', quote(3, second, 'MYR')],
    ['US:BBB', quote(4, '2026-09-05')], ['US:CCC', quote(1, null)], ['US:DDD', quote(1, '2026-09-11')],
    ['US:EEE', quote(10, second)], ['US:FFF', quote(9, second, 'MYR')]]);
const rows = reconcilePortfolioHoldings(after, after.holdings, quotes);
const flow = (type, amount, occurredOn = '2026-09-03', accountLabel = 'Core', currency = 'USD') =>
    ({ type, amount, occurredOn, accountLabel, currency });
const transactions = [flow('deposit', 20), flow('withdrawal', 3), flow('buy', 5), flow('dividend', 6),
    flow('deposit', 12, '2026-09-01'), flow('withdrawal', 12, '2026-09-10'), flow('deposit', 4, undefined, 'Other')];
const compare = prior => importHealth(after, prior, rows, transactions, Date.parse(second));
const accounts = compare(before);
assert.equal(accounts.length, 3);
const core = accounts.find(item => item.key === 'core:USD');
assert.deepEqual([core.covered, core.priorCovered, core.priorCount, core.total, core.priorTotal], [2, 1, 2, 12000, 4000]);
assert.deepEqual([core.cashChange, core.netRecorded, core.flows.length], [10000, 1700, 2]);
assert.deepEqual(core.positions.slice(0, 2).map(item => [item.holding.symbol, item.change]), [['AAA', 6000], ['EEE', 2000]]);
assert.deepEqual(core.positions.slice(2).map(item => item.gap), ['Stale quote', 'Observation date unknown or in the future',
    'Observation date unknown or in the future', 'Currency mismatch']);
assert.equal(core.positions.find(item => item.holding.symbol === 'BBB').retained, true);
assert.equal(accounts.find(item => item.key === 'other:USD').netRecorded, 400);
assert.equal(accounts.find(item => item.key === 'core:MYR').netRecorded, null);
assert.ok(compare(after).every(account => account.reason && account.netRecorded === null));
assert.ok(compare(undefined).every(account => account.reason && account.costChange === null));
assert.ok(compare(snapshot([row('AAA', 1, 'Core', 'US', 'MYR')], 0, first)).every(account => account.reason));
assert.ok(importHealth(after, before, reconcilePortfolioHoldings(after, [], new Map()), [], Date.parse(second))
    .every(account => account.covered === 0 && account.positions.every(item => item.change === null)));

// Day one is today. Duplicate dates, accounts and currencies must not inflate the listing counts.
const portfolio = snapshot([
    row('AAPL', 1), row('AAPL', 2, 'Other'), row('AAPL', 5, 'FX', 'US', 'MYR'),
    row('NVDA', 1), row('BANK', 1), row('NONE', 1), row('MYCO', 1, 'Core', 'MY', 'MYR'),
], 5000, first);
const saved = (symbol, market = 'US') => ({ symbol, market, monitoringRules: { earningsWithinDays: 7 } });
const records = [...['AAPL', 'NVDA', 'BANK', 'NONE', 'WATCH', 'WATCH', 'MYCO'].map(symbol => saved(symbol)), saved('MYCO', 'MY')];
const prices = new Map([
    ['US:AAPL', quote(100, first)], ['US:NVDA', quote(200, first)],
    ['US:BANK', { ...quote(100, first), classification: { instrumentType: 'EQUITY', sector: 'Financial Services' } }],
    ['MY:MYCO', quote(10, first, 'MYR')],
]);
const holdings = reconcilePortfolioHoldings(portfolio, records, prices);
const totals = buildPortfolioActualSummary(portfolio, holdings);
const estimate = (symbol, date) => ({ symbol, market: 'US', type: 'earnings', source: 'Fizland earnings calendar', sourceDate: date, displayDate: date });
const events = [
    estimate('AAPL', '2027-01-02'), estimate('AAPL', '2026-12-25'), estimate('AAPL', '2026-12-24'),
    estimate('NVDA', '2027-01-07'), estimate('BANK', '2027-01-23'), estimate('NONE', '2026-12-31'),
    estimate('WATCH', '2027-01-01'), estimate('WATCH', '2027-01-01'), estimate('MYCO', '2027-01-24'),
];
const exposure = (days, overrides = {}) => earningsExposure({ today: '2026-12-25', events, ...overrides }, days, records, holdings, totals, prices);
const week = exposure(7);
const [myr, usd] = week.currencies;
assert.equal(week.lastDay, '2026-12-31');
assert.deepEqual(week.watchlist, { reporting: 0, total: 2, gaps: 0 });
assert.deepEqual(usd.reporting.map(item => [item.event.symbol, item.value]), [['AAPL', 300], ['NONE', null]]);
assert.deepEqual([usd.reportingValue, usd.summary.knownMarketValue, usd.hasShare], [300, 600, true]);
assert.deepEqual([myr.reportingValue, myr.summary.knownMarketValue, myr.hasShare], [0, 10, false]);
assert.deepEqual(myr.gaps, ['MY:MYCO · market outside Calendar coverage']);
assert.equal(exposure(14).lastDay, '2027-01-07');
assert.deepEqual(exposure(14).currencies[1].sectors, [['Technology', 500]]);
assert.deepEqual(exposure(30).currencies[1].sectors, [['Technology', 500], ['Financials', 100]]);
assert.deepEqual(exposure(30).watchlist, { reporting: 1, total: 2, gaps: 0 });
const partial = exposure(7, { partial: new Set(['AAPL', 'NVDA', 'WATCH']), unavailable: new Set(['BANK']) });
assert.deepEqual(partial.currencies[1].gaps, ['US:NVDA · Calendar coverage incomplete', 'US:BANK · Calendar request failed']);
assert.equal(partial.currencies[1].reportingValue, 300);
assert.equal(partial.watchlist.gaps, 1);
const missing = exposure(30, { events: [{ ...events[1], displayDate: '2026-12-26' }, { ...events[3], source: 'Unknown' }] });
assert.equal(missing.currencies[1].hasShare, false);
assert.equal(missing.currencies[1].gaps.length, 4);
assert.equal(missing.watchlist.gaps, 2);

const values = new Map();
globalThis.window = { localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key) }, dispatchEvent() {} };
try {
    storage.savePortfolioHoldingsSnapshot(before);
    assert.equal(storage.loadPortfolioHoldingsSnapshot().previous, undefined);
    storage.savePortfolioHoldingsSnapshot(after, { ...before, previous: before });
    assert.deepEqual(storage.loadPortfolioHoldingsSnapshot().previous, before);
    assert.equal(values.size, 1);
    assert.equal(JSON.parse([...values.values()][0]).previous.previous, undefined);
    for (const previous of [{ invalid: true }, after, { ...after, updatedAt: '2026-09-12' }]) {
        values.set(storage.PORTFOLIO_HOLDINGS_STORAGE_KEY, JSON.stringify({ ...after, previous }));
        assert.deepEqual(storage.loadPortfolioHoldingsSnapshot(), { status: 'ready', snapshot: after, invalidPrevious: true });
    }
    window.localStorage.setItem = () => { throw new Error('quota'); };
    assert.throws(() => storage.savePortfolioHoldingsSnapshot(before), /not saved/);
    assert.deepEqual(storage.loadPortfolioHoldingsSnapshot().snapshot, after);
    storage.clearPortfolioHoldingsSnapshot();
    assert.equal(values.size, 0);
} finally { delete globalThis.window; }

const sample = [1, 2, 3, 4, 0].map((change, i) => ({ symbol: 'S' + i, decision: 'Watch', change }));
assert.deepEqual(repeatedDirections(sample.slice(1)), []);
assert.deepEqual(repeatedDirections(sample.map(item => ({ ...item, symbol: 'S' }))), []);
assert.deepEqual(repeatedDirections([...sample, { ...sample[0], change: -2 }]),
    [{ decision: 'Watch', count: 4, total: 5, direction: 'higher' }]);
assert.deepEqual(repeatedDirections([{ ...sample[0], change: -2 }, ...sample]), []);
assert.deepEqual(repeatedDirections(sample.map(item => ({ ...item, change: -item.change })))[0].direction, 'lower');
assert.deepEqual(repeatedDirections([{ ...sample[0], decision: 'Avoid' }, ...sample.slice(1)]), []);
console.log('V9.9 import comparisons, transaction boundaries, earnings exposure, local history and repeated directions passed.');
