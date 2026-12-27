import { reading, scan } from '../harness/v1076-fixture.mjs';
import { quarterFacts, parseSecCompanyFacts, source } from '../harness/v1063-fixture.mjs';
import { trendFacts } from '../harness/v1082-fixture.mjs';

// Both fixtures use the same annual peer window. Change only the second
// issuer's quarter coverage to exercise the no-overlap path.
export function journeyReading(symbol, overlap) {
    const response = reading(symbol);
    if (symbol !== 'AAPL' && symbol !== 'NVDA') return response;
    const facts = quarterFacts();
    const gaap = facts.facts['us-gaap'];
    const sales = gaap.Revenues.units.USD;
    const prior = { ...sales[2], start: '2023-07-01', end: '2024-06-30', fy: 2024,
        filed: '2024-08-15', accn: '0000000001-24-000001', val: 1250 };
    sales.push(prior);
    gaap.OperatingIncomeLoss.units.USD.push({ ...prior, val: 100 });
    const q1 = trendFacts().facts['us-gaap'].Revenues.units.USD.filter(row => row.fp === 'Q1');
    sales.push(...q1);
    if (symbol === 'NVDA') {
        facts.cik = 2;
        sales[0].val = 225;
        if (!overlap) {
            // Keep annual reports and an explicit, later Q3 on the second listing.
            const q3 = { ...sales[0], start: '2026-01-01', end: '2026-03-31', fp: 'Q3', filed: '2026-05-05' };
            for (const concept of Object.values(gaap)) {
                concept.units.USD = concept.units.USD.filter(row => row.fp === 'FY');
            }
            gaap.Revenues.units.USD.push(q3, { ...q3, start: '2025-01-01', end: '2025-03-31', val: 250 });
        }
    }
    const { quarterly, quarterlyTrend, ...fundamentals } = parseSecCompanyFacts(facts,
        symbol === 'NVDA' ? source.replace('0000000001', '0000000002') : source);
    Object.assign(response.data, { fundamentals, quarterly, quarterlyTrend, fetchedAt: scan.data.generatedAt });
    return response;
}
