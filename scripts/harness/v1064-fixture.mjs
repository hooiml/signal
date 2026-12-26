import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { warningFixture } from './v1058-fixture.mjs';

const { parseSecCompanyFacts } = isolatedSnapshot().load('src/lib/research/sec-edgar.ts');
export const source = 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000000001.json';
export function companyFacts() {
    const years = [2025, 2024, 2023].map(year => ({
        end: year + '-06-30', filed: year + '-08-15', form: '10-K', fp: 'FY',
        accn: `0000000001-${year - 2000}-000001`,
    }));
    const concept = (values, duration = false) => ({ units: { USD: values.map((val, i) => ({
        ...years[i], val, ...(duration && { start: (2024 - i) + '-07-01' }),
    })) } });
    return { cik: 1, facts: { 'us-gaap': {
        Revenues: concept([1000, 900, 900], true),
        AccountsReceivableNetCurrent: concept([80, 100, 50]),
        InventoryNet: concept([150, 100, 80]),
    } } };
}

export function automaticFixture(fetchedAt, payload = companyFacts(), url = source) {
    const response = warningFixture(fetchedAt);
    const { history } = parseSecCompanyFacts(payload, url);
    response.data.fundamentals.history.forEach((row, i) => {
        const { annualRevenue, annualRevenuePeriodStart, annualRevenueConcept, annualRevenueAccession, workingCapital, sourceUrl } = history[i];
        Object.assign(row, { annualRevenue, annualRevenuePeriodStart, annualRevenueConcept, annualRevenueAccession, workingCapital, sourceUrl });
    });
    return response;
}
