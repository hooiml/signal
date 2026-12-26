import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { healthFixture } from '../qa/v1026-fixture.mjs';
import { peerFixture } from '../qa/v1045-fixture.mjs';

const { load } = isolatedSnapshot();
const { impliedGrowthBasis, requiredEarningsGrowth } = load('src/lib/research/v1059-implied-growth.ts');
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const fetched = '2026-02-09T08:00:00.000Z';
const now = Date.parse(fetched);
const my = parseResearchSnapshotResponse(peerFixture('1111', fetched));
const basis = impliedGrowthBasis(my, now);
assert.equal(basis.shares, 100); // annual diluted average is 105
assert.equal(basis.income, 80);
assert.equal(basis.day, '2026-02-09');
assert.equal(basis.marketCap, 1000);
const growth = (pe, years) => requiredEarningsGrowth(basis.marketCap, basis.income, pe, years);
assert.deepEqual(growth(12.5, 5), { requiredIncome: 80, annualPercent: 0 });
assert.equal(growth(10, 1).annualPercent, 25);
assert.ok(Math.abs(growth(10, 2).annualPercent - 11.803398875) < 1e-9);
assert.equal(growth(25, 1).annualPercent, -50);
for (const pe of [1, 11.31, 100]) for (const years of [1, 3, 10]) {
    const result = growth(pe, years);
    const price = basis.income * (1 + result.annualPercent / 100) ** years * pe / basis.shares;
    assert.ok(Math.abs(price - basis.price) < 1e-10);
}
for (const pe of [0, -1, 0.99, 101, NaN, Infinity, '15']) assert.equal(growth(pe, 1), null);
for (const years of [0, -1, 1.5, 11, NaN, Infinity, '5']) assert.equal(growth(15, years), null);
for (const value of [0, -1, Infinity, NaN]) {
    assert.equal(requiredEarningsGrowth(value, 20, 5, 5), null);
    assert.equal(requiredEarningsGrowth(100, value, 5, 5), null);
}
assert.equal(requiredEarningsGrowth(Number.MAX_VALUE, Number.MIN_VALUE, 1, 1), null);

function rejects(snapshot, edits) {
    for (const edit of edits) {
        const copy = structuredClone(snapshot);
        edit(copy);
        assert.equal(typeof impliedGrowthBasis(copy, now), 'string', String(edit));
    }
}
rejects(my, [
    s => { s.quote.instrumentType = s.quote.classification.instrumentType = 'ETF'; },
    s => { s.quote.classification = null; },
    s => { s.quote.instrumentType = 'ETF'; },
    s => { s.quote.classification.retrievedAt = '2026-02-06T08:00:00Z'; },
    s => { s.quote.name = 'Example Preferred Shares'; },
    s => { s.quote.price = 0; },
    s => { s.quote.observedAt = null; },
    s => { s.quote.observedAt = '2026-02-04T23:59:00Z'; },
    s => { s.quote.observedAt = '2026-02-09T08:00:01Z'; },
    s => { s.fetchedAt = '2026-02-09T07:59:00Z'; },
    s => { s.quote.currency = 'USD'; },
    s => { s.fundamentals.history[0].currency = 'USD'; },
    s => { s.fundamentals.history[0].comparableAnnual = false; },
    s => { s.fundamentals.history.pop(); },
    s => { s.fundamentals.annualCurrencyMismatches = [{ reportingPeriod: '2025-06-30', field: 'annualNetIncome' }]; },
    s => { s.fundamentals.annualCurrencyMismatches = [{ reportingPeriod: '2025-12-31' }]; },
    s => { s.fundamentals.annualNetIncome = 81; },
    ...[0, -1, Infinity, null].map(value => s => { s.fundamentals.history[0].annualNetIncome = s.fundamentals.annualNetIncome = value; }),
    s => { s.valuation.reportingPeriod = '2024-06-30'; },
    s => { s.valuation.priceEarnings = 10; },
    s => { s.valuation.marketCap = 999; },
    s => { s.valuation.shareSource = 'SEC EDGAR'; },
    s => { s.valuation.shareCount = 0; },
    s => { s.valuation.shareDate = null; },
    s => { s.valuation.shareDate = '2025-06-29'; },
    s => { s.valuation.shareDate = '2026-02-10'; },
    s => { s.valuation.shareBasis = 'Yahoo quote outstanding shares'; s.quote.sharesOutstanding = 100; },
    s => { s.chart.provenance.currency = 'USD'; },
    s => { s.chart.provenance.splits.coverage = null; },
    s => { s.chart.provenance.splits.coverage.endDate = '2026-02-08'; },
    s => { s.chart.provenance.splits.coverage.startDate = '2025-07-01'; },
    s => { s.chart.provenance.splits.dates = [s.valuation.shareDate]; },
    s => { s.chart.provenance.splits.dates = [basis.day]; },
]);

const response = healthFixture(fetched, 'US');
const { quote, fundamentals, valuation, chart } = response.data;
const secShare = { source: 'SEC EDGAR', namespace: 'dei', concept: 'EntityCommonStockSharesOutstanding',
    unit: 'shares', basis: 'outstanding', reportingDate: '2025-10-01', filedDate: '2025-10-10',
    accession: '0000000001-25-000001', form: '10-Q' };
const empty = { reportingPeriods: [], currency: null };
Object.assign(quote, { observedAt: fetched, price: 10 });
Object.assign(fundamentals, { shares: 100, metricProvenance: { cash: empty, shareChange: empty,
    debt: { currency: 'USD', reportingPeriods: [fundamentals.reportingPeriod] },
    shares: { currency: null, reportingPeriods: [secShare.reportingDate], secShare } } });
Object.assign(valuation, { ...my.valuation, source: 'Yahoo Finance + SEC EDGAR', shareSource: 'SEC EDGAR',
    shareBasis: 'SEC outstanding shares', shareDate: secShare.reportingDate, secShare: { ...secShare } });
chart.provenance.splits.coverage.endDate = basis.day;
const us = parseResearchSnapshotResponse(response);
assert.equal(impliedGrowthBasis(us, now).currency, 'USD');
rejects(us, [
    s => { s.symbol = 'BRK-B'; },
    s => { s.quote.name = 'Example ADR'; },
    s => { s.fundamentals.history[0].netIncomePeriodStart = '2025-01-01'; },
    s => { s.fundamentals.shares = 105; },
    s => { s.valuation.secShare.filedDate = '2026-02-10'; },
    s => { s.valuation.secShare.basis = 'as-converted'; },
    s => { s.valuation.secShare.accession = '0000000001-25-000002'; },
    s => { s.valuation.shareBasis = 'SEC Class A + B outstanding shares'; },
    s => { s.valuation.shareDate = '2025-10-02'; },
    s => { s.chart.provenance.splits.dates = ['2026-01-02']; },
]);
console.log('V10.59 implied growth, inverse pricing and US/MY evidence checks passed.');
