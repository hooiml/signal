import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { sectorStrengthFixture } from '../qa/v1079-fixture.mjs';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const evidence = load('src/components/v9/discovery-evidence-text.ts');
const fileName = 'src/components/v9/V10DiscoveryHeatmap.tsx';
const compiled = ts.transpileModule(readFileSync(fileName, 'utf8'), { fileName, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } });
assert.deepEqual(compiled.diagnostics, []);

const data = parseDiscoveryResponseV6(sectorStrengthFixture());
const rows = data.candidates.map((row, index) => ({ ...row, rank: index + 1 }));
const original = structuredClone(rows);
const [apple, , nvidia, , ibm, microsoft] = rows;

function render(stocks = rows, period = '3M', dailyChanges = data.dailyChanges) {
    // Open the disclosure and select the period without a DOM.
    const heatmap = {};
    new Function('require', 'exports', compiled.outputText)(id => {
        if (id === 'react') return { useState: initial => React.useState(initial === false ? true : initial === '3M' ? period : initial) };
        if (id === 'react/jsx-runtime') return jsx;
        if (id.endsWith('.css')) return { default: {} };
        if (id === './discovery-evidence-text') return evidence;
        assert.fail('Unexpected heatmap dependency ' + id);
    }, heatmap);
    return renderToStaticMarkup(React.createElement(heatmap.V10DiscoveryHeatmap, {
        group: 'Leaders', rows: stocks, generatedAt: data.generatedAt, dailyChanges, list: 'candidates',
    })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

const three = render();
assert.match(three, /Leaders · 6\/7 measured.*returned group/);
assert.match(three, /Technology \+7\.0% 4\/5 1\/4 verified stocks up Median −2\.0% Avg\. without NVDA −4\.0%/);
assert.match(three, /Top 5 · 3\/4 → 3\/4 Entered AAPL Left MSFT/);
assert.equal(three.match(/Median/g).length, 1, 'Do not combine thin sectors');
assert.match(three, /AAPL #1 .*NVDA #3 .*IBM #5 .*MSFT #6 .*AMD #7 Unavailable/);
assert.match(render(rows, '6M'), /Technology \+6\.0% 3\/5 2\/3 verified stocks up Median \+8\.0% Avg\. without AAPL \+3\.0%/);
assert.deepEqual(rows, original, 'Sorting period returns cannot reorder or modify ranked rows');

const partial = { ...data.dailyChanges, comparison: null, alignedSymbols: ['AAPL', 'IBM', 'MSFT'] };
assert.match(render(rows, '3M', partial), /Technology \+7\.0% 4\/5 0\/3 verified stocks up Verified avg\. −4\.0% Median −4\.0% Avg\. without AAPL −6\.0%/);
const tied = [{ ...apple, momentum3MonthPercent: -4 }, microsoft, ibm];
assert.match(render(tied), /0\/3 verified stocks up Median −4\.0% Avg\. without AAPL −6\.0%/,
    'Drop only the first tied maximum, including when every return is negative');
const noStrength = /verified stocks up|Median|Avg\. without/;
assert.doesNotMatch(render([apple, ibm]), noStrength);
assert.doesNotMatch(render([apple, apple, ibm]), noStrength);
assert.doesNotMatch(render(tied.map(row => ({ ...row, sector: 'Other' }))), noStrength);
assert.doesNotMatch(render(rows, '3M', { ...data.dailyChanges, alignedSymbols: undefined }), noStrength);
assert.match(render(rows, '3M', null), /Heatmap unavailable/);
for (const patch of [
    { priceObservedAt: '2026-11-25' }, { priceObservedAt: '2026-11-26T03:00:00.000Z' },
    { priceObservedAt: '2026-11-24T21:00:00.000Z' }, { priceObservedAt: undefined },
    { momentum3MonthAvailable: false }, { momentum3MonthAvailable: undefined },
    { momentum3MonthPercent: NaN }, { momentum3MonthPercent: Infinity },
]) {
    assert.doesNotMatch(render([ibm, microsoft, { ...nvidia, ...patch }]), noStrength, JSON.stringify(patch));
}
console.log('V10.79 sector strength passed for aligned periods, sample limits, ties, ranks and leadership.');
