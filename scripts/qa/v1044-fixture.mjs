import { healthFixture } from './v1026-fixture.mjs';

export function qualityFixture(fetchedAt, market = 'US') {
    const response = healthFixture(fetchedAt, market);
    const { quote, fundamentals } = response.data;
    Object.assign(quote.classification, { sector: 'Consumer Cyclical', industry: 'Auto Manufacturers' });
    const prior = fundamentals.history[1];
    prior.annualRevenue = 900;
    const opening = structuredClone(prior);
    opening.reportingPeriod = '2023-06-30';
    if (market === 'US') {
        opening.netIncomePeriodStart = '2022-07-01';
        opening.cashFlowInputs.operatingStart = opening.cashFlowInputs.capitalStart = opening.netIncomePeriodStart;
        Object.assign(opening.balanceSheet.reportedDebt, { reportingPeriod: opening.reportingPeriod,
            filed: '2023-08-15', accession: '0000000001-23-000001' });
    }
    fundamentals.history.push(opening);
    return response;
}

export function fillTemplate(template) {
    const values = [
        { assets: 1200, currentAssets: 500, currentLiabilities: 200, totalLiabilities: 600,
            retainedEarnings: 200, ebit: 100, effectiveTaxPercent: 25, equityMarketValue: 2000, commonMarketValue: 1600,
            inventory: 150, receivables: 80, interestExpense: 20, incomeBasisConfirmed: 1, commonEquityIssued: 0,
            operatingCashFlow: 50, longTermDebt: 120 },
        { assets: 1000, currentAssets: 400, currentLiabilities: 200, inventory: 100, receivables: 100,
            investedCapital: 500, incomeBasisConfirmed: 1, longTermDebt: 90 },
        { assets: 900 },
    ];
    return template.split('\n\n').map((block, index) => block.replace(/^([A-Za-z]+)=$/gm, (_, field) =>
        field + '=' + (field === 'reference' ? 'Synthetic annual report ' + index : values[index][field] ?? ''))).join('\n\n');
}
