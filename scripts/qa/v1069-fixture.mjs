import { bursaFixture } from './v1056-fixture.mjs';

export function bursaAnnualFixture(symbol, now) {
    const response = bursaFixture(symbol, now);
    const { quote, fundamentals } = response.data;
    const bank = ['1155', '1295'].includes(symbol);
    const telecom = ['6947', '6012'].includes(symbol);
    const first = ['1155', '5347', '6947'].includes(symbol);
    Object.assign(quote.classification, {
        sector: bank ? 'Financial Services' : telecom ? 'Communication Services' : 'Utilities',
        industry: bank ? 'Banks - Regional' : telecom ? 'Telecom Services' : 'Utilities - Regulated Electric',
    });
    const prior = {
        reportingPeriod: '2024-12-31', source: 'Yahoo Finance', currency: 'MYR',
        annualRevenue: 100_000_000, revenueGrowthPercent: null, operatingMarginPercent: null, grossMarginPercent: null,
        annualNetIncome: null, freeCashFlow: null, debt: null, cash: null, shares: null, shareChangePercent: null,
    };
    const latest = {
        ...prior, reportingPeriod: '2025-12-31', comparisonPeriod: prior.reportingPeriod,
        comparisonRevenue: prior.annualRevenue, comparableAnnual: true,
        annualRevenue: first ? 112_000_000 : 95_000_000, revenueGrowthPercent: first ? 12 : -5,
        operatingMarginPercent: first ? 10 : -2, annualNetIncome: first ? 8_000_000 : -1_000_000,
        debt: first ? 0 : 12_000_000, cash: 4_000_000,
    };
    for (const key of Object.keys(fundamentals)) if (key in latest) fundamentals[key] = latest[key];
    fundamentals.history = [latest, prior];
    const balance = { currency: 'MYR', reportingPeriods: [latest.reportingPeriod] };
    fundamentals.metricProvenance = {
        debt: balance, cash: structuredClone(balance),
        shares: { currency: null, reportingPeriods: [] }, shareChange: { currency: null, reportingPeriods: [] },
    };
    return response;
}
