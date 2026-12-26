import { discoveryFixture } from './discover-rankings-fixture.mjs';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { scoreDiscoveryQuality } = load('src/lib/research/discovery-quality.ts');

export function pullbackFixture() {
    const payload = structuredClone(discoveryFixture);
    const scan = payload.data;
    const universe = ['AAPL', 'LLY', 'NVDA', 'CAT', 'COST', 'IBM', 'MSFT'];
    scan.scanCoverage = { universe, checkedSymbols: universe };
    scan.rankingVersion = '4';
    scan.dailyChanges = { date: '2026-11-25', previousDate: '2026-11-24', alignedSymbols: universe, comparison: null, warningHistory: [] };
    const annual = '2025-12-31';
    const prior = '2024-12-31';
    const balance = { reportingPeriods: ['2026-09-30'], currency: 'USD' };
    const { score, coverage } = scoreDiscoveryQuality({
        reportingPeriod: annual, history: [{ reportingPeriod: annual }, { reportingPeriod: prior }],
        revenueGrowthPercent: -3, grossMarginPercent: 54, operatingMarginPercent: 24,
        freeCashFlow: 1000, cash: 200, debt: 100, shareChangePercent: 0,
        metricProvenance: { cash: balance, debt: balance, shareChange: { reportingPeriods: [prior, annual] } },
    }, 85);
    for (const row of scan.candidates.slice(0, 3)) {
        Object.assign(row, { qualityScore: score, qualityCoverage: structuredClone(coverage),
            momentum3MonthAvailable: true, priceObservedAt: '2026-11-25T21:00:00.000Z', price: 95,
            riskMissingChecks: [], qualityReasons: ['Revenue -3.0%', 'Positive free cash flow'] });
    }
    Object.assign(scan.candidates[0], { flags: ['Abnormal volume spike'], volumeSpikeRatio: 5, riskScore: 20, risk: 'moderate' });
    scan.candidates[1].price = 95.01;
    scan.candidates[2].valuation.gap = 'split';
    scan.rankTimeline = { market: 'US', universe, rankingVersion: '4', days: [
        ['2026-11-24', 98], ['2026-11-18', 100], ['2026-10-23', 150],
    ].map(([date, price]) => ({
        generatedAt: date + 'T22:00:00.000Z',
        candidates: scan.candidates.slice(0, 3).map(({ symbol }, i) => ({
            symbol, rank: i + 1, price, priceObservedAt: date + 'T21:00:00.000Z',
        })),
        earlyCandidates: null,
        checkedCandidates: universe.map(symbol => ({ symbol })),
    })) };
    return payload;
}
