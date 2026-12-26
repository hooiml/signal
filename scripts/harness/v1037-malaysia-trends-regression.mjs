import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
let time = Date.parse('2025-04-12T10:00:00Z');
class Clock extends Date {
    static now() { return time; }
}
function load(fileName, dependencies = {}, fetch = () => assert.fail('Unexpected network call')) {
    const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
        fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    });
    const api = {};
    new Function('exports', 'require', 'fetch', 'Date', outputText)(api, id => {
        assert.ok(Object.hasOwn(dependencies, id), id);
        return dependencies[id];
    }, fetch, Clock);
    return api;
}

const inflation = load('src/lib/malaysia-inflation.ts');
const dates = load('src/lib/market-observation-date.ts');
const trends = load('src/lib/malaysia-trends.ts', { './malaysia-inflation': inflation });
const mei = `date,leading,coincident,lagging
2025-03-01,104.1,103,107
2025-02-01,,99,106
2025-01-01,101.5,102,105
2025-04-01,999,999,999
2025-03-02,777,777,777`;
const calendar = `publication_id,release_date,title_en
mei_2025-03,2025-04-11 12:00:00,"Economic indicators, March"
lfs_2025-03,2025-04-10 12:00:00,Labour
cpi_2025-03,2025-02-29 12:00:00,Invalid`;
const mgs = `date,instrument,tenure,close,coupon
2025-04-11,gii,3y,8,9
2025-04-11,mgs,10y,3.8,9
2025-04-10,mgs,10y,3.6,9
2025-04-10,mgs,3y,3.2,9
2025-04-10,mgs,5y,3.3,9
2025-04-10,mgs,5y,3.4,9
2025-04-13,mgs,10y,7,9`;
const requests = [];
let calendarDown = true;
let fxResponse = () => new Response(null, { status: 429 });
const csv = load('src/lib/malaysia-csv.ts', {}, async (url, options) => {
    requests.push(url);
    assert.equal(options.cache, 'no-store');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    if (url === 'https://storage.dosm.gov.my/meta/arc.csv') {
        if (calendarDown) throw new Error('Offline');
        return new Response(calendar);
    }
    if (url === 'https://storage.dosm.gov.my/mei/mei.csv') return new Response(mei);
    if (url === 'https://storage.data.gov.my/finsector/exr/daily_1700.csv') return fxResponse();
    if (url === trends.trendSources.mgs) return new Response(mgs);
    throw new Error('Unexpected source ' + url);
});
const service = load('src/lib/malaysia-trend-data.ts', {
    './malaysia-inflation': inflation, './market-observation-date': dates, './malaysia-trends': trends,
    './malaysia-csv': csv,
});
const { parseTrend, releaseCalendar } = service;
assert.deepEqual([...releaseCalendar(calendar)], [['mei_2025-03', '2025-04-11'], ['lfs_2025-03', '2025-04-10']]);
assert.deepEqual(parseTrend('mei', mei).slice(-2).map(row => row.values), [[null, 99, 106], [104.1, 103, 107]]);
assert.deepEqual(parseTrend('ipi', 'date,series,index,index_sa\n2025-03-01,growth_mom,8,9\n2025-03-01,abs,119,125').at(-1).values, [119]);
assert.deepEqual(parseTrend('lfs', 'date,u_rate\n2025-01-01,3.2\n2025-03-01,101').slice(-3).map(row => row.values), [[3.2], [null], [null]]);
const fx = 'date,rate_type,USD\n2025-04-11,buying,8\n2025-04-11,middle,4.25\n2025-04-12,middle,4.3';
assert.deepEqual(parseTrend('fx', fx, time - 7200000), [{ date: '2025-04-11', values: [4.25] }]);
assert.deepEqual(parseTrend('fx', 'date,rate_type,USD,USD\n2025-04-10,middle,4.2,4.6'), []);
const opr = parseTrend('opr', 'date,opr\n2025-01-20,3\n2025-03-05,2.75\n2025-02-29,6\n2025-05-01,4');
assert.equal(opr.length, 2);
const cpi = parseTrend('cpi', 'date,division,inflation_yoy\n2025-01-01,overall,-0.2\n2025-03-01,overall,1.8\n2025-03-01,01,9');
assert.deepEqual(cpi.slice(-3).map(row => row.values), [[-0.2], [null], [1.8]]);
const route = load('src/app/api/signals/malaysia-trends/route.ts', {
    '@/lib/malaysia-trend-data': service, '@/lib/malaysia-trends': trends,
});
const get = query => route.GET(new Request('https://fixture.invalid/api/signals/malaysia-trends?' + query));
for (const query of ['', 'source=__proto__', 'source=constructor', 'source=calendar', 'source=mei&source=fx', 'source=fx&url=x']) {
    assert.equal((await get(query)).status, 400);
}
assert.equal(requests.length, 0);
const [a, b] = await Promise.all([get('source=mei'), get('source=mei')]);
assert.equal(a.status, 200);
assert.equal((await a.json()).calendarAvailable, false);
assert.equal((await b.json()).rows.length, 12);
assert.equal(requests.length, 2);
calendarDown = false;
time += 16000;
const restored = await (await get('source=mei')).json();
assert.equal(restored.rows.at(-1).release, '2025-04-11');
assert.equal(requests.length, 3);
const yields = await (await get('source=mgs')).json();
assert.deepEqual(yields.rows.map(row => row.values), [[3.2, null, null, 3.6, null, null], [null, null, null, 3.8, null, null]]);
for (fxResponse of [() => new Response(null, { status: 429 }), () => new Response('<html>oops</html>'),
    () => new Response(fx, { headers: { 'content-length': '6000001' } }), () => new Response('x'.repeat(6000001))]) {
    const count = requests.length;
    const fail = await get('source=fx');
    assert.equal(fail.status, 503);
    assert.equal(fail.headers.get('cache-control'), 'no-store');
    assert.equal((await get('source=fx')).status, 503);
    assert.equal(requests.length, count + 1);
    time += 16000;
}
fxResponse = () => new Response(fx);
assert.equal((await get('source=fx')).status, 200);
const reads = requests.length;
await get('source=fx');
assert.equal(requests.length, reads);
time += 3600001;
await get('source=fx');
assert.equal(requests.length, reads + 1);

