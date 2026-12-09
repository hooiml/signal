import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { historicalValuationWindow } = isolatedSnapshot().load('src/lib/research/historical-valuation-window.ts');
const sample = (filedAt, earnings, yieldPercent, form = '10-K') => ({
    id: filedAt, filedAt, form,
    priceEarnings: { value: earnings }, freeCashFlowYield: { value: yieldPercent },
});
const observations = [
    sample('2021-02-27', 100, 10),
    sample('2021-02-28', 10, -2),
    sample('2021-03-09', 40, null, '10-K/A'),
    sample('2023-02-20', null, 0),
    sample('2018-02-20', 240, 30),
];
const report = { generatedAt: '2024-02-29T23:55:00Z', observations };
const evaluate = (years, key = 'priceEarnings') => historicalValuationWindow(report, key, years);
const three = evaluate(3);
assert.equal(three.start, '2021-02-28');
assert.equal(three.end, '2024-02-29');
assert.deepEqual(three.filings.map(row => row.filedAt), ['2023-02-20', '2021-03-09', '2021-02-28']);
assert.deepEqual(three.chronological.map(row => row.observation.form), ['10-K', '10-K/A']);
assert.deepEqual(three.stats, { low: 10, median: 25, high: 40, maxMag: 40 });
assert.deepEqual(evaluate(3, 'freeCashFlowYield').stats, { low: -2, median: -1, high: 0, maxMag: 2 });
assert.deepEqual(evaluate(5).stats, { low: 10, median: 40, high: 100, maxMag: 100 });
assert.equal(evaluate('all').stats.median, 70);
assert.equal(historicalValuationWindow({ ...report, observations: [] }, 'priceEarnings', 5).stats, null);
console.log('Historical valuation date-window fixtures passed.');
