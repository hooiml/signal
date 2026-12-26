import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { marketRequestFixture } from './market-request-fixture.mjs';

const originals = { now: Date.now, fetch: globalThis.fetch };
const hour = 3_600_000;
let now = Date.parse('2026-09-13T16:30:00Z'); // 14 September in Malaysia.
const responses = {
    opr_decisions: '\uFEFFdate,opr,corridor_floor\r\n2026-09-15,9,8\r\n2026-07-09,2.75,2.5\r\n2026-09-03,,2.5',
    myor_daily: 'date,rate,reference_rate,publication_date\n2026-09-10,myor,2.74,2026-09-11\n2026-09-11,myor_i,9,2026-09-14\n2026-09-14,myor,8,2026-09-15\n2026-09-11,myor,2.76,2026-09-14',
    benchmark_yields_daily: 'date,instrument,tenure,close\n2026-09-14,mgs,10y,3.99\n2026-09-14,gii,3y,4\n2026-09-14,mgs,3y,\n2026-09-15,mgs,3y,3.16\n2026-09-15,mgs,10y,3.5\n2026-09-11,mgs,10y,3.75\n2026-09-10,mgs,3y,3\n2026-09-11,mgs,3y,3.25\n2026-09-10,mgs,10y,3.2',
    short_term_bill_yields_daily: "date,bill,tenure,yield\n2026-09-01,m'sian_treasury_bills,up_to_3m,2.97\n2026-09-14,m'sian_islamic_treasury_bills,up_to_3m,9\n2026-09-14,m'sian_treasury_bills,3m_to_6m,7",
};
const calls = [];
function load(fileName, imports = {}) {
    const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
        fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    });
    const api = {};
    new Function('exports', 'require', outputText)(api, id => {
        assert.ok(Object.hasOwn(imports, id), id);
        return imports[id];
    });
    return api;
}
const dates = load('src/lib/market-observation-date.ts');
const createReader = () => load('src/lib/market-context.ts', {
    './research/yahoo-research': {},
    './bnm-rates': load('src/lib/bnm-rates.ts', {
        './market-observation-date': dates, './malaysia-csv': load('src/lib/malaysia-csv.ts'),
    }),
}).fetchMarketContext;
const { BnmReadings } = load('src/components/shared/BnmReadings.tsx', {
    'react/jsx-runtime': createRequire(import.meta.url)('react/jsx-runtime'),
    '@/lib/market-display': load('src/lib/market-display.ts'), '@/lib/market-observation-date': dates,
});
const render = series => renderToStaticMarkup(createElement(BnmReadings, { series }));
try {
    Date.now = () => now;
    globalThis.fetch = async (url, options) => {
        const dataset = /^https:\/\/data\.bnm\.gov\.my\/dataset\/(\w+)\.csv$/.exec(url)?.[1];
        calls.push(dataset);
        assert.ok(options.signal instanceof AbortSignal);
        assert.equal(options.cache, 'no-store');
        const body = responses[dataset];
        if (body instanceof Error) throw body;
        return typeof body === 'number' ? new Response(null, { status: body }) : new Response(body);
    };
    const read = createReader();
    const [first, second] = await Promise.all([read('MY'), read('MY')]);
    assert.deepEqual(first, second);
    assert.deepEqual(await read('MY'), first);
    assert.deepEqual(calls.sort(), Object.keys(responses).sort());
    const { mgs, opr, myor, bills } = first.malaysia_series;
    assert.deepEqual(mgs, { date: '2026-09-11', value: 0.5, threeYear: 3.25, tenYear: 3.75,
        gap: { date: '2026-09-14', missing: '3Y' }, stale: null });
    assert.deepEqual(opr, { date: '2026-07-09', value: 2.75, stale: null });
    assert.deepEqual(myor, { date: '2026-09-11', value: 2.76, published: '2026-09-14', stale: null });
    assert.deepEqual(bills, { date: '2026-09-01', value: 2.97, stale: 'age' });
    assert.equal(first.malaysia_rates.curve_spread_pct, 0.5);
    assert.equal(first.malaysia_rates.report_date, mgs.date);
    const html = render(first.malaysia_series);
    assert.match(html, /3Y missing on 14 Sept? 2026/);
    assert.match(html, /Source: Bank Negara Malaysia/);
    assert.match(html, /https:\/\/data\.bnm\.gov\.my\/terms-of-use/);
    assert.match(html, /Stale observation/);
    now += hour;
    responses.benchmark_yields_daily = 'date,instrument,tenure,close\n2026-09-14,mgs,3y,3.5\n2026-09-11,mgs,10y,3.6';
    responses.myor_daily = new Error('timeout');
    responses.short_term_bill_yields_daily = 503;
    responses.opr_decisions = 'date,opr\n2026-09-03,3';
    const fallback = await read('MY');
    assert.deepEqual(fallback.malaysia_series.mgs, { ...mgs, stale: 'refresh' });
    assert.deepEqual(fallback.malaysia_series.myor, { ...myor, stale: 'refresh' });
    assert.equal(fallback.malaysia_series.opr.value, 3);
    assert.match(render(fallback.malaysia_series), /Stale — refresh failed/);
    assert.deepEqual(await read('MY'), fallback);
    assert.equal(calls.length, 8);
    now += 23 * hour;
    const expired = await read('MY');
    assert.equal(expired.malaysia_rates, null);
    assert.equal(expired.malaysia_series.mgs, null);
    assert.equal(expired.malaysia_series.bills, null);
    assert.match(render(expired.malaysia_series), /3\.00%.*MYOR unavailable/s);
    responses.opr_decisions = 'date,opr\n2026-02-30,2\n2026-09-10,Infinity\n2026-09-11,0x5';
    responses.myor_daily = '<html>oops</html>';
    responses.short_term_bill_yields_daily = 'x'.repeat(6_000_001);
    const cold = await createReader()('MY');
    assert.deepEqual(cold.malaysia_series, { opr: null, mgs: null, myor: null, bills: null });
    const score = async context => {
        const fixture = marketRequestFixture({ providerOverrides: { fetchMarketContext: () => context } });
        const response = await fixture.route.GET(fixture.request('market=MY&mode=standard&enableSocial=true'));
        const data = fixture.parseSignal(await response.json(), 'MY', 'standard');
        assert.deepEqual(data.metadata.market_context, context);
        return { score: data.composite_score, components: data.components };
    };
    const baseline = await score({ market: 'MY', malaysia_rates: null });
    for (const context of [first, expired, cold]) assert.deepEqual(await score(context), baseline);
    responses.opr_decisions = 'date,opr\n2026-01-01,0';
    responses.benchmark_yields_daily = 'date,instrument,tenure,close\n2026-09-14,mgs,10y,3.30\n2026-09-14,mgs,3y,3.40';
    now += 60_000;
    const recovered = await read('MY');
    assert.equal(recovered.malaysia_series.mgs.value, -0.1);
    assert.equal(recovered.malaysia_series.mgs.stale, null);
    const aged = await createReader()('MY');
    assert.equal(aged.malaysia_series.opr.stale, 'age');
    assert.equal(aged.malaysia_series.opr.value, 0);
    responses.opr_decisions += '\n2026-01-01,2.5';
    responses.benchmark_yields_daily += '\n2026-09-14,mgs,3y,3.60\n2026-09-10,mgs,3y,3\n2026-09-10,mgs,10y,4';
    responses.myor_daily = 'date,rate,reference_rate,publication_date\n2026-09-10,myor,2.74,2026-09-11\n2026-09-10,myor,2.73,2026-09-11';
    responses.short_term_bill_yields_daily = "date,bill,tenure,yield\n2026-09-01,m'sian_treasury_bills,up_to_3m,2.97\n2026-09-01,m'sian_treasury_bills,up_to_3m,2.99";
    const duplicate = (await createReader()('MY')).malaysia_series;
    assert.equal(duplicate.mgs.date, '2026-09-10');
    assert.deepEqual([duplicate.opr, duplicate.myor, duplicate.bills], [null, null, null]);
} finally {
    globalThis.fetch = originals.fetch;
    Date.now = originals.now;
}
console.log('V10.36 BNM fixtures passed for dates, paired closes, publication, cache, partial reads, recovery and attribution.');
