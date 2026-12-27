import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { load } from './v1063-fixture.mjs';
import { trendFixture } from './v1082-fixture.mjs';

const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const fixture = state => trendFixture('2026-12-01T00:00:00Z', state);
const trend = state => parseResearchSnapshotResponse(fixture(state)).quarterlyTrend;
const view = {};
const requireModule = createRequire(import.meta.url);
const { outputText } = ts.transpileModule(readFileSync('src/components/v9/V1082QuarterlyTrend.tsx', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
});
new Function('require', 'exports', outputText)(id => {
    if (id.endsWith('.module.css')) return { default: {} };
    if (id.startsWith('@/')) return load('src/' + id.slice(2) + '.ts');
    return requireModule(id);
}, view);
const render = (component, props) => renderToStaticMarkup(createElement(component, { symbol: 'AAPL', ...props }));
const evidence = (slot, metric) => render(view.QuarterEvidence, { slot, metric, onClose() {} });
const full = trend('full');
const gaps = trend('gaps');
const chart = render(view.V1082QuarterlyTrend, { trend: gaps });
assert.equal(chart.match(/aria-haspopup="dialog"/g).length, 8);
assert.match(chart, /aria-label="Sales growth, Q3 FY2026, 0%"/);
assert.match(chart, /aria-label="Operating margin change, Q1 FY2026, Unavailable"/);
assert.doesNotMatch(chart, /<dialog|sec.gov|USD /);
assert.doesNotMatch(render(view.V1082QuarterlyTrend, { trend: trend('legacy') }), /<button/);

const zero = evidence(full.quarters[2], 'sales');
assert.match(zero, /AAPL · Q3 FY2026.*Sales growth · 0%/);
assert.match(zero, /\(330 − 330\) ÷ 330 × 100 = 0%/);
assert.match(zero, /2026-01-01 to 2026-03-31.*USD 330.*2025-01-01 to 2025-03-31.*USD 330/);
assert.equal(zero.match(/<a /g).length, 1);
assert.match(zero, /Both periods · 10-Q filed 2026-05-06/);
assert.match(evidence(full.quarters[3], 'sales'), /USD 380.*USD 310.*Both periods · 10-K filed 2026-08-14/);
const margin = evidence(full.quarters[1], 'margin');
assert.match(margin, /\(48 ÷ 320 − 25 ÷ 250\) × 100 = \+5 pp/);
assert.match(margin, /USD 320.*USD 48.*USD 250.*USD 25/);
assert.deepEqual([...margin.matchAll(/href="([^"]+)"/g)].map(match => match[1]), [
    'https://www.sec.gov/Archives/edgar/data/1/000000000126000002/0000000001-26-000002-index.html',
    'https://www.sec.gov/Archives/edgar/data/1/000000000125000002/0000000001-25-000002-index.html',
]);
assert.match(evidence(trend('rollover').quarters[3], 'margin'), /Q1 FY2027.*-20 pp.*Operating income · USD 0/);
assert.match(evidence(gaps.quarters[0], 'margin'), /Current operating income is unavailable.*USD 180.*USD 30/);
const missing = evidence(gaps.quarters[3], 'sales');
assert.match(missing, /snapshot lacks comparable evidence/);
assert.doesNotMatch(missing, /<a |USD|10-K|0%/);

const edited = edit => {
    const input = fixture('full');
    edit(input.data.quarterlyTrend.quarters[1].comparison);
    return parseResearchSnapshotResponse(input).quarterlyTrend.quarters[1];
};
const noPrior = evidence(edited(pair => { pair.prior = null; }), 'sales');
assert.match(noPrior, /comparable year-ago quarter is unavailable.*USD 320/);
assert.equal(noPrior.match(/<a /g).length, 1);
assert.match(evidence(edited(pair => { pair.prior.operatingIncome = null; }), 'margin'), /Year-ago operating income is unavailable/);
const noBase = edited(pair => { pair.prior.revenue = 0; });
for (const metric of ['sales', 'margin']) {
    assert.match(evidence(noBase, metric), /Unavailable.*Year-ago sales must be positive.*USD 0/);
}
const noSales = edited(pair => { pair.current.revenue = 0; });
assert.match(evidence(noSales, 'sales'), /Sales growth · -100%/);
assert.match(evidence(noSales, 'margin'), /Current sales must be positive/);
console.log('V10.89 quarterly evidence, calculations, filing links and gaps passed.');
