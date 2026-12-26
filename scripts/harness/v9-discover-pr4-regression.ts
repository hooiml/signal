import assert from 'node:assert/strict';
import { balanceComparisonWarning, financialInputsText, nextCatalystText, rankedFinancialCoverage, sharedScanGaps, usableQualityChecks, valuationScreenText } from '../../src/components/v9/discovery-evidence-text';
import { classifyEarlyTrend } from '../../src/lib/research/discovery-opportunity';
import { scoreDiscoveryQuality } from '../../src/lib/research/discovery-quality';
import {
    defaultDiscoveryFilterState,
    extractDiscoverySectors,
    filterDiscoveryRows,
    formatDiscoveryBadges,
} from '../../src/lib/research/discover-v9';
import { calculateHistorySignals, DISCOVERY_RANKING_VERSION, encodeDiscoverySnapshot, parseDiscoverySnapshot, selectDiscoveryScanComparison, type DiscoveryScanMetadata } from '../../src/lib/research/discovery-history';
import {
    addPickerPreset,
    parsePickerPresets,
    PICKER_PRESET_LIMIT,
    removePickerPreset,
} from '../../src/lib/research/picker-presets';
import type { PickerConfig } from '../../src/lib/research/picker';
import type { QualityDiscoveryResult } from '../../src/lib/types/research-discovery';
import { checkDiscoveryScreens } from './discovery-screen-regression';
import './event-history-regression';

const makeRow = (overrides: Partial<QualityDiscoveryResult>): QualityDiscoveryResult => ({
    symbol: 'MSFT',
    name: 'Microsoft Corp.',
    price: 425,
    momentum3MonthPercent: 18,
    momentum6MonthPercent: 28,
    distanceFromMa50Percent: 6,
    averageDollarVolume: 1_000_000_000,
    volumeSpikeRatio: 1.1,
    maxDailyMovePercent: 3.5,
    annualizedVolatilityPercent: 22,
    aboveMa50: true,
    aboveMa200: true,
    trendScore: 84,
    riskScore: 12,
    risk: 'low',
    reasons: ['Sustained 3M/6M trend'],
    flags: [],
    qualityScore: 88,
    discoveryScore: 86,
    category: 'quality compounder',
    qualityReasons: ['Positive free cash flow'],
    sector: 'Technology',
    sectorRelativeStrengthPercent: 4.5,
    scoreChange1Day: 1,
    scoreChange1Week: 3,
    scoreChange1Month: null,
    rankChange1Week: 2,
    firstSeenAt: '2026-10-01T00:00:00.000Z',
    earlyTrendStage: 'confirmed',
    valuation: {
        guardrail: 'fair',
        priceEarnings: 31,
        priceSales: 10,
        freeCashFlowYieldPercent: 2.8,
    },
    catalyst: null,
    ownership: null,
    ...overrides,
});

checkDiscoveryScreens(makeRow);

const unavailable = { guardrail: 'unavailable', priceEarnings: null, priceSales: null, freeCashFlowYieldPercent: null } as const;
const splitGap = { ...unavailable, gap: 'split-coverage-unavailable' } as const;
const limited = [makeRow({ valuation: splitGap }), makeRow({ symbol: 'CAT', valuation: splitGap }),
    makeRow({ symbol: 'NVDA', valuation: unavailable }), makeRow({ symbol: 'HON' })];
const shared = sharedScanGaps(limited, false, false, true);
assert.deepEqual(shared.get(valuationScreenText(splitGap)), ['MSFT', 'CAT']);
assert.match(valuationScreenText(splitGap), /Split history does not cover/);
assert.match(valuationScreenText(unavailable), /no reason/i);
assert.equal(shared.has(valuationScreenText(unavailable)), false, 'a different reason stays on the row');
assert.equal(shared.has(valuationScreenText(limited[3].valuation)), false, 'measured valuations stay on their rows');
assert.equal(shared.get('Holder filings unavailable')?.length, 4);
assert.equal(shared.get('Earnings coverage incomplete')?.length, 4);
assert.equal(sharedScanGaps(limited.slice(0, 1), false, false, true).size, 0);
assert.equal(sharedScanGaps(limited, true, false, false).has('Holder filings unavailable'), false);
assert.equal(sharedScanGaps(limited, true, false, false).get('No earnings date supplied within 90 days')?.length, 4);
assert.equal([...sharedScanGaps(limited, false, true, true).keys()].some(message => /Earnings|Holder/.test(message)), false);
assert.equal(financialInputsText(undefined), 'Financial input coverage unknown');
const empty = scoreDiscoveryQuality(null, 84).coverage;
assert.equal(financialInputsText(empty), 'Financial inputs 0/7 reported');
assert.equal(usableQualityChecks(empty), '0/6 checks usable');
const figures = { revenueGrowthPercent: 12, grossMarginPercent: 0, operatingMarginPercent: 1,
    freeCashFlow: 100, debt: 30, cash: 40, shareChangePercent: 0 };
