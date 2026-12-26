import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { load, parseSecCompanyFacts, quarterFacts, quarterFixture, source, yearEndFacts } from './v1063-fixture.mjs';

const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const fetchedAt = '2026-09-12T00:00:00Z';
const read = (edit = () => {}) => {
    const input = quarterFacts();
    const gaap = input.facts['us-gaap'];
    const revenues = gaap.Revenues.units.USD;
    edit(gaap, revenues, revenues[0], revenues[1], gaap.NetCashProvidedByUsedInOperatingActivities.units.USD[0]);
    return parseSecCompanyFacts(input, source).quarterly;
};
const q = read();
assert.equal(q.fiscalPeriod, 'Q2'); // June year end
assert.deepEqual([q.current.revenue, q.current.operatingIncome, q.current.netIncome], [320, 48, 32]);
assert.deepEqual([q.prior.revenue, q.prior.operatingIncome, q.prior.netIncome], [250, 25, -5]);
assert.deepEqual(q.operatingCashYtd, { start: '2025-07-01', value: 91 });
assert.deepEqual(read((g, r) => r.reverse()), q);
const parsed = parseSecCompanyFacts(quarterFacts(), source);
const { quarterly, ...annual } = parsed;
assert.deepEqual(annual, parseSecCompanyFacts({ ...quarterFacts(), cik: 2 }, source));
assert.deepEqual([annual.annualRevenue, annual.annualNetIncome, annual.operatingMarginPercent], [1000, 80, 10]);
for (const url of [undefined, source + '?wrong', source.replace('gov', 'invalid'), source.replace('1.json', '2.json')]) {
    assert.equal(parseSecCompanyFacts(quarterFacts(), url).quarterly, undefined);
}
for (const patch of [
    { segment: 'Europe' }, { dimensions: {} }, { member: 'ClassA' }, { cik: 2 }, { form: '8-K' }, { form: '10-K' },
    { fp: 'FY' }, { fp: 'Q4' }, { start: '2025-11-15' }, { start: '2025-07-01' }, { start: '2025-04-01' },
    { start: '2025-09-31' }, { filed: '2025-12-30' }, { filed: '2099-01-01' }, { val: Infinity },
    { accn: null }, { accn: '0000000001-26-000002/other' },
]) assert.equal(read((g, r, row) => Object.assign(row, patch)), undefined, JSON.stringify(patch));
assert.equal(read((g, r, row) => { g.Revenues.units.EUR = [row]; r.shift(); }), undefined);
assert.equal(read((g, r, row) => r.push({ ...row, val: 0 })), undefined);
assert.equal(read((g, r, row) => r.push({ ...row, accn: '0000000001-26-000003' })), undefined);
assert.equal(read((g, r, row) => r.push({ ...row, start: '2025-10-03' })), undefined);
assert.equal(read((g, r, row) => { row.val = 0; }).current.revenue, 0);
for (const patch of [
    { start: '2024-10-02' }, { accn: '0000000001-26-000004' }, { form: '10-Q/A' }, { fp: 'Q1' },
    { filed: '2026-02-06' }, { fy: 2025 }, { dimension: 'segment' }, { cik: 3 },
]) assert.equal(read(g => Object.assign(g.OperatingIncomeLoss.units.USD[0], patch)).current.operatingIncome, null);
assert.equal(read(g => { g.NetIncomeLoss.units.EUR = [g.NetIncomeLoss.units.USD.shift()]; }).current.netIncome, null);
assert.equal(read(g => { g.ProfitLoss = g.NetIncomeLoss; delete g.NetIncomeLoss; }).current.netIncome, null);
assert.equal(read(g => {
    const rows = g.NetIncomeLoss.units.USD;
    rows.push({ ...rows[0], val: 0 });
}).current.netIncome, null);
const amended = read((g, r, row) => r.push({ ...row, form: '10-Q/A', accn: '0000000001-26-000004',
    filed: '2026-02-06', val: 300 }));
assert.deepEqual([amended.current.revenue, amended.current.netIncome, amended.operatingCashYtd], [300, null, null]);

