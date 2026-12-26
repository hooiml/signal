import { makeDiscoveryRow, fixtureTime } from './discover-rankings-fixture.mjs';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { scoreDiscoveryQuality } = load('src/lib/research/discovery-quality.ts');
const annual = '2025-12-31';
const periods = { reportingPeriods: [annual], currency: 'USD' };
const quality = scoreDiscoveryQuality({
    revenueGrowthPercent: 12, grossMarginPercent: 45, operatingMarginPercent: 23,
    freeCashFlow: 500, debt: 200, cash: 300, shareChangePercent: 0,
    reportingPeriod: annual, history: [{ reportingPeriod: annual }, { reportingPeriod: '2024-12-31' }],
    metricProvenance: { cash: periods, debt: periods, shareChange: periods },
}, 86);

function stock(symbol, name, options) {
    return makeDiscoveryRow({ symbol, name, riskMissingChecks: [], priceObservedAt: '2026-11-25T21:00:00Z',
        momentum3MonthAvailable: true, momentum6MonthAvailable: true, catalyst: null, ownership: null,
        distanceFromMa50Percent: 8, qualityScore: 60, qualityReasons: [], category: 'momentum only',
        rankChange1Week: null, scoreChange1Week: null, ...options });
}

const universe = ['AAPL', 'MSFT', 'CAT', 'NVDA', 'IBM', 'AMD'];
export const ideaFixture = {
    success: true,
    data: {
        generatedAt: fixtureTime.toISOString(), rankingVersion: 'v1050-fixture',
        dailyChanges: { date: '2026-11-25', previousDate: '2026-11-24', comparison: null, warningHistory: [] },
        universeSize: universe.length, scannedCount: universe.length,
        scanCoverage: { universe, checkedSymbols: universe },
        candidates: [
            stock('AAPL', 'Apple', { earlyTrendStage: 'emerging', distanceFromMa50Percent: 3.5, discoveryScore: 86 }),
            stock('MSFT', 'Microsoft', { qualityCoverage: quality.coverage, qualityScore: quality.score,
                qualityReasons: quality.reasons, category: quality.category, discoveryScore: 85 }),
            stock('CAT', 'Caterpillar', { sector: 'Industrials', discoveryScore: 76 }),
        ],
        contenders: [stock('NVDA', 'Nvidia', { rankChange1Week: 2, scoreChange1Week: 3,
            discoveryScore: 73, contenderReason: 'Below the leaders' })],
        emergingCandidates: [], performance: [], historySnapshotCount: 3, warnings: [],
    },
};