const complete = scoreDiscoveryQuality(figures, 84).coverage;
const mismatch = scoreDiscoveryQuality(figures, 84, 'currency').coverage;
assert.equal(usableQualityChecks(complete), '6/6 checks usable', 'reported zeroes count');
assert.equal(usableQualityChecks(mismatch), '5/6 checks usable');
assert.equal(usableQualityChecks(scoreDiscoveryQuality({ ...figures, cash: null }, 84).coverage), '5/6 checks usable');
assert.equal(financialInputsText(mismatch), 'Financial inputs 7/7 reported · Cash and debt use different currencies');
assert.match(financialInputsText({ ...mismatch, checks: mismatch.checks.map(check => ({
    ...check, currency: check.key === 'debt' ? 'USD' : 'EUR',
})) }), /Cash EUR vs debt USD · comparison excluded/);
const dates = (debt: string) => balanceComparisonWarning({ ...complete, balanceComparisonGap: 'date',
    checks: complete.checks.map(check => ({ ...check, reportingPeriods: [check.key === 'debt' ? debt : '2026-10-31'] })) });
assert.equal(dates('2023-07-31'), 'Cash Oct 2026 vs debt Jul 2023 · comparison excluded');
assert.equal(dates('2026-10-01'), 'Cash 31 Oct 2026 vs debt 1 Oct 2026 · comparison excluded');
assert.equal(dates('2026-02-31'), 'Cash and debt reporting dates do not align');
assert.match(financialInputsText({ ...complete, balanceComparisonGap: 'basis' }), /incompatible filing/);
assert.equal(rankedFinancialCoverage([]), null);
assert.equal(rankedFinancialCoverage(limited), 'Financial coverage unknown');
assert.equal(rankedFinancialCoverage([makeRow({ qualityCoverage: mismatch }), makeRow({ symbol: 'CAT', qualityCoverage: complete }),
    makeRow({ symbol: 'NVDA' })]), 'Complete financial inputs · 1/3 stocks · 1 unknown');
assert.equal(rankedFinancialCoverage([makeRow({ qualityCoverage: complete })]), 'Complete financial inputs · 1/1 stock');
const dated = makeRow({ nextEarnings: { type: 'earnings', date: '2027-01-26', timing: 'time-not-supplied',
    source: 'Fizland earnings calendar', fiscalQuarterEnding: null, epsForecast: null } });
assert.equal(nextCatalystText(dated, true, true), 'Earnings · 26 Jan 2027 · Time not supplied\nUnconfirmed estimate · Fizland');
assert.match(nextCatalystText(dated, false, true, new Map([['MSFT', '2026-12-21T00:00:00Z']])), /May be stale$/);
assert.equal(nextCatalystText(limited[0], true, true), 'Earnings loading…');
assert.equal(classifyEarlyTrend(makeRow({ distanceFromMa50Percent: 6 })), 'emerging');
assert.equal(classifyEarlyTrend(makeRow({ distanceFromMa50Percent: 6.01 })), 'confirmed');
assert.equal(classifyEarlyTrend(makeRow({ distanceFromMa50Percent: 12 })), 'confirmed');
assert.equal(classifyEarlyTrend(makeRow({ distanceFromMa50Percent: 12.01 })), 'extended');
assert.equal(classifyEarlyTrend(makeRow({ momentum3MonthPercent: 35.01 })), 'extended');
assert.equal(classifyEarlyTrend(makeRow({ momentum6MonthPercent: 0 })), 'not ready');

// 1. Rank, score, and New badges
assert.deepEqual(formatDiscoveryBadges(makeRow({ rankChange1Week: 4, scoreChange1Day: -3 })), [{
    label: '1W rank ▲ +4',
    tone: 'up',
    title: '1-week rank change',
}, {
    label: '1D score ▼ -3 pts',
    tone: 'down',
    title: '1-day score change',
}]);
const noPeriodHistory = { rankChange1Week: null, scoreChange1Day: null, scoreChange1Week: null };
assert.deepEqual(formatDiscoveryBadges(makeRow(noPeriodHistory)), []);
assert.deepEqual(formatDiscoveryBadges(makeRow({ rankChange1Week: 0, scoreChange1Day: 0 })), []);
assert.deepEqual(formatDiscoveryBadges(makeRow({ ...noPeriodHistory, isNewToRankedList: true })), [{
    label: 'New to this list',
    tone: 'new',
    title: 'Checked but unranked on this list in the previous comparable scan',
}]);

