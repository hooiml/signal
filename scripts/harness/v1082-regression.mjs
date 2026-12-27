import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { load, parseSecCompanyFacts, source } from './v1063-fixture.mjs';
import { trendFacts, trendFixture } from './v1082-fixture.mjs';

const { quarterlyChanges } = load('src/lib/research/v1082-quarterly-trend.ts');
const { parseResearchSnapshotResponse: parse } = load('src/lib/research/snapshot-input.ts');
const fetchedAt = '2026-12-01T00:00:00Z';
const sample = state => parse(trendFixture(fetchedAt, state));
const read = (edit = () => {}) => {
    const input = trendFacts();
    const gaap = input.facts['us-gaap'];
    edit(gaap.Revenues.units.USD, gaap.OperatingIncomeLoss.units.USD, gaap);
    return parseSecCompanyFacts(input, source).quarterlyTrend;
};
const full = sample('full');
const trend = full.quarterlyTrend;
const slots = trend.quarters;
assert.deepEqual(read((r, o) => { r.reverse(); o.reverse(); }), trend);
assert.equal(trend.through, '2026-06-30');
assert.deepEqual(slots.map(slot => [slot.fiscalYear, slot.fiscalPeriod, slot.comparison.current.end]), [
    [2026, 'Q1', '2025-09-30'], [2026, 'Q2', '2025-12-31'], [2026, 'Q3', '2026-03-31'], [2026, 'Q4', '2026-06-30'],
]);
assert.deepEqual(slots[3].comparison.current, full.quarterly.current);
assert.equal(slots[3].comparison.prior.revenue, 310); // Restated in the same 10-K.
assert.equal(slots[1].comparison.prior.revenue, 250); // Original 10-Q.
const changes = slot => quarterlyChanges(slot.comparison);
const rounded = value => value === null ? null : Number(value.toFixed(2));
assert.deepEqual(slots.map(slot => Object.values(changes(slot)).map(rounded)),
    [[-10, 5], [28, 5], [0, -10], [22.58, 5]]);
const rollover = sample('rollover').quarterlyTrend;
assert.deepEqual(rollover.quarters.map(slot => [slot.fiscalYear, slot.fiscalPeriod]),
    [[2026, 'Q2'], [2026, 'Q3'], [2026, 'Q4'], [2027, 'Q1']]);
assert.deepEqual(changes(rollover.quarters[3]), { sales: 10, margin: -20 });
const gaps = sample('gaps');
assert.equal(gaps.quarterly, undefined);
assert.equal(gaps.quarterlyTrend.through, '2026-06-30');
assert.deepEqual(gaps.quarterlyTrend.quarters.map(changes), [
    { sales: -10, margin: null }, { sales: null, margin: null },
    { sales: 0, margin: -10 }, { sales: null, margin: null },
]);
assert.equal(sample('legacy').quarterlyTrend, undefined);
assert.equal(parseSecCompanyFacts(trendFacts(), source.replace('1.json', '2.json')).quarterlyTrend, undefined);
for (const patch of [
    { start: '2025-07-01' }, { dimensions: {} }, { fp: 'Q3' }, { fy: 2025 }, { cik: 2 },
    { filed: '2099-01-01' }, { accn: 'bad' }, { val: Infinity },
]) assert.equal(read(r => Object.assign(r[0], patch)).quarters[1].comparison, null, JSON.stringify(patch));
assert.equal(read(r => r.push({ ...r[0], val: 999 })).quarters[1].comparison, null);
assert.equal(read((r, _, g) => { g.Revenues.units.EUR = [r.shift()]; }).quarters[1].comparison, null);
assert.equal(read((r, _, g) => { g.SalesRevenueNet = { units: { USD: r.splice(1, 1) } }; }).quarters[1].comparison.prior, null);
assert.equal(read(r => { r[4].start = '2026-01-01'; }).quarters[3].comparison, null);
assert.equal(read(r => { r[6].accn = '0000000001-26-000009'; }).quarters[3].comparison, null);
assert.equal(read(r => r.splice(9, 1)).quarters[2].comparison, null, 'Nine-month total cannot fill Q3');
assert.equal(read((_, o) => { o[0].start = '2025-07-01'; }).quarters[1].comparison.current.operatingIncome, null);
assert.deepEqual(changes(read(r => { r[1].val = 0; }).quarters[1]), { sales: null, margin: null });
assert.deepEqual(changes(read(r => { r[0].val = 0; }).quarters[1]), { sales: -100, margin: null });
const amended = read(r => r.push({ ...r[0], val: 300, form: '10-Q/A', filed: '2026-02-06', accn: '0000000001-26-000009' }));
assert.deepEqual(changes(amended.quarters[1]), { sales: 20, margin: null });
for (const accn of ['0000000001-26-000009', '0000000001-26-000002']) {
    const conflict = read(r => r.push({ ...r[0], fy: 2025, val: 9, form: '10-Q/A', filed: '2026-02-08', accn }));
    assert.equal(conflict.quarters[1].comparison, null, 'A newer filing cannot inherit an older fiscal year label');
}

