import assert from 'node:assert/strict';
import { researchReadFixture } from './research-read-fixture.mjs';
import { chartFixture, today } from './v1024-risk-fixture.mjs';

const { load } = researchReadFixture();
const { replayAccounts, loadReplayPeriods, replayMarketPeriod } = load('src/lib/portfolio/market-period-replay.ts');
const { riskBasket } = load('src/lib/portfolio/portfolio-risk.ts');
const us = { market: 'US', mode: 'standard', enableSocial: true };
const my = { ...us, market: 'MY' };
const row = (symbol, marketValue, date = today) => ({
    holding: { symbol, market: 'US', currency: 'USD', accountLabel: 'Private account' },
    marketValue, quoteObservedAt: date + 'T12:00:00Z',
});
const now = Date.parse(today + 'T13:00:00Z');
const [account] = replayAccounts([row('AAPL', 300), row('MSFT', 100, '2026-09-10'),
    row('OLD', 500, '2026-09-09'), row('FUTURE', 1000, '2026-09-15'), row('BAD', 400, 'invalid')], today, now);
assert.deepEqual(account.missing, ['US:OLD', 'US:FUTURE', 'US:BAD']);
const basket = riskBasket(account);
assert.deepEqual(basket.members.map(item => item.weight), [0.75, 0.25]);
const signal = new AbortController().signal;
const summary = (date, overrides = {}) => ({
    date, score: 52, tier: 'neutral', origin: 'observed', hasFullEvidence: true, coverageNote: null,
    updatedAt: date + 'T18:00:00Z', ...overrides,
});
const rows = [
    summary('2026-08-03'), summary('2026-08-04'), summary('2026-08-05', { origin: 'reconstructed' }),
    summary('2026-08-06'), summary('2026-08-07'), summary('2026-08-08', { hasFullEvidence: false }),
    summary('2026-08-09'), summary('2026-08-10', { score: 73, tier: 'buy' }),
    summary('2026-09-12'), summary('2026-09-13'), summary(today), summary('2026-09-15'),
].reverse();
const period = Array.from({ length: 5 }, (_, i) => summary('2026-08-0' + (i + 3)));
const calls = [];
const original = globalThis.fetch;
let index = { ...us, summaries: rows };
let model = '2.2.0', news = 1;
let adjust = () => {};
const run = (dates = period, members = basket, config = us) => replayMarketPeriod(members, config, dates, today, signal);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, actual + ' != ' + expected);
try {
    globalThis.fetch = async (url, options) => {
        assert.deepEqual(options, { signal });
        calls.push(url);
        const { pathname, searchParams } = new URL(url, 'http://localhost');
        const market = searchParams.get('market');
        const date = searchParams.get('date');
        if (pathname === '/api/signals/replay') {
            const data = date ? {
                summary: summary(date), metadata: { scoring_model_version: date.endsWith('04') ? model : '2.2.0', my_news_eligibility_version: news },
                components: [], scoreDrivers: [], indexTrend: [], signalQuality: {}, interpretationContext: {},
                confidenceLevel: 'low', agreementPercent: 30, majoritySignal: 'neutral',
            } : index;
            return { ok: true, json: async () => ({ success: true, data }) };
        }
        const symbol = pathname.split('/').at(-1);
        const payload = chartFixture(symbol, 5);
        payload.data.market = market;
        const chart = payload.data.chart;
        chart.provenance.currency = market === 'MY' ? 'MYR' : 'USD';
        chart.provenance.exchangeTimezone = market === 'MY' ? 'Asia/Kuala_Lumpur' : 'America/New_York';
        chart.points.forEach((point, i) => { point.close = 100 + i * (symbol === 'AAPL' ? 5 : symbol === 'MSFT' ? -10 : 0); });
        adjust(symbol, chart, payload.data);
        return { ok: true, json: async () => payload };
    };
    const periods = await loadReplayPeriods(us, today, signal);
    assert.deepEqual(periods.map(run => run.map(item => item.date)), [
        ['2026-09-12', '2026-09-13'], ['2026-08-06', '2026-08-07'], ['2026-08-03', '2026-08-04'],
    ]);
    assert.deepEqual(calls, ['/api/signals/replay?market=US&mode=standard&enableSocial=true']);
    await assert.rejects(loadReplayPeriods(my, today, signal), /settings/);
    index = { ...us, summaries: [rows[0], rows[0]] };
    await assert.rejects(loadReplayPeriods(us, today, signal), /dates/);
    model = '2.1.0';
    await assert.rejects(run(), /model/);
    assert.ok(calls.every(url => !url.includes('chart')));
    model = '2.2.0';
    calls.length = 0;
    const result = await run();
    assert.deepEqual([result.start, result.end, result.count, result.benchmark, result.comparison],
        ['2026-08-03', '2026-08-07', 5, 'VOO', 0]);
    near(result.holdings[0].contribution, 15);
    near(result.holdings[1].contribution, -10);
    near(result.total, 5);
    assert.deepEqual(calls, [...period.map(item => '/api/signals/replay?market=US&mode=standard&enableSocial=true&date=' + item.date),
        ...['AAPL', 'MSFT', 'VOO'].map(symbol => '/api/research/chart/' + symbol + '?market=US')]);

    adjust = (symbol, chart) => {
        if (symbol === 'MSFT') chart.points.shift();
        if (symbol === 'VOO') chart.points.splice(1, 1);
    };
    const partial = await run();
    assert.deepEqual([partial.start, partial.count, partial.comparison], ['2026-08-04', 4, null]);
    near(partial.total, 75 * (120 / 105 - 1) + 25 * (60 / 90 - 1));
    for (const invalidate of [
        chart => { chart.dailyHistoryMetadataVerified = false; },
        chart => { chart.provenance.currency = 'MYR'; },
        chart => { chart.provenance.exchangeTimezone = 'Europe/London'; },
        chart => { delete chart.provenance.exchangeTimezone; },
        chart => { chart.points[0].close = 0; },
        chart => { chart.points[1].time = chart.points[0].time; },
        chart => { chart.points.at(-1).time = '2026-09-15'; },
        (chart, data) => { data.symbol = 'WRONG'; },
        (chart, data) => { data.market = 'MY'; },
    ]) {
        adjust = (symbol, chart, data) => { if (symbol === 'AAPL') invalidate(chart, data); };
        await assert.rejects(run(), /AAPL/);
    }
    adjust = (symbol, chart) => { if (symbol === 'VOO') chart.provenance.exchangeTimezone = 'Europe/London'; };
    assert.equal((await run()).comparison, null);
    adjust = (symbol, chart) => { if (symbol === 'MSFT') chart.points.splice(1); };
    await assert.rejects(run(), /At least two/);
    adjust = (symbol, chart) => { if (symbol === 'MSFT') chart.points.splice(2); };
    await assert.rejects(run(Array.from({ length: 8 }, (_, i) => summary('2026-08-' + String(i + 3).padStart(2, '0')))), /stale history/);
    adjust = () => {};
    const bursa = riskBasket({ currency: 'MYR', cents: 2, priced: [
        { listing: 'MY:1155', cents: 1 }, { listing: 'MY:1295', cents: 1 },
    ] });
    news = 2;
    await assert.rejects(run(period, bursa, my), /incompatible/);
    news = 1;
    const malaysia = await run(period, bursa, my);
    assert.deepEqual([malaysia.benchmark, malaysia.total, malaysia.comparison], ['KLCI', 0, 0]);
    assert.equal(calls.at(-1), '/api/research/chart/KLCI?market=MY');
    const withBenchmark = riskBasket({ ...account, priced: [account.priced[0], { listing: 'US:VOO', cents: 10000 }] });
    calls.length = 0;
    await run(period, withBenchmark);
    assert.equal(calls.filter(url => url.includes('/VOO')).length, 1);
} finally {
    globalThis.fetch = original;
}
console.log('V10.116 recorded market period replay passed.');
