import assert from 'node:assert/strict';
import { researchReadFixture } from './research-read-fixture.mjs';
import { chartFixture, today } from './v1024-risk-fixture.mjs';

const { load } = researchReadFixture();
const { loadRiskHistory, loadCandidateFit } = load('src/lib/portfolio/portfolio-risk.ts');
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} ≠ ${expected}`);
const account = {
    currency: 'USD', cents: 400, missing: ['US:NVDA'],
    priced: [{ listing: 'US:AAPL', cents: 300 }, { listing: 'US:MSFT', cents: 100 }],
};
const read = data => loadRiskHistory(data, today, new AbortController().signal);
const compare = (history, symbol, weight = 10, signal = new AbortController().signal) =>
    loadCandidateFit(history, symbol, weight, signal);
const original = globalThis.fetch;
const calls = [];
let modify = () => {};
try {
    globalThis.fetch = async (url, options) => {
        assert.deepEqual(Object.keys(options), ['signal']);
        options.signal.throwIfAborted();
        calls.push(url);
        const [, symbol, market] = url.match(/^\/api\/research\/chart\/([A-Z0-9.-]+)\?market=(US|MY)$/);
        if (symbol === 'FAILED') return { ok: false };
        const payload = chartFixture(symbol);
        const { data } = payload;
        data.market = market;
        data.chart.provenance.currency = market === 'MY' ? 'MYR' : 'USD';
        data.chart.provenance.exchangeTimezone = market === 'MY' ? 'Asia/Kuala_Lumpur' : 'America/New_York';
        modify(data.chart, data);
        return { ok: true, json: async () => payload };
    };
    const history = await read(account);
    const copy = structuredClone(history);
    assert.equal(history.risk.count, 24);
    for (const symbol of ['', 'A B', '../', 'US:AAPL', '1155.KL', 'A'.repeat(16)]) {
        await assert.rejects(compare(history, symbol), /listing symbol/);
    }
    for (const symbol of ['aapl', ' NVDA ']) await assert.rejects(compare(history, symbol), /already in this account/);
    for (const weight of [0, 100, 101, -1, 1.25, NaN, Infinity]) {
        await assert.rejects(compare(history, 'AMAT', weight), /whole weight/);
    }
    assert.equal(calls.length, 2);

    // One omitted close removes both adjoining returns from both sides.
    modify = chart => chart.points.splice(8, 1);
    const fit = await compare(history, ' amat ');
    assert.deepEqual(calls, ['AAPL', 'MSFT', 'AMAT'].map(symbol => `/api/research/chart/${symbol}?market=US`));
    assert.deepEqual([fit.start, fit.end, fit.count, fit.gaps], ['2026-08-03', '2026-09-04', 22, 2]);
    assert.equal(fit.highest.symbol, 'AAPL');
    near(fit.highest.correlation, 1);
    fit.proposed.forEach(({ weight }, i) => near(weight, [0.675, 0.225, 0.1][i]));
    for (const [risk, change] of [[fit.before, 0.01], [fit.after, 0.011]]) {
        near(risk.volatility, change * Math.sqrt(252 * 22 / 21));
        near(risk.drawdown, (1 - change) * (1 - change ** 2) ** 10 - 1);
    }
    assert.notEqual(fit.before.drawdown, history.risk.drawdown);
    assert.deepEqual(history, copy);
    modify = chart => chart.points.forEach(point => { point.close = 100; });
    assert.equal((await compare(history, 'FLAT', 99)).highest, null);
    modify = chart => { chart.points.length = 21; };
    assert.equal((await compare(history, 'SHORT', 1)).count, 20);
    modify = chart => { chart.points.length = 20; };
    await assert.rejects(compare(history, 'SHORT'), /19 aligned returns/);
    for (const [change, message] of [
        [chart => { chart.provenance.currency = 'MYR'; }, /Cannot confirm USD/],
        [chart => { chart.provenance.exchangeTimezone = 'Europe/London'; }, /Cannot confirm the US/],
        [chart => { delete chart.provenance.exchangeTimezone; }, /Cannot confirm the US/],
        [chart => { delete chart.dailyHistoryMetadataVerified; }, /Incompatible/],
        [chart => { chart.points[2].time = chart.points[1].time; }, /Invalid dates/],
        [chart => { chart.points[2].close = 0; }, /Invalid dates/],
        [(_, data) => { data.symbol = 'OTHER'; }, /Incompatible/],
        [(_, data) => { data.market = 'MY'; }, /Incompatible/],
    ]) {
        modify = change;
        await assert.rejects(compare(history, 'AMAT'), message);
    }
    await assert.rejects(compare(history, 'FAILED'), /History unavailable/);
    await assert.rejects(compare(history, 'AMAT', 10, AbortSignal.abort()), { name: 'AbortError' });

    modify = chart => { chart.provenance.exchangeTimezone = 'Europe/London'; };
    const wrongMarket = await read(account);
    await assert.rejects(compare(wrongMarket, 'AMAT'), /market for all basket holdings/);
    modify = () => {};
    const many = await read({ ...account, cents: 28,
        priced: Array.from('ABCDEFG', (symbol, i) => ({ listing: 'US:' + symbol, cents: i + 1 })) });
    near(many.basket.coverage, 27 / 28);
    await assert.rejects(compare(many, 'A'), /already in this account/);
    assert.equal((await compare(many, 'NEW')).proposed.length, 7);
    near((await compare(many, 'MSFT')).highest.correlation, -1);
    const bursa = await read({ currency: 'MYR', cents: 2, missing: ['MY:1023.KL'],
        priced: [{ listing: 'MY:1155', cents: 1 }, { listing: 'MY:1295', cents: 1 }] });
    for (const alias of ['MAYBANK', '1155.KL', '1023']) await assert.rejects(compare(bursa, alias), /already in this account/);
    const myFit = await compare(bursa, '5347', 20);
    assert.equal(myFit.candidate.listing, 'MY:5347');
    assert.equal(calls.at(-1), '/api/research/chart/5347?market=MY');
    near(myFit.highest.correlation, 1);
} finally {
    globalThis.fetch = original;
}
console.log('V10.114 candidate fit passed shared dates, pro rata risk, listing checks, coverage and cancellation.');
