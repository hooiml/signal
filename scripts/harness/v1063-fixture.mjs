import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { healthFixture } from '../qa/v1026-fixture.mjs';

export const source = 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000000001.json';
export const { load } = isolatedSnapshot();
export const { parseSecCompanyFacts } = load('src/lib/research/sec-edgar.ts');

export function quarterFacts() {
    const annual = { form: '10-K', fp: 'FY', fy: 2025, start: '2024-07-01', end: '2025-06-30',
        filed: '2025-08-15', accn: '0000000001-25-000001' };
    const q = { form: '10-Q', fp: 'Q2', fy: 2026, start: '2025-10-01', end: '2025-12-31',
        filed: '2026-02-05', accn: '0000000001-26-000002' };
    const prior = { form: '10-Q', fp: 'Q2', fy: 2025, start: '2024-10-01', end: '2024-12-31',
        filed: '2025-02-04', accn: '0000000001-25-000002' };
    const usd = (...USD) => ({ units: { USD } });
    const gaap = {
        Revenues: usd({ ...q, val: 320 }, { ...prior, val: 250 }, { ...annual, val: 1000 },
            { ...q, start: '2025-07-01', val: 620 }),
        OperatingIncomeLoss: usd({ ...q, val: 48 }, { ...prior, val: 25 }, { ...annual, val: 100 }),
        NetIncomeLoss: usd({ ...q, val: 32 }, { ...prior, val: -5 }, { ...annual, val: 80 }),
        NetCashProvidedByUsedInOperatingActivities: usd({ ...q, start: '2025-07-01', val: 91 }),
    };
    return { cik: 1, facts: { 'us-gaap': gaap } };
}

export function yearEndFacts() {
    const facts = quarterFacts();
    const gaap = facts.facts['us-gaap'];
    const revenues = gaap.Revenues.units.USD;
    const priorAnnual = revenues[2];
    const annual = { ...priorAnnual, start: '2025-07-01', end: '2026-06-30',
        filed: '2026-08-14', fy: 2026, accn: '0000000001-26-000003', val: 1200 };
    const current = { ...annual, start: '2026-04-01', val: 380 };
    const prior = { ...current, start: '2025-04-01', end: priorAnnual.end, val: 310 };
    revenues.push(annual, { ...annual, start: priorAnnual.start, end: priorAnnual.end, val: priorAnnual.val },
        current, prior, { ...priorAnnual, start: prior.start, val: 300 },
        { ...revenues[0], fp: 'Q3', start: '2026-01-01', end: '2026-03-31', filed: '2026-05-06', val: 330 });
    gaap.OperatingIncomeLoss.units.USD.push({ ...current, val: 57 }, { ...prior, val: 31 });
    gaap.NetIncomeLoss.units.USD.push({ ...current, val: 38 }, { ...prior, val: 12 });
    gaap.NetCashProvidedByUsedInOperatingActivities.units.USD.push({ ...annual, val: 142 }, { ...current, val: 44 });
    return facts;
}

export function quarterFixture(fetchedAt, state = 'both') {
    const response = healthFixture(fetchedAt, 'US');
    const facts = state === 'q4' ? yearEndFacts() : quarterFacts();
    const revenues = facts.facts['us-gaap'].Revenues.units.USD;
    if (state === 'missing') revenues.splice(1, 1);
    if (state === 'annual') revenues.push({ ...revenues[2], start: '2025-07-01', end: '2026-06-30',
        filed: '2026-08-14', fy: 2026, accn: '0000000001-26-000003', val: 1200 });
    const { quarterly, ...fundamentals } = parseSecCompanyFacts(facts, source);
    response.data.fundamentals = fundamentals;
    if (quarterly) response.data.quarterly = quarterly;
    return response;
}
