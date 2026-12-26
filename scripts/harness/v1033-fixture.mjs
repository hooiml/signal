import { createRequire } from 'node:module';

const { calculateMarketCalibration } = createRequire(import.meta.url)('../../src/lib/market-calibration.ts');

// Synthetic coverage only. Flat prices make zero returns distinct from missing outcomes.
export function calibrationFixture() {
    const dates = ['2026-01-02', '2026-01-05', '2026-01-07', '2026-01-22', '2026-02-02'];
    return calculateMarketCalibration({
        mode: 'standard', benchmarkSymbol: 'VOO', benchmarkName: 'Synthetic benchmark fixture',
        generatedAt: '2026-02-05T23:00:00Z',
        snapshots: dates.map((date, i) => ({
            date, score: 50, tier: 'neutral', origin: i === 1 ? 'reconstructed' : 'observed',
            validationEligible: i !== 2, modelVersion: i === 2 ? '2.1.0' : '2.2.0',
        })).reverse(),
        prices: [...dates, '2026-02-05'].map(date => ({ date, close: 100 })),
    });
}

export function historyFixture(json) {
    const { metadata } = json.data;
    metadata.historical_validation = calibrationFixture();
    metadata.score_history = [
        metadata.score_history[0],
        { date: '2026-09-02', score: 52, tier: 'neutral', origin: 'observed', model_version: '2.2.0' },
        { date: '2026-07-02', score: 48, tier: 'neutral', origin: 'reconstructed', model_version: '2.2.0' },
    ];
    return { json };
}
