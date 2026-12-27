import assert from 'node:assert/strict';
import { load, quarterFixture } from './v1063-fixture.mjs';
import { estimate, timelineSnapshot, timelineSubmissions } from './v1084-fixture.mjs';

const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { readRecentSecFilings } = load('src/lib/research/sec-filing-selection.ts');
const { earningsFilings } = load('src/lib/research/v1084-earnings-filings.ts');
const { nextEarningsEvent } = load('src/lib/research/earnings-ticket.ts');
const checkedAt = '2026-03-10T00:00:00Z';
const snapshot = parseResearchSnapshotResponse(timelineSnapshot(checkedAt));
const timeline = (data, input = snapshot) => earningsFilings(input, data, checkedAt);
const calendar = { generatedAt: '2026-03-01T12:00:00Z', rangeDays: 30, warnings: [], events: [estimate('2026-03-04')] };
assert.equal(nextEarningsEvent(calendar, 'AAPL', 'US', '2026-03-03').displayDate, '2026-03-04');
assert.equal(nextEarningsEvent(calendar, 'AAPL', 'US', '2026-03-05'), null);
assert.equal(timeline(null).original, undefined);
assert.equal(timeline(null).annual.filed, undefined);
assert.match(timeline(null).annual.href, /0000000001-25-000001-index.html$/);
const yearEndResponse = quarterFixture('2026-09-18T12:00:00Z', 'q4');
const yearEnd = parseResearchSnapshotResponse(yearEndResponse);
const yearEndTimeline = (data, input = yearEnd) => earningsFilings(input, data, yearEnd.fetchedAt);
const { annual: fullYear, quarter: q4 } = yearEndTimeline(null);
assert.equal(fullYear.filed, '2026-08-14');
assert.equal(fullYear.form, '10-K');
assert.equal(fullYear.href, q4.href);
const otherSource = structuredClone(yearEnd);
otherSource.fundamentals.history[0].annualRevenueAccession = '0000000001-26-000099';
assert.equal(yearEndTimeline(null, otherSource).annual.filed, undefined);
for (const conflict of [{ filed: '2026-08-15' }, { form: '10-K/A' }]) {
    const inconsistent = structuredClone(yearEndResponse);
    inconsistent.data.fundamentals.history[0].workingCapital = {
        reportingPeriod: q4.end, currency: 'USD', accession: q4.accession,
        form: q4.form, filed: q4.filed, inventory: 0, ...conflict,
    };
    assert.equal(yearEndTimeline(null, parseResearchSnapshotResponse(inconsistent)).annual, null);
}
const balances = timelineSnapshot(checkedAt);
balances.data.fundamentals.history[0].workingCapital = {
    reportingPeriod: '2025-06-30', currency: 'USD', accession: '0000000001-25-000001',
    form: '10-K', filed: '2025-08-15', inventory: 0,
};
assert.equal(timeline(null, parseResearchSnapshotResponse(balances)).annual.filed, '2025-08-15');

const originalFetch = globalThis.fetch;
try {
    const read = async payload => {
        let path;
        globalThis.fetch = async input => {
            path = input;
            return Response.json(payload);
        };
        const result = await readRecentSecFilings('AAPL', new AbortController().signal);
        assert.equal(path, '/api/research/filings/AAPL');
        return result;
    };
    const data = await read(timelineSubmissions());
    for (const [form, filingDate, expected] of [
        ['10-K', '2026-08-14', true], ['10-K', '2026-08-15', false], ['10-K/A', '2026-08-14', false],
    ]) {
        const recent = await read(timelineSubmissions({
            form: [form], accessionNumber: [q4.accession], filingDate: [filingDate],
            reportDate: [q4.end], primaryDocument: ['year-end.htm'], items: [''],
        }));
        assert.equal(recent.filings.length, 1);
        const checked = yearEndTimeline(recent);
        if (expected) assert.equal(checked.annual.filed, q4.filed);
        else assert.equal(checked.annual, null);
    }
    const result = timeline(data);
    assert.equal(result.original.filingDate, '2026-02-03');
    assert.equal(result.original.reportingPeriod, '2026-02-02');
    assert.equal(result.amendment.filingDate, '2026-02-16');
    assert.equal(result.annual.form, '10-K');
    assert.equal(result.annual.filed, '2025-08-15');
    assert.match(result.annual.href, /\/annual.htm$/);
    assert.equal(result.quarter.filed, '2026-02-05');
    assert.match(result.quarter.href, /0000000001-26-000002-index.html$/);
    const amendedQuarter = timelineSnapshot(checkedAt);
    amendedQuarter.data.quarterly.current.form = '10-Q/A';
    assert.equal(timeline(null, parseResearchSnapshotResponse(amendedQuarter)).quarter.form, '10-Q/A');
    const [amendment, otherAnnual, notice, quarter, original, annual] = data.filings;
    const withRows = (...filings) => timeline({ ...data, filings });
    assert.equal(withRows(amendment, notice, quarter).original, undefined);
    assert.equal(withRows(original, original).original, undefined);
    assert.equal(withRows({ ...original, filingDate: '2026-03-11' }).original, undefined);
    assert.equal(withRows({ ...original, reportingPeriod: '2026-02-04' }).original, undefined);
    assert.equal(withRows({ ...original, accessionNumber: quarter.accessionNumber }).original, undefined);
    assert.equal(withRows({ ...original, reportingPeriod: null }).original.filingDate, '2026-02-03');
    assert.equal(timeline(await read(timelineSubmissions({ items: ['2.02'] }))).original, undefined);
    const bad = timelineSubmissions();
    bad.data.filings[4].sourceUrl = 'https://example.invalid/results.htm';
    const partial = await read(bad);
    assert.equal(partial.hasInvalidRows, true);
    assert.equal(timeline(partial).original, undefined);
    assert.equal(timeline(await read({ success: false })).original, undefined);
    for (const different of [{ symbol: 'MSFT' }, { cik: '2' }]) {
        const conflict = timeline({ ...data, ...different });
        assert.equal(conflict.mismatch, true);
        assert.equal(conflict.original, undefined);
        assert.equal(conflict.amendment, undefined);
        assert.equal(conflict.annual.filed, undefined);
    }

    // A later amendment with the same period does not supply the snapshot's annual revenue.
    assert.equal(withRows(otherAnnual).annual.filed, undefined);
    assert.equal(withRows(annual, annual).annual, null);
    for (const conflict of [{ form: '10-Q' }, { reportingPeriod: null }, { reportingPeriod: '2024-06-30' },
        { filingDate: '2025-06-25' }, { filingDate: '2026-03-11' }]) {
        assert.equal(withRows({ ...annual, ...conflict }).annual, null);
    }
    const amended = structuredClone(snapshot);
    amended.fundamentals.history[0].annualRevenueAccession = otherAnnual.accessionNumber;
    assert.equal(timeline(data, amended).annual.form, '10-K/A');
    assert.equal(timeline(data, amended).annual.filed, '2026-02-12');
    const missing = parseResearchSnapshotResponse(timelineSnapshot(checkedAt, true));
    assert.equal(timeline(data, missing).annual, null);
    assert.equal(timeline(data, missing).original.filingDate, '2026-02-03');
    assert.equal(timeline(data, missing).quarter, undefined);
} finally {
    globalThis.fetch = originalFetch;
}
console.log('V10.84 calendar, Item 2.02, amendment and statement evidence passed.');