const currentTime = '2026-11-29T10:00:00.000Z';
const previousTime = '2026-11-29T09:00:00.000Z';
const msft = { symbol: 'MSFT', discoveryScore: 72, price: 400 };
const nvda = { symbol: 'NVDA', discoveryScore: 75, price: 100 };
const scanScope = { market: 'US', universe: ['MSFT', 'NVDA', 'AAPL'], rankingVersion: DISCOVERY_RANKING_VERSION } as const;
const fullScan = { scope: scanScope, coveredSymbols: scanScope.universe } satisfies DiscoveryScanMetadata;
const snapshotRows = encodeDiscoverySnapshot([msft, nvda], [nvda], ['MSFT', 'NVDA'], fullScan);
assert.deepEqual(snapshotRows.slice(0, -1), [{ ...msft, rank: 1 }, { ...nvda, rank: 2 }]);
const previous = parseDiscoverySnapshot(previousTime, JSON.parse(JSON.stringify(snapshotRows)));
const legacy = parseDiscoverySnapshot(previousTime, snapshotRows.slice(0, -1));
assert.deepEqual(legacy.candidates, previous.candidates);
assert.deepEqual(previous.earlyCandidates, [{ ...nvda, rank: 1 }]);

const older = parseDiscoverySnapshot('2026-11-22T10:00:00.000Z', encodeDiscoverySnapshot([msft, nvda], [nvda, msft], ['MSFT', 'NVDA'], fullScan));
const priorDay = parseDiscoverySnapshot('2026-11-28T10:00:00.000Z', encodeDiscoverySnapshot([msft], [{ ...msft, discoveryScore: 78 }], ['MSFT'], fullScan));
const history = [older, previous, priorDay];
const trendingMember = calculateHistorySignals('MSFT', 80, 1, currentTime, scanScope, history);
assert.equal(trendingMember.isNewToRankedList, false, 'prior membership counts even when the latest scan is too recent for period deltas');
assert.equal(trendingMember.rankChange1Week, 0);
assert.equal(trendingMember.scoreChange1Day, 8);
const earlyEntrant = calculateHistorySignals('MSFT', 80, 1, currentTime, scanScope, history, 'earlyCandidates');
assert.equal(earlyEntrant.isNewToRankedList, true, 'latest Early trends omission counts even when trending and older Early trends contained the ticker');
assert.equal(earlyEntrant.rankChange1Week, 1);
assert.equal(earlyEntrant.scoreChange1Day, 2);
assert.deepEqual(formatDiscoveryBadges(makeRow(earlyEntrant)).map(({ label }) => label), ['1W rank ▲ +1', '1D score ▲ +2 pts', 'New to this list']);

const signalsFor = (snapshots: Parameters<typeof calculateHistorySignals>[5]) =>
    calculateHistorySignals('MSFT', 80, 1, currentTime, scanScope, snapshots, 'earlyCandidates');
const latestMember = parseDiscoverySnapshot(previousTime, encodeDiscoverySnapshot([nvda], [msft], ['MSFT', 'NVDA'], fullScan));
assert.deepEqual(formatDiscoveryBadges(makeRow(signalsFor([latestMember]))), []);
assert.deepEqual(formatDiscoveryBadges(makeRow(signalsFor([]))), [], 'first scan or failed history read');
assert.deepEqual(formatDiscoveryBadges(makeRow(signalsFor([legacy]))), [], 'legacy scan did not store the Early trends list');
assert.equal(
    calculateHistorySignals('MSFT', 80, 1, currentTime, scanScope, [parseDiscoverySnapshot(previousTime, [{ ...nvda, rank: 1 }])]).isNewToRankedList,
    false,
    'legacy Trending history did not retain which missing symbols had provider coverage',
);
const noCoverage = parseDiscoverySnapshot(previousTime, encodeDiscoverySnapshot([nvda], [nvda], ['NVDA'], fullScan));
assert.equal(signalsFor([noCoverage]).isNewToRankedList, false, 'a provider gap for the current ticker cannot establish absence');
const providerFailure = parseDiscoverySnapshot(previousTime, encodeDiscoverySnapshot([], [], [], fullScan));
assert.equal(signalsFor([providerFailure]).isNewToRankedList, false, 'an all-provider failure cannot establish absence');
const measuredEmpty = parseDiscoverySnapshot(previousTime, encodeDiscoverySnapshot([], [], ['MSFT'], fullScan));
assert.equal(signalsFor([measuredEmpty]).isNewToRankedList, true, 'a measured empty list establishes absence');
const malformed = parseDiscoverySnapshot(previousTime, [{ kind: 'ranked-list-history', earlyCandidates: [null], scannedSymbols: ['MSFT'], scan: fullScan }]);
const olderOmission = parseDiscoverySnapshot('2026-11-29T08:00:00.000Z', encodeDiscoverySnapshot([nvda], [nvda], ['MSFT', 'NVDA'], fullScan));
assert.equal(signalsFor([olderOmission, malformed]).isNewToRankedList, false, 'unusable latest list cannot be replaced by an older absence');
assert.equal(signalsFor([{ ...measuredEmpty, generatedAt: currentTime }]).isNewToRankedList, false, 'the current observation cannot serve as its own comparator');

