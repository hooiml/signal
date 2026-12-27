import { healthFixture } from '../qa/v1026-fixture.mjs';
import { parseSecCompanyFacts, quarterFacts, source, yearEndFacts } from './v1063-fixture.mjs';

export function trendFixture(fetchedAt, state = 'reversal') {
    const response = healthFixture(fetchedAt, 'US');
    const facts = state === 'q4' ? yearEndFacts() : quarterFacts();
    const gaap = facts.facts['us-gaap'];
    const revenues = gaap.Revenues.units.USD;
    const operating = gaap.OperatingIncomeLoss.units.USD;
    if (state === 'q4') {
        // Both fiscal years and both standalone quarters reported in one 10-K.
        operating.push({ ...revenues[4], val: 96 }, { ...revenues[5], val: 100 });
    } else {
        const prior = { ...revenues[2], start: '2023-07-01', end: '2024-06-30', fy: 2024,
            filed: '2024-08-15', accn: '0000000001-24-000001', val: 1250 };
        revenues.push(prior);
        operating.push({ ...prior, val: 100 });
        if (state === 'missing') revenues.splice(1, 1);
        if (state === 'partial') operating.splice(1, 1);
        if (state === 'definition') gaap.SalesRevenueNet = { units: { USD: [revenues.pop()] } };
        if (state === 'ambiguous') revenues.push({ ...prior, val: 850 });
        if (state === 'revised') {
            const revised = { ...prior, filed: revenues[2].filed, accn: revenues[2].accn, fy: 2025, val: 800 };
            revenues.push(revised);
            operating.push({ ...revised, val: 96 });
        }
    }
    const { quarterly, ...fundamentals } = parseSecCompanyFacts(facts, source);
    response.data.fundamentals = fundamentals;
    response.data.quarterly = quarterly;
    if (state === 'conflict') fundamentals.history[0].comparisonRevenue = 900;
    return response;
}
