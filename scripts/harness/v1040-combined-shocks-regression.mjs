import assert from 'node:assert/strict';
import { researchReadFixture } from './research-read-fixture.mjs';
import { shockFixture } from '../qa/v1040-fixture.mjs';

const { load } = researchReadFixture();
const { neutralShocks, previewShocks, shockPositions } = load('src/lib/portfolio/combined-shocks.ts');
const { createPortfolioImportSnapshot, reconcilePortfolioHoldings } = load('src/lib/portfolio/holdings.ts');
const { parseResearchQuoteBatchResponse } = load('src/lib/research/snapshot-input.ts');
const fixture = shockFixture(load);
const original = structuredClone(fixture);
const { now, snapshot, records, dividends, items } = fixture;
const today = now.slice(0, 10);
const parsed = parseResearchQuoteBatchResponse({ success: true, data: { fetchedAt: now, items } });
const quotes = new Map(parsed.map(({ data }) => [data.market + ':' + data.symbol, data.quote]));
const positions = (events = dividends.events, prices = quotes, book = snapshot) =>
    shockPositions(book, reconcilePortfolioHoldings(book, records, prices), prices, events, today);
const data = positions();
const usEvent = dividends.events.find(row => row.market === 'US');
const mixed = { ...usEvent, accountLabel: usEvent.accountLabel.toUpperCase() };
assert.equal(positions([mixed]).positions.find(row => row.income !== null).income, 400);
const conflict = positions([usEvent, { ...mixed, amountPerShare: 3 }]);
assert.ok(conflict.positions.every(row => row.income === null));
assert.equal(conflict.excluded.filter(row => row.includes('conflicting payment records')).length, 2);
assert.deepEqual(data.sectors, ['Technology']);
assert.match(data.excluded.join(), /possible duplicate/);
const custom = { us: '10', my: '20', sector: 'Technology', extra: '20', cut: '25', fx: '-10', rate: '4', date: today };
const preview = (changes = {}, base = data) => previewShocks(base, { ...custom, ...changes }, today);
const { groups: [usd, myr], combined } = preview();
assert.deepEqual(usd.value, { before: 10000, after: 7200 }); // 0.90 × 0.80, excluding cash
assert.deepEqual(usd.members[0].myrValue, { before: 40000, after: 25920 });
assert.equal(usd.members[1].value, null);
assert.deepEqual(myr.value, { before: 10000, after: 8000 });
assert.deepEqual(combined.value, { before: 50000, after: 33920 });
assert.deepEqual(usd.income, { before: 400, after: 300 });
assert.deepEqual(myr.income, { before: 1000, after: 750 });
assert.deepEqual(combined.income, { before: 2600, after: 1830 });
assert.equal(preview({ fx: '+10' }).combined.afterRate, 4.4);
assert.equal(preview({ fx: '-99.99', rate: '100' }).combined.afterRate, 0.01);
assert.equal(preview({ date: '2026-09-10' }).combined.stale, true);
assert.equal(preview({ date: '2026-09-11' }).combined.stale, false);
assert.equal(preview({ us: '100', cut: '100' }).groups[0].value.after, 0);
assert.equal(preview({ cut: '100' }).combined.income.after, 0);
assert.equal(preview({ us: '12.5', extra: '0' }).groups[0].value.after, 8750);
assert.deepEqual(preview({ ...neutralShocks }).groups[0].value, { before: 10000, after: 10000 });
assert.equal(preview({ ...neutralShocks }).combined, null);
for (const patch of [{ fx: '-100' }, { fx: '101' }, { us: ' ' }, { my: '-1' }, { us: 'NaN' }, { extra: '101' },
    { cut: '1e1' }, { cut: '0.001' }, { sector: 'Unknown' }, { sector: '' }, { sector: 'Energy' }]) {
    assert.ok(preview(patch).error, JSON.stringify(patch));
}
for (const patch of [{ rate: '' }, { rate: '0' }, { rate: 'Infinity' }, { rate: '4.0000001' }, { rate: '-1' },
    { date: '' }, { date: '2026-02-30' }, { date: '2026-09-15' }, { rate: '0.01' }, { rate: '100', fx: '1' }]) {
    const result = preview(patch);
    assert.ok(result.fxError, JSON.stringify(patch));
    assert.equal(result.combined, null);
    assert.deepEqual(result.groups[0].value, usd.value);
    assert.equal(result.groups[0].myrValue, null);
}
const event = dividends.events[0];
const gaps = positions([event, { ...event, id: 'missing', paymentDate: null }, { ...event, id: 'late', paymentDate: '2026-12-13' },
    { ...event, id: 'early', paymentDate: '2026-09-13' }, { ...event, id: 'unknown', amountPerShare: null },
    { ...event, id: 'wrong', currency: 'MYR' }], new Map([['US:AAPL', { price: 50, currency: 'MYR' }]]));
assert.equal(gaps.excluded.length, 3);
const unpriced = preview({ sector: '', extra: '0' }, gaps);
assert.equal(unpriced.combined.value, null);
assert.deepEqual(unpriced.groups[0].income, usd.income);
assert.equal(unpriced.groups[1].income, null);
assert.equal(preview({}, positions([])).combined.income, null);
const overflow = new Map(quotes);
overflow.set('US:AAPL', { price: 1e14, currency: 'USD' });
assert.match(preview({}, positions([], overflow)).error, /safe range/);
const other = createPortfolioImportSnapshot({ holdings: [...snapshot.holdings,
    { ...snapshot.holdings[0], accountLabel: 'Other', quantity: 1 }], cashBalances: [] }, 'Fixture', now);
const multiple = preview({}, positions([...dividends.events, { ...event, id: 'other', accountLabel: 'Other' }], quotes, other));
assert.deepEqual(multiple.groups[0].value, { before: 15000, after: 10800 });
assert.deepEqual(multiple.groups[0].income, { before: 600, after: 450 });
assert.deepEqual(fixture, original);
console.log('PASS V10.40 combined shocks, dated FX, coverage, accepted payments and isolation');
