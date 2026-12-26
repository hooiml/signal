import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

function load(fileName, dependencies = {}, fetch = () => assert.fail('Unexpected network call')) {
    const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
        fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    });
    const api = {};
    new Function('exports', 'require', 'fetch', outputText)(api, id => {
        assert.ok(Object.hasOwn(dependencies, id), id);
        return dependencies[id];
    }, fetch);
    return api;
}

const inflation = load('src/lib/malaysia-inflation.ts');
const parse = rows => inflation.malaysiaInflation(rows, '2025-02-14');
const jan = { date: '2025-01-01', division: 'overall', inflation_yoy: 1.8, inflation_mom: 0 };
const nov = { ...jan, date: '2024-11-01', inflation_yoy: -0.2, inflation_mom: null };
const history = parse([nov, jan, { ...jan, division: '01' }, { ...jan, date: '2025-02-01' }]);
assert.equal(history.length, 12);
assert.deepEqual(history[0], jan);
assert.deepEqual(history[1], { date: '2024-12-01', division: 'overall', inflation_yoy: null, inflation_mom: null });
assert.deepEqual(history[2], nov);
assert.equal(history.at(-1).date, '2024-02-01');
assert.deepEqual(parse(history), history);
assert.equal(parse([{ ...jan, inflation_yoy: '1.8' }])[0].inflation_yoy, null);
for (const invalid of [null, {}, [], [null], [jan, jan], Array(13).fill(jan), [{ ...jan, division: '13' }],
    ...['2024-13-01', '2024-12-02', '2025-03-01'].map(date => [{ ...jan, date }]),
    [{ ...jan, inflation_yoy: Infinity, inflation_mom: -120 }]]) {
    assert.deepEqual(parse(invalid), []);
}

let requests = 0;
let respond = () => Response.json([nov, jan]);
const route = load('src/app/api/signals/malaysia-inflation/route.ts', {
    'next/server': createRequire(import.meta.url)('next/server'), '@/lib/malaysia-inflation': inflation,
}, async (url, options) => {
    requests++;
    assert.equal(url, 'https://api.data.gov.my/data-catalogue/?id=cpi_headline_inflation&filter=overall@division&sort=-date&limit=12');
    assert.equal(options.cache, 'no-store');
    assert.ok(options.signal instanceof AbortSignal);
    return respond();
});
const request = (query = '') => route.GET(new Request('http://fixture.invalid/api/signals/malaysia-inflation' + query));
assert.equal((await request('?market=US')).status, 400);
assert.equal(requests, 0);
for (respond of [() => new Response(null, { status: 429 }), () => new Response('bad JSON'),
    () => { throw new Error('timeout'); }, () => Response.json({ error: 'wrong shape' })]) {
    const failed = await request();
    assert.equal(failed.status, 503);
    assert.equal(failed.headers.get('cache-control'), 'no-store');
    assert.deepEqual((await failed.json()).months, []);
}
respond = () => Response.json([nov, jan]);
const [first, concurrent] = await Promise.all([request(), request()]);
const body = await first.json();
assert.deepEqual(body.months, history);
assert.equal(body.source.publisher, 'Department of Statistics Malaysia');
assert.equal(body.source.license, 'https://creativecommons.org/licenses/by/4.0/');
assert.deepEqual(await concurrent.json(), body);
assert.deepEqual(await (await request()).json(), body);
assert.equal(requests, 5);

// Render the actual panel at each completed request state without a browser or network.
let state = history;
const { V10MalaysiaContext } = load('src/components/v9/V10MalaysiaContext.tsx', {
    react: { useState: () => [state] }, 'react/jsx-runtime': createRequire(import.meta.url)('react/jsx-runtime'),
    '@/lib/malaysia-inflation': inflation, '@/lib/market-display': load('src/lib/market-display.ts'),
    './v9-market-pulse.module.css': { default: {} }, './v10-malaysia-context.module.css': { default: {} },
});
const render = rates => renderToStaticMarkup(createElement(V10MalaysiaContext, { rates }));
const partial = render(null);
assert.match(partial, /Policy rate and bond yields unavailable/);
assert.match(partial, /1\.8% year on year\./); // Never compare January to November across a gap.
assert.match(partial, /-0\.2%/);
assert.match(partial, /CC BY 4\.0/);
state = parse([jan, { ...jan, date: '2024-12-01', inflation_yoy: 1.5 }]);
assert.match(render(null), /up 0\.3 percentage points from Dec 2024/);
state = [];
const failed = render({ source_url: 'https://financialmarkets.bnm.gov.my/benchmark-yields',
    opr_pct: 2.75, opr_report_date: '2024-11-07', mgs_3y_pct: 3.14, mgs_10y_pct: 3.56, report_date: '2025-01-15' });
assert.match(failed, /2\.75%.*7 Nov 2024.*3\.14%.*3\.56%.*15 Jan 2025/s);
assert.match(failed, /Inflation history unavailable.*Retry/s);
console.log('V10.29 Malaysia CPI validation, gaps, attribution, cache configuration, provider failures and panel rendering passed.');
