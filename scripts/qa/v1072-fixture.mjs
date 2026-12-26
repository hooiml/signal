import { healthFixture } from './v1026-fixture.mjs';

export const original = '0000320193-24-000001';
export const revised = '0000320193-24-000002';
export const next = '0000320193-25-000003';

export function filingFixture(fetchedAt, stage) {
    const response = healthFixture(fetchedAt, 'US');
    const { fundamentals, quote } = response.data;
    if (stage !== 'next' && stage !== 'missing') fundamentals.history.shift();
    const row = fundamentals.history[0];
    row.annualRevenuePeriodStart = row.netIncomePeriodStart;
    row.sourceUrl = 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json';
    row.annualRevenueAccession = stage === 'next' ? next : ['original', 'conflict'].includes(stage) ? original : revised;
    row.annualRevenue = stage === 'next' ? 1100 : ['original', 'unchanged'].includes(stage) ? 1000 : 1020;
    if (stage === 'missing') delete row.annualRevenueAccession;
    Object.assign(fundamentals, row);
    Object.assign(quote, { observedAt: fetchedAt, price: 100 });
    return response;
}
