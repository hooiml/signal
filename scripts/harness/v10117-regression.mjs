import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { chartFixture } from './v1024-risk-fixture.mjs';
import { bursaFixture } from '../qa/v1056-fixture.mjs';

const { load } = isolatedSnapshot();
const { compareRinggit, minimumPairs } = load('src/lib/research/v10117-ringgit.ts');
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const now = Date.parse('2026-10-01T10:00:00Z');
const listing = bursaFixture('1155', now);
const points = chartFixture('1155', 30).data.chart.points;
listing.data.chart.points = points;
const snapshot = parseResearchSnapshotResponse(listing);
const rates = points.map(({ time, close }) => ({ date: time, values: [close / 25] }));
const payload = rows => ({ source: 'fx', rows });
const compare = (prices = points, rows = rates, session = null) => compareRinggit({
    ...snapshot, chart: { ...snapshot.chart, points: prices, provenance: { regularSession: session } },
}, payload(rows), now);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `${a} vs ${b}`);
const full = compareRinggit(snapshot, payload(rates), now);
assert.equal(full.pairs.length, 29);
assert.equal(full.skipped, 0);
assert.equal(full.first, '2026-08-03');
assert.equal(full.last, '2026-09-11');
near(full.correlation, 1);
near(full.pairs[0].stock, 2);
near(full.pairs[0].fx, 2);
near(full.pairs[1].stock, -2);
assert.deepEqual(compare([...points].reverse(), [...rates].reverse()), full);
near(compare(chartFixture('MSFT', 30).data.chart.points).correlation, -1);
assert.equal(minimumPairs, 20);
near(compare(points, rates.slice(0, 21)).correlation, 1);
assert.equal(compare(points, rates.slice(0, 20)).correlation, null);
assert.equal(compare(points.map(p => ({ ...p, close: 10 }))).correlation, null);
assert.equal(compare(points, rates.map(r => ({ ...r, values: [4] }))).correlation, null);
assert.equal(compare(points, rates.map((r, i) => ({ ...r, values: [4 * 1.01 ** i] }))).correlation, null);
assert.equal(compare(points.slice(0, 4), rates.slice(4)).pairs.length, 0);
assert.equal(compare(points.slice(0, 4)).latestStock, points[3].time);
assert.equal(compare(points, rates.slice(0, 4)).latestStock, points.at(-1).time);
assert.equal(compare(points, rates.slice(0, 1)).pairs.length, 0);

// A break on either side removes the two adjacent changes, including the one ending after the hole.
const prices = points.slice(0, 6), fx = rates.slice(0, 6);
const omit = (_, i) => i !== 2;
for (const broken of [
    compare(prices.filter(omit), fx), compare(prices, fx.filter(omit)),
    compare([...prices, prices[2]], fx), compare(prices, [...fx, { ...fx[2], values: [5] }]),
    ...[0, -1, Number.NaN].map(close => compare(prices.map((p, i) => i === 2 ? { ...p, close } : p), fx)),
    ...[0, null, -1, 101].map(value => compare(prices, fx.map((r, i) => i === 2 ? { ...r, values: [value] } : r))),
]) {
    assert.deepEqual(broken.pairs.map(row => row.end), ['2026-08-04', '2026-08-07', '2026-08-10']);
    assert.equal(broken.skipped, 2);
    assert.match(broken.gaps[0], /2026-08-05/);
}
assert.equal(compare([prices[0], prices[5]], [fx[0], fx[5]]).skipped, 1);
const date = prices.at(-1).time;
assert.equal(compare(prices, fx, { date, confirmedAt: null }).pairs.length, 4);
assert.equal(compare(prices, fx, { date, confirmedAt: date + 'T09:00:00Z' }).pairs.length, 5);
assert.equal(compareRinggit({ ...snapshot, fetchedAt: date + 'T03:00:00Z' }, payload(fx), now).pairs.length, 4);
const confirmed = { ...snapshot.chart, points: prices, provenance: { regularSession: { date, confirmedAt: date + 'T09:00:00Z' } } };
const atRetrieval = fetchedAt => compareRinggit({ chart: confirmed, fetchedAt }, payload(fx), now);
assert.equal(atRetrieval(date + 'T03:00:00Z').pairs.length, 4);
assert.equal(atRetrieval(date + 'T09:00:00Z').pairs.length, 5);
assert.equal(atRetrieval('2026-10-02T03:00:00Z'), null);
assert.equal(atRetrieval(date + 'Tinvalid'), null);
for (const invalid of [null, { source: 'mgs', rows: fx }, payload([]), payload([...rates, rates[0]]),
    payload([null]), payload([{ date, values: [1, 2] }]), payload([{ date, values: ['4'] }]),
    payload([{ date, values: [Infinity] }]), payload([{ date: '2026-09-31', values: [4] }]),
    payload([{ date: '2026-10-02', values: [4] }])]) {
    assert.equal(compareRinggit(snapshot, invalid, now), null);
}
console.log('PASS V10.117 · aligned Bursa and USD/MYR changes, gaps, timing and correlation limits');
