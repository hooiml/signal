import { bursaHistoryFixture } from './v10100-fixture.mjs';

// December smoke timings with synthetic annual amounts for the four shared dates.
export const deviceTime = Date.parse('2026-12-27T16:55:06.667Z');
export const serverTime = Date.parse('2026-12-27T16:55:29.095Z');

export function bankSnapshot(code, fetched = code === '1155' ? Date.parse('2026-12-27T16:55:28.717Z') : serverTime) {
    const response = bursaHistoryFixture(code, fetched);
    const { fundamentals, quote } = response.data;
    response.data.fetchedAt = quote.classification.retrievedAt = new Date(fetched).toISOString();
    fundamentals.reportingPeriod = fundamentals.history[0].reportingPeriod = '2025-12-31';
    fundamentals.history.length = 4;
    quote.observedAt = code === '1155' ? '2026-12-24T08:59:52.000Z' : '2026-12-24T08:59:21.000Z';
    quote.price = code === '1155' ? 10.1 : 4.52;
    return response;
}