for (const patch of [
    { fp: 'Q1' }, { fy: 2024 }, { form: '6-K' }, { accn: null }, { accn: q.current.accession },
    { filed: '2026-02-04' }, { end: '2024-12-20' }, { start: '2024-10-09' }, { start: '2024-07-01' },
    { start: '2024-07-01', end: '2024-09-30' }, { start: '2023-10-01', end: '2023-12-31' },
]) assert.equal(read((g, r, row, prior) => Object.assign(prior, patch)).prior, null, JSON.stringify(patch));
assert.equal(read((g, r) => r.splice(1, 1)).prior, null);
assert.equal(read((g, r) => { g.SalesRevenueNet = { units: { USD: r.splice(1, 1) } }; }).prior, null);
assert.equal(read((g, r) => { g.Revenues.units.CAD = r.splice(1, 1); }).prior, null);
const restated = read((g, r, row, prior) => r.push({ ...row, start: prior.start, end: prior.end, val: 240 }));
assert.deepEqual([restated.prior.revenue, restated.prior.netIncome, restated.prior.accession], [240, null, q.current.accession]);
assert.equal(read((g, r, row, prior) => {
    r.splice(0, r.length, { ...row, start: prior.start, end: prior.end });
    delete g.NetIncomeLoss; delete g.OperatingIncomeLoss; delete g.NetCashProvidedByUsedInOperatingActivities;
}), undefined, 'A filing containing only a comparative cannot establish its current period');

for (const patch of [{ start: '2025-10-01' }, { start: '2025-04-01' }, { start: '2025-07-02' },
    { accn: q.prior.accession }, { fp: 'Q3' }, { segment: 'regional' }]) {
    assert.equal(read((g, r, row, prior, cash) => Object.assign(cash, patch)).operatingCashYtd, null);
}
function addQ3(g, r, row, prior, cash) {
    const next = { ...row, end: '2026-03-31', filed: '2026-05-02', fp: 'Q3', accn: '0000000001-26-000005' };
    r.push({ ...next, start: cash.start, val: 920 });
    Object.assign(cash, next, { start: cash.start, val: 130 });
}
assert.equal(read(addQ3), undefined, 'Nine months cannot establish Q3 or backfill Q2');
assert.equal(read((...args) => {
    addQ3(...args);
    const r = args[1];
    r.push({ ...r.at(-1), start: '2026-01-01', val: 300 });
}).operatingCashYtd.value, 130);
assert.equal(read((...args) => {
    addQ3(...args);
    const [g, r] = args;
    r.push({ ...r.at(-1), start: '2026-01-01', val: 300 });
    g.Assets = { units: { USD: [{ form: '10-K', fp: 'FY', end: '2026-06-30', filed: '2026-08-10', val: 1 }] } };
}), undefined, 'Annual evidence supersedes Q3 even without annual revenue');
assert.equal(read((g, r) => r.push({ ...r[2], start: '2025-07-01', end: '2026-01-31', filed: '2026-03-05' })),
    undefined, 'A transition year supersedes old quarters without becoming a quarter');

const readYearEnd = (edit = () => {}) => {
    const facts = yearEndFacts();
    const gaap = facts.facts['us-gaap'];
    edit(gaap, gaap.Revenues.units.USD);
    return parseSecCompanyFacts(facts, source);
};
const yearEnd = readYearEnd();
const q4 = yearEnd.quarterly;
assert.equal(q4.fiscalPeriod, 'Q4');
assert.equal(q4.current.end, yearEnd.reportingPeriod);
assert.deepEqual([q4.current.form, q4.current.revenue, q4.current.operatingIncome, q4.current.netIncome], ['10-K', 380, 57, 38]);
assert.deepEqual([q4.prior.revenue, q4.prior.operatingIncome, q4.prior.netIncome, q4.prior.accession],
    [310, 31, 12, q4.current.accession]);
assert.deepEqual(q4.operatingCashYtd, { start: '2025-07-01', value: 142 });
assert.equal(yearEnd.annualRevenue, 1200);
assert.deepEqual(readYearEnd((_, r) => r.reverse()).quarterly, q4);
assert.equal(readYearEnd((g) => {
    for (const concept of Object.values(g)) {
        for (const row of concept.units.USD) if (row.accn === q4.current.accession && row.form === '10-K') row.form = '10-K/A';
    }
}).quarterly.current.form, '10-K/A');
assert.equal(readYearEnd((_, r) => r.splice(7, 1)).quarterly.prior.revenue, 300,
    'Use the original year-end filing when the latest filing lacks a distinct comparison');
assert.equal(readYearEnd((_, r) => r.splice(7, 2)).quarterly.prior, null);
assert.equal(readYearEnd((_, r) => r.push({ ...r[7], val: 999 })).quarterly.prior, null,
    'Conflicting comparative values leave the comparison unavailable');