const rankedMsft = { ...msft, sector: 'Technology', risk: 'low' } as const;
const rankedNvda = { ...nvda, sector: 'Semiconductors', risk: 'moderate' } as const;
const scopedSnapshot = (generatedAt: string, scope: DiscoveryScanMetadata['scope'] = scanScope) =>
    parseDiscoverySnapshot(generatedAt, JSON.parse(JSON.stringify(encodeDiscoverySnapshot(
        [rankedMsft, rankedNvda], [rankedNvda], scanScope.universe, { ...fullScan, scope },
    ))));

const scopedPrevious = scopedSnapshot(previousTime);
assert.deepEqual(selectDiscoveryScanComparison(currentTime, fullScan, [
    { ...scopedPrevious, generatedAt: '2026-11-29T08:00:00.000Z' },
    scopedSnapshot('2026-11-29T09:10:00.000Z', { ...scanScope, market: 'MY' }),
    scopedPrevious,
    scopedSnapshot('2026-11-29T09:20:00.000Z', { ...scanScope, universe: ['MSFT', 'NVDA', 'AMZN'] }),
    scopedSnapshot('2026-11-29T09:30:00.000Z', { ...scanScope, universe: ['NVDA', 'MSFT', 'AAPL'] }),
    scopedSnapshot('2026-11-29T09:40:00.000Z', { ...scanScope, rankingVersion: '1' }),
    { ...previous, generatedAt: '2026-11-29T09:50:00.000Z', scanScope: undefined },
    scopedSnapshot(currentTime),
    scopedSnapshot('2026-11-29T11:00:00.000Z'),
    scopedSnapshot('invalid date'),
]), {
    previousGeneratedAt: previousTime,
    candidates: [
        { symbol: 'MSFT', rank: 1, sector: 'Technology', risk: 'low', discoveryScore: msft.discoveryScore },
        { symbol: 'NVDA', rank: 2, sector: 'Semiconductors', risk: 'moderate', discoveryScore: nvda.discoveryScore },
    ],
    earlyCandidates: [{ symbol: 'NVDA', rank: 1, sector: 'Semiconductors', risk: 'moderate', discoveryScore: nvda.discoveryScore }],
    previousScannedSymbols: scanScope.universe,
    currentScannedSymbols: scanScope.universe,
    partialCoverage: false,
}, 'only the latest earlier scan with the same market, ordered universe and ranking rules qualifies');

assert.equal(selectDiscoveryScanComparison(currentTime, fullScan, []), null, 'first scan');
assert.equal(selectDiscoveryScanComparison(currentTime, fullScan, [legacy, { ...previous, scanScope: undefined }]), null, 'legacy history has unknown scope');

const partialPrevious = parseDiscoverySnapshot(previousTime, encodeDiscoverySnapshot(
    [rankedMsft], [], ['MSFT', 'NVDA'], { ...fullScan, coveredSymbols: ['MSFT'] },
));
const partialComparison = selectDiscoveryScanComparison(currentTime, { ...fullScan, coveredSymbols: ['MSFT', 'NVDA'] }, [partialPrevious]);
assert.deepEqual(partialComparison?.previousScannedSymbols, ['MSFT'], 'exclude both missing quotes and missing ranking inputs from absence evidence');
assert.deepEqual(partialComparison?.currentScannedSymbols, ['MSFT', 'NVDA']);
assert.deepEqual(partialComparison?.earlyCandidates, [], 'an observed empty list is distinct from unknown list membership');
assert.equal(partialComparison?.partialCoverage, true);
assert.equal(calculateHistorySignals('NVDA', 80, 1, currentTime, scanScope, [partialPrevious]).isNewToRankedList, false, 'a prior quote alone cannot prove a new entry');

