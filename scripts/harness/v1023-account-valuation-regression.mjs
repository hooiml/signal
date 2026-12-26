import assert from 'node:assert/strict';
import { researchReadFixture } from './research-read-fixture.mjs';

const { load } = researchReadFixture();
const { accountValuation, manualRate, positionAttribution, readRate, staleFx, malaysiaDay } = load('src/lib/portfolio/account-valuation.ts');
const { createPortfolioImportSnapshot, reconcilePortfolioHoldings, buildPortfolioActualSummary } = load('src/lib/portfolio/holdings.ts');
const today = '2026-09-14';
const observedAt = today + 'T14:00:00Z';
const realNow = Date.now;
let now = Date.parse(observedAt);
Date.now = () => now;
const rate = manualRate(today, '4', today);
const entry = manualRate('2026-01-02', '3.5', today);
assert.equal(malaysiaDay(Date.parse('2026-09-13T16:00:00Z')), today);
assert.equal(staleFx(rate, '2026-09-17'), false);
assert.equal(staleFx(rate, '2026-09-18'), true);
for (const bad of ['0', '-1', '1e1', '101', '4abc', '', '3.1234567']) assert.equal(manualRate(today, bad, today), null);
for (const bad of ['2026-02-29', '2026-09-15', '2026-9-01', null, '']) assert.equal(manualRate(bad, '4', today), null);
for (const bad of ['4', null, NaN, Infinity, -2]) assert.equal(readRate({ date: today, myrPerUsd: bad }, today), null);

const holdings = [
    { accountLabel: 'Core', symbol: 'AAPL', currency: 'USD', market: 'US', quantity: 2, averageCost: 40 },
    { accountLabel: 'CORE', symbol: '1155', currency: 'MYR', market: 'MY', quantity: 10, averageCost: 8 },
    { accountLabel: 'Gap', symbol: 'GAP', currency: 'USD', market: 'US', quantity: 1, averageCost: 100 },
];
const snapshot = createPortfolioImportSnapshot({ holdings, cashBalances: [
    { accountLabel: 'Core', currency: 'USD', balance: 25 },
    { accountLabel: 'Other', currency: 'MYR', balance: 100 },
] }, 'Fixture', observedAt);
const rows = reconcilePortfolioHoldings(snapshot, holdings, new Map([
    ['US:AAPL', { price: 50, currency: 'USD', observedAt }], ['MY:1155', { price: 10, currency: 'MYR', observedAt }],
    ['US:GAP', { price: 25, currency: 'MYR', observedAt }],
]));
const native = buildPortfolioActualSummary(snapshot, rows);
const before = structuredClone({ snapshot, rows });
const view = (account, base, fx = rate) => accountValuation(snapshot, rows, account, base, fx);
const myr = view('', 'MYR');
assert.deepEqual([myr.total, myr.securities, myr.cash, myr.priced, myr.unpriced], [700, 500, 200, 2, 1]);
assert.deepEqual(myr.exposure, [{ currency: 'MYR', native: 200, share: 2 / 7 }, { currency: 'USD', native: 125, share: 5 / 7 }]);
assert.equal(view('core', 'MYR').total, 600);
assert.equal(view('', 'USD').total, 175);
assert.equal(view('other', 'MYR', null).total, 100);
assert.equal(view('other', 'USD').securities, null);
assert.equal(view('gap', 'USD', null).total, null);
assert.equal(view('', 'MYR', null).total, null);
const partial = accountValuation({ ...snapshot, cashBalances: [] }, rows.slice(1), '', 'MYR', null);
assert.deepEqual([partial.total, partial.unpriced, partial.needsFx], [100, 1, false]);
assert.deepEqual(partial.exposure.find(book => book.currency === 'USD'), { currency: 'USD', native: null, share: null });
const zero = accountValuation({ ...snapshot, cashBalances: [] }, [{ ...rows[0], marketValue: 0 }], '', 'USD', null);
assert.deepEqual([zero.total, zero.cash, zero.exposure[0].share], [0, null, null]);
const loss = accountValuation({ ...snapshot, cashBalances: [] }, [{ ...rows[0], marketValue: 0 }], '', 'MYR', null);
assert.deepEqual([loss.total, loss.needsFx, loss.showFx, partial.showFx], [0, false, true, false]);
assert.deepEqual(positionAttribution(loss.positions[0], 'MYR', entry, rate, today), { price: -320, fx: 40, change: -280 });
assert.deepEqual(positionAttribution(rows[0], 'MYR', entry, rate, today), { price: 80, fx: 40, change: 120 });
assert.deepEqual(positionAttribution(rows[1], 'USD', { ...entry, myrPerUsd: 5 }, rate, today),
    { price: 5, fx: 80 * (0.25 - 0.2), change: 9 });
