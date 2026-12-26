import { fillTemplate, qualityFixture } from '../qa/v1044-fixture.mjs';

export function warningFixture(fetchedAt, market = 'US') {
    const response = qualityFixture(fetchedAt, market);
    const f = response.data.fundamentals;
    const [latest, , oldest] = f.history;
    latest.annualNetIncome = f.annualNetIncome = 120;
    oldest.annualNetIncome = 60;
    oldest.freeCashFlow = 120;
    if (market === 'US') {
        oldest.cashFlowInputs.operatingCashFlow = 130;
        for (const row of f.history) row.sourceUrl = 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000000001.json';
    }
    return response;
}

export function warningInput(template) {
    return fillTemplate(template).replace(/^inventory=$/m, 'inventory=80').replace(/^receivables=$/m, 'receivables=50');
}
