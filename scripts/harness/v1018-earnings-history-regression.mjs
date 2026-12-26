import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { earningsHistory } = load('src/lib/research/earnings-history.ts');
const listing = { market: 'US', symbol: 'FIX', listingId: 'fixture-common' };
const period = { ...listing, period: 'quarter', start: '2025-10-01', end: '2025-12-31',
    currency: 'USD', basis: 'GAAP diluted', shareBasis: 'original-1' };
const estimate = { ...period, kind: 'consensus', source: 'fixture survey', eps: -0.5,
    publishedAt: '2026-03-06T16:00:00Z', receivedAt: '2026-03-06T16:05:00Z' };
// Friday evening in New York, already Saturday UTC. The following Monday uses daylight time.
const report = { ...period, kind: 'issuer-release', source: 'fixture issuer', eps: -0.25,
    publishedAt: '2026-03-07T00:30:00Z', receivedAt: '2026-03-07T00:31:00Z' };
const friday = '2026-03-06';
const monday = '2026-03-09';
const calendar = { listingId: listing.listingId, version: 'fixture-1', receivedAt: '2026-03-01T00:00:00Z', sessions: new Map([
    [friday, { openAt: friday + 'T14:30:00Z', closeAt: friday + 'T21:00:00Z' }],
    ['2026-03-07', null], ['2026-03-08', null],
    [monday, { openAt: monday + 'T13:30:00Z', closeAt: monday + 'T20:00:00Z' }],
]) };
const before = { ...listing, date: friday, close: 100, currency: 'USD', basis: 'regular-split-only',
    comparable: true, vintage: 'fixture-1', receivedAt: friday + 'T21:01:00Z' };
const after = { ...before, date: monday, close: 75, receivedAt: monday + 'T20:01:00Z' };
const fixture = { listing, asOf: monday + 'T20:02:00Z', receipts: [estimate, report], calendar, bars: [before, after] };
const review = (overrides = {}) => earningsHistory({ ...fixture, ...overrides });
const row = overrides => review(overrides).rows[0];
const result = row();
assert.equal(result.outcome, 'beat');
assert.equal(result.difference, 0.25);
assert.equal(result.surprisePct, 50);
assert.equal(result.reaction.returnPct, -25, 'Price direction is independent of the earnings surprise.');
assert.equal(result.reaction.beforeCloseAt, friday + 'T21:00:00Z');
assert.equal(result.reaction.afterCloseAt, monday + 'T20:00:00Z');
assert.equal(review().reactions, 1);
assert.equal(row({ receipts: [estimate, { ...report, publishedAt: monday + 'T13:00:00Z',
    receivedAt: monday + 'T13:01:00Z' }] }).reaction.returnPct, -25, 'Before open uses the last completed session.');
assert.equal(row({ bars: [before, { ...after, close: 100 }] }).reaction.returnPct, 0);

function quarter(start, end, release, expected, actual) {
    return [{ ...estimate, start, end, eps: expected, publishedAt: end + 'T17:00:00Z', receivedAt: end + 'T17:01:00Z' },
        { ...report, start, end, eps: actual, publishedAt: release + 'T22:00:00Z', receivedAt: release + 'T22:01:00Z' }];
}
const history = review({ receipts: [...quarter('2025-04-01', '2025-06-30', '2025-07-25', 1, 1), report,
    ...quarter('2025-07-01', '2025-09-30', '2025-10-27', 0, -1), estimate,
    quarter('2025-01-01', '2025-03-31', '2025-04-23', 2, 3)[1]] });
assert.deepEqual(history.rows.map(item => item.outcome), ['beat', 'miss', 'in line', null]);
assert.deepEqual([history.comparable, history.beats, history.misses, history.inLine, history.reactions], [3, 1, 1, 1, 1]);
assert.equal(history.rows[1].difference, -1);
assert.equal(history.rows[1].surprisePct, null, 'Zero estimates support a difference only.');
assert.equal(history.rows[3].reaction, null);
assert.equal(review({ receipts: [] }).comparable, 0, 'Prices alone produce no events.');
assert.equal(review({ asOf: report.publishedAt }).rows.length, 0, 'The issuer receipt had not arrived.');
assert.equal(review({ receipts: [estimate, { ...report, kind: 'scheduled' }] }).rows.length, 0);
assert.throws(() => review({ asOf: '2026-02-30T00:00:00Z' }));
assert.throws(() => review({ listing: { ...listing, market: 'MY' } }));

