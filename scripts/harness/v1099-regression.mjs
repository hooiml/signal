import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { bursaSearchFixture, customBursaFixture } from '../qa/v1081-fixture.mjs';

const { load } = isolatedSnapshot();
const { bursaSectors, compareBursa } = load('src/components/v9/bursa-sample.ts');
const { bursaChoices } = load('src/lib/research/v1081-bursa-pair.ts');
const modulePath = 'src/components/v9/v1099-bursa-return.ts';
const { rememberBursaPair, bursaVisit } = load(modulePath);
const examples = bursaSectors.flatMap(item => item.companies);
const { name: sector, companies } = bursaSectors.find(item => item.name === 'Utilities');
const replacement = query => bursaChoices(bursaSearchFixture(query).data, companies, examples)[0];
const north = replacement('North'), south = replacement('South');
const originalFetch = globalThis.fetch, originalNow = Date.now;
const now = Date.parse('2026-09-17T08:00:00Z');
const requests = [];
let stale = false;
try {
    Date.now = () => now;
    globalThis.fetch = async path => {
        const code = path.split('/').at(-1).split('?')[0];
        requests.push(code);
        const json = customBursaFixture(code, now);
        if (code === '9002') json.data.quote.observedAt = stale ? '2026-09-12T08:00:00Z' : '2026-09-17T07:55:12Z';
        return Response.json(json);
    };
    const visit = (id, params = {}) => new URLSearchParams({
        view: 'discover', market: 'MY', discover: 'malaysia', bursaPair: id, ...params,
    });
    const sample = rememberBursaPair(sector, companies, 1, false);
    assert.deepEqual(bursaVisit(visit(sample)).pair, companies);
    const mixed = rememberBursaPair(sector, [north, companies[1]], 1, true);
    assert.equal(bursaVisit(visit(mixed)).ticker, '6742');
    const id = rememberBursaPair(sector, [south, { ...north, price: 42, query: 'private', note: 'private' }], 1, true);
    const research = { view: 'research', ticker: '9001.KL', tab: 'financials' };
    const restored = bursaVisit(visit(id));
    assert.deepEqual(restored, { id, sector, pair: [south, north], ticker: '9001.KL', early: true });
    assert.deepEqual(bursaVisit(visit(id, research)), restored);
    assert.deepEqual(bursaVisit(visit(mixed)).pair, [north, companies[1]]);
    assert.equal(isolatedSnapshot().load(modulePath).bursaVisit(visit(id)), undefined, 'another tab has no selection');
    for (const change of [{ market: 'US' }, { ticker: '9001' }, { ticker: '9002.KL' }, { tab: 'watchlist' },
        { bursaPair: '' }, { bursaPair: sample }]) {
        assert.equal(bursaVisit(visit(id, { ...research, ...change })), undefined);
    }
    assert.equal(bursaVisit(visit(id, { discover: 'trending' })), undefined);
    const duplicate = visit(id);
    duplicate.append('bursaPair', mixed);
    assert.equal(bursaVisit(duplicate), undefined);
    assert.deepEqual(requests, [], 'no automatic price or search reads');

    const refresh = () => compareBursa(restored.sector, new AbortController().signal, restored.pair);
    const result = await refresh();
    assert.deepEqual(requests.splice(0), ['9002', '9001']);
    assert.deepEqual([...result.times], [['9002', '15:55:12'], ['9001', '15:59:00']]);
    assert.equal(result.expiresAt, Date.parse('2026-09-21T07:55:12Z'));
    assert.deepEqual([...result.prices.values()], [7.125, 11.25]);
    stale = true;
    const expired = await refresh();
    assert.equal(expired.stale, true);
    assert.match(expired.gap, /Refresh comparison/);
    assert.ok(!expired.prices && !expired.times && expired.financials);
    assert.deepEqual(requests, ['9002', '9001']);
    assert.deepEqual(bursaVisit(visit(id)), restored);
} finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
}
console.log('PASS V10.99 · same-tab Bursa pairs, exact Research keys, explicit reads and MYT observations');
