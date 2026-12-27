import { bursaAnnualFixture } from './v1069-fixture.mjs';

// Synthetic sparse Yahoo histories. The banks' latest year ends deliberately differ.
export function bursaHistoryFixture(symbol, now) {
    const response = bursaAnnualFixture(symbol, now);
    const { quote, fundamentals: f } = response.data;
    const bank = quote.classification.sector === 'Financial Services';
    const first = symbol === '1155' || symbol === '6947';
    if (bank) quote.classification.industry = 'Banks—Regional';
    const template = f.history[1];
    f.history = [2025, 2024, 2023, 2022, 2021].map((year, index) => ({
        ...template,
        reportingPeriod: symbol === '1295' && !index ? '2025-06-30' : year + '-12-31',
        annualRevenue: null,
        annualNetIncome: bank ? (first ? 6 - index : index - 2) * 1_000_000 : null,
        debt: bank ? null : (first ? index : index + 2) * 1_000_000,
        cash: bank ? null : 2_000_000,
    }));
    const latest = f.history[0];
    for (const key of Object.keys(f)) if (key in latest) f[key] = latest[key];
    for (const field of ['cash', 'debt']) {
        f.metricProvenance[field].reportingPeriods = bank ? [] : [latest.reportingPeriod];
    }
    return response;
}
