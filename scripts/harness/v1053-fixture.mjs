import { discoveryFixture, makeDiscoveryRow } from './discover-rankings-fixture.mjs';

export const fixture = structuredClone(discoveryFixture);
const { data } = fixture;
data.rankingVersion = 'fixture-v1053';
data.candidates.push(makeDiscoveryRow({ symbol: 'MSFT' }));
data.recoveryCandidates = [makeDiscoveryRow({ symbol: 'IBM', name: 'IBM', momentum6MonthPercent: -8 })];
const margin = { AAPL: 19, LLY: 18, NVDA: null, CAT: 15, MSFT: 20, COST: 25, IBM: 17 };
const universe = Object.keys(margin);
data.scanCoverage = { universe, checkedSymbols: universe };
for (const row of [...data.candidates, ...data.contenders, ...data.emergingCandidates, ...data.recoveryCandidates]) {
    const values = { revenueGrowthPercent: 5, grossMarginPercent: 40, operatingMarginPercent: margin[row.symbol],
        freeCashFlow: 100, debt: 80, cash: 90, shareChangePercent: 0 };
    row.qualityCoverage = {
        availableCount: Object.values(values).filter(value => value !== null).length,
        checks: Object.entries(values).map(([key, value]) => ({
            key, value, reportingPeriods: value === null ? [] : ['2025-12-31'],
            missingReason: value === null ? 'Margin unavailable' : null,
        })),
    };
}
export const rules = { minScore: 80, minOperatingMargin: 20 };
