export const today = '2026-09-14';

export function chartFixture(symbol, length = 25) {
    const points = [];
    let close = 100;
    for (let day = Date.parse('2026-08-03'); points.length < length; day += 86400000) {
        const date = new Date(day);
        if ([0, 6].includes(date.getUTCDay())) continue;
        if (points.length) close *= 1 + (points.length % 2 ? 0.02 : -0.02) * (symbol === 'MSFT' ? -1 : 1);
        points.push({
            time: date.toISOString().slice(0, 10), close, open: close, high: close, low: close, volume: 1000,
            ma50: null, ma200: null, ema20: null, ema50: null, sma200: null, averageVolume20: null, rsi14: null,
            macd: null, macdSignal: null, macdHistogram: null, atr14: null, atrPercent14: null, anchoredVwap: null,
            adx14: null, plusDi14: null, minusDi14: null, supertrend: null, supertrendDirection: null,
        });
    }
    const chart = { interval: '1d', points, dailyHistoryMetadataVerified: true, provenance: { source: 'Yahoo Finance', currency: 'USD' } };
    return { success: true, data: { market: 'US', symbol, chart, fetchedAt: today + 'T12:00:00.000Z' } };
}
