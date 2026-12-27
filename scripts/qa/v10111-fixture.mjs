export const now = '2026-12-25T23:30:00.000Z';
export const today = now.slice(0, 10);
const position = (symbol, accountLabel = 'LocalBook111', market = 'US', currency = 'USD') => ({
    accountLabel, symbol, market, currency, quantity: 1, averageCost: 10, importedAt: now, provenanceLabel: 'Fixture',
});
export const snapshot = {
    version: 1, updatedAt: now,
    holdings: [position('AAPL'), position('AAPL', 'Other'), position('MSFT'), position('NVDA'),
        position('GAP'), position('ZZZZ'), position('AAPL', 'FX', 'US', 'MYR'), position('AAPL', 'Bursa', 'MY', 'MYR')],
    cashBalances: [{ accountLabel: 'LocalBook111', currency: 'USD', balance: 5000, importedAt: now, provenanceLabel: 'Fixture' }],
};
export const records = ['AAPL', 'MSFT', 'NVDA', 'GAP', 'ZZZZ', 'WATCH', 'MY:AAPL'].map(key => ({
    symbol: key.split(':').at(-1), market: key.includes(':') ? 'MY' : 'US', companyName: 'Fixture ' + key, notes: '',
}));
export const items = records.map(({ symbol, market }) => symbol === 'ZZZZ'
    ? { success: false, symbol, market, error: 'Unavailable' }
    : { success: true, data: { symbol, market, providerSymbol: symbol, fetchedAt: now, quote: {
        name: symbol, currency: market === 'MY' ? 'MYR' : 'USD', price: market === 'MY' ? 20 : symbol === 'MSFT' ? 200 : 100,
        dailyChangePercent: 0, observedAt: now,
    } } });
export const estimate = (symbol, date) => ({
    id: symbol + '-' + date, symbol, market: 'US', type: 'earnings', title: 'Earnings announcement', detail: 'Fixture',
    source: 'Nasdaq earnings calendar', sourceDate: date, displayDate: date, timezone: 'UTC', freshness: 'scheduled',
    urgency: 'upcoming', targetHref: '/research?ticker=' + symbol + '&tab=events', earningsTiming: 'time-not-supplied',
});
export const calendar = { success: true, data: { generatedAt: now, rangeDays: 30, timezone: 'UTC', events: [
    estimate('AAPL', '2026-12-30'), estimate('AAPL', today), estimate('MSFT', '2026-12-27'),
    estimate('NVDA', '2026-12-31'), estimate('ZZZZ', '2026-12-26'), estimate('WATCH', today),
], macroEvents: [], warnings: [] } };
