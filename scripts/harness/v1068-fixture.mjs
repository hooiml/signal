import { pullbackFixture } from './v1054-fixture.mjs';

export function laterPullbackFixture(split = false) {
    const payload = pullbackFixture();
    const scan = payload.data;
    scan.generatedAt = '2027-02-12T22:00:00.000Z';
    scan.dailyChanges.date = '2027-02-12';
    scan.dailyChanges.previousDate = '2027-02-11';
    scan.dailyChanges.alignedSymbols = ['AAPL'];
    scan.rankTimeline.days = ['2027-02-11', '2027-02-09'].map((date, index) => ({
        generatedAt: date + 'T22:00:00.000Z',
        candidates: [{ symbol: 'AAPL', rank: 1, price: 99 - index, priceObservedAt: date + 'T21:00:00.000Z' }],
        earlyCandidates: null, checkedCandidates: [{ symbol: 'AAPL' }],
    }));
    const row = scan.candidates[0];
    Object.assign(row, {
        priceObservedAt: '2027-02-12T21:00:00.000Z', price: 102, qualityScore: 67,
        annualizedVolatilityPercent: 78, risk: 'high', riskScore: 40,
        flags: ['Abnormal volume spike', 'Very high volatility'],
    });
    for (const check of row.qualityCoverage.checks) {
        check.reportingPeriods = check.reportingPeriods.map(date =>
            date === '2024-12-31' ? '2025-12-31' : date === '2025-12-31' ? '2026-12-31' : date);
        if (check.key === 'operatingMarginPercent') check.value = 17;
    }
    if (split) {
        row.valuation.gap = 'split';
        delete row.valuation.secShare;
        row.price = 51;
    }
    return payload;
}
