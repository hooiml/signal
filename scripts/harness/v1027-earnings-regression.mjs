import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { importEarnings, earningsImportLimit } = load('src/lib/research/earnings-import.ts');
const { earningsExample } = load('src/lib/research/earnings-example.ts');
const now = Date.parse('2026-03-11T00:00:00Z');
const review = (change = () => {}) => {
    const data = JSON.parse(earningsExample);
    change(data);
    return importEarnings(JSON.stringify(data), 'EXAMPLE', now);
};
const latest = change => review(change).rows[0];
const history = review();
assert.deepEqual([history.comparable, history.beats, history.reactions], [1, 1, 1]);
const [first, gap] = history.rows;
assert.deepEqual([first.report.eps, first.estimate.eps, first.previous.eps], [1.5, 1.2, 1.1]);
assert.equal(first.surprisePct.toFixed(2), '25.00');
assert.equal(first.reaction.returnPct.toFixed(2), '-3.00');
assert.equal(gap.report.eps, 1);
assert.equal(gap.reason, 'no comparable pre-release estimate');
assert.deepEqual(latest(data => data.receipts.reverse()), first);
assert.equal(review(data => { data.asOf = data.receipts[2].publishedAt; }).rows.length, 1);
assert.equal(review(data => { data.receipts.length = 2; }).rows.length, 0);

for (const change of [
    { receivedAt: '2026-03-06T16:30:00-05:00' }, { receivedAt: '2026-03-10T17:00:00Z' },
    { shareBasis: 'restated' }, { start: '2025-10-02' }, { end: '2025-12-30' },
]) {
    const result = latest(data => Object.assign(data.receipts[1], change));
    assert.equal(result.estimate.eps, 1.1);
    assert.equal(result.previous, null);
}
assert.equal(latest(data => { data.receipts[0].source = 'Other survey'; }).previous, null);
assert.equal(latest(data => data.receipts.push({ ...data.receipts[0], eps: 3 })).previous, null);
assert.equal(latest(data => data.receipts.push({ ...data.receipts[1], eps: 3 })).reason, 'ambiguous estimate');
assert.equal(latest(data => data.receipts.push({ ...data.receipts[2], eps: 3 })).reason, 'ambiguous report');
assert.equal(latest(data => { data.receipts[2].publishedAt = '2025-12-31T21:00:00Z'; }).reason, 'invalid report');

for (const change of [
    data => { delete data.calendar; },
    data => { data.calendar.sessions.splice(1, 1); },
    data => { data.calendar.sessions[3].openAt = '2026-03-10T13:30:00Z'; },
    data => { data.calendar.receivedAt = '2026-03-10T17:00:00Z'; },
    data => { data.receipts[2].publishedAt = '2026-03-06T19:00:00Z'; },
    data => { data.asOf = '2026-03-09T19:00:00Z'; },
    data => { data.bars[1].receivedAt = '2026-03-09T19:59:00Z'; },
    data => { data.bars[0].vintage = 'another split vintage'; },
    data => { data.bars[1].comparable = false; },
    data => data.bars.push(data.bars[0]),
]) {
    const result = latest(change);
    assert.equal(result.outcome, 'beat');
    assert.equal(result.reaction.returnPct, null);
    assert.ok(result.reaction.reason);
}

assert.throws(() => importEarnings(earningsExample, 'OTHER', now), /US:OTHER/);
assert.throws(() => importEarnings('bad JSON', 'EXAMPLE', now), /Invalid JSON/);
assert.throws(() => importEarnings('é'.repeat(earningsImportLimit), 'EXAMPLE', now), /128 KiB/);
for (const change of [
    { listingId: 'MY:EXAMPLE' }, { kind: 'scheduled' }, { eps: null }, { eps: '1' }, { period: 'annual' },
    { start: '2025-01-01' }, { end: '2025-11-31' }, { currency: 'MYR' }, { basis: 'adjusted' },
    { source: '' }, { shareBasis: ' ' }, { receivedAt: '2026-01-01T00:00:00Z' },
    { publishedAt: '2026-02-01' }, { receivedAt: '2026-02-30T18:00:00Z' }, { symbol: 'OTHER' },
]) assert.throws(() => review(data => Object.assign(data.receipts[0], change)), /Receipt 1/);
for (const change of [
    data => { data.asOf = '2026-03-12T00:00:00Z'; },
    data => { data.receipts = Array(201).fill(data.receipts[0]); },
    data => { data.bars[0].listingId = 'US:OTHER'; },
    data => { data.bars[0].currency = 'CAD'; },
    data => { data.bars[1].basis = 'adjusted'; },
    data => { data.bars[1].close = 0; },
    data => { data.calendar.listingId = 'US:OTHER'; },
    data => data.calendar.sessions.push(data.calendar.sessions[0]),
    data => { data.calendar.sessions[0].openAt = '2026-03-06T13:30:00Z'; },
]) assert.throws(() => review(change), /asOf|receipts|Close|Calendar|session|hours/);
console.log('V10.27 earnings import passed · example, revisions, cutoff, identities, sessions, closes and validation.');
