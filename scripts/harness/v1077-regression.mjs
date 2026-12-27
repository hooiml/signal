import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { load } from './v1063-fixture.mjs';
import { trendFixture } from './v1077-fixture.mjs';

const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { quarterTrend } = load('src/lib/research/v1077-quarter-trend.ts');
const fetchedAt = '2026-09-12T00:00:00Z';
const now = Date.parse(fetchedAt);
const read = state => parseResearchSnapshotResponse(trendFixture(fetchedAt, state));
function trend(edit = () => {}, state) {
    const snapshot = read(state);
    const { quarterly, fundamentals: f } = snapshot;
    edit(quarterly, ...f.history, f);
    return quarterTrend(snapshot, now);
}

const result = trend();
assert.deepEqual(result.sales, { quarter: 28, annual: -20, direction: 'Reversal' });
assert.deepEqual(result.margin, { quarter: 5, annual: 2, direction: 'Both up' });
assert.deepEqual(trend((q, row, prior, f) => f.history.reverse()), result);
const revised = trend(undefined, 'revised');
assert.equal(revised.year.accession, revised.lastYear.accession);
assert.deepEqual(revised.sales, { quarter: 28, annual: 25, direction: 'Both up' });
assert.deepEqual(revised.margin, { quarter: 5, annual: -2, direction: 'Reversal' });
const q4 = trend(undefined, 'q4');
assert.deepEqual(q4.sales, { quarter: 22.58, annual: 20, direction: 'Both up' });
assert.deepEqual(q4.margin, { quarter: 5, annual: -2, direction: 'Reversal' });
for (const state of ['missing', 'definition', 'ambiguous', 'conflict']) assert.ok(trend(undefined, state).issue, state);
for (const row of [0, 1]) assert.ok(trend((q, current, prior) => {
    [current, prior][row].annualRevenueAccession = '0000000001-26-000004';
}, 'q4').issue);
for (const edit of [
    q => { q.current.filed = '2026-02-30'; }, q => { q.prior.end = '2023-12-31'; },
    q => { q.current.filed = '2026-10-01'; }, q => { q.prior.accession = q.current.accession; },
    q => { q.cik = '0000000002'; }, q => { q.operatingCashYtd = null; q.fiscalPeriod = 'Q1'; },
    (q, row) => { row.annualRevenuePeriodStart = '2024-07-02'; },
    (q, row) => { row.annualRevenueAccession = q.prior.accession; },
    (q, row) => { row.annualRevenue = 1234; }, (q, row) => { row.comparableAnnual = false; },
    (q, row) => { row.comparisonPeriod = '2023-06-30'; },
    (q, row, prior) => { prior.annualRevenue = 800; },
    (q, row, prior, f) => { f.revenueGrowthPercent = 20; },
    (q, row, prior) => { prior.annualRevenuePeriodStart = '2023-02-29'; },
    (q, row, prior) => { prior.annualRevenuePeriodStart = '2023-09-01'; },
    (q, row, prior) => { prior.annualRevenueAccession = '../escape'; },
    (q, row, prior) => { delete prior.annualRevenueConcept; },
    (q, row, prior) => { delete prior.sourceUrl; },
    (q, row, prior) => { prior.currency = 'EUR'; }, (q, row, prior) => { prior.source = 'Yahoo Finance'; },
    (q, row, prior, f) => { f.history.push({ ...prior, annualRevenue: 950 }); },
    (q, row, prior, f) => { f.history.push({ ...row, reportingPeriod: '2024-12-31' }); },
    (q, row, prior, f) => { f.history.pop(); },
]) assert.ok(trend(edit).issue, String(edit));
assert.ok(quarterTrend(read(), now - 86400000).issue);
assert.deepEqual(trend(undefined, 'partial').margin, { quarter: null, annual: 2, direction: null });
assert.equal(trend(undefined, 'partial').sales.direction, 'Reversal');
assert.deepEqual(trend((q, row) => { row.operatingMarginPercent = 30; }).margin,
    { quarter: 5, annual: null, direction: null });
assert.deepEqual(trend(q => { q.current.revenue = 200; }).sales, { quarter: -20, annual: -20, direction: 'Both down' });
assert.equal(trend(q => { q.current.operatingIncome = -32; }).margin.quarter, -20);
assert.equal(trend(q => { q.current.operatingIncome = 31.999; }).margin.direction, null);
assert.equal(trend(q => { q.current.revenue = 250; }).sales.direction, null);
for (const edit of [q => { q.prior.revenue = 0; }, (q, row, prior) => { prior.annualRevenue = 0; },
    q => { q.prior.revenue = Number.MIN_VALUE; }]) {
    const gap = trend(edit);
    assert.equal(gap.sales.direction, null);
    assert.equal(gap.margin.direction, null);
}

// Render the guest component offline, keeping the original table in its own region.
const requireModule = createRequire(import.meta.url);
function component(name) {
    const view = {};
    const source = readFileSync('src/components/v9/' + name + '.tsx', 'utf8');
    const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } });
    new Function('require', 'exports', outputText)(id => {
        if (id.startsWith('@/')) return load('src/' + id.slice(2) + '.ts');
        if (id.endsWith('.module.css')) return {};
        if (id.startsWith('./')) return component(id.slice(2));
        return requireModule(id);
    }, view);
    return view;
}
const view = component('V1063Quarterly');
const render = state => renderToStaticMarkup(createElement(view.V1063Quarterly, { snapshot: read(state), now, fmtCompact: String }));
const [quarter, panel] = render().split('</section>');
assert.match(quarter, /Latest reported quarter.*320.*250.*15%.*10%/);
assert.equal(quarter.match(/<table>/g).length, 1);
assert.match(panel, /Sales growth.*Reversal.*\+28%.*-20%.*Operating margin.*Both up.*\+5 pp.*\+2 pp/);
assert.equal(panel.match(/https:\/\/www.sec.gov\/Archives/g).length, 4);
assert.match(render('partial'), /Operating margin<\/th><td>—<\/td><td>\+2 pp/);
assert.doesNotMatch(render('conflict'), /Reversal|Both up|Both down/);
assert.match(render('q4'), /Q4 and year ended.*2026-06-30 vs 2025-06-30/);
console.log('V10.77 quarterly and annual comparisons, evidence, revision gaps and guest markup passed.');
