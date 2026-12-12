import assert from 'node:assert/strict';
import { researchReadFixture } from './research-read-fixture.mjs';

const { load } = researchReadFixture();
const { reconcilePortfolioHoldings } = load('src/lib/portfolio/holdings.ts');
const { holdingContributors } = load('src/lib/portfolio/holding-contributors.ts');
const { savedDecisionTimelines } = load('src/lib/research/outcome-analytics.ts');
const { recordedPriceChanges, summarizeChanges } = load('src/lib/research/recorded-price-changes.ts');

const holding = (symbol, accountLabel, averageCost, market = 'US', currency = 'USD') =>
    ({ symbol, accountLabel, market, currency, averageCost, quantity: 1 });
const holdings = [
    holding('ABC', 'A', 1.01), holding('ABC', 'B', 2.02), holding('XYZ', 'A', 9.05),
    holding('ABC', 'C', 4, 'MY', 'MYR'), holding('ABC', 'D', 4, 'US', 'MYR'),
    holding('NONE', 'A', 10), holding('ZERO', 'A', 1), holding('FLAT', 'A', 1),
];
const quotes = new Map([['US:ABC', { price: 2.02, currency: 'USD' }], ['MY:ABC', { price: 0, currency: 'MYR' }],
    ['US:XYZ', { price: 3.96, currency: 'USD' }], ['US:ZERO', { price: 0, currency: 'USD' }],
    ['US:FLAT', { price: 1, currency: 'USD' }]]);
const rows = reconcilePortfolioHoldings({ holdings }, holdings.filter(row => row.symbol !== 'NONE'), quotes);
const copy = structuredClone(rows);
const usd = holdingContributors(rows, 'USD');
assert.deepEqual(usd.priced.map(item => [item.first.holding.symbol, item.value, item.gain]), [
    ['ABC', 404, 101], ['XYZ', 396, -509], ['FLAT', 100, 0], ['ZERO', 0, -100],
]);
assert.deepEqual(usd.priced[0].accounts.map(row => row.gain), [101, 0]);
assert.equal(usd.priced[0].share, 404 / 900);
assert.equal(usd.topThreeShare, 1);
assert.equal(holdingContributors(rows.slice(0, 3), 'USD').topThreeShare, 1);
assert.equal(holdingContributors(rows.filter(row => row.holding.symbol === 'ABC'), 'USD').topThreeShare, 1);
assert.equal(holdingContributors([...rows, { ...rows[2], holding: holding('FIFTH', 'A', 1), marketValue: 1 }], 'USD').topThreeShare, 0.9);
assert.equal(usd.biggestContributor.gain, -509);
assert.deepEqual(usd.gaps.map(row => row.unpricedReason), ['unmatched-listing']);
const myr = holdingContributors(rows, 'MYR');
assert.equal(myr.priced[0].share, null);
assert.equal(myr.topThreeShare, null);
assert.equal(myr.priced[0].gain, -400);
assert.deepEqual(myr.gaps.map(row => row.unpricedReason), ['currency-mismatch']);
assert.equal(holdingContributors(myr.gaps, 'MYR').biggestContributor, null);
assert.deepEqual(rows, copy);

const review = (id, days, observedPrice, priorReviewId = null, observedCurrency = 'USD', priorOutcome = 'correct') => ({
    id, reviewedAt: new Date(Date.UTC(2026, 0, 1 + days)).toISOString(),
    decisionJournal: { decision: priorReviewId ? 'Not recorded' : 'Watch', observedPrice, observedCurrency,
        priorReviewId, priorOutcome: priorReviewId ? priorOutcome : 'unresolved', outcomeNote: '', benchmarkReturnPercent: 999 },
});
const pair = (id, days, to, currency = 'USD') => [
    review(id, 0, 100, null, currency), review('end-' + id, days, to, id, currency),
];
const history = [
    ...pair('a', 30, 110), ...pair('b', 31, 100), ...pair('c', 90, 0), ...pair('d', 91, 95),
    ...pair('e', 20, 140), review('later', 21, 110, 'e'), review('tie', 21, 120, 'e'),
    review('ignored', 22, 190, 'e', 'USD', 'unresolved'),
    ...pair('f', 10, 90), ...pair('g', 9, 120), ...pair('h', 3, 130),
    ...pair('stale', 12, 120), review('latest', 95, null, 'stale'),
    ...pair('other', 15, 120, 'MYR'), review('missing', 10, 200, 'absent'),
    review('mismatch', 0, 1), review('end-mismatch', 30, 150, 'mismatch', 'MYR'),
    review('zero', 0, 0), review('end-zero', 15, 1, 'zero'), ...pair('legacy', 30, 1, null),
    review('unresolved', 0, 100), review('end-unresolved', 15, 1, 'unresolved', 'USD', 'unresolved'),
];
const us = { symbol: 'ABC', market: 'US', reviewHistory: history };
const timeline = savedDecisionTimelines([us, us, { symbol: 'ABC', market: 'MY', reviewHistory: pair('a', 5, 100) }]);
const [short, medium, long] = recordedPriceChanges(timeline);
assert.equal(short.excluded, 3);
assert.equal(long.excluded, 1, 'A later missing pair cannot fall back to an earlier assessment');
assert.deepEqual(medium.groups.get('US · USD').map(item => item.change), [-100, 0]);
assert.deepEqual(long.groups.get('US · USD').map(item => item.change), [-5]);
assert.equal(short.groups.get('US · MYR').length, 1);
assert.equal(short.groups.get('MY · USD').length, 1);
const sample = short.groups.get('US · USD');
assert.deepEqual(sample.map(item => item.change), [10, 20, -10, 20, 30]);
assert.deepEqual(summarizeChanges([...sample, { ...sample[0], decision: 'Avoid', change: -50 }]), [
    { label: 'All decisions', count: 6, median: 15 },
    { label: 'Avoid', count: 1, median: null },
    { label: 'Watch', count: 5, median: 20 },
]);
assert.equal(summarizeChanges(sample.slice(0, 4))[0].median, null);
assert.ok(recordedPriceChanges([]).every(item => !item.groups.size && !item.excluded));
console.log('V9.5 holding contributors and recorded price comparisons passed.');