const damagedTime = '2026-11-29T09:55:00.000Z';
const damaged = parseDiscoverySnapshot(damagedTime, [
    { ...rankedMsft, rank: 1, risk: null },
    { kind: 'ranked-list-history', earlyCandidates: [{ ...rankedNvda, rank: 1 }], scannedSymbols: scanScope.universe, scan: fullScan },
]);
const damagedComparison = selectDiscoveryScanComparison(currentTime, fullScan, [damaged, scopedPrevious]);
assert.equal(damagedComparison?.previousGeneratedAt, damagedTime, 'do not go back further when the prior same-scope list is unusable');
assert.equal(damagedComparison?.candidates, null, 'missing filter evidence prevents a membership comparison for that list');
assert.deepEqual(damagedComparison?.earlyCandidates, [{ symbol: 'NVDA', rank: 1, sector: 'Semiconductors', risk: 'moderate', discoveryScore: nvda.discoveryScore }]);

const invalidCoverage = parseDiscoverySnapshot(previousTime, [
    { ...rankedMsft, rank: 1 },
    { kind: 'ranked-list-history', earlyCandidates: [], scannedSymbols: ['MSFT'], scan: fullScan },
]);
const unknownCoverageComparison = selectDiscoveryScanComparison(currentTime, fullScan, [invalidCoverage]);
assert.deepEqual(unknownCoverageComparison?.previousScannedSymbols, [], 'inconsistent coverage cannot establish earlier absence');
assert.equal(unknownCoverageComparison?.partialCoverage, true);
assert.equal(unknownCoverageComparison?.candidates?.[0]?.symbol, 'MSFT', 'the positive observation still has a recorded rank');

// 2. Sector extraction and row filtering
const rows = [
    makeRow({ symbol: 'MSFT', sector: 'Technology', risk: 'low' }),
    makeRow({ symbol: 'NVDA', sector: 'Technology', risk: 'moderate' }),
    makeRow({ symbol: 'LLY', sector: 'Healthcare', risk: 'low' }),
    makeRow({ symbol: 'XOM', sector: 'Energy', risk: 'high' }),
];
assert.deepEqual(extractDiscoverySectors(rows), ['Energy', 'Healthcare', 'Technology']);

const savedSet = new Set(['MSFT']);
assert.deepEqual(
    filterDiscoveryRows(rows, defaultDiscoveryFilterState, savedSet).map(row => row.symbol),
    ['MSFT', 'NVDA', 'LLY', 'XOM'],
);
assert.deepEqual(
    filterDiscoveryRows(rows, { sector: 'Technology', lowRiskOnly: false, hideSaved: false }, savedSet).map(row => row.symbol),
    ['MSFT', 'NVDA'],
);
assert.deepEqual(
    filterDiscoveryRows(rows, { sector: 'all', lowRiskOnly: true, hideSaved: true }, savedSet).map(row => row.symbol),
    ['LLY'],
);

// 3. Browser-local Picker presets validation, add, dedup, limit, remove
const baseConfig: PickerConfig = {
    horizon: '1M',
    riskProfile: 'conservative',
    minimumScore: 70,
    pickCount: 5,
    maximumPerSector: 2,
    excludeSavedSymbols: true,
};
let presets = addPickerPreset([], 'Quality Core', baseConfig, '2026-11-28T10:00:00.000Z');
assert.equal(presets.length, 1);
assert.equal(presets[0].name, 'Quality Core');

// Case-insensitive name update replaces rather than duplicating
presets = addPickerPreset(presets, 'quality core', { ...baseConfig, minimumScore: 80 }, '2026-11-28T10:05:00.000Z');
assert.equal(presets.length, 1);
assert.equal(presets[0].config.minimumScore, 80);

// Limit cap
for (let i = 0; i < PICKER_PRESET_LIMIT + 3; i++) {
    presets = addPickerPreset(presets, `Preset ${i}`, baseConfig, `2026-11-28T11:${String(i).padStart(2, '0')}:00.000Z`);
}
assert.equal(presets.length, PICKER_PRESET_LIMIT);
const removedId = presets[0].id;
presets = removePickerPreset(presets, removedId);
assert.equal(presets.length, PICKER_PRESET_LIMIT - 1);

// Corrupt preset payloads must throw
assert.throws(() => parsePickerPresets({ notAnArray: true }));
assert.throws(() => parsePickerPresets([{
    id: 'bad',
    name: 'Bad',
    savedAt: '2026-11-28T10:00:00.000Z',
    config: { ...baseConfig, minimumScore: 99 },
}]));
assert.throws(() => parsePickerPresets([{
    id: 'bad-name',
    name: '   ',
    savedAt: '2026-11-28T10:00:00.000Z',
    config: baseConfig,
}]));
