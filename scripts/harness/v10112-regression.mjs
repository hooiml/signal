import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { createResearchRecord } = load('src/lib/research/records.ts');
const { watchlistPlanDistances, planDistanceLabel } = load('src/lib/research/watchlist-plan-distances.ts');
const today = '2026-12-24';
const base = createResearchRecord({ symbol: '1155', market: 'MY', companyName: 'Maybank' });
const plan = { ...base.positionPlan, plannedEntryPrice: 10, invalidationPrice: 8, currency: 'MYR' };
const record = { ...base, positionPlan: plan, lastReviewedAt: '2026-11-23' };
const quote = { price: 10.12, currency: 'MYR', observedAt: '2026-12-23T07:00:00Z' };
const one = (saved = {}, observation = {}, changes = {}) => watchlistPlanDistances(
    [{ ...record, positionPlan: { ...plan, ...saved }, ...changes }],
    new Map([['MY:1155', { ...quote, ...observation }]]), today,
)[0];

const row = one();
assert.equal(planDistanceLabel(row.entryPercent), '+1.2%');
assert.equal(planDistanceLabel(row.invalidationPercent), '+26.5%');
assert.equal(row.quoteDate, '2026-12-23');
assert.equal(row.reviewed, '2026-11-23');
assert.equal(row.review.status, 'overdue');
assert.equal(row.review.kind, 'stale');
assert.equal(one({}, {}, { lastReviewedAt: '2026-11-24' }).review.status, 'unscheduled');
const bookmark = one({}, {}, { decisionJournal: { decision: 'Not recorded', nextReviewAt: today } });
assert.equal(bookmark.reviewed, null);
assert.equal(bookmark.review.status, 'today');
assert.equal(one({}, {}, { lastReviewedAt: '2026-12-25' }).reviewed, null);
assert.equal(one({}, { observedAt: '2026-12-24T01:00:00+08:00' }).quoteDate, '2026-12-23');
assert.equal(planDistanceLabel(one({}, { price: 7.92 }).invalidationPercent), '-1%');
assert.equal(planDistanceLabel(one({}, { price: 8 }).invalidationPercent), '0% · At level');
assert.equal(planDistanceLabel(-0.0002), '<0.01% below');
assert.equal(planDistanceLabel(0.0002), '<0.01% above');
for (const invalid of [null, undefined, NaN, 0, -1, Infinity]) {
    assert.equal(one({}, { price: invalid }).reason, 'Quote unavailable');
    const partial = one({ plannedEntryPrice: invalid });
    assert.equal(partial.entryPercent, null);
    assert.equal(partial.nearest, Math.abs(partial.invalidationPercent));
    assert.equal(one({ plannedEntryPrice: invalid, invalidationPrice: invalid, averageCost: 10.12 }).reason, 'No saved levels');
}
assert.equal(one({ plannedEntryPrice: Number.MIN_VALUE, invalidationPrice: null }).reason, 'Distance unavailable');
for (const currency of [null, undefined, '', 'MY', 'myr', 'USD']) {
    assert.equal(one({ currency }).reason, 'Currency missing or different');
    assert.equal(one({}, { currency }).reason, 'Currency missing or different');
}
assert.equal(one({ currency: 'GBP' }, { currency: 'GBp' }).entryPercent, null);
assert.equal(one({ currency: 'GBp' }, { currency: 'GBp' }).reason, null);
for (const observedAt of [null, undefined, 'invalid', '2026-02-30T00:00:00Z', '2026-12-25T00:00:00Z']) {
    assert.equal(one({}, { observedAt }).reason, 'Quote date unavailable');
}

const records = [record, { ...record, market: 'US' }, { ...record, symbol: '1155.KL' },
    { ...record, symbol: 'C' }, { ...record, symbol: 'B' }, { ...record, symbol: 'A' }];
const quotes = new Map([['MY:1155', quote], ['MY:C', { ...quote, price: 8.5 }],
    ['MY:B', { ...quote, price: 9.375 }], ['MY:A', { ...quote, price: 10 }]]);
const before = structuredClone({ records, quotes });
const ranked = watchlistPlanDistances(records, quotes, today);
assert.deepEqual(ranked.map(item => item.key), ['MY:A', 'MY:1155', 'MY:B', 'MY:C', 'US:1155', 'MY:1155.KL']);
assert.equal(ranked[2].nearest, ranked[3].nearest);
assert.equal(ranked[3].nearest, Math.abs(ranked[3].invalidationPercent));
assert.deepEqual(ranked.slice(-2).map(item => item.reason), ['Quote unavailable', 'Quote unavailable']);
assert.deepEqual({ records, quotes }, before);
console.log('V10.112 watchlist plan distances passed');
