import { discoveryFixture, makeDiscoveryRow } from '../harness/discover-rankings-fixture.mjs';

export function sectorStrengthFixture() {
    const fixture = structuredClone(discoveryFixture);
    const { data } = fixture;
    const [apple, lily, nvidia, cat] = data.candidates;
    Object.assign(apple, { momentum3MonthPercent: 0, momentum6MonthPercent: 12 });
    Object.assign(nvidia, { momentum3MonthPercent: 40, momentum6MonthAvailable: false });
    const ibm = makeDiscoveryRow({ symbol: 'IBM', name: 'IBM', momentum3MonthPercent: -8, momentum6MonthPercent: 8 });
    const microsoft = makeDiscoveryRow({ momentum3MonthPercent: -4, momentum6MonthPercent: -2 });
    data.candidates.push(ibm, microsoft);
    const alignedSymbols = [...data.candidates, ...data.contenders].map(row => row.symbol);
    for (const row of [...data.candidates, ...data.contenders, ...data.emergingCandidates]) {
        row.priceObservedAt = '2026-11-25T21:00:00.000Z';
        row.momentum3MonthAvailable = true;
        row.momentum6MonthAvailable ??= true;
    }
    // A large move from another session must not lead either period.
    data.candidates.push(makeDiscoveryRow({ symbol: 'AMD', name: 'AMD', priceObservedAt: '2026-11-24T21:00:00.000Z',
        momentum3MonthPercent: 90, momentum6MonthPercent: 95, momentum3MonthAvailable: true, momentum6MonthAvailable: true }));
    const universe = [...alignedSymbols, 'AMD'];
    data.universeSize = data.scannedCount = universe.length;
    data.rankingVersion = '4';
    data.scanCoverage = { universe, checkedSymbols: universe };
    const prior = [microsoft, nvidia, ibm, lily, cat, apple];
    data.dailyChanges = {
        date: '2026-11-25', previousDate: '2026-11-24', alignedSymbols, warningHistory: [],
        comparison: {
            previousGeneratedAt: '2026-11-24T22:00:00.000Z',
            previousScannedSymbols: universe, currentScannedSymbols: alignedSymbols, partialCoverage: true,
            candidates: prior.map(({ symbol, sector, risk }, index) => ({ symbol, sector, risk, rank: index + 1 })),
            earlyCandidates: null,
        },
    };
    return fixture;
}
