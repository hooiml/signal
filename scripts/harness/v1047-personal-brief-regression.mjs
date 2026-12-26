import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { personalFixture } from './v1047-fixture.mjs';

const { load, record, holdings, calendar, batch, now, date, stamp } = personalFixture();
const { briefPersonalChanges } = load('src/components/v9/brief-personal.ts');
const summary = (row = record, imports = holdings, quotes = batch) =>
    briefPersonalChanges([row], imports, quotes, date(0), now);
const result = summary();
assert.deepEqual(result.changes.map(item => item.tab), ['holdings', 'financials', 'range', 'fx']);
assert.match(result.changes[0].title, /up 50.00%/);
assert.match(result.changes[1].reason, /Net income 800 → 450/);
assert.equal(result.changes[2].date, date(0));
assert.equal(result.changes[3].date, date(-2));
assert.doesNotMatch(JSON.stringify(result), /PRIVATE_|averageCost/);
const old = holdings.previous.holdings[0];
for (const previous of [undefined, holdings.snapshot, { ...holdings.previous, holdings: [] },
    ...[{ market: 'MY' }, { currency: 'MYR' }, { accountLabel: 'Other' }].map(change =>
        ({ ...holdings.previous, holdings: [{ ...old, ...change }] }))]) {
    assert.equal(summary(record, { ...holdings, previous }).quantities, 0);
}
assert.equal(summary(record, { ...holdings, snapshot: { ...holdings.snapshot, updatedAt: stamp(1) } }).quantities, 0);
const [last, first] = record.reviewHistory;
for (const reviewHistory of [[last], [first, last], [last, last], [{ ...last, reviewedAt: stamp(1) }, first],
    ...[{ symbol: 'MSFT' }, { currency: 'MYR' }, { period: first.reviewFinancials.period },
        { incomeStart: first.reviewFinancials.period.slice(0, 4) + '-12-23' },
        { incomeStart: last.reviewFinancials.period.slice(0, 4) + '-01-03' },
        { income: null, incomeStart: null }].map(change =>
        [{ ...last, reviewFinancials: { ...last.reviewFinancials, ...change } }, first])]) {
    assert.equal(summary({ ...record, reviewHistory }).annual, 0);
}
const improved = summary({ ...record, reviewHistory: [
    { ...last, reviewFinancials: { ...last.reviewFinancials, income: 900 } }, first] });
assert.equal(improved.annual, 1);
assert.ok(!improved.changes.some(item => item.tab === 'financials'));
for (const targetBuyZone of ['MYR 90-100', 'about 90 to 100?', '90%', '-90–100', '']) {
    assert.equal(summary({ ...record, targetBuyZone }).ranges, 0);
}
assert.equal(summary({ ...record, updatedAt: stamp(0) }).ranges, 0);
assert.equal(summary(record, holdings, { status: 'error' }).ranges, 0);
assert.equal(briefPersonalChanges([record], holdings, batch, date(5), now).ranges, 0);
assert.ok(!summary({ ...record, targetBuyZone: '90-110' }).changes.some(item => item.tab === 'range'));
assert.equal(summary({ ...record, factorAssumptions: { assumptions: [
    { ...record.factorAssumptions.assumptions[0], evidenceDate: date(1) }] } }).fx, 0);

const fileName = 'src/components/v9/BriefAttention.tsx';
const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), { fileName, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
} });
const component = {};
const require = createRequire(import.meta.url);
new Function('require', 'exports', outputText)(id => {
    if (id.endsWith('.module.css')) return {};
    if (id.startsWith('@/')) return load('src/' + id.slice(2) + '.ts');
    if (id.startsWith('./')) return load('src/components/v9/' + id.slice(2) + '.ts');
    return require(id);
}, component);
const { V9Navigation, workspaceHref } = load('src/components/v9/v9-navigation.ts');
const href = (view, params) => workspaceHref(view, { market: 'US', mode: 'standard', enableSocial: false }, params, '/v10');
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
function render(overrides = {}, data = calendar) {
    return renderToStaticMarkup(createElement(V9Navigation.Provider, { value: href }, createElement(component.BriefAttention, {
        records: [record], market: 'US', access: 'owner', day, utcDay: date(0), holdings, quoteBatch: batch,
        evidence: { saved: [record], reviews: new Map(), calendar: { data }, filings: {} },
        alerts: { status: 'idle', data: null }, ...overrides,
    })));
}
const html = render();
assert.match(html, /7 highlights/);
assert.match(html, /Estimates within saved windows for 1 of 1/);
assert.match(html, /Thesis reviews due · 1 of 1/);
assert.match(html, /ticker=AAPL&amp;tab=financials#v10-financial-evidence/);
assert.match(html, /ticker=AAPL&amp;tab=overview#v10-entry-guardrail/);
assert.match(html, /ticker=AAPL&amp;tab=holdings#research-holdings-title/);
assert.doesNotMatch(html, /PRIVATE_/);
const noQuotes = render({ quoteBatch: { status: 'error' } });
assert.ok(noQuotes.includes('ticker=AAPL&amp;discover=calendar&amp;calendarDate=' + date(10)));
assert.doesNotMatch(render({}, { ...calendar, generatedAt: stamp(-1) }), /Estimates within|Estimated earnings/);
assert.doesNotMatch(render({ holdings: null }), /Estimated earnings|Imported units up/);
for (const overrides of [{ market: 'MY' }, { access: 'guest' }, { access: 'checking' }, { quoteBatch: undefined }]) {
    assert.doesNotMatch(render(overrides), /Personal coverage|Annual figures|Imported units|Opened inside|USD\/MYR|Estimated earnings/);
}
console.log('V10.47 personal brief passed for dated comparisons, coverage, listing links, missing evidence and access isolation.');
