import { trendFixture } from './v1082-fixture.mjs';

export const fetchedAt = '2026-12-01T00:00:00Z';

export function comparisonFixture(symbol, state = 'full') {
    const sample = trendFixture(fetchedAt, state === 'apart' ? 'gaps' : state);
    // Give the peer its own issuer, filing accessions and Company Facts URLs.
    const response = symbol === 'AAPL' ? sample : JSON.parse(JSON.stringify(sample).replaceAll('0000000001', '0000000002'));
    const { data } = response;
    data.symbol = symbol;
    data.quote.name = 'Fixture ' + symbol;
    Object.assign(data.quote.classification, { sector: 'Technology', industry: 'Test equipment' });
    Object.assign(data.fundamentals.history[0], { netIncomePeriodStart: '2025-07-01', annualNetIncome: 120,
        operatingMarginPercent: symbol === 'AAPL' ? 12 : 15 });
    Object.assign(data.fundamentals, { annualNetIncome: 120, operatingMarginPercent: data.fundamentals.history[0].operatingMarginPercent });
    if (state === 'gaps' || state === 'apart') {
        const slots = data.quarterlyTrend.quarters;
        Object.assign(slots[2].comparison.current, { revenue: 363, operatingIncome: null });
        if (state === 'apart') {
            slots[0].comparison.current.start = '2025-07-02';
            slots[2].comparison.prior.start = '2025-01-02';
        }
    }
    return response;
}
