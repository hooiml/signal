import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { filingFixture, original, revised, next } from '../qa/v1072-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { listingVisitReading, listingVisitChanges, previousListingVisit, recordListingVisit,
    listingVisitKey, readListingVisits } = load('src/lib/research/v10-listing-visit.ts');
const now = Date.parse('2026-01-05T10:00:00Z');
const day = 86400000;
function reading(stage, offset, overrides = {}) {
    const time = now + offset * day;
    const response = filingFixture(new Date(time).toISOString(), stage);
    Object.assign(response.data.fundamentals.history[0], overrides);
    return listingVisitReading(parseResearchSnapshotResponse(response), true, time + 1000, null);
}
const stored = new Map();
const storage = { getItem: key => stored.get(key) ?? null, setItem: (key, raw) => stored.set(key, raw) };
const first = reading('original', 0);
recordListingVisit(storage, first);
const baseline = previousListingVisit(storage, first, now + day);
assert.deepEqual(baseline.annual.revenueFiling, { cik: '0000320193', accession: original });
assert.doesNotMatch(stored.get(listingVisitKey), /https:|sourceUrl/);
assert.equal(previousListingVisit(storage, { ...first, symbol: 'MSFT' }, now + day), null);
const chart = filingFixture(first.fetchedAt, 'original').data.chart;
const changes = (current, prior = baseline) => listingVisitChanges(prior, current, chart);
const revision = reading('revision', 1);
const period = reading('next', 2);
const result = changes(revision);
assert.deepEqual(result.annual.moves, []);
assert.equal(result.filing.kind, 'revision');
assert.equal(result.filing.before.amount, 1000);
assert.equal(result.filing.after.amount, 1020);
assert.equal(result.filing.before.observedAt, first.visitedAt);
assert.equal(result.filing.after.observedAt, revision.visitedAt);
assert.equal(changes(period, revision).filing.kind, 'period');
assert.equal(changes(reading('unchanged', 1)).filing.kind, 'unchanged');
assert.equal(changes(reading('original', 1)).filing, null);
assert.equal(changes({ ...revision, symbol: 'MSFT' }), null);
assert.equal(changes({ ...revision, visitedAt: first.visitedAt }), null);
assert.equal(changes(reading('revision', 1, { annualRevenue: 0 })).filing.after.amount, 0);
const conflicts = [
    [reading('conflict', 1, { annualRevenue: 1100 }), /same SEC accession/],
    [reading('next', 2, { annualRevenueAccession: original }), /same SEC accession/],
    [reading('next', 2, { sourceUrl: 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000000001.json' }), /SEC issuer changed/],
    [reading('next', 2, { sourceUrl: 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000000001.json',
        annualRevenuePeriodStart: undefined }), /SEC issuer changed/],
    [reading('next', 2, { annualRevenuePeriodStart: '2024-06-30' }), /revenue periods overlap/],
    [reading('next', 2, { annualRevenuePeriodStart: '2024-06-30', annualRevenueAccession: undefined }), /revenue periods overlap/],
    [reading('revision', 1, { annualRevenuePeriodStart: '2023-07-02', annualRevenue: 1100 }), /revenue periods overlap/],
];
for (const [current, reason] of conflicts) {
    const compared = changes(current);
    assert.equal(compared.annual, null);
    assert.equal(compared.filing.kind, 'gap');
    assert.match(compared.filing.reason, reason);
    assert.equal(compared.annualGap, compared.filing.reason);
}
for (const current of [
    reading('missing', 1), reading('revision', 1, { sourceUrl: 'https://example.org/CIK0000320193.json' }),
    reading('revision', 1, { sourceUrl: 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000000001.json' }),
    reading('revision', 1, { annualRevenuePeriodStart: '2023-07-02' }),
    reading('revision', 1, { annualRevenuePeriodStart: '2023-08-05' }),
    reading('revision', 1, { annualRevenuePeriodStart: undefined }),
    { ...revision, fetchedAt: first.fetchedAt }, { ...revision, annual: null },
    { ...revision, fetchedAt: new Date(now - day).toISOString() },
]) assert.equal(changes(current).filing.kind, 'gap');
for (const revenueFiling of [undefined, { cik: '../', accession: original }, { cik: '0000320193', accession: 'bad' }]) {
    const [legacy] = readListingVisits(JSON.stringify([{ ...first, annual: { ...first.annual, revenueFiling } }]), now + day);
    assert.equal(legacy.annual.revenue, 1000);
    assert.equal(legacy.annual.revenueFiling, undefined);
    assert.equal(changes(revision, legacy).filing.kind, 'gap');
    assert.equal(changes(period, legacy).annual.newPeriod, true);
    assert.deepEqual(changes(period, legacy).annual.moves.find(move => move.key === 'revenue'),
        { key: 'revenue', from: 1000, to: 1100 });
}
recordListingVisit(storage, { ...revision, annual: null });
const retained = previousListingVisit(storage, first, now + 2 * day);
assert.equal(changes(period, retained).filing.before.observedAt, first.visitedAt);

const requireModule = createRequire(import.meta.url);
const view = {};
const source = readFileSync('src/components/v9/V10ResearchChanges.tsx', 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } });
new Function('require', 'exports', outputText)(id => {
    if (id.startsWith('@/')) return load('src/' + id.slice(2) + '.ts');
    if (id.endsWith('.module.css')) return {};
    if (id === './V10ResearchQuestions') return { V10ResearchQuestions: () => null };
    if (id === './V1086QuarterlyQuestions') return { V1086QuarterlyQuestions: () => null };
    if (id === './V10ResearchInbox') return { V10ResearchInbox: () => null };
    return requireModule(id);
}, view);
const render = (current, previous = baseline) => renderToStaticMarkup(createElement(view.V10ResearchChanges, {
    visit: { previous, current, comparison: changes(current, previous), available: true }, showAnnual: true,
    snapshot: { market: current.market, symbol: current.symbol }, assessmentTime: now,
    showEarnings: false, financialsHref: '/v10?tab=financials', technicalsHref: '/v10?tab=technicals',
}));
const html = render(revision);
assert.match(html, /Revised revenue for the same period.*USD 1,000.*USD 1,020/s);
assert.match(html, /Previous SEC filing.*Current SEC filing/s);
assert.doesNotMatch(html, /No material changes/);
const later = render(period, revision);
assert.match(later, /New annual reporting period.*2024-06-30.*2025-06-30/s);
for (const [markup, a, b] of [[html, original, revised], [later, revised, next]]) {
    assert.equal(markup.match(/https:\/\/www.sec.gov\/Archives/g).length, 2);
    for (const accession of [a, b]) assert.ok(markup.includes('https://www.sec.gov/Archives/edgar/data/320193/'
        + accession.replaceAll('-', '') + '/' + accession + '-index.html'));
}
assert.match(render(reading('unchanged', 1)), /Different filing, unchanged revenue/);
for (const [current, reason] of conflicts) {
    const markup = render(current);
    assert.match(markup, reason);
    assert.doesNotMatch(markup, /New annual reporting period|Annual figures changed|Revised revenue|v10-revenue-filings/);
}
assert.match(render(reading('missing', 1)), /Coverage.*SEC accession/s);
console.log('V10.72 revenue filing comparisons, coverage and SEC links passed.');