for (const change of [{ symbol: 'OTHER' }, { listingId: 'other-class' }, { market: 'MY' }, { currency: 'MYR' },
    { period: 'annual' }, { end: '2025-12-30' }, { start: '2025-10-02' }, { basis: 'adjusted' },
    { shareBasis: 'after split' }, { source: '' }, { eps: null }, { eps: Infinity }, { publishedAt: '2026-03-06' },
    { receivedAt: '2026-03-06T15:00:00Z' }, { receivedAt: report.publishedAt },
    { receivedAt: '2026-03-06T19:30:00-05:00' }, { receivedAt: report.receivedAt }]) {
    assert.equal(row({ receipts: [report, { ...estimate, ...change }] }).outcome, null, JSON.stringify(change));
}
const old = { ...estimate, eps: -0.1, publishedAt: '2026-03-05T15:00:00Z' };
const late = { ...estimate, eps: 2, publishedAt: '2026-03-06T18:00:00Z', receivedAt: report.receivedAt };
assert.deepEqual(row({ receipts: [late, old, report, estimate] }), { ...result, previous: old },
    'Use the latest two eligible estimates by publication time.');
assert.equal(row({ receipts: [estimate, report, { ...estimate, eps: 1 }] }).reason, 'ambiguous estimate');
assert.equal(row({ receipts: [estimate, report, { ...report, eps: 1 }] }).reason, 'ambiguous report');
assert.equal(row({ receipts: [estimate, report, { ...estimate, receivedAt: 'unknown' }] }).outcome, null);
assert.equal(row({ receipts: [estimate, { ...report, publishedAt: '2026-03-07' }] }).reason, 'invalid report');
assert.equal(row({ receipts: [estimate, { ...report, eps: null }] }).reason, 'invalid report');
assert.equal(row({ receipts: [estimate, { ...report, end: '2026-03-07' }] }).reason, 'invalid report');
const future = '2026-03-10T12:00:00Z';
assert.deepEqual(row({ receipts: [estimate, report, { ...report, receivedAt: future, eps: 1 }],
    bars: [before, after, { ...after, receivedAt: future, close: 500 }] }), result);
assert.equal(row({ receipts: [estimate, { ...report, receivedAt: estimate.receivedAt }] }).reason, 'invalid report');

const unknown = new Map(calendar.sessions);
unknown.delete('2026-03-08');
for (const overrides of [{ calendar: undefined }, { calendar: { ...calendar, sessions: unknown } },
    { calendar: { ...calendar, listingId: 'other-class' } },
    { calendar: { ...calendar, receivedAt: future } }, { asOf: monday + 'T19:59:00Z' },
    { asOf: monday + 'T20:00:30Z' }, { bars: [before, after, { ...after, close: 90 }] },
    { bars: [before, { ...after, date: '2026-03-10' }] }, { bars: [after] },
    { bars: [before, after, { ...after, receivedAt: 'invalid' }] },
    ...['T19:00:00Z', 'T21:00:00Z'].map(time => ({ receipts: [estimate, { ...report, publishedAt: friday + time }] })),
    ...[{ currency: 'MYR' }, { vintage: 'restated' }, { basis: 'adjusted' }, { comparable: false },
        { listingId: 'other-class' }, { close: 0 }, { close: NaN }, { receivedAt: 'invalid' },
        { receivedAt: monday + 'T19:59:59Z' }].map(change => ({ bars: [before, { ...after, ...change }] }))]) {
    const item = row(overrides);
    assert.equal(item.outcome, 'beat', 'Unusable price evidence cannot change the EPS comparison.');
    assert.equal(item.reaction.returnPct, null, JSON.stringify(overrides));
    assert.ok(item.reaction.reason);
}
console.log('V10.18 offline earnings passed: 4 periods, 3 comparable, 1 beat, 1 miss, 1 in line, 1 measured reaction.');
