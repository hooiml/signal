const listingId = 'US:EXAMPLE';
const quarter = { listingId, period: 'quarter', start: '2025-10-01', end: '2025-12-31',
    currency: 'USD', basis: 'GAAP diluted', shareBasis: 'original shares' };
const estimate = { ...quarter, kind: 'consensus', source: 'Example survey' };
const actual = { ...quarter, kind: 'issuer-release', source: 'Example issuer' };
const price = { listingId, currency: 'USD', basis: 'regular-split-only', comparable: true, vintage: 'Example prices v1' };

export const earningsExample = JSON.stringify({
    listingId, asOf: '2026-03-10T16:00:00Z',
    receipts: [
        { ...estimate, eps: 1.1, publishedAt: '2026-02-02T14:00:00Z', receivedAt: '2026-02-02T14:05:00Z' },
        { ...estimate, eps: 1.2, publishedAt: '2026-03-05T16:00:00Z', receivedAt: '2026-03-05T16:05:00Z' },
        { ...actual, eps: 1.5, publishedAt: '2026-03-06T21:30:00Z', receivedAt: '2026-03-06T21:31:00Z' },
        { ...actual, start: '2025-07-01', end: '2025-09-30', eps: 1,
            publishedAt: '2025-11-03T22:00:00Z', receivedAt: '2025-11-03T22:02:00Z' },
    ],
    calendar: { listingId, version: 'Example calendar v1', receivedAt: '2026-02-01T12:00:00Z', sessions: [
        { date: '2026-03-06', openAt: '2026-03-06T14:30:00Z', closeAt: '2026-03-06T21:00:00Z' },
        { date: '2026-03-07', closed: true },
        { date: '2026-03-08', closed: true },
        { date: '2026-03-09', openAt: '2026-03-09T13:30:00Z', closeAt: '2026-03-09T20:00:00Z' },
    ] },
    bars: [
        { ...price, date: '2026-03-06', close: 100, receivedAt: '2026-03-06T21:01:00Z' },
        { ...price, date: '2026-03-09', close: 97, receivedAt: '2026-03-09T20:01:00Z' },
    ],
}, null, 2);