for (const edit of [
    t => { t.through = '2026-03-31'; }, t => t.quarters.pop(), t => t.quarters.reverse(),
    t => { t.quarters[0].fiscalYear = 2024; }, t => { t.quarters[0].comparison.cik = '0000000002'; },
    t => { t.quarters[1].comparison.current.revenue = NaN; }, t => { t.quarters[1].comparison.currency = 'EUR'; },
    t => { t.quarters[1].comparison.prior.start = '2024-07-01'; }, t => { t.quarters[2].comparison.current.accession = '../'; },
    t => { t.quarters[3].comparison.current.form = '10-Q'; }, t => { t.quarters[3] = null; },
    t => { t.quarters[3].comparison.prior.revenue = 400; },
    t => { t.quarters[3].comparison.current.revenue = 10; },
    t => { t.quarters[3].comparison.current.netIncome = 100; },
    t => { t.quarters[3].comparison.prior = null; },
    t => { t.quarters[1].comparison.cashComparison = {}; },
]) {
    const response = JSON.parse(JSON.stringify(trendFixture(fetchedAt)));
    edit(response.data.quarterlyTrend);
    const parsed = parse(response);
    assert.equal(parsed.quarterlyTrend, undefined);
    assert.deepEqual(parsed.quarterly, full.quarterly);
    assert.deepEqual(parsed.fundamentals, full.fundamentals);
}

// Exercise the actual snapshot builder without executing any provider request.
const { load: offline } = isolatedSnapshot();
let calls = 0;
offline('src/lib/research/sec-edgar.ts').fetchSecFundamentals = async () => {
    calls++;
    return parseSecCompanyFacts(trendFacts(), source);
};
offline('src/lib/research/yahoo-research.ts').fetchYahooResearch = async () => ({
    ...full.quote, chart: full.chart, technicals: full.technicals, history: { observations: [] },
});
offline('src/lib/research/security-classification.ts').getSecurityClassification = async () => full.quote.classification;
const data = await offline('src/lib/research/snapshot.ts').getResearchSnapshot('AAPL', 'US', undefined, false);
assert.equal(calls, 1);
assert.deepEqual(parse({ success: true, data }).quarterlyTrend, trend);
assert.deepEqual(data.fundamentals, full.fundamentals);
assert.deepEqual(data.quarterly, full.quarterly);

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
const render = trend => renderToStaticMarkup(createElement(view.V1082QuarterlyTrend, { trend }));
assert.match(render(trend), /Q1 .*FY2026.*Q4 .*FY2026.*-10%.*\+28%.*0%.*\+22.58%.*\+5 pp.*-10 pp/s);
assert.equal(render(gaps.quarterlyTrend).match(/aria-label="Unavailable"/g).length, 5);
assert.doesNotMatch(render(undefined), /<table/);
console.log('V10.82 fiscal trend, signed changes, gaps, snapshot and rendering checks passed.');
