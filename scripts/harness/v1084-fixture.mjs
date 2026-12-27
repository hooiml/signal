import { load, quarterFixture } from './v1063-fixture.mjs';

const { parseSecSubmissions } = load('src/lib/research/sec-filings.ts');
const { earningsEvent } = load('src/lib/research/earnings-ticket.ts');
const issuer = { symbol: 'AAPL', cik: '0000000001', issuer: 'Fixture issuer' };

export function timelineSnapshot(fetchedAt, missing = false) {
    const response = quarterFixture(fetchedAt);
    if (missing) {
        delete response.data.quarterly;
        delete response.data.fundamentals.history[0].annualRevenueAccession;
    }
    return response;
}

export function estimate(date) {
    return earningsEvent({ symbol: issuer.symbol, market: 'US' },
        { date, source: 'Nasdaq earnings calendar', timing: 'after-hours' }, date, date);
}

export function timelineSubmissions(overrides = {}) {
    const recent = {
        form: ['8-K/A', '10-K/A', '8-K', '10-Q', '8-K', '10-K'],
        accessionNumber: ['26-000006', '26-000005', '26-000004', '26-000002', '26-000003', '25-000001']
            .map(suffix => issuer.cik + '-' + suffix),
        filingDate: ['2026-02-16', '2026-02-12', '2026-02-10', '2026-02-05', '2026-02-03', '2025-08-15'],
        reportDate: ['2026-02-13', '2025-06-30', '2026-02-05', '2025-12-31', '2026-02-02', '2025-06-30'],
        items: ['2.02', '', '4.02', '', '2.02,9.01', ''],
        primaryDocument: ['amended.htm', 'annual-amended.htm', 'other.htm', 'quarter.htm', 'results.htm', 'annual.htm'],
        ...overrides,
    };
    return { success: true, data: parseSecSubmissions({ filings: { recent } }, issuer) };
}