for (const row of [rows[1], rows[2], { ...rows[0], quoteObservedAt: null }, { ...rows[0], costBasis: 0 },
    { ...rows[0], quoteObservedAt: today + 'T14:01:00Z' }, { ...rows[0], quoteObservedAt: today + 'T13:00:00' },
    { ...rows[0], quoteObservedAt: today + 'T01:00:00Z' }]) {
    assert.equal(positionAttribution(row, 'MYR', entry, rate, today), null);
}
assert.equal(positionAttribution(rows[0], 'MYR', { ...entry, date: '2026-09-15' }, rate, '2026-09-15'), null);
assert.equal(positionAttribution(rows[0], 'MYR', entry, rate, '2026-09-18'), null);
assert.deepEqual({ snapshot, rows }, before);
assert.deepEqual(buildPortfolioActualSummary(snapshot, rows), native);

const realFetch = globalThis.fetch;
const request = (suffix = '') => new Request('http://localhost/api/portfolio/fx' + suffix);
const sample = { date: today, rate_type: 'middle', usd: 4 };
const calls = [];
let reply = () => Response.json([sample]);
try {
    const { GET } = load('src/app/api/portfolio/fx/route.ts');
    globalThis.fetch = async (url, options) => { calls.push([url, options]); return reply(); };
    assert.equal((await GET(request('?account=Core'))).status, 400);
    assert.equal(calls.length, 0);
    const responses = await Promise.all([GET(request()), GET(request())]);
    for (const response of responses) assert.deepEqual(await response.json(), { success: true, data: rate });
    await GET(request());
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 'https://api.data.gov.my/data-catalogue/?id=exchangerates_daily_1700&filter=middle@rate_type&sort=-date&include=date,rate_type,usd&limit=1');
    assert.equal(calls[0][1].redirect, 'error');
    assert.deepEqual(calls[0][1].headers, { Accept: 'application/json' });
    now += 30 * 60_000;
    for (const failure of [
        () => Response.json([{ ...sample, rate_type: 'buying' }]), () => Response.json([{ ...sample, usd: '4' }]),
        () => Response.json([{ ...sample, date: '2026-09-15' }]), () => Response.json([sample, sample]),
        () => new Response(' '.repeat(4096) + JSON.stringify([sample])), () => new Response('bad'),
        () => new Response(null, { status: 429 }), () => { throw new Error('private upstream error'); },
    ]) {
        reply = failure;
        const count = calls.length;
        const response = await GET(request());
        assert.equal(response.status, 503);
        assert.equal(response.headers.get('retry-after'), '300');
        assert.doesNotMatch(await response.text(), /private/);
        await GET(request());
        assert.equal(calls.length, count + 1);
        now += 5 * 60_000;
    }
    reply = () => Response.json([sample]);
    assert.equal((await GET(request())).status, 200);
} finally {
    globalThis.fetch = realFetch;
    Date.now = realNow;
}
console.log('PASS V10.23 account valuation, comparable FX, native totals and bounded BNM route');
