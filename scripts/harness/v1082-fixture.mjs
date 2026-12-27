import { healthFixture } from '../qa/v1026-fixture.mjs';
import { parseSecCompanyFacts, source, yearEndFacts } from './v1063-fixture.mjs';

export function trendFacts(state = 'full') {
    const facts = yearEndFacts();
    const gaap = facts.facts['us-gaap'];
    const revenue = gaap.Revenues.units.USD;
    const income = gaap.OperatingIncomeLoss.units.USD;
    const q1 = { ...revenue[0], fp: 'Q1', start: '2025-07-01', end: '2025-09-30', filed: '2025-11-05',
        accn: '0000000001-25-000007', val: 180 };
    const priorQ1 = { ...q1, start: '2024-07-01', end: '2024-09-30', val: 200 };
    const q3 = revenue[9];
    q3.accn = '0000000001-26-000005';
    const priorQ3 = { ...q3, start: '2025-01-01', end: '2025-03-31', val: 330 };
    revenue.push(q1, priorQ1, priorQ3, { ...q3, start: q1.start, val: 830 });
    income.push({ ...q1, val: 36 }, { ...priorQ1, val: 30 }, { ...q3, val: 33 }, { ...priorQ3, val: 66 });
    if (state === 'gaps') {
        revenue.splice(6, 1); // Annual only, no separate Q4.
        revenue.shift(); // Q2 still has a six-month total.
        income.splice(5, 1); // No Q1 operating margin.
    }
    if (state === 'rollover') {
        const next = { ...q1, fy: 2027, start: '2026-07-01', end: '2026-09-30', filed: '2026-11-05',
            accn: '0000000001-26-000007', val: 198 };
        revenue.push(next);
        income.push({ ...next, val: 0 });
    }
    return facts;
}

export function trendFixture(fetchedAt, state = 'full') {
    const response = healthFixture(fetchedAt, 'US');
    const { quarterlyTrend, quarterly, ...fundamentals } = parseSecCompanyFacts(trendFacts(state), source);
    Object.assign(response.data, { fundamentals, quarterly });
    if (state !== 'legacy') response.data.quarterlyTrend = quarterlyTrend;
    return response;
}
