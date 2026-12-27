import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { bankSnapshot, deviceTime, serverTime } from '../qa/v10101-fixture.mjs';

const { compareBursa } = isolatedSnapshot().load('src/components/v9/bursa-sample.ts');
const originalFetch = globalThis.fetch, originalNow = Date.now;
const iso = time => new Date(time).toISOString();
const lifetime = 4 * 86_400_000;
const years = ['2025-12-31', '2024-12-31', '2023-12-31'];
const ends = result => result.financials.periods.map(period => period.end);

async function compare(edit = () => {}, device = deviceTime) {
    Date.now = () => device;
    const reads = [];
    globalThis.fetch = async url => {
        reads.push(url);
        const code = url.split('/').at(-1).split('?')[0];
        const json = bankSnapshot(code);
        edit(json.data);
        return Response.json(json);
    };
    const result = await compareBursa('Financial Services', new AbortController().signal);
    assert.deepEqual(reads, ['1155', '1295'].map(code => '/api/research/symbol/' + code + '?market=MY&benchmark=defer'));
    return result;
}

try {
    for (const device of [deviceTime, serverTime - 30_000, serverTime, serverTime + 30_000]) {
        const result = await compare(undefined, device);
        assert.deepEqual(ends(result), years);
        assert.deepEqual([...result.prices.values()], [10.1, 4.52]);
        assert.equal(result.date, '2026-12-24');
        assert.equal(result.serverLeadMs, Math.max(0, serverTime - device));
        assert.equal(result.expiresAt, Date.parse('2026-12-28T08:59:21Z'));
    }
    const second = edit => compare(s => { if (s.symbol === '1295') edit(s); });
    for (const fetched of [iso(deviceTime + 30_001), iso(deviceTime + 300_000), '2026-02-30T12:00:00Z', '2026-12-27']) {
        const result = await second(s => s.fetchedAt = fetched);
        assert.match(result.gap, /device clock/);
        assert.ok(!result.stale && !result.financials && !result.prices);
    }
    for (const edit of [
        s => s.symbol = '1155', s => s.market = 'US', s => s.quote.name = 'Other Bank',
        s => s.quote.instrumentType = 'ETF', s => s.quote.classification.instrumentType = 'ETF',
        s => s.quote.classification.retrievedAt = iso(serverTime + 1),
        s => s.quote.classification.retrievedAt = iso(serverTime - 2 * 86_400_000 - 1),
    ]) {
        const result = await second(edit);
        assert.match(result.gap, /identity/);
        assert.ok(!result.prices && !result.financials);
    }
    const age = (ms, device = deviceTime) => compare(s => {
        s.quote.observedAt = iso(serverTime - ms + (s.symbol === '1295' ? 10_000 : 0));
    }, device);
    assert.equal((await age(lifetime)).prices.size, 2);
    for (const result of [await age(lifetime + 1), await age(lifetime - 29_999, serverTime + 30_000)]) {
        assert.ok(result.stale && !result.prices && !result.times);
        assert.deepEqual(ends(result), years);
    }
    for (const [edit, reason] of [
        [s => s.quote.currency = 'USD', /MYR/],
        [s => s.quote.price = 0, /MYR/],
        [s => s.quote.observedAt = iso(deviceTime + 1), /device clock/],
        [s => s.quote.observedAt = iso(serverTime + 1), /invalid quote date/],
        [s => s.quote.observedAt = '2026-12-24T16:00:00Z', /dates differ/],
    ]) {
        const result = await second(edit);
        assert.match(result.gap, reason);
        assert.ok(!result.prices);
        assert.deepEqual(ends(result), years);
    }
    const rollover = await compare(s => s.quote.observedAt = '2026-12-24T16:00:00Z');
    assert.equal(rollover.date, '2026-12-25');
    assert.equal(rollover.times.get('1155'), '00:00:00');
    for (const [edit, reason] of [
        [s => s.quote.classification.industry = 'Banks - Diversified', /Industries differ/],
        [s => s.fundamentals.history[0].currency = 'USD', /MYR/],
        [s => {
            s.fundamentals.history.splice(1);
            s.fundamentals.reportingPeriod = s.fundamentals.history[0].reportingPeriod = '2025-06-30';
        }, /ends differ/],
    ]) {
        const result = await second(edit);
        assert.match(result.financials.issue, reason);
        assert.equal(result.prices.size, 2);
    }
} finally {
    Date.now = originalNow;
    globalThis.fetch = originalFetch;
}
console.log('PASS V10.101 · Bursa clock bounds, four-day expiry, MYT rollover, listing and annual safeguards');
