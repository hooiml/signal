import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { healthFixture } from '../qa/v1026-fixture.mjs';
import { tradeOffFixture } from '../qa/v1060-fixture.mjs';

const { load } = isolatedSnapshot();
const { compareTradeOffs, tradeOffMetrics } = load('src/lib/research/v1060-trade-offs.ts');
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const fetched = '2026-02-09T08:00:00.000Z';
const now = Date.parse(fetched);
const read = symbol => parseResearchSnapshotResponse(tradeOffFixture(symbol, fetched));
const [a, b, c] = ['1111', '2222', '4444'].map(read);
const compare = (...stocks) => compareTradeOffs(stocks, now);
const gaps = report => report.rows.map(row => [row.label, row.gap]);
const pair = compare(a, b);
assert.deepEqual(gaps(pair), [['Cash conversion', 25], ['Operating margin', 5]]);
assert.equal(pair.headline, '2222 has higher cash conversion but lower operating margin than 1111.');
assert.match(pair.basis, /Software · Year ended 2025-06-30 · Yahoo Finance/);
assert.equal(compare(b, a).headline, pair.headline);
const trio = compare(a, b, c);
assert.deepEqual(gaps(trio), [['Cash conversion', 50], ['Operating margin', 10]]);
assert.deepEqual(trio.rows[0].values.map(item => item.value), [50, 75, 25]);
assert.match(trio.headline, /2222 .* than 4444/);
assert.ok(tradeOffMetrics.every(([, definition]) => definition.includes('divided by')));

function edited(fields) {
    const s = read('6666');
    Object.assign(s.fundamentals, fields);
    Object.assign(s.fundamentals.history[0], fields);
    return s;
}
assert.match(compare(a, edited({ operatingMarginPercent: 10.004 })).headline, /equal/);
assert.match(compare(a, edited({ operatingMarginPercent: 0 })).headline, /higher for 1111/);
assert.deepEqual(gaps(compare(a, edited({ grossMarginPercent: -25, freeCashFlow: 0 }))),
    [['Gross margin', 60], ['Cash conversion', 50]]);
assert.equal(compare(a, edited({ freeCashFlow: -40 })).rows[0].gap, 100);
assert.deepEqual(compare(a, b, edited({ annualNetIncome: -3 })).missing, ['Cash conversion']);
assert.deepEqual(compare(a, edited({ annualRevenue: 0 })).missing, ['Operating margin', 'Gross margin']);
assert.match(compare(a, edited({ annualRevenue: null, freeCashFlow: null })).headline, /No metric/);
assert.match(compare(a).issue, /two or three/);
assert.match(compare(a, b, c, a).issue, /two or three/);
assert.match(compare(a, read('1111.KL')).issue, /duplicate listing/);
assert.match(compare(a, b, read('3333')).issue, /Industries differ/);
assert.match(compare(a, read('5555')).issue, /year ends differ/);
assert.match(compareTradeOffs([a, b], now + 3 * 86400000).issue, /classification/);
for (const [edit, reason] of [
    [s => { s.quote.classification.industry = 'Hardware'; }, /Industries differ/],
    [s => { s.quote.classification.industry = null; }, /Industry data/],
    [s => { s.quote.classification.sector = 'Financial Services'; }, /industry-specific/],
    [s => { s.quote.instrumentType = s.quote.classification.instrumentType = 'ETF'; }, /equity classification/],
    [s => { s.market = 'US'; }, /different market/],
    [s => { s.fundamentals.history[0].currency = 'USD'; }, /currency unverified/],
    [s => { s.fundamentals.history = []; }, /date is missing/],
    [s => { s.fundamentals.history.push(s.fundamentals.history[0]); }, /unverified/],
]) {
    const invalid = read('4444');
    edit(invalid);
    const report = compare(a, b, invalid);
    assert.match(report.issue, reason);
    assert.equal(report.headline, undefined);
}

const us = parseResearchSnapshotResponse(healthFixture(fetched, 'US'));
Object.assign(us.quote.classification, { sector: 'Technology', industry: 'Hardware' });
const other = structuredClone(us);
other.symbol = 'XYZ';
assert.match(compare(us, other).basis, /2024-07-01 to 2025-06-30 · SEC EDGAR/);
other.fundamentals.history[0].cashFlowInputs.capitalStart = '2024-07-02';
assert.deepEqual(compare(us, other).missing, ['Cash conversion']);
other.fundamentals.history[0].netIncomePeriodStart = '2024-07-02';
assert.match(compare(us, other).issue, /year starts differ/);
console.log('V10.60 annual trade-offs, two and three selections, dates, industries and data gaps passed.');
