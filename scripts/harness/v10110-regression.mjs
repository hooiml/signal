import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { load, parseSecCompanyFacts, quarterFacts, quarterFixture, source } from './v1063-fixture.mjs';

const { operatingProfitBreakdown: split } = load('src/lib/research/v10110-operating-profit.ts');
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const read = state => parseResearchSnapshotResponse(quarterFixture('2026-12-14T00:00:00Z', state)).quarterly;
const matched = read();
const pair = (oldSales, oldIncome, newSales, newIncome) => ({
    ...matched,
    prior: { ...matched.prior, revenue: oldSales, operatingIncome: oldIncome },
    current: { ...matched.current, revenue: newSales, operatingIncome: newIncome },
});
const example = pair(100e6, 20e6, 120e6, 18e6);
for (const [input, sales, margin] of [
    [example, 4e6, -6e6], [matched, 7, 16], [read('q4'), 7, 19],
    [pair(100, -20, 120, 18), -4, 42], [pair(100, 20, 80, -2), -4, -18],
    [pair(100, -20, 80, -16), 4, 0], [pair(100, 0, 100, -5), 0, -5],
    [pair(100, 5, 100, 0), 0, -5], [pair(100, 0, 100, 0), 0, 0],
    [pair(3, 1, 5, 1), 2 / 3, -2 / 3],
]) {
    const result = split(input);
    assert.equal(result.start, input.prior.operatingIncome);
    assert.equal(result.end, input.current.operatingIncome);
    assert.equal(result.change, result.end - result.start);
    assert.ok(Math.abs(result.sales - sales) < 1e-8 && Math.abs(result.margin - margin) < 1e-8);
    assert.equal(result.afterSales, result.start + result.sales);
    assert.ok(Math.abs(result.afterSales + result.margin - result.end) < 1e-8);
}

assert.equal(split(read('missing')), null);
for (const side of ['prior', 'current']) {
    for (const revenue of [null, 0, -1, NaN, Infinity]) {
        assert.equal(split({ ...matched, [side]: { ...matched[side], revenue } }), null);
    }
    for (const operatingIncome of [null, undefined, NaN, -Infinity]) {
        assert.equal(split({ ...matched, [side]: { ...matched[side], operatingIncome } }), null);
    }
}
assert.equal(split(pair(Number.MIN_VALUE, 1, 100, 4)), null);
assert.equal(split(pair(1, 1e20, 2, 1)), null, 'Catastrophic cancellation misses the reported dollar');
const facts = quarterFacts();
facts.facts['us-gaap'].OperatingIncomeLoss.units.USD[0].start = '2025-07-01';
assert.equal(split(parseSecCompanyFacts(facts, source).quarterly), null, 'Cumulative income cannot fill a quarter');

const view = {};
const requireModule = createRequire(import.meta.url);
const { outputText } = ts.transpileModule(readFileSync('src/components/v9/V10110OperatingProfit.tsx', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});
new Function('require', 'exports', outputText)(id => {
    if (id.endsWith('.module.css')) return { default: {} };
    if (id.startsWith('@/')) return load('src/' + id.slice(2) + '.ts');
    return requireModule(id);
}, view);
const render = quarterly => renderToStaticMarkup(createElement(view.V10110OperatingProfit, { quarterly }));
const chart = render(example);
assert.match(chart, /Down \$2M.*Year ago.*\$20M.*Sales.*\+\$4M.*Margin.*-\$6M.*Current.*\$18M/);
assert.match(chart, /\$100,000,000.*\$20,000,000.*\$120,000,000.*\$18,000,000.*\+\$4,000,000.00.*-\$6,000,000.00/);
assert.match(render(pair(3, 1, 5, 1)), /No change.*\+\$0\.67.*-\$0\.67/);
assert.doesNotMatch(render(pair(100, 0, 80, 0)), /NaN|Infinity|-\$0/);
assert.equal(render(read('missing')), '');
assert.equal(render(pair(100, 10, 120, null)), '');
assert.equal(render(pair(0, 10, 120, 8)), '');
console.log('V10.110 operating profit arithmetic, SEC periods, gaps and accessible values passed.');
