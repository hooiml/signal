import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { researchSnapshotFixture } from './research-read-fixture.mjs';

const { load } = isolatedSnapshot();
const { listingVisitReading, listingVisitChanges, readListingVisits, previousListingVisit, recordListingVisit, listingVisitKey,
    listingVisitLimit } = load('src/lib/research/v10-listing-visit.ts');
const nasdaq = 'Nasdaq earnings calendar';
const beforeTime = '2026-05-01T20:00:00Z';
const afterTime = '2026-05-06T20:00:00Z';

function snapshot(fetchedAt, period, values = {}) {
    const fixture = structuredClone(researchSnapshotFixture.data);
    const year = Number(period.slice(0, 4));
    const start = `${year}-01-01`;
    const row = {
        reportingPeriod: period, source: 'SEC EDGAR', currency: 'USD', annualRevenue: 1_000, annualNetIncome: -30,
        freeCashFlow: 30, netIncomePeriodStart: start, operatingMarginPercent: 20,
        cashFlowInputs: { operatingStart: start, capitalStart: start, operatingCashFlow: 80, capitalExpenditure: 50 },
        ...values,
    };
    return {
        ...fixture, fetchedAt,
        quote: { ...fixture.quote, observedAt: fetchedAt, price: 100 },
        fundamentals: { ...fixture.fundamentals, source: row.source, reportingPeriod: period, history: [row] },
        chart: {
            ...fixture.chart,
            provenance: { source: 'Yahoo Finance', currency: 'USD', splits: { dates: [],
                coverage: { startDate: '2026-02-01', endDate: '2026-05-06' } } },
        },
    };
}

const first = snapshot(beforeTime, '2024-12-31');
const next = snapshot(afterTime, '2025-12-31', {
    annualRevenue: 1_050, annualNetIncome: 30, operatingMarginPercent: 22.1,
    freeCashFlow: 28, cashFlowInputs: {
        operatingStart: '2025-01-01', capitalStart: '2025-01-01', operatingCashFlow: 78, capitalExpenditure: 50,
    },
});
next.quote.price = 103;
const visit = (reading, earnings, equity = true, now = Date.parse(reading.fetchedAt) + 30_000) =>
    listingVisitReading(reading, equity, now, earnings);
const firstEstimate = { date: '2026-05-20', source: nasdaq, timing: 'after-hours' };
const nextEstimate = { date: '2026-05-22', source: nasdaq, timing: 'pre-market' };
const previous = visit(first, firstEstimate);
const current = visit(next, nextEstimate);
const changes = (later = current, chart = next.chart, prior = previous) => listingVisitChanges(prior, later, chart);

assert.equal(changes().price.change, 3);
assert.equal(changes({ ...current, price: { ...current.price, value: 102.99 } }).price, null);
const sameQuoteTime = changes({ ...current, price: { ...current.price, observedAt: beforeTime } });
assert.equal(sameQuoteTime.price, null);
assert.equal(sameQuoteTime.priceGap, 'Different prices share the same observation time.');
assert.equal(changes({ ...current, price: { ...previous.price } }).priceGap, null);
assert.equal(changes({ ...current, price: { ...current.price, currency: 'MYR' } }).priceGap, 'Quote currencies differ.');
assert.match(changes(current, { ...next.chart, provenance: undefined }).priceGap, /Split coverage unavailable/);
const shortenedCoverage = structuredClone(next.chart);
shortenedCoverage.provenance.splits.coverage.startDate = '2026-05-02';
assert.equal(changes(current, shortenedCoverage).priceGap, 'Split coverage incomplete');
const differentChartCurrency = structuredClone(next.chart);
differentChartCurrency.provenance.currency = 'MYR';
assert.equal(changes(current, differentChartCurrency).priceGap, 'Split coverage unavailable');
const splitChart = structuredClone(next.chart);
splitChart.provenance.splits.dates.push('2026-05-04');
assert.equal(changes(current, splitChart).price, null);
assert.match(changes(current, splitChart).priceGap, /Split reported 2026-05-04/);
assert.equal(visit({ ...next, quote: { ...next.quote, observedAt: '2026-05-07T20:00:00Z' } }).price, null);

