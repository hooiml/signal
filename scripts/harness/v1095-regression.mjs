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
// Expose the local calculation only in this test so rounding cannot mask an incorrect weight.
const compiled = ts.transpileModule(readFileSync(fileName, 'utf8') + '\nexport { verifiedSector };', {
    fileName, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});
assert.deepEqual(compiled.diagnostics, []);
const data = parseDiscoveryResponseV6(sectorStrengthFixture());
const rows = data.candidates.map((row, index) => ({ ...row, rank: index + 1 }));
const original = structuredClone(rows);
const [apple, , nvidia, , ibm, microsoft] = rows;

function heatmap(period, sector) {
    const view = {};
    new Function('require', 'exports', compiled.outputText)(id => {
        if (id === 'react') return { useState: initial => React.useState(initial === false ? true : initial === '3M' ? period : sector) };
        if (id === 'react/jsx-runtime') return jsx;
        if (id.endsWith('.css')) return { default: {} };
        if (id === './discovery-evidence-text') return evidence;
        assert.fail('Unexpected heatmap dependency ' + id);
    }, view);
    return view;
}

function render(stocks = rows, period = '3M', dailyChanges = data.dailyChanges, sector = 'Technology') {
    return renderToStaticMarkup(React.createElement(heatmap(period, sector).V10DiscoveryHeatmap, {
        group: 'Leaders', rows: stocks, generatedAt: data.generatedAt, dailyChanges, list: 'candidates',
    })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

const { verifiedSector } = heatmap('3M', 'Technology');
for (const values of [[40, 0, -8, -4], [1, 1, -1], [-2, -2, -8], [3, 0], [0], [-9]]) {
    const members = values.map((value, i) => ({ row: [apple, nvidia, ibm, microsoft][i], value }));
    const { sorted, average } = verifiedSector('Technology', members, '3M', data.dailyChanges.alignedSymbols);
    assert.equal(average, values.reduce((sum, value) => sum + value, 0) / values.length);
    assert.ok(Math.abs(sorted.reduce((sum, item) => sum + item.contribution, 0) - average) < 1e-12);
    for (const item of sorted) {
        const rest = members.filter(({ row }) => row.symbol !== item.symbol);
        assert.equal(item.contribution, item.value / values.length);
        assert.equal(item.without, rest.length ? rest.reduce((sum, entry) => sum + entry.value, 0) / rest.length : null);
    }
}

const three = render();
assert.match(three, /3M verified average \+7\.0% 4 of 5 verified · 1 excluded \(AMD\)/);
assert.match(three, /Added most · NVDA \+10\.00 pp Subtracted most · IBM −2\.00 pp/);
assert.match(three, /NVDA \+10\.00 pp −4\.0% AAPL 0\.00 pp \+9\.3% MSFT −1\.00 pp \+10\.7% IBM −2\.00 pp \+12\.0%/);
assert.match(three, /AAPL #1 .*NVDA #3 .*IBM #5 .*MSFT #6 .*AMD #7 Unavailable/);
assert.match(render(rows, '6M'), /6M verified average \+6\.0% 3 of 5 verified · 2 excluded \(NVDA, AMD\).*MSFT −0\.67 pp \+10\.0%/);
assert.deepEqual(rows, original);

const partial = { ...data.dailyChanges, alignedSymbols: ['AAPL', 'IBM', 'MSFT'] };
assert.match(render(rows, '3M', partial), /Technology \+7\.0% 4\/5 .*Verified avg\. −4\.0% .*3M verified average −4\.0% 3 of 5 verified · 2 excluded \(NVDA, AMD\)/);
const negative = render([{ ...apple, momentum3MonthPercent: -4 }, microsoft, ibm]);
assert.doesNotMatch(negative, /Added most/);
assert.match(negative, /Subtracted most · IBM −2\.67 pp .*AAPL −1\.33 pp −6\.0% MSFT −1\.33 pp −6\.0% IBM −2\.67 pp −4\.0%/);
assert.match(render([ibm]), /Only contributor · IBM −8\.00 pp .*IBM −8\.00 pp No stocks left/);
assert.match(render([apple, { ...ibm, momentum3MonthPercent: 0 }]), /All verified stocks were flat/);
assert.match(render(rows, '3M', { ...data.dailyChanges, alignedSymbols: undefined }), /average unavailable 0 of 5 verified · 5 excluded/);
for (const patch of [{ momentum3MonthAvailable: undefined }, { momentum3MonthAvailable: false },
    { momentum3MonthPercent: NaN }, { priceObservedAt: '2026-11-24T21:00:00.000Z' }]) {
    const missing = render([{ ...nvidia, ...patch }]);
    assert.match(missing, /average unavailable 0 of 1 verified · 1 excluded \(NVDA\)/);
    assert.doesNotMatch(missing, /Contributions by stock|Only contributor/);
}
assert.match(render([apple, apple, ibm]), /Contributions unavailable/);
assert.match(render([{ ...apple, sector: 'Other' }], '3M', data.dailyChanges, 'Other'), /Contributions unavailable/);
assert.doesNotMatch(render(rows, '3M', data.dailyChanges, null), /Contributions by stock/);
console.log('V10.95 sector contributors passed for aligned weights, exclusions, removal averages and thin samples.');
