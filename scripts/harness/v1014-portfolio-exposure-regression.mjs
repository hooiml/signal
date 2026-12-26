import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { researchReadFixture } from './research-read-fixture.mjs';

const { load } = researchReadFixture();
const { reconcilePortfolioHoldings } = load('src/lib/portfolio/holdings.ts');
const factors = load('src/lib/research/factor-exposure.ts');
const fileName = 'src/components/v9/V9FactorExposureBar.tsx';
const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});
const component = {};
new Function('require', 'exports', outputText)(id => {
    if (id === 'react/jsx-runtime') return runtime;
    if (id === '@/lib/research/factor-exposure') return factors;
    assert.ok(id.endsWith('.module.css'), id);
    return { default: new Proxy({}, { get: (_, key) => key }) };
}, component);

const factor = 'consumer-demand';
const holding = (symbol, currency = 'USD', accountLabel = 'Core') =>
    ({ symbol, currency, accountLabel, market: currency === 'USD' ? 'US' : 'MY', quantity: 1, averageCost: 9 });
const holdings = [holding('A'), holding('B'), holding('C'), holding('D'), holding('E'),
    holding('A', 'MYR'), holding('A', 'USD', 'Separate')];
const record = (row, direction, materiality = 'high') => ({
    ...row, factorAssumptions: { assumptions: direction ? [{ factor, direction, materiality }] : [] },
});
const records = [record(holdings[0], 'benefits-when-rises'), record(holdings[1], 'harmed-when-rises', 'low'),
    record(holdings[2]), record(holdings[3], 'mixed'), record(holdings[5], 'mixed')];
const quotes = new Map([['US:A', { price: 60, currency: 'USD' }], ['US:B', { price: 25, currency: 'USD' }],
    ['US:C', { price: 15, currency: 'USD' }], ['MY:A', { price: 900, currency: 'MYR' }]]);
const groups = prices => factors.buildPortfolioFactorExposure(reconcilePortfolioHoldings({ holdings }, records, prices));
const render = (group, highOnly = false) =>
    renderToStaticMarkup(createElement(component.V9FactorExposureBar, { group, factor, highOnly }));
const core = groups(quotes).filter(group => group.accountLabel === 'Core');
const usd = core.find(group => group.currency === 'USD');
const all = render(usd);
assert.match(all, /aria-label="Consumer demand · Core · USD"/);
assert.match(all, /\$85\.00 of \$100\.00 · 85% of priced value · 3\/5 holdings/);
assert.match(all, /Benefits · 1 holding · \$60\.00 \(60%\)/);
assert.match(all, /Mixed · 1 holding · 1 unpriced/);
assert.match(all, /No assessment · 2 holdings · \$15\.00 \(15%\) · 1 unpriced/);
assert.deepEqual(all.match(/flex-grow:\d+/g), ['flex-grow:6000', 'flex-grow:2500', 'flex-grow:1500']);
const high = render(usd, true);
assert.match(high, /60% of priced value · 2\/5 holdings/);
assert.match(high, /Below high materiality · 1 holding · \$25\.00 \(25%\)/);
assert.doesNotMatch(high, /Harmed/);
assert.match(render(core.find(group => group.currency === 'MYR')), /900\.00 · 100% of priced value · 1\/1 holding/);
const renderCore = prices => render(groups(prices).find(group => group.accountLabel === 'Core' && group.currency === 'USD'));
const counts = renderCore(new Map());
assert.match(counts, /3\/5 holdings/);
assert.doesNotMatch(counts, /priced value|NaN|Infinity|\$/);
assert.deepEqual(counts.match(/flex-grow:\d+/g), ['flex-grow:1', 'flex-grow:1', 'flex-grow:1', 'flex-grow:2']);
const partial = renderCore(new Map([['US:C', { price: 15, currency: 'USD' }], ['US:A', { price: 0, currency: 'USD' }]]));
assert.match(partial, /Covered \$0\.00 of \$15\.00 · 0% of priced value · 3\/5 holdings/);
assert.match(partial, /Benefits · 1 holding · \$0\.00 \(0%\)/);
assert.match(partial, /Harmed · 1 holding · 1 unpriced/);
const smallGap = renderCore(new Map(quotes).set('US:C', { price: 0.01, currency: 'USD' }));
assert.match(smallGap, /&gt;99% of priced value/);
assert.match(smallGap, /No assessment · 2 holdings · \$0\.01 \(&lt;1%\)/);
console.log('Portfolio exposure bars passed for separate accounts and currencies, coverage gaps, filters and count fallback.');
