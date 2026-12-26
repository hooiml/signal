import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { earningsFixture } from '../qa/v1057-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { earningsReview } = load('src/lib/research/v1057-earnings.ts');
const { earningsExample } = load('src/lib/research/earnings-example.ts');
const { importEarnings } = load('src/lib/research/earnings-import.ts');
const fetchedAt = '2026-03-12T00:00:00Z';
const now = Date.parse(fetchedAt);
const read = (market = 'US', before = false) => parseResearchSnapshotResponse(earningsFixture(fetchedAt, market, before));
const review = (edit, market) => {
    const snapshot = read(market);
    const f = snapshot.fundamentals;
    edit(f, ...f.history);
    return earningsReview(snapshot, now);
};

for (const market of ['US', 'MY']) {
    const before = earningsReview(read(market, true), now);
    assert.equal(before.end, '2024-06-30');
    assert.deepEqual(before.metrics.map(m => m.current), [8, 20, 100]);
    assert.deepEqual(before.metrics.map(m => m.change), [0, null, 0]);
    const snapshot = read(market);
    snapshot.fundamentals.history.reverse();
    const copy = structuredClone(snapshot);
    const after = earningsReview(snapshot, now);
    assert.deepEqual(snapshot, copy);
    assert.deepEqual([after.end, after.priorEnd, after.openingEnd], ['2025-06-30', '2024-06-30', '2023-06-30']);
    assert.deepEqual(after.metrics.map(m => [m.label, m.current, m.prior, m.change]), [
        ['Operating margin', -2, 8, -10], ['Revenue growth', 11.1, 20, -8.9], ['Cash conversion', 50, 100, -50],
    ]);
    assert.equal(earningsReview(snapshot, now - 15 * 60_000), null);
}

for (const edit of [
    f => f.history.splice(1, 1),
    (f, row, prior) => f.history.push(prior),
    (f, row, prior) => { prior.currency = 'MYR'; },
    (f, row, prior) => { prior.source = 'Yahoo Finance'; },
    (f, row) => { row.comparisonPeriod = '2024-09-30'; },
    (f, row) => { row.comparableAnnual = false; },
    f => { f.annualCurrencyMismatches = [{ reportingPeriod: '2024-12-31', currency: 'EUR', field: 'freeCashFlow', value: 12 }]; },
]) {
    const result = review(edit);
    assert.deepEqual(result.metrics.map(m => m.current), [-2, null, 50]);
    assert.deepEqual(result.metrics.map(m => m.change), [null, null, null]);
}
assert.equal(review(f => f.history.splice(0)), null);
assert.equal(review((f, row) => f.history.push(row)), null);
assert.equal(review(f => { f.reportingPeriod = '2026-06-30'; }), null);
assert.equal(review((f, row) => { row.operatingMarginPercent = 0; }).metrics[0].current, null);
assert.equal(review((f, row) => { f.operatingMarginPercent = row.operatingMarginPercent = 0; }).metrics[0].current, 0);
assert.equal(review((f, row) => { row.comparisonRevenue = 100; }).metrics[1].current, null);
assert.equal(review((f, row) => { f.revenueGrowthPercent = row.revenueGrowthPercent = 20; }).metrics[1].current, null);
assert.equal(review((f, row, prior) => { prior.annualRevenue = 0; }).metrics[1].current, null);
for (const edit of [
    (f, row) => { row.cashFlowInputs.capitalStart = '2024-08-01'; },
    (f, row) => { row.cashFlowInputs.operatingCashFlow++; },
    (f, row) => {
        Object.assign(row.cashFlowInputs, { operatingCashFlow: 50, capitalExpenditure: -100 });
        f.freeCashFlow = row.freeCashFlow = 150;
    },
    (f, row) => { row.netIncomePeriodStart = '2025-04-01'; },
    (f, row) => { f.annualNetIncome = row.annualNetIncome = -1; },
    (f, row) => { f.annualNetIncome = row.annualNetIncome = 0; },
]) assert.equal(review(edit).metrics[2].current, null);
assert.equal(review((f, row) => { f.freeCashFlow = row.freeCashFlow = 0; }, 'MY').metrics[2].current, 0);
assert.deepEqual(review((f, row) => { row.netIncomePeriodStart = '2025-04-01'; }).metrics.map(m => m.current),
    [null, null, null]);

// The only EPS comparisons remain dated, matching receipts in the optional local history.
const { receipts, listingId, asOf } = JSON.parse(earningsExample);
const [estimate, , report] = receipts;
const history = rows => importEarnings(JSON.stringify({ listingId, asOf, receipts: rows }), 'EXAMPLE', now).rows;
assert.equal(history([estimate]).length, 0);
assert.equal(history([report])[0].outcome, null);
assert.equal(history([report, { ...estimate, receivedAt: report.publishedAt }])[0].outcome, null);
assert.equal(history([report, { ...estimate, shareBasis: 'different shares' }])[0].outcome, null);
assert.equal(history([estimate, report])[0].outcome, 'beat');

const requireModule = createRequire(import.meta.url);
const view = { exports: {} };
const source = readFileSync('src/components/v9/V10EarningsHistory.tsx', 'utf8');
const { outputText, diagnostics } = ts.transpileModule(source, {
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
});
assert.deepEqual(diagnostics, []);
new Function('require', 'module', 'exports', outputText)(
    id => id.startsWith('@/') ? load(`src/${id.slice(2)}.ts`) : id.endsWith('.module.css') ? {} : requireModule(id),
    view, view.exports,
);
const render = (current, snapshot = read()) => renderToStaticMarkup(createElement(view.exports.V10EarningsHistory, {
    snapshot, assessmentTime: now, earnings: { current, supported: snapshot.market === 'US' },
}));
const event = { displayDate: '2026-03-19', detail: 'Before market open · EPS forecast $1.30', source: 'Nasdaq earnings calendar' };
const estimated = render({ event, partial: true });
assert.match(estimated, /Estimated date .*2026-03-19.*Unconfirmed · Partial coverage · EPS forecast \$1\.30/);
assert.match(estimated, /Operating margin<strong>-2%<\/strong>-10\.00 pp from 8%/);
assert.match(estimated, /Revenue growth<strong>11\.1%<\/strong>-8\.90 pp from 20%/);
assert.match(estimated, /Cash conversion<strong>50%<\/strong>-50\.00 pp from 100%/);
assert.doesNotMatch(estimated, /Issuer release|\b(beat|miss|in line)\b/i);
assert.doesNotMatch(render({ event, failed: true }), /EPS forecast|2026-03-19/);
assert.match(render(null), /Checking estimated dates/);
assert.match(render({ event: null }), /No estimated date/);
const malaysia = render(null, read('MY'));
assert.match(malaysia, /Yahoo Finance · MYR/);
assert.doesNotMatch(malaysia, /Earnings JSON/);
const missing = read();
missing.fundamentals.history = [];
assert.match(render({ event }, missing), /Annual figures unavailable/);
console.log('V10.57 annual earnings preparation, changes and EPS evidence checks passed.');