assert.equal(changes().annual.newPeriod, true);
assert.deepEqual(changes().annual.moves.map(move => move.key), ['revenue', 'income', 'flow', 'margin']);
const revision = snapshot(afterTime, '2024-12-31', { annualRevenue: 1_040, annualNetIncome: -30, operatingMarginPercent: 19.5 });
assert.equal(changes(visit(revision)).annual.newPeriod, false);
assert.deepEqual(changes(visit(revision)).annual.moves, []);
assert.equal(changes(visit(revision)).annualGap, null);
const multiYear = snapshot(afterTime, '2022-12-31');
const multiYearChange = changes(current, next.chart, visit({ ...multiYear, fetchedAt: beforeTime }));
assert.equal(multiYearChange.annual.newPeriod, true);
assert.deepEqual(multiYearChange.annual.moves, []);
assert.equal(multiYearChange.annualGap, 'No annual metrics could be matched across visits.');
const olderReading = changes(visit(first, undefined, true, Date.parse(afterTime) + 60_000), first.chart, current);
assert.equal(olderReading.price, null);
assert.equal(olderReading.annual, null);
assert.equal(olderReading.priceGap, 'The current provider response was retrieved earlier.');
assert.equal(olderReading.annualGap, olderReading.priceGap);
const sameRetrieval = changes({ ...current, fetchedAt: previous.fetchedAt });
assert.equal(sameRetrieval.priceGap, 'Different quote observations share the same retrieval time.');
assert.equal(sameRetrieval.annualGap, 'Different annual figures share the same retrieval time.');
const unchangedSnapshot = changes(visit(first, undefined, true, Date.parse(afterTime)));
assert.equal(unchangedSnapshot.priceGap, null);
assert.equal(unchangedSnapshot.annualGap, null);

function malaysiaReading(fetchedAt, period, revenue, flow) {
    const reading = snapshot(fetchedAt, period, {
        source: 'Yahoo Finance', currency: 'MYR', annualRevenue: revenue, freeCashFlow: flow, annualNetIncome: null, operatingMarginPercent: null,
    });
    reading.market = 'MY';
    reading.quote = { ...reading.quote, currency: 'MYR', observedAt: undefined };
    reading.fundamentals.source = 'Yahoo Finance';
    return visit(reading);
}

const revenueOnly = malaysiaReading(beforeTime, '2024-12-31', 1_000, null);
const cashFlowOnly = malaysiaReading(afterTime, '2024-12-31', null, 30);
const unmatched = changes(cashFlowOnly, next.chart, revenueOnly);
assert.equal(unmatched.priceGap, 'Dated quotes unavailable.');
assert.equal(unmatched.annualGap, 'No annual metrics could be matched across visits.');
assert.equal(unmatched.calendarCompared, false);
assert.equal(unmatched.annual.newPeriod, false);
assert.deepEqual(unmatched.annual.moves, []);
const unmatchedNextPeriod = changes(malaysiaReading(afterTime, '2025-12-31', null, 30), next.chart, revenueOnly);
assert.equal(unmatchedNextPeriod.annual.newPeriod, true);
assert.equal(unmatchedNextPeriod.annualGap, unmatched.annualGap);
assert.deepEqual(unmatchedNextPeriod.annual.moves, []);
const matchedRevenue = changes(malaysiaReading(afterTime, '2024-12-31', 1_010, 30), next.chart, revenueOnly);
assert.equal(matchedRevenue.annualGap, null);
assert.deepEqual(matchedRevenue.annual.moves, []);