let states = [];
const { V10MalaysiaTrends } = load('src/components/v9/V10MalaysiaTrends.tsx', {
    react: { useState: initial => [states.length ? states.shift() : initial] }, 'react/jsx-runtime': require('react/jsx-runtime'),
    '@/lib/malaysia-inflation': inflation, '@/lib/malaysia-trends': trends, '@/lib/market-observation-date': dates,
    './v9-market-pulse.module.css': { default: {} }, './v10-malaysia-trends.module.css': { default: {} },
});
function render(index, history) {
    states = [index, history];
    return renderToStaticMarkup(createElement(V10MalaysiaTrends));
}
assert.match(render(0, { mei: restored }), /104\.10.*2025-04-11.*2 of 12 months.*CC BY 4\.0/s);
const curve = render(7, { mgs: yields });
assert.match(curve, /Latest shared 3Y and 10Y date · 2025-04-10.*40 bp.*2 of 6 tenors.*Source: Bank Negara Malaysia.*Terms of Use for BNM Datasets/s);
assert.doesNotMatch(curve, /3\.80%/);
assert.match(render(6, { cpi: { rows: cpi }, opr: { rows: opr } }), /0\.95 percentage points in 2025-03.*2025-03-05/s);
assert.match(render(6, { cpi: { rows: cpi }, opr: null }), /Retry OPR.*1\.8%.*no shared month/s);
assert.match(render(6, { cpi: null, opr: { rows: opr } }), /Retry CPI.*2\.75%.*no shared month/s);
assert.match(render(6, { cpi: null, opr: { rows: opr } }), /Range · 2\.75% to 3\.00%/);
console.log('V10.37 Malaysia trends passed. Checked source filters, dates, gaps, caps, cache, retry, comparisons and attribution.');
