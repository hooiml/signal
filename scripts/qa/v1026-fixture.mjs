import { researchSnapshotFixture } from '../harness/research-read-fixture.mjs';

export function healthFixture(fetchedAt, market = 'MY') {
    const response = structuredClone(researchSnapshotFixture);
    const { data } = response;
    const symbol = market === 'MY' ? '1155' : 'AAPL';
    const currency = market === 'MY' ? 'MYR' : 'USD';
    const history = [2025, 2024].map(year => {
        const current = year === 2025;
        const reportingPeriod = `${year}-06-30`;
        const start = `${year - 1}-07-01`;
        const row = { reportingPeriod, currency, annualRevenue: 1000, revenueGrowthPercent: null,
            annualNetIncome: current ? 80 : 100, freeCashFlow: current ? 40 : 100, debt: current ? 120 : 90,
            grossMarginPercent: current ? 35 : 40, operatingMarginPercent: current ? -2 : 8, cash: null };
        if (market === 'MY') return { ...row, source: 'Yahoo Finance', shares: current ? 105 : 100,
            shareBasis: 'diluted average', shareChangePercent: current ? 5 : null };
        return { ...row, source: 'SEC EDGAR', netIncomePeriodStart: start, shares: null, shareChangePercent: null,
            cashFlowInputs: { operatingStart: start, capitalStart: start, operatingCashFlow: row.freeCashFlow + 10, capitalExpenditure: 10 },
            balanceSheet: { cash: null, currentDebt: null, noncurrentDebt: null, debtGap: null, netCashGap: 'missing',
                reportedDebt: { value: row.debt, reportingPeriod, concept: 'LongTermDebt', currency,
                    filed: `${year}-08-15`, form: '10-K', accession: `0000000001-${year - 2000}-000001` } } };
    });
    Object.assign(data, { market, symbol, fetchedAt, warnings: [] });
    Object.assign(data.quote, { name: 'Fixture ' + symbol, currency, instrumentType: 'EQUITY',
        classification: { source: 'Yahoo Finance', instrumentType: 'EQUITY', sector: null, industry: null, retrievedAt: fetchedAt } });
    Object.assign(data.fundamentals, history[0], { history });
    data.chart.provenance = { source: 'Yahoo Finance', currency,
        splits: { dates: [], coverage: { startDate: history[1].reportingPeriod, endDate: history[0].reportingPeriod } } };
    return response;
}
