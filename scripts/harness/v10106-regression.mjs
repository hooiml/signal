import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { load } from './v1063-fixture.mjs';
import { trendFixture } from './v1082-fixture.mjs';

const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const requireModule = createRequire(import.meta.url);
let v10 = true;
function loadView(name) {
    const view = {};
    const { outputText } = ts.transpileModule(readFileSync(`src/components/v9/${name}.tsx`, 'utf8'), {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    });
    new Function('require', 'exports', outputText)(id => {
        if (id.endsWith('.module.css')) return {};
        if (id === './v9-navigation') return { useV10: () => v10 };
        if (id === './V1082QuarterlyTrend') return loadView('V1082QuarterlyTrend');
        if (id.startsWith('./')) return load('src/components/v9/' + id.slice(2) + '.ts');
        if (id.startsWith('@/')) return load('src/' + id.slice(2) + '.ts');
        return requireModule(id);
    }, view);
    return view;
}
const { V9ResearchEvidenceSummary } = loadView('V9ResearchEvidenceSummary');
const fetchedAt = '2026-12-01T00:00:00Z';
function render(state, edit, instrument = 'EQUITY') {
    // A wire response has independent copies of the standalone and trend readings.
    const input = JSON.parse(JSON.stringify(trendFixture(fetchedAt, state)));
    Object.assign(input.data.quote.classification, { sector: 'Technology', industry: 'Software' });
    edit?.(input.data);
    const snapshot = parseResearchSnapshotResponse(input);
    return renderToStaticMarkup(createElement(V9ResearchEvidenceSummary, {
        snapshot, instrument, now: Date.parse(fetchedAt), earnings: { supported: true },
        financialsHref: '/financials', technicalsHref: '/technicals', valuationHref: '/valuation',
        filingsHref: '/filings', sourcesHref: '/sources',
    }));
}
const figures = html => [...html.matchAll(/aria-haspopup="dialog" aria-label="([^"]+)"/g)].map(match => match[1]);
const latest = edit => render('rollover', data => {
    edit(data.quarterly);
    edit(data.quarterlyTrend.quarters.at(-1).comparison);
});
const rollover = render('rollover');
assert.match(rollover, /Q1 FY2027 · Year over year.*Sales growth.*\+10%.*Operating margin.*-20 pp.*View quarterly trend/s);
assert.doesNotMatch(rollover, /<dialog|quarter-evidence-title/);
assert.deepEqual(figures(rollover), [
    'Sales growth +10%, Q1 FY2027 year over year', 'Operating margin change -20 pp, Q1 FY2027 year over year',
]);
assert.deepEqual(figures(render('full')), [
    'Sales growth +22.58%, Q4 FY2026 year over year', 'Operating margin change +5 pp, Q4 FY2026 year over year',
]);
const counterpoint = latest(pair => {
    pair.current.revenue = 5570;
    pair.prior.revenue = 4000;
    pair.prior.operatingIncome = 388;
});
assert.deepEqual(figures(counterpoint), [
    'Sales growth +39.25%, Q1 FY2027 year over year', 'Operating margin change -9.7 pp, Q1 FY2027 year over year',
]);
assert.deepEqual(figures(latest(pair => { pair.current.operatingIncome = null; })), [
    'Sales growth +10%, Q1 FY2027 year over year', 'Operating margin change No Q1 comparison, Q1 FY2027 year over year',
]);
assert.deepEqual(figures(latest(pair => { pair.current.revenue = 180; pair.current.operatingIncome = 36; })), [
    'Sales growth 0%, Q1 FY2027 year over year', 'Operating margin change 0 pp, Q1 FY2027 year over year',
]);
for (const edit of [pair => { pair.prior = null; }, pair => { pair.prior.revenue = 0; }]) {
    assert.deepEqual(figures(latest(edit)), [
        'Sales growth No Q1 comparison, Q1 FY2027 year over year', 'Operating margin change No Q1 comparison, Q1 FY2027 year over year',
    ]);
}
assert.deepEqual(figures(render('gaps')), [
    'Sales growth No Q4 comparison, Q4 FY2026 year over year', 'Operating margin change No Q4 comparison, Q4 FY2026 year over year',
], 'Do not fill an annual-only Q4 with an earlier quarter or annual results');
const invalid = render('full', data => { data.quarterlyTrend.quarters.at(-1).comparison.current.revenue++; });
for (const html of [invalid, render('legacy')]) {
    assert.doesNotMatch(html, /View quarterly trend/);
    assert.deepEqual(figures(html), [
        'Sales growth +22.58%, Q4 ended 2026-06-30 year over year',
        'Operating margin change +5 pp, Q4 ended 2026-06-30 year over year',
    ]);
    assert.match(html, /View quarterly results/);
}
const annualRisk = html => html.match(/>Risks<\/a><\/dt><dd>([^<]+)<\/dd>/)?.[1];
assert.ok(annualRisk(rollover));
assert.equal(annualRisk(rollover), annualRisk(latest(pair => { pair.current.operatingIncome = 99; })));
assert.doesNotMatch(render('full', undefined, 'ETF'), /Quarterly changes|View quarterly trend/);
v10 = false;
assert.doesNotMatch(render('full'), /Quarterly changes|View quarterly trend/);
console.log('V10.106 quarterly summary, rollover, zero, gaps, rejected trends and annual risk isolation passed.');
