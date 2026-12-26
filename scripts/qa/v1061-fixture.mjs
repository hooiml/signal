import { healthFixture } from './v1026-fixture.mjs';

export function questionFixture(fetchedAt, stage, market = 'US') {
    const response = healthFixture(fetchedAt, market);
    const { fundamentals, quote } = response.data;
    if (market === 'US') for (const row of fundamentals.history) row.annualRevenuePeriodStart = row.netIncomePeriodStart;
    if (stage !== 'next' && stage !== 'short') fundamentals.history.shift();
    const row = fundamentals.history[0];
    if (stage === 'next' || stage === 'short') row.annualRevenue = 1100;
    if (stage === 'short') row.annualRevenuePeriodStart = '2024-08-05';
    if (stage === 'revision') row.annualRevenue = 1020;
    if (stage === 'missing') {
        row.annualRevenue = null;
        delete row.annualRevenuePeriodStart;
    }
    Object.assign(fundamentals, row);
    Object.assign(quote, { price: stage === 'saved' ? 100 : 140, observedAt: fetchedAt });
    return response;
}
