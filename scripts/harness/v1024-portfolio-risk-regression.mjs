import assert from 'node:assert/strict';
import { researchReadFixture } from './research-read-fixture.mjs';
import { chartFixture, today } from './v1024-risk-fixture.mjs';

const { load } = researchReadFixture();
const { loadPortfolioRisk, riskBasket } = load('src/lib/portfolio/portfolio-risk.ts');
const { GET: readChart } = load('src/app/api/research/chart/[symbol]/route.ts');
const position = (symbol, cents) => ({ listing: 'US:' + symbol, cents });
const core = { currency: 'USD', cents: 400, priced: [position('AAPL', 300), position('MSFT', 100)] };
const calls = [];
const original = globalThis.fetch;
let modify = () => {};
const run = (account = core) => loadPortfolioRisk(account, today, new AbortController().signal);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} ≠ ${expected}`);
try {
    globalThis.fetch = async (url, { signal }) => {
        assert.ok(signal instanceof AbortSignal);
        calls.push(url);
        const symbol = url.split('/').at(-1).split('?')[0];
        const payload = chartFixture(symbol);
        if (url.endsWith('market=MY')) {
            payload.data.market = 'MY';
            payload.data.chart.provenance.currency = 'MYR';
        }
        modify(payload.data.chart, payload.data);
        return { ok: true, json: async () => payload };
    };
    assert.equal(riskBasket({ ...core, priced: [position('AAPL', 0), core.priced[1]] }), null);
    assert.equal(riskBasket({ currency: 'MYR', cents: 2, priced: [
        { listing: 'MY:MAYBANK', cents: 1 }, { listing: 'MY:1155', cents: 1 },
    ] }), null);
    await assert.rejects(run({ ...core, currency: 'MYR' }), /selected positions/);
    assert.equal(calls.length, 0);
    const risk = await run();
    assert.deepEqual(calls, ['/api/research/chart/AAPL?market=US', '/api/research/chart/MSFT?market=US']);
    assert.deepEqual([risk.start, risk.end, risk.count, risk.gaps], ['2026-08-03', '2026-09-04', 24, 0]);
    near(risk.pairs[0].correlation, -1);
    near(risk.effective, 1.6);
    near(risk.volatility, 0.01 * Math.sqrt(252 * 24 / 23));
    near(risk.drawdown, 0.99 * (1.01 * 0.99) ** 11 - 1);
    calls.length = 0;
    const many = { currency: 'USD', cents: 28, priced: Array.from('ABCDEFG', (name, i) => position(name, i + 1)) };
    near(riskBasket(many).coverage, 27 / 28);
    assert.equal((await run(many)).pairs.length, 15);
    assert.equal(calls.length, 6);
    assert.ok(!calls.includes('/api/research/chart/A?market=US'));

    const bursa = await run({ currency: 'MYR', cents: 2, priced: [
        { listing: 'MY:1155', cents: 1 }, { listing: 'MY:1295', cents: 1 },
    ] });
    assert.deepEqual(calls.slice(-2), ['/api/research/chart/1155?market=MY', '/api/research/chart/1295?market=MY']);
    near(bursa.pairs[0].correlation, 1);
    modify = (chart, data) => { if (data.symbol === 'MSFT') chart.points.splice(8, 1); };
    const gap = await run();
    assert.deepEqual([gap.count, gap.gaps], [22, 2]);
    near(gap.pairs[0].correlation, -1);
    modify = chart => chart.points.splice(5, 3);
    const longGap = await run();
    assert.deepEqual([longGap.count, longGap.gaps], [20, 1]);
    modify = chart => chart.points.push({ ...chart.points.at(-1), time: today });
    assert.equal((await run()).count, 24);
    modify = chart => chart.points.forEach(point => { point.close = 100; });
    assert.equal((await run()).pairs[0].correlation, null);
    modify = chart => { chart.points.length = 21; };
    assert.equal((await run()).count, 20);
    modify = chart => { chart.points.length = 20; };
    await assert.rejects(run(), /19 aligned returns/);
    for (const change of [
        chart => { chart.provenance.currency = 'MYR'; },
        chart => { delete chart.provenance; },
        chart => { chart.points[1].close = 0; },
        chart => { chart.points[1].time = chart.points[0].time; },
        chart => { chart.points.at(-1).time = '2026-09-15'; },
        chart => { chart.points.at(-1).time = '2026-02-30'; },
        chart => { chart.interval = '1wk'; },
        chart => { delete chart.dailyHistoryMetadataVerified; },
        (_, data) => { data.symbol = 'WRONG'; },
        (_, data) => { data.market = 'MY'; },
    ]) {
        modify = (chart, data) => { if (data.symbol === 'MSFT') change(chart, data); };
        await assert.rejects(run(), /Cannot confirm|Invalid dates|Unable to load|Incompatible/);
    }

    let metadataOverride = {};
    globalThis.fetch = async input => {
        const url = new URL(input, 'http://localhost');
        const symbol = url.pathname.split('/').at(-1);
        if (url.origin === 'http://localhost') return readChart(new Request(url), { params: Promise.resolve({ symbol }) });
        assert.equal(url.origin, 'https://query1.finance.yahoo.com');
        assert.equal(url.searchParams.get('interval'), '1d');
        assert.equal(url.searchParams.get('range'), '5y');
        const { points } = chartFixture(symbol).data.chart;
        const close = points.map(point => point.close);
        const meta = { symbol, range: '5y', dataGranularity: '1d', currency: 'USD',
            ...(symbol === 'MSFT' && metadataOverride) };
        return Response.json({ chart: { result: [{ meta,
            timestamp: points.map(point => Date.parse(point.time) / 1000),
            indicators: { quote: [{ open: close, high: close, low: close, close }] },
        }] } });
    };
    assert.equal((await run()).count, 24);
    for (const invalid of [{ symbol: 'WRONG' }, { range: '1y' }, { dataGranularity: '1wk' }]) {
        metadataOverride = invalid;
        await assert.rejects(run(), /Incompatible history for US:MSFT/);
        const chartResponse = await fetch('/api/research/chart/MSFT?market=US');
        assert.equal(chartResponse.status, 200);
        const { data } = await chartResponse.json();
        assert.equal(data.chart.points.length, 25);
        assert.equal(data.chart.dailyHistoryMetadataVerified, undefined);
    }
} finally {
    globalThis.fetch = original;
}
console.log('Portfolio risk passed alignment, risk calculations, invalid histories and Yahoo metadata validation through the chart route.');
