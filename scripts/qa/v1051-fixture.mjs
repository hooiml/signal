import { qualityFixture } from './v1044-fixture.mjs';

export function ideaFixture(fetchedAt) {
    const response = qualityFixture(fetchedAt);
    response.data.sources = ['SEC EDGAR', 'Yahoo Finance'];
    for (const row of response.data.fundamentals.history) {
        row.sourceUrl = 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json';
        row.annualRevenueAccession = '0000320193-' + row.reportingPeriod.slice(2, 4) + '-000001';
    }
    response.data.chart.points = ['2025-12-15', '2025-12-16'].map((time, index) => ({
        time, open: 100, low: 96, high: 110, close: index ? 105 : 98, ema50: 110, sma200: 108,
        volume: null, ma50: 100, ma200: null, ema20: null, averageVolume20: null, rsi14: null, macd: null,
        macdSignal: null, macdHistogram: null, atr14: null, atrPercent14: null, anchoredVwap: null,
        adx14: null, plusDi14: null, minusDi14: null, supertrend: null, supertrendDirection: null,
    }));
    return response;
}