assert.equal(readYearEnd((_, r) => r.push({ ...r[6], val: 999 })).quarterly, undefined);
assert.equal(readYearEnd((_, r) => r.splice(6, 1)).quarterly, undefined,
    'A full fiscal year with a separate comparison cannot establish Q4 or backfill Q3');
assert.equal(readYearEnd((_, r) => { r[4].start = '2026-01-01'; }).quarterly, undefined,
    'A short transition year cannot establish Q4');
assert.equal(readYearEnd((_, r) => r.push({ ...r[9], fp: 'Q1', start: '2026-07-01',
    end: '2026-09-30', filed: '2026-10-30' })).quarterly.fiscalPeriod, 'Q1');
for (const patch of [{ accn: '0000000001-26-000004' }, { fy: 2025 }, { fy: null }, { fp: 'Q4' },
    { form: '20-F' }, { form: '10-Q' }, { start: '2025-07-01' }, { filed: '2026-12-01' }]) {
    assert.equal(readYearEnd((_, r) => Object.assign(r[6], patch)).quarterly, undefined, JSON.stringify(patch));
}

const parse = data => parseResearchSnapshotResponse({ success: true, data });
const sample = quarterFixture(fetchedAt).data;
assert.deepEqual(parse(sample).quarterly, quarterly);
assert.equal(parse(quarterFixture(fetchedAt, 'missing').data).quarterly.prior, null);
assert.equal(parse(quarterFixture(fetchedAt, 'annual').data).quarterly, undefined);
const yearEndSample = quarterFixture(fetchedAt, 'q4').data;
assert.deepEqual(parse(yearEndSample).quarterly, q4);
for (const edit of [
    d => { d.quarterly.current.form = '10-Q'; }, d => { d.quarterly.prior.form = '10-Q'; },
    d => { d.quarterly.fiscalPeriod = 'Q3'; }, d => { d.quarterly.operatingCashYtd.start = d.quarterly.current.start; },
    d => { d.fundamentals.reportingPeriod = '2025-06-30'; },
    d => {
        delete d.fundamentals.history[0].annualRevenuePeriodStart;
        delete d.fundamentals.history[0].annualRevenueConcept;
    },
]) {
    const data = structuredClone(yearEndSample);
    edit(data);
    assert.equal(parse(data).quarterly, undefined);
}
for (const edit of [
    d => { d.market = 'MY'; }, d => { d.quarterly.cik = '0000000002'; }, d => { d.quarterly.currency = 'EUR'; },
    d => { d.quarterly.current.accession = '../escape'; }, d => { d.quarterly.current.revenue = NaN; },
    d => { d.quarterly.current.form = '10-K'; }, d => { d.quarterly.current.start = '2025-07-01'; },
    d => { d.quarterly.prior.end = '2024-09-30'; }, d => { d.quarterly.prior.accession = q.current.accession; },
    d => { d.quarterly.operatingCashYtd.start = q.current.start; }, d => { d.quarterly.operatingCashYtd.start = '2025-07-02'; },
    d => { d.fetchedAt = '2026-01-01T00:00:00Z'; },
    d => { d.fundamentals.reportingPeriod = '2026-06-30'; },
]) {
    const data = structuredClone(sample);
    edit(data);
    const result = parse(data);
    assert.equal(result.quarterly, undefined);
    assert.equal(result.fundamentals.annualRevenue, 1000);
}

// Exercise the real snapshot assembly in a private loader with offline provider results.
const isolated = isolatedSnapshot();
const { load: module } = isolated;
module('src/lib/research/sec-edgar.ts').fetchSecFundamentals = async () => parsed;
module('src/lib/research/yahoo-research.ts').fetchYahooResearch = async () => ({
    ...sample.quote, chart: sample.chart, technicals: sample.technicals, history: { observations: [] },
});
module('src/lib/research/security-classification.ts').getSecurityClassification = async () => sample.quote.classification;
const result = await module('src/lib/research/snapshot.ts').getResearchSnapshot('AAPL', 'US', undefined, false);
assert.deepEqual(parse(result).quarterly, quarterly);
assert.equal('quarterly' in result.fundamentals, false);
assert.deepEqual(result.fundamentals, annual);
module('src/lib/research/sec-edgar.ts').fetchSecFundamentals = async () => yearEnd;
const yearEndResult = await module('src/lib/research/snapshot.ts').getResearchSnapshot('MSFT', 'US', undefined, false);
assert.deepEqual(parse(yearEndResult).quarterly, q4);
console.log('V10.63 SEC quarters, year-end comparisons, cash flow and snapshot checks passed.');
