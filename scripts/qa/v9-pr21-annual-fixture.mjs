// Synthetic annual periods shared by the Compare and Financials browser checks.
export function annualHistoryFixture(symbol, market) {
    const currency = market === 'MY' ? 'MYR' : 'USD';
    const annual = {
        annualRevenue: 10000, annualNetIncome: market === 'MY' ? 300 : -300,
        freeCashFlow: market === 'MY' ? 300 : 0, debt: market === 'MY' ? 50 : 100,
        cash: market === 'MY' ? 30 : 120, shares: null, shareChangePercent: null,
        revenueGrowthPercent: 10, grossMarginPercent: 40, operatingMarginPercent: market === 'MY' ? 0 : 22,
        reportingPeriod: market === 'MY' ? '2025-06-30' : '2025-09-27', source: 'Yahoo Finance', currency,
    };
    const prior = symbol === 'MSFT'
        ? [{ reportingPeriod: '2022-09-30', operatingMarginPercent: 40 },
            { reportingPeriod: '2023-09-30', operatingMarginPercent: null, comparableAnnual: false }]
        : market === 'MY'
            ? [{ reportingPeriod: '2024-06-30', operatingMarginPercent: -4.25 },
                { reportingPeriod: '2023-06-30', operatingMarginPercent: -2 }]
            : [{ reportingPeriod: '2021-09-30', operatingMarginPercent: 22 },
                { reportingPeriod: '2023-09-30', operatingMarginPercent: 22, annualNetIncome: null, freeCashFlow: 50_000_000_000 },
                { reportingPeriod: '2024-09-28', operatingMarginPercent: 22, annualNetIncome: 0, freeCashFlow: -200 }];
    let history = [annual, ...prior.map(period => ({ ...annual, ...period }))];
    if (symbol === 'P6') {
        const sourceUrl = 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json';
        return { annual: { ...annual, source: 'SEC EDGAR', reportingPeriod: null, annualNetIncome: null, freeCashFlow: null },
            history: [], annualCurrencyMismatches: [
                { reportingPeriod: '2025-09-27', field: 'annualNetIncome', value: -125, currency: 'EUR', sourceUrl },
                { reportingPeriod: '2025-09-27', field: 'freeCashFlow', value: null, currency: 'GBP', sourceUrl },
                { reportingPeriod: '2025-09-27', field: 'freeCashFlow', value: null, currency: 'USD', sourceUrl },
            ] };
    }
    if (symbol === 'P8') {
        // A GBP-only latest period and a mixed-currency earlier period remain separate observations.
        history[2] = { ...history[2], source: 'SEC EDGAR', sourceUrl: 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json' };
        history[3] = { ...history[3], currency: 'EUR', freeCashFlow: null };
        history = history.slice(1);
        return { annual: history[2], history, annualCurrencyMismatches: [
            { reportingPeriod: '2025-09-27', field: 'annualNetIncome', currency: 'GBP', value: -999 },
            { reportingPeriod: '2024-09-28', field: 'freeCashFlow', currency: 'USD', value: 0 },
        ] };
    }
    return { annual, history: symbol === 'P7' ? [] : history };
}