const requireModule = createRequire(import.meta.url);
function loadView(name) {
    const view = { exports: {} };
    const viewSource = readFileSync(new URL(`../../src/components/v9/${name}.tsx`, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(viewSource, {
        compilerOptions: { target: ts.ScriptTarget.ES2017, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    });
    new Function('require', 'module', 'exports', outputText)(id => {
        if (id.startsWith('@/')) return load(`src/${id.slice(2)}.ts`);
        if (id.endsWith('.module.css')) return {};
        if (id === './v9-navigation') return load('src/components/v9/v9-navigation.ts');
        if (id.startsWith('./')) return loadView(id.slice(2));
        return requireModule(id);
    }, view, view.exports);
    return view.exports;
}
const { V10ResearchChanges } = loadView('V10ResearchChanges');
const renderChanges = (comparison, baseline = revenueOnly, latest = cashFlowOnly) => renderToStaticMarkup(createElement(V10ResearchChanges, {
    visit: { previous: baseline, current: latest, available: true, comparison },
    snapshot: { ...next, symbol: latest.symbol, market: latest.market }, assessmentTime: Date.parse(afterTime),
    technicalsHref: '/v10?tab=technicals', financialsHref: '/v10?tab=financials', showAnnual: true, showEarnings: latest.market === 'US',
}));
assert.match(renderChanges(unmatched), /Comparable readings are unavailable for these visits/);
assert.doesNotMatch(renderChanges(unmatched), /No material changes/);
assert.match(renderChanges(matchedRevenue), /No material changes found in the comparable readings/);
assert.match(renderChanges(unmatchedNextPeriod), /New annual reporting period/);
assert.match(renderChanges(unmatchedNextPeriod), /No annual metrics could be matched across visits/);
assert.doesNotMatch(renderChanges(olderReading), /No material changes/);
assert.equal(renderChanges(olderReading).match(/provider response was retrieved earlier/g)?.length, 1);

const oneIncome = (fetchedAt, incomeStart) => visit(snapshot(fetchedAt, '2024-12-31', {
    annualRevenue: null, operatingMarginPercent: null, freeCashFlow: null, netIncomePeriodStart: incomeStart,
}));
const incomeMismatch = changes(oneIncome(afterTime, '2024-01-05'), next.chart, oneIncome(beforeTime, '2024-01-01'));
assert.equal(incomeMismatch.annualGap, unmatched.annualGap);
assert.deepEqual(incomeMismatch.annual.moves, []);

const mismatch = snapshot(afterTime, '2025-12-31', { currency: 'MYR' });
assert.equal(changes(visit(mismatch)).annual, null);
const interim = snapshot(afterTime, '2025-12-31', { comparableAnnual: false });
assert.equal(visit(interim).annual, null);
assert.equal(visit(next, nextEstimate, false).annual, null);
assert.equal(visit(next, nextEstimate, false).earnings, undefined);

assert.deepEqual(changes().earnings, { before: firstEstimate, after: nextEstimate });
assert.equal(changes().lastSuccessfulCalendarVisitAt, previous.visitedAt);
assert.equal(changes().calendarCompared, true);
assert.deepEqual(changes(visit(next, null)).earnings, { before: firstEstimate, after: null });
assert.equal(changes(visit(next, undefined)).earnings, null);
assert.equal(changes(visit(next, undefined)).calendarCompared, false);
assert.equal(changes(visit(next, { ...nextEstimate, source: 'Unverified provider' })).earnings, null);
assert.equal(changes(visit(next, { ...nextEstimate, date: '2026-02-30' })).calendarCompared, false);
assert.equal(changes(visit(next, { ...firstEstimate, timing: 'pre-market' })).earnings.after.timing, 'pre-market');
assert.equal(changes(visit(next, { ...firstEstimate, timing: undefined })).earnings, null);
assert.equal(changes({ ...current, market: 'MY' }), null);

const data = new Map();
const storage = { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
assert.equal(previousListingVisit(storage, previous, Date.parse(afterTime)), null);
recordListingVisit(storage, { ...previous, notes: 'private journal' });
assert.doesNotMatch(data.get(listingVisitKey), /private journal|notes/);
assert.deepEqual(previousListingVisit(storage, previous, Date.parse(afterTime)), previous);
assert.equal(previousListingVisit(storage, { ...previous, market: 'MY' }, Date.parse(afterTime)), null);
recordListingVisit(storage, { ...previous, earnings: undefined });
assert.deepEqual(previousListingVisit(storage, previous, Date.parse(afterTime)).earnings, previous.earnings);

// A complete result (including an empty calendar) survives a failed visit and then
// a visit the user leaves while the calendar is pending. Only its own visit labels it.
const failed = visit(snapshot('2026-05-02T20:00:00Z', '2024-12-31'), undefined);
const quickExit = visit(snapshot('2026-05-03T20:00:00Z', '2024-12-31'), undefined);
for (const initial of [previous, visit(first, null)]) {
    data.clear();
    recordListingVisit(storage, initial);
    recordListingVisit(storage, failed);
    recordListingVisit(storage, quickExit);
    const baseline = previousListingVisit(storage, previous, Date.parse(afterTime));
    assert.equal(baseline.visitedAt, quickExit.visitedAt);
    assert.deepEqual(baseline.earnings, initial.earnings);
    const recovered = changes(current, next.chart, baseline);
    assert.equal(recovered.calendarCompared, true);
    assert.deepEqual(recovered.earnings, { before: initial.earnings.event, after: nextEstimate });
    assert.equal(recovered.lastSuccessfulCalendarVisitAt, initial.visitedAt);
    assert.notEqual(recovered.lastSuccessfulCalendarVisitAt, baseline.visitedAt);
    const html = renderChanges(recovered, baseline, current);
    assert.ok(html.includes(`Previous visit · <time dateTime="${baseline.visitedAt}"`));
    assert.ok(html.includes(`Last successful calendar check before this visit · <time dateTime="${initial.visitedAt}"`));
    recordListingVisit(storage, current);
    assert.deepEqual(previousListingVisit(storage, previous, Date.parse(current.visitedAt)).earnings, current.earnings);
}

data.clear();
recordListingVisit(storage, failed);
assert.equal(previousListingVisit(storage, previous, Date.parse(afterTime)).earnings, undefined);
const agedReading = visit(snapshot('2026-06-01T20:00:00Z', '2025-12-31'), { ...nextEstimate, date: '2026-06-10' });
assert.equal(changes(agedReading).calendarCompared, false);
assert.equal(changes(agedReading).earnings, null);
assert.equal(changes(agedReading).lastSuccessfulCalendarVisitAt, null);
const futureCheck = { ...previous, earnings: { ...previous.earnings, visitedAt: current.visitedAt } };
assert.equal(readListingVisits(JSON.stringify([futureCheck]), Date.parse(current.visitedAt))[0].earnings, undefined);

// A calendar can advance even when the provider serves yesterday's quote and an older fiscal year.
data.clear();
const changedEstimate = { ...nextEstimate, date: '2026-05-23' };
const staleSnapshot = visit(first, changedEstimate, true, Date.parse(afterTime) + 60_000);
const recoveredSnapshot = visit(next, changedEstimate, true, Date.parse(afterTime) + 90_000);
recordListingVisit(storage, current);
assert.deepEqual(changes(staleSnapshot, first.chart, current).earnings, { before: nextEstimate, after: changedEstimate });
recordListingVisit(storage, staleSnapshot);
const independent = previousListingVisit(storage, current, Date.parse(recoveredSnapshot.visitedAt));
assert.deepEqual(independent.earnings, staleSnapshot.earnings);
assert.equal(independent.visitedAt, staleSnapshot.visitedAt);
assert.equal(independent.annualOrigin.visitedAt, current.visitedAt);
assert.equal(independent.priceOrigin.visitedAt, current.visitedAt);
const compared = changes(recoveredSnapshot, next.chart, independent);
assert.equal(compared.earnings, null);
assert.equal(compared.calendarCompared, true);
assert.equal(compared.annualGap, null);
assert.equal(compared.priceGap, null);
assert.match(renderChanges(compared, independent, recoveredSnapshot), /Last usable annual figures from the visit/);

// A later retrieval with a regressing fiscal period must still accept the newer quote.
const newerPrice = snapshot('2026-05-06T20:02:00Z', '2024-12-31');
newerPrice.quote.price = 112;
recordListingVisit(storage, visit(newerPrice, undefined));
const later = visit({ ...next, fetchedAt: '2026-05-06T20:03:00Z' }, changedEstimate);
const retained = previousListingVisit(storage, current, Date.parse(later.visitedAt));
assert.equal(retained.price.value, 112);
assert.equal(retained.annual.period, '2025-12-31');
assert.equal(retained.annualOrigin.visitedAt, current.visitedAt);
assert.equal(changes(later, next.chart, retained).annual.newPeriod, false);
recordListingVisit(storage, later);
const newest = previousListingVisit(storage, current, Date.parse(later.visitedAt));
assert.equal(newest.price.value, 112);
assert.equal(newest.priceOrigin.fetchedAt, newerPrice.fetchedAt);
assert.equal(newest.annualOrigin, undefined);
assert.deepEqual(readListingVisits(JSON.stringify([{ ...current, priceOrigin: later }]), Date.parse(later.visitedAt)), []);
data.clear();

for (let index = 0; index < listingVisitLimit; index++) recordListingVisit(storage, { ...current, symbol: `STK${index}` });
assert.equal(previousListingVisit(storage, previous, Date.parse(current.visitedAt)), null);
assert.equal(readListingVisits(data.get(listingVisitKey), Date.parse(current.visitedAt)).length, listingVisitLimit);
assert.deepEqual(readListingVisits('{', Date.parse(afterTime)), []);
assert.deepEqual(readListingVisits('[]'.padEnd(24_001), Date.parse(afterTime)), []);
assert.deepEqual(readListingVisits(JSON.stringify([{ ...previous, visitedAt: '2026-02-30T13:00:00Z' }]), Date.parse(afterTime)), []);
assert.deepEqual(readListingVisits(JSON.stringify([current]), Date.parse(beforeTime)), []);
console.log('V10 listing visit regression passed.');
