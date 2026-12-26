import { createRequire } from 'node:module';

const { calculateMarketCalibration } = createRequire(import.meta.url)('../../src/lib/market-calibration.ts');

// Deliberately leave gaps and include both ineligible and unfinished periods.
export function regimeFixture(market = 'US', current = 45) {
    const my = market === 'MY';
    const history = [
        ['2026-06-20', my ? 68 : 50], ['2026-06-21', 55], ['2026-06-22', 75],
        ['2026-07-02', 51], ['2026-07-20', 49], ['2026-07-30', 52],
        ['2026-08-25', my ? 70 : 47], ['2026-09-11', 45], ['2026-09-12', current],
    ].map(([date, score]) => ({
        date, score, tier: score >= 65 ? 'buy' : 'neutral',
        origin: date === '2026-07-02' ? 'reconstructed' : 'observed',
        model_version: date === '2026-07-30' ? '2.1.0' : '2.2.0',
        ...(my ? { my_news_eligibility_version: 1 } : {}),
    }));
    const calibration = calculateMarketCalibration({
        benchmarkSymbol: my ? 'FBM KLCI' : 'VOO', benchmarkName: 'Synthetic index', mode: 'standard',
        generatedAt: '2026-09-12T00:00:00Z',
        snapshots: history.map(row => ({
            ...row, modelVersion: row.model_version,
            validationEligible: row.date !== '2026-07-20' && row.model_version === '2.2.0',
        })),
        prices: [
            ['2026-06-20', 100], ['2026-06-21', 101], ['2026-06-27', 110],
            ['2026-07-02', 100], ['2026-07-09', 100], ['2026-07-20', 95], ['2026-08-01', 98],
            ['2026-08-25', 100], ['2026-09-01', 103], ['2026-09-11', 105],
        ].map(([date, close]) => ({ date, close })),
    });
    return { score_history: history, historical_validation: calibration };
}

export function regimeResponse(key, json) {
    Object.assign(json.data.metadata, regimeFixture(key.split(':')[0], json.data.composite_score));
    return { json };
}
