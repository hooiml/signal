import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { discoveryFixture, makeDiscoveryRow } from './discover-rankings-fixture.mjs';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { encodeDiscoverySnapshot, parseDiscoverySnapshot, selectDiscoveryDailyChanges } = load('src/lib/research/discovery-history.ts');
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const evidence = load('src/components/v9/discovery-evidence-text.ts');
const fileName = 'src/components/v9/V10DiscoveryHeatmap.tsx';
const compiled = ts.transpileModule(readFileSync(fileName, 'utf8'), { fileName, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
assert.deepEqual(compiled.diagnostics, []);
const heatmap = {};
// Open the disclosure during server rendering, where there are no toggle events.
new Function('require', 'exports', compiled.outputText)(id => {
    if (id === 'react') return { useState: value => React.useState(value === false ? true : value) };
    if (id === 'react/jsx-runtime') return jsx;
    if (id.endsWith('.css')) return { default: {} };
    if (id === './discovery-evidence-text') return evidence;
    assert.fail('Unexpected heatmap dependency ' + id);
}, heatmap);

const { generatedAt } = discoveryFixture.data;
const universe = ['AAPL', 'NVDA', 'LLY', 'CAT', 'COST', 'MSFT', 'IBM', 'OLD'];
const scope = { market: 'US', universe, rankingVersion: '4' };
const session = { date: '2026-11-25', previousDate: '2026-11-24', alignedSymbols: universe, checks: [] };
const scan = { scope, coveredSymbols: universe, session };
const yesterday = { ...scan, session: { ...session, date: session.previousDate, previousDate: '2026-11-23' } };
const rows = universe.slice(0, 7).map((symbol, i) => makeDiscoveryRow({
    symbol, rank: i + 1, priceObservedAt: '2026-11-25T21:00:00.000Z',
    sector: ['Technology', 'Technology', 'Health', 'Industrial', 'Consumer', 'Technology', 'Health'][i],
}));
const [apple, nvidia, lily, cat, cost, microsoft, ibm] = rows;
const previous = [microsoft, nvidia, ibm, { ...cat, sector: 'Other' }, { ...cost, symbol: 'OLD' }, apple, lily];
function snapshot(metadata = yesterday, ranked = previous) {
    return parseDiscoverySnapshot('2026-11-24T22:00:00.000Z', encodeDiscoverySnapshot(
        ranked, [apple], universe, metadata));
}
function daily(prior = snapshot(), current = scan) {
    return selectDiscoveryDailyChanges(generatedAt, current, [prior]);
}
function render(stocks = rows, dailyChanges = daily(), list = 'candidates') {
    const data = parseDiscoveryResponseV6({ success: true, data: { ...discoveryFixture.data,
        universeSize: universe.length, scannedCount: universe.length, candidates: rows, contenders: [], dailyChanges } });
    return renderToStaticMarkup(React.createElement(heatmap.V10DiscoveryHeatmap, {
        group: 'Leaders', rows: stocks, generatedAt, dailyChanges: data.dailyChanges, list,
    }));
}
const html = render();
assert.match(html, /2026-11-24 → 2026-11-25\. Matched 5 of 7 measured/);
assert.match(html, /Top 5 · 2\/3 → 2\/3.*Entered AAPL.*Left MSFT/);
assert.match(html, /Top 5 · 1\/2 → 1\/2.*Entered LLY.*Left IBM/);
assert.equal(html.match(/Top 5 ·/g).length, 2, 'No sector inferred for a changed or absent prior listing');
assert.match(render([apple, nvidia]), /Top 5 · 1\/2 → 2\/2.*Entered AAPL/);
assert.match(render([microsoft]), /Top 5 · 1\/1 → 0\/1.*Left MSFT/);
assert.match(render([apple], daily(), 'earlyCandidates'), /Top 5 in Early trends.*Top 5 · 1\/1 → 1\/1/);
assert.match(render([{ ...apple, momentum3MonthPercent: 0, momentum3MonthAvailable: true }]), /Matched 1 of 1/);
assert.match(render(rows, daily(snapshot({ ...yesterday, coveredSymbols: ['AAPL', 'NVDA'] }),
    { ...scan, session: { ...session, alignedSymbols: ['NVDA', 'MSFT'] } })), /Matched 1 of 7.*Top 5 · 1\/1 → 1\/1/);

for (const changes of [
    { ...session, comparison: null }, daily(snapshot({ ...yesterday, scope: { ...scope, rankingVersion: '3' } })),
    daily(snapshot({ ...yesterday, scope: { ...scope, universe: universe.slice().reverse() } })),
    daily(snapshot(yesterday, [{ ...apple, sector: undefined }])),
    daily(snapshot({ ...yesterday, session: undefined })), daily(snapshot(yesterday, [])),
]) {
    const result = render(rows, changes);
    assert.match(result, /7\/7 measured/);
    assert.doesNotMatch(result, /Top 5/);
}
for (const field of [{ rank: 0 }, { rank: undefined }, { symbol: 'DUP' }, { sector: '' }]) {
    const changes = daily();
    Object.assign(changes.comparison.candidates[0], field);
    assert.doesNotMatch(render([microsoft], changes), /Top 5/);
}
for (const field of [{ priceObservedAt: '2026-11-24T21:00:00.000Z' }, { momentum3MonthAvailable: false },
    { momentum3MonthPercent: 0 }, { rank: undefined }, { rank: -1 }]) {
    assert.doesNotMatch(render([{ ...apple, ...field }]), /Top 5/);
}
assert.doesNotMatch(render([apple, apple]), /Top 5/);
assert.doesNotMatch(render([apple], daily(), null), /Top 5/);
console.log('V10.55 sector breadth passed for matched session ranks, crossings, coverage and missing evidence.');
