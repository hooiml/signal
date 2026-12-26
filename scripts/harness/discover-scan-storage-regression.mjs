import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { NextResponse } from 'next/server.js';
import ts from 'typescript';
import { checkSecReaders, secCacheFixture } from './sec-directory-regression.mjs';

let now = '2026-11-29T08:00:00.000Z';
let gap = false;
let shortHistory = false;
let riskGaps = false;
let qualityFixtures;
let quoteReads = 0;
let snapshotWrites = 0;
let ownershipFixture = async () => null;
let catalystFixture = async () => [];
class ScanDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
}

const stored = new Map();
const statements = [];
let failRead;
let failWrite;
let loseAcknowledgement = false;
const queryHistory = async (statement, values, { fetchOptions }) => {
    assert.equal(fetchOptions.cache, 'no-store');
    assert.equal(fetchOptions.signal.aborted, false);
    const query = statement.trim().replace(/\s+/g, ' ');
    statements.push(query.split(' ')[0]);
    if (query.startsWith('CREATE ')) return [];
    if (query.startsWith('SELECT generated_at, candidates, FALSE AS timeline_only FROM discovery_snapshots ')) {
        assert.match(query, /'35 days' AND NOW\(\) UNION ALL \( SELECT DISTINCT ON/);
        assert.match(query, /'90 days' AND generated_at < NOW\(\) - INTERVAL '35 days'/);
        assert.match(query, /'scope' = \$1::jsonb ORDER BY .* AT TIME ZONE 'UTC'.* ORDER BY generated_at DESC LIMIT 897$/);
        assert.equal(JSON.parse(values[0]).market, 'US');
        failRead?.();
        return structuredClone([...stored.values()]);
    }
    if (query.startsWith('WITH expired AS ')) {
        assert.match(query, /DELETE FROM discovery_snapshots WHERE generated_at < NOW\(\) - INTERVAL '90 days' \) INSERT INTO discovery_snapshots/);
        assert.match(query, /ON CONFLICT \(snapshot_hour\) DO UPDATE .* WHERE discovery_snapshots.generated_at < EXCLUDED.generated_at$/);
        failWrite?.();
        const [hour, generated_at, candidates] = values;
        if (!stored.has(hour) || stored.get(hour).generated_at < generated_at) {
            snapshotWrites += 1;
            stored.set(hour, { generated_at, candidates: JSON.parse(candidates) });
        }
        if (loseAcknowledgement) {
            loseAcknowledgement = false;
            throw Object.assign(new Error('Connection dropped'), { sourceError: new TypeError('fetch failed') });
        }
        return [];
    }
    assert.fail(`Unexpected Discover fixture statement: ${query}`);
};

const closes = Array.from({ length: 210 }, (_, index) => 70 + index / 6);
const volume = 1_000_000;
const balanceDate = '2026-09-30';
const instant = (val, end = balanceDate) => ({ val, end, fp: 'Q3', filed: '2026-11-01', form: '10-Q', accn: '0000000001-26-000010' });
const quote = async (symbol, market) => {
    assert.equal(market, 'US');
    quoteReads += 1;
    if (qualityFixtures && !qualityFixtures.has(symbol)) throw new Error('Outside the fixture scan');
    const availableCloses = shortHistory && symbol === 'AAPL'
        ? Array.from({ length: 126 }, (_, index) => 60 + index)
        : closes;
    const day = index => new Date(Date.parse(now) - (availableCloses.length - 1 - index) * 86400000).toISOString().slice(0, 10);
    return {
        name: symbol, price: availableCloses.at(-1), currency: gap && symbol === 'GOOGL' ? 'EUR' : 'USD', observedAt: now,
        splitDates: [],
        splitCoverage: riskGaps && symbol === 'META' ? undefined : {
            startDate: gap && symbol === 'META' ? '2026-10-01' : '2026-08-01', endDate: now.slice(0, 10),
        },
        technicals: { ma50: shortHistory && symbol === 'AAPL' ? 180 : 100, ma200: 90, averageVolume20: gap && symbol === 'AAPL' ? null : riskGaps && symbol === 'GOOGL' ? 0 : volume },
        history: { closes: availableCloses, volumes: availableCloses.map(() => volume).slice(riskGaps && symbol === 'AAPL' ? 1 : 0),
            observations: availableCloses.map((close, index) => ({ date: day(index), close: riskGaps && symbol === 'MSFT' && index === 209 ? null : close })) },
        chart: { points: availableCloses.map((_, index) => ({ time: day(index), ma50: 100, volume: (gap && symbol === 'MSFT' || riskGaps && symbol === 'AAPL') && index === 209 ? null : volume })).filter((_, index) => !(riskGaps && symbol === 'NVDA' && index === 205)) },
    };
};
const fundamentals = async (symbol) => {
    if (qualityFixtures) return qualityFixtures.get(symbol);
    if (gap && symbol === 'AMZN') throw new Error('Fixture SEC outage');
    const parsed = parseSecCompanyFacts({ facts: {
        'us-gaap': {
            CashAndCashEquivalentsAtCarryingValue: { units: { USD: [instant(300)] } },
            LongTermDebt: { units: { USD: [instant(150, gap && symbol === 'META' ? '2026-06-30' : balanceDate)] } },
        },
        dei: { EntityCommonStockSharesOutstanding: { units: { shares: [instant(200)] } } },
    } });
    return {
        ...parsed,
        revenueGrowthPercent: 25, grossMarginPercent: gap && symbol === 'NVDA' ? null : 60,
        operatingMarginPercent: ['AAPL', 'META', 'GOOGL'].includes(symbol) ? 30 : 1,
        freeCashFlow: 200, shareChangePercent: 0, annualRevenue: 1_000, annualNetIncome: 100,
    };
};

let cacheValue;
let cacheStale = false;
let cacheReads = 0;
const revalidations = [];
const unstableCache = (load, keyParts, options) => {
    assert.deepEqual(keyParts, ['quality-trend-discovery-ranked-history', '4', 'coverage-v4']);
    assert.deepEqual(options, { revalidate: 3600 });
    const cacheResult = async () => {
        const result = await load();
        cacheValue = structuredClone(result);
        cacheStale = false;
        return result;
    };
    return async () => {
        cacheReads += 1;
        if (!cacheValue) return cacheResult();
        const previous = structuredClone(cacheValue);
        if (cacheStale) revalidations.push(cacheResult().catch(() => previous));
        return previous;
    };
};
const stubs = {
    '@/lib/db': { sql: { query: queryHistory } },
    './yahoo-research': { fetchYahooResearch: quote, YahooChartRequestError: class extends Error {} },
    './sec-edgar': { createScanSecReader: () => fundamentals },
    'next/cache': { unstable_cache: fn => fn },
    'next/server': { NextResponse },
    './catalysts': {
        fetchUpcomingCatalysts: async (...args) => ({ catalysts: new Map(await catalystFixture(...args)), coverage: 'complete' }),
        earningsCoverageWarning: coverage => coverage === 'complete' ? null : 'Coverage incomplete',
    },
    './institutional-ownership': { fetchInstitutionalOwnership: (...args) => ownershipFixture(...args) },
};
const modules = new Map();
function load(file) {
    const absolute = path.resolve(file);
    if (modules.has(absolute)) return modules.get(absolute).exports;
    const compiled = { exports: {} };
    modules.set(absolute, compiled);
    const resolve = (id) => {
        if (id === 'next/cache' && absolute === path.resolve('src/lib/research/sec-edgar.ts')) return { unstable_cache: secCacheFixture };
        if (id === 'next/cache' && absolute === path.resolve('src/app/api/research/discovery/route.ts')) return { unstable_cache: unstableCache };
        if (Object.hasOwn(stubs, id)) return stubs[id];
        if (id.startsWith('@/')) return load(`${path.resolve('src', id.slice(2))}.ts`);
        assert.ok(id.startsWith('.'), `Unexpected Discover fixture dependency: ${id}`);
        return load(`${path.resolve(path.dirname(absolute), id)}.ts`);
    };
    const { outputText } = ts.transpileModule(readFileSync(absolute, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    new Function('require', 'module', 'exports', 'Date', outputText)(resolve, compiled, compiled.exports, ScanDate);
    return compiled.exports;
}

const { getTrendDiscovery } = load('src/lib/research/discovery.ts');
const { DISCOVERY_RANKING_VERSION } = load('src/lib/research/discovery-history.ts');
const { parseSecCompanyFacts } = load('src/lib/research/sec-edgar.ts');
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { defaultDiscoveryFilterState, discoveryCandidateRankHistory } = load('src/lib/research/discover-v9.ts');
const first = await getTrendDiscovery();
assert.deepEqual(statements, ['SELECT', 'WITH'], 'the existing table needs no DDL even on cold start');
assert.equal(first.scanComparison, null);
assert.deepEqual(first.scanCoverage.universe, load('src/lib/research/discovery-universe.ts').discoveryUniverse);
assert.deepEqual(first.scanCoverage.checkedSymbols, first.scanCoverage.universe, 'the first scan supplies coverage without a history comparison');
assert.deepEqual(first.rankHistory, []);
assert.equal(first.candidates[0].symbol, 'AAPL');
assert.match(first.scanCoverage.unrankedReasons.QCOM, /top 20 in Trending.*tied.*trend order/);
assert.match(first.scanCoverage.unrankedReasons.SNDK, /top 25 by trend.*tied.*universe order/);
assert.deepEqual([...first.candidates, ...first.contenders].map(row => row.symbol),
    ['AAPL', 'GOOGL', 'META', ...first.scanCoverage.universe.slice(0, 20).filter(symbol => !['AAPL', 'GOOGL', 'META'].includes(symbol))]);

now = '2026-11-29T09:00:00.000Z';
gap = true;
const partial = await getTrendDiscovery();
assert.equal(partial.scannedCount, partial.universeSize - 3);
assert.deepEqual(partial.scanCoverage.missingSymbols, ['AAPL', 'MSFT', 'GOOGL']);
assert.equal([...partial.candidates, ...partial.contenders].some(({ symbol }) => symbol === 'AAPL'), false, 'the existing missing-volume fallback excludes AAPL from Trending');
assert.equal(partial.scanComparison.previousGeneratedAt, first.generatedAt);
assert.deepEqual(partial.scanComparison.candidates[0], { symbol: 'AAPL', rank: 1, sector: 'Technology', risk: 'low', discoveryScore: first.candidates[0].discoveryScore });
assert.equal(partial.scanComparison.partialCoverage, true);
assert.deepEqual(partial.scanCoverage.checkedSymbols, partial.scanComparison.currentScannedSymbols, 'coverage uses evidence for this scan, even when every price was scanned');
assert.equal(partial.scanComparison.previousScannedSymbols.length, first.universeSize);
for (const symbol of ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'META']) {
    assert.equal(partial.scanComparison.currentScannedSymbols.includes(symbol), false, `${symbol} has no absence evidence`);
}
const candidate = (scan, symbol) => [...scan.candidates, ...scan.contenders, ...scan.emergingCandidates].find(row => row.symbol === symbol);
assert.equal(candidate(first, 'META').qualityScore - candidate(partial, 'META').qualityScore, 10,
    'Mismatched balance dates cannot earn the Discover balance points');
const mixedDates = candidate(partial, 'META').qualityCoverage;
assert.equal(mixedDates.availableCount, 7, 'individually reported balances still count as observed inputs');
assert.equal(mixedDates.balanceComparisonGap, 'date');
assert.deepEqual(mixedDates.checks.filter(({ key }) => key === 'cash' || key === 'debt'), [
    { key: 'debt', value: 150, reportingPeriods: ['2026-06-30'], missingReason: null, currency: 'USD' },
    { key: 'cash', value: 300, reportingPeriods: [balanceDate], missingReason: null, currency: 'USD' },
]);
assert.equal(candidate(first, 'GOOGL').valuation.priceEarnings, Number((closes.at(-1) * 200 / 100).toFixed(2)),
    'Discover values the verified DEI outstanding count');
assert.equal(candidate(partial, 'GOOGL'), undefined, 'Discover excludes non-USD quotes');
assert.equal(candidate(partial, 'META').valuation.priceEarnings, null, 'Discover withholds an SEC share date outside split coverage');
assert.equal(candidate(partial, 'META').valuation.secShare, undefined);
assert.equal(candidate(partial, 'META').valuation.gap, 'split-coverage-unavailable');
assert.equal(candidate(first, 'GOOGL').valuation.secShare.reportingDate, '2026-09-30');
assert.equal(candidate(first, 'GOOGL').valuation.secShare.namespace, 'dei');

now = '2026-11-29T10:00:00.000Z';
gap = false;
const restored = await getTrendDiscovery();
assert.equal(stored.size, 3);
assert.equal(restored.scanComparison.previousGeneratedAt, partial.generatedAt);
assert.deepEqual(restored.scanComparison.previousScannedSymbols, partial.scanComparison.currentScannedSymbols);
assert.equal(restored.scanComparison.currentScannedSymbols.length, restored.universeSize);
assert.equal(restored.scanComparison.partialCoverage, true);

now = '2026-11-29T10:30:00.000Z';
riskGaps = true;
const technicalGaps = await getTrendDiscovery();
for (const symbol of ['AAPL', 'MSFT', 'NVDA', 'GOOGL']) {
    assert.equal(candidate(technicalGaps, symbol), undefined, `${symbol} cannot rank with missing or unusable inputs`);
    assert.ok(technicalGaps.scanCoverage.missingSymbols.includes(symbol));
    assert.equal(technicalGaps.scanComparison.currentScannedSymbols.includes(symbol), false);
}
const uncoveredValuation = candidate(technicalGaps, 'META').valuation;
assert.ok(candidate(restored, 'META').valuation.priceEarnings > 0);
assert.deepEqual([uncoveredValuation.priceEarnings, uncoveredValuation.priceSales, uncoveredValuation.freeCashFlowYieldPercent],
    [null, null, null], 'Discover withholds all SEC share-based ratios when Yahoo supplies no split coverage.');
assert.ok(technicalGaps.scanComparison.currentScannedSymbols.includes('META'), 'split coverage affects valuation only');
riskGaps = false;

const parse = (data) => parseDiscoveryResponseV6({ success: true, data });
const parsed = parse(restored);
assert.equal(parse(partial).scanComparison.candidates[0].discoveryScore, first.candidates[0].discoveryScore,
    'the client keeps the same-scan score from storage');
assert.deepEqual(parse(partial).scanCoverage, partial.scanCoverage);
assert.equal(parse({ ...first, scanCoverage: { ...first.scanCoverage, unrankedReasons: undefined } }).scanCoverage.unrankedReasons, undefined);
assert.deepEqual(parse({ ...first, scanCoverage: { ...first.scanCoverage, unrankedReasons: {
    OUTSIDE: 'unknown', AAPL: 'ranked', QCOM: 5, TXN: ' ', SNDK: 'x'.repeat(801), MU: 'Outside the top 20.',
} } }).scanCoverage.unrankedReasons, { MU: 'Outside the top 20.' });
assert.equal(parse({ ...restored, scannedCount: 1, scanCoverage: { ...restored.scanCoverage, checkedSymbols: [] } }).scanCoverage,
    undefined, 'ranked symbols alone cannot exceed the number scanned');
for (const scanCoverage of [undefined, { ...restored.scanCoverage, universe: [] },
    { ...restored.scanCoverage, checkedSymbols: ['OUTSIDE'] }, { ...restored.scanCoverage, checkedSymbols: ['AAPL', 'AAPL'] }]) {
    const result = parse({ ...restored, scanCoverage });
    assert.equal(result.scanCoverage, undefined, 'missing or inconsistent metadata cannot establish ticker coverage');
    assert.deepEqual(result.candidates, restored.candidates, 'the ranked list remains readable');
}
assert.deepEqual(parsed.rankHistory, restored.rankHistory, 'the response validator preserves stored evidence for both lists');
assert.deepEqual(parse({ ...restored, rankHistory: undefined }).rankHistory, [], 'legacy response without rank history remains readable');
const technologyOnly = { ...defaultDiscoveryFilterState, sector: 'Technology', lowRiskOnly: true };
assert.deepEqual(discoveryCandidateRankHistory(parsed.rankHistory, 'candidates', 'AAPL', technologyOnly, new Set()), [
    { generatedAt: partial.generatedAt, status: 'unknown', rank: null },
    { generatedAt: first.generatedAt, status: 'ranked', rank: 1 },
]);
const earlier = parsed.rankHistory[1];
const missingRank = earlier.checkedCandidates.find(({ symbol }) => !earlier.candidates.some((row) => row.symbol === symbol));
assert.ok(missingRank.sector && missingRank.risk, 'archives retain historical filter inputs for checked, unranked stocks');
assert.equal(discoveryCandidateRankHistory([earlier], 'candidates', missingRank.symbol,
    { ...defaultDiscoveryFilterState, sector: missingRank.sector }, new Set())[0].status, 'unranked');
const damaged = parse({ ...restored, rankHistory: [{ ...earlier, candidates: [{ ...earlier.candidates[0], rank: 2 }],
    checkedCandidates: [{ symbol: 'AAPL' }, { symbol: 'AAPL' }] }, { generatedAt: restored.generatedAt }, null] });
assert.deepEqual(damaged.rankHistory.map(({ generatedAt, candidates, checkedCandidates }) => ({ generatedAt, candidates, checkedCandidates })),
    [{ generatedAt: first.generatedAt, candidates: null, checkedCandidates: [] }], 'malformed or current history cannot manufacture rank or absence');
const { risk, ...withoutRisk } = earlier.candidates[0];
const incomplete = parse({ ...restored, rankHistory: [{ ...earlier, candidates: [withoutRisk] }] });
assert.deepEqual(incomplete.rankHistory[0].candidates, [withoutRisk]);
assert.ok(risk, 'fixture originally had a risk value');

now = '2026-11-29T11:00:00.000Z';
shortHistory = true;
const short = parse(await getTrendDiscovery());
const aapl = [...short.candidates, ...short.contenders].find(({ symbol }) => symbol === 'AAPL');
assert.equal(aapl, undefined, 'missing 6M baseline cannot be ranked as a zero return');
assert.ok(short.scanCoverage.missingSymbols.includes('AAPL'));
assert.equal(short.scanComparison.currentScannedSymbols.includes('AAPL'), false);

const recordedRows = stored.get(first.generatedAt).candidates;
const versionOneRows = structuredClone(recordedRows);
versionOneRows.at(-1).scan.scope.rankingVersion = '1';
const versionTwoRows = structuredClone(recordedRows);
versionTwoRows.at(-1).scan.scope.rankingVersion = '2';
const versionTwoOmission = [{ ...versionTwoRows.at(-1), earlyCandidates: [] }];
const unversionedRows = recordedRows.slice(0, -1);
stored.clear();
const oldArchive = [
    ['2026-12-30T09:00:00.000Z', versionTwoOmission],
    ['2026-12-29T10:00:00.000Z', versionTwoRows],
    ['2026-12-23T10:00:00.000Z', versionOneRows],
    ['2026-11-30T10:00:00.000Z', unversionedRows],
];
for (const [generated_at, candidates] of oldArchive) stored.set(generated_at, { generated_at, candidates });
const olderDate = '2026-10-03T12:00:00.000Z';
stored.set(olderDate, { generated_at: olderDate, candidates: recordedRows, timeline_only: true });

now = '2026-12-30T10:00:00.000Z';
shortHistory = false;
const firstCurrentVersion = parse(await getTrendDiscovery());
assert.equal(firstCurrentVersion.rankingVersion, '4');
assert.equal(firstCurrentVersion.scanComparison, null, 'Scan changes withholds all incompatible history');
assert.deepEqual(firstCurrentVersion.rankHistory, [], 'Quick Peek and comparison receive no incompatible history');
assert.deepEqual(firstCurrentVersion.rankTimeline.days.map(day => day.generatedAt), [olderDate],
    'an older daily result reaches the timeline without affecting recent comparisons or first-seen dates');
assert.equal(firstCurrentVersion.rankTimeline.days[0].candidates[0].price, recordedRows[0].price);
assert.equal(firstCurrentVersion.rankTimeline.days[0].candidates[0].discoveryScore, recordedRows[0].discoveryScore);
assert.equal(firstCurrentVersion.historySnapshotCount, oldArchive.length);
stored.delete(olderDate);
for (const row of [...firstCurrentVersion.candidates, ...firstCurrentVersion.contenders, ...firstCurrentVersion.emergingCandidates]) {
    assert.deepEqual([row.scoreChange1Day, row.scoreChange1Week, row.scoreChange1Month, row.rankChange1Week], [null, null, null, null]);
    assert.equal(row.isNewToRankedList, false, 'incompatible absence cannot produce a New badge');
    assert.equal(row.firstSeenAt, firstCurrentVersion.generatedAt);
}
assert.ok(firstCurrentVersion.performance.every(({ trackedCount }) => trackedCount === 0), 'cohort comparisons require the current ranking version');
for (const [generated_at, candidates] of oldArchive) assert.deepEqual(stored.get(generated_at).candidates, candidates, 'the stored archive is preserved');
assert.equal(stored.get(firstCurrentVersion.generatedAt).candidates.at(-1).scan.scope.rankingVersion, DISCOVERY_RANKING_VERSION);

now = '2026-12-31T10:00:00.000Z';
const sameVersionHistory = parse(await getTrendDiscovery());
assert.equal(sameVersionHistory.scanComparison.previousGeneratedAt, firstCurrentVersion.generatedAt);
assert.equal(firstCurrentVersion.dailyChanges.comparison, null);
assert.equal(sameVersionHistory.dailyChanges.date, '2026-12-31');
assert.equal(sameVersionHistory.dailyChanges.previousDate, '2026-12-30');
assert.equal(sameVersionHistory.dailyChanges.comparison.previousGeneratedAt, firstCurrentVersion.generatedAt);
assert.deepEqual(sameVersionHistory.dailyChanges.warningHistory[0], { symbol: 'AAPL', warnings: [] });
assert.equal(parse({ ...sameVersionHistory, dailyChanges: undefined }).dailyChanges, undefined);
assert.equal(parse({ ...sameVersionHistory, dailyChanges: { ...sameVersionHistory.dailyChanges, date: '2026-02-30' } }).dailyChanges, undefined);
assert.deepEqual(parse({ ...sameVersionHistory, dailyChanges: { ...sameVersionHistory.dailyChanges,
    warningHistory: [{ symbol: 'AAPL', warnings: [{ key: 'volumeSpikeRatio', status: 'persistent', sessions: 1 }] }],
} }).dailyChanges.warningHistory, []);
assert.deepEqual(sameVersionHistory.rankHistory.map(({ generatedAt }) => generatedAt), [firstCurrentVersion.generatedAt]);
const timeline = sameVersionHistory.rankTimeline;
assert.deepEqual(timeline.days.map(day => day.generatedAt), [firstCurrentVersion.generatedAt]);
for (const invalid of [undefined, { ...timeline, market: 'MY' }, { ...timeline, rankingVersion: '3' },
    { ...timeline, universe: [...timeline.universe].reverse() }, { ...timeline, days: [...timeline.days, ...timeline.days] },
    { ...timeline, days: [{ ...timeline.days[0], generatedAt: sameVersionHistory.generatedAt }] },
    { ...timeline, days: [{ ...timeline.days[0], generatedAt: '2026-02-30T00:00:00.000Z' }] }]) {
    assert.equal(parse({ ...sameVersionHistory, rankTimeline: invalid }).rankTimeline, undefined);
}
const badDay = parse({ ...sameVersionHistory, rankTimeline: { ...timeline, days: [{
    ...timeline.days[0], checkedCandidates: [{ symbol: 'UNKNOWN' }], earlyCandidates: [{ symbol: 'UNKNOWN', rank: 1 }],
    candidates: [{ symbol: 'AAPL', rank: 1, price: -1, discoveryScore: 120 }],
}] } }).rankTimeline.days[0];
assert.deepEqual(badDay.checkedCandidates, []);
assert.equal(badDay.earlyCandidates, null);
assert.deepEqual(badDay.candidates, [{ symbol: 'AAPL', rank: 1 }]);
assert.equal(sameVersionHistory.candidates[0].scoreChange1Day, 0, 'a same-version unchanged score is measured');
assert.equal(sameVersionHistory.performance[0].trackedCount, firstCurrentVersion.candidates.length, 'same-version leader outcomes remain comparable');

const empty = parseSecCompanyFacts({ facts: { 'us-gaap': {} } });
const growth = { ...empty, revenueGrowthPercent: 12, freeCashFlow: 100 };
const euroBalances = parseSecCompanyFacts({ facts: { 'us-gaap': {
    CashAndCashEquivalentsAtCarryingValue: { units: { EUR: [instant(100)] } },
    LongTermDebt: { units: { EUR: [instant(50)] } },
} } });
qualityFixtures = new Map([
    ['AAPL', empty],
    ['MSFT', growth],
    ['NVDA', { ...empty, operatingMarginPercent: 0 }],
    ['AMZN', { ...growth, operatingMarginPercent: -2 }],
    ['TSLA', { ...empty, revenueGrowthPercent: -8, operatingMarginPercent: -1, grossMarginPercent: -2,
        freeCashFlow: -100, shareChangePercent: 15 }],
    ['GOOGL', { ...euroBalances, freeCashFlow: 100, revenueGrowthPercent: 20, grossMarginPercent: 55, operatingMarginPercent: 25, shareChangePercent: 0 }],
]);
now = '2027-01-01T10:00:00.000Z';
const coverageScan = parse(await getTrendDiscovery());
assert.match(coverageScan.scanCoverage.unrankedReasons.TSLA, /Fundamentally unsupported.*-8%.*at most 10 with missing inputs.*below 25/);
assert.ok(coverageScan.scanCoverage.partialSymbols.includes('TSLA'), 'incomplete inputs can still establish an unsupported profile');
for (const list of [coverageScan.candidates, coverageScan.emergingCandidates]) {
    for (const [symbol, available, score, category] of [
        ['AAPL', 0, null, 'unconfirmed'], ['MSFT', 2, 38, 'momentum only'],
        ['NVDA', 1, 0, 'momentum only'], ['AMZN', 3, 38, 'turnaround'],
        ['GOOGL', 7, 100, 'cyclical acceleration'],
    ]) {
        const row = list.find(candidate => candidate.symbol === symbol);
        assert.ok(row, `ranked: ${symbol}`);
        assert.equal(row.qualityScore, score);
        assert.equal(row.category, category);
        assert.equal(row.qualityCoverage.availableCount, available);
        assert.equal(row.qualityCoverage.checks.length, 7);
        assert.equal(row.discoveryScore, Math.round(row.trendScore * 0.65 + (score ?? 0) * 0.35));
    }
}
const current = coverageScan.candidates[0];
assert.equal(current.symbol, 'GOOGL');
assert.deepEqual(current.qualityCoverage.checks.filter(({ currency }) => currency).map(({ key, currency }) => [key, currency]),
    [['freeCashFlow', 'USD'], ['debt', 'EUR'], ['cash', 'EUR']], 'report each monetary value in its source unit');
const badCheck = { ...current.qualityCoverage.checks[0], value: null, missingReason: null };
assert.throws(() => parse({ ...coverageScan, candidates: [{ ...current, qualityCoverage: {
    ...current.qualityCoverage, checks: [badCheck, ...current.qualityCoverage.checks.slice(1)],
} }] }), /Invalid trend discovery data/);
assert.equal(parse({ ...coverageScan, candidates: [{ ...current, qualityCoverage: undefined }] }).candidates[0].qualityCoverage,
    undefined, 'older responses remain readable without fabricating coverage');
console.log('Discover quality and scan history roundtrip passed through the service and isolated SQL boundary.');

const { GET } = load('src/app/api/research/discovery/route.ts');
const { DISCOVERY_NDJSON_TYPE } = load('src/lib/types/research-discovery.ts');
const deferred = () => {
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
};
const request = (accept = '*/*', signal) => GET(new Request('http://localhost/api/research/discovery', { headers: { Accept: accept }, signal }));
const stream = async (signal) => {
    const response = await request(DISCOVERY_NDJSON_TYPE, signal);
    assert.equal(response.headers.get('content-type'), `${DISCOVERY_NDJSON_TYPE}; charset=utf-8`);
    assert.equal(response.headers.get('vary'), 'Accept');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return response.body.getReader();
};
const nextEvent = async (reader) => {
    const { value, done } = await reader.read();
    if (done) return null;
    const line = new TextDecoder().decode(value);
    assert.ok(line.endsWith('\n'));
    return JSON.parse(line);
};
const allRows = (scan) => [...scan.candidates, ...scan.contenders, ...scan.emergingCandidates];
const withoutEnrichment = (scan) => ({
    ...scan,
    warnings: [],
    candidates: scan.candidates.map((row) => ({ ...row, ownership: null, catalyst: null, nextEarnings: null })),
    contenders: scan.contenders.map((row) => ({ ...row, ownership: null, catalyst: null, nextEarnings: null })),
    emergingCandidates: scan.emergingCandidates.map((row) => ({ ...row, ownership: null, catalyst: null, nextEarnings: null })),
});

qualityFixtures = undefined;
now = '2027-01-02T10:00:00.000Z';
const ownershipGate = deferred();
const ownership = {
    activity: 'mixed', institutionalOwnershipPercent: 20, increasedShares: null, decreasedShares: null, reportPeriod: null,
    buyers: [], source: 'Nasdaq institutional holdings', sourceUrl: 'https://www.nasdaq.com/market-activity/stocks/aapl/institutional-holdings',
};
const catalyst = { type: 'earnings', date: '2027-01-10', timing: 'pre-market', fiscalQuarterEnding: null, epsForecast: null, source: 'Fizland earnings calendar' };
ownershipFixture = async (symbol) => {
    await ownershipGate.promise;
    if (symbol === 'MSFT') throw new Error('Fixture ownership outage');
    return ownership;
};
let catalystReads = 0;
catalystFixture = async () => {
    catalystReads += 1;
    return [['AAPL', catalyst], ['MSFT', { ...catalyst, date: '2027-03-01' }]];
};

const priorWrites = snapshotWrites;
const priorQuotes = quoteReads;
const aborted = new AbortController();
const [reader, canceledReader, abortedReader] = await Promise.all([stream(), stream(), stream(aborted.signal)]);
const legacy = request();
const ranked = await nextEvent(reader);
assert.equal(ranked.phase, 'ranked');
assert.equal(ranked.data.generatedAt, now);
for (const list of [ranked.data.candidates, ranked.data.contenders, ranked.data.emergingCandidates]) assert.ok(list.length > 0);
assert.ok(allRows(ranked.data).every(({ ownership, catalyst }) => ownership === null && catalyst === null));
assert.equal(catalystReads, 1, 'earnings run alongside ownership');
assert.equal(snapshotWrites, priorWrites, 'ranked phase never writes an interim history snapshot');
assert.equal(cacheValue, undefined, 'ranked phase never enters the completed cache');
assert.equal(cacheReads, 1, 'mixed Accept requests share a pending cache lookup');
assert.deepEqual(await nextEvent(canceledReader), ranked);
assert.deepEqual(await nextEvent(abortedReader), ranked);
await canceledReader.cancel();
aborted.abort();
assert.equal(await nextEvent(abortedReader), null);
const lateReader = await stream();
assert.deepEqual(await nextEvent(lateReader), ranked, 'a joining stream receives the ranks of the same in-flight scan');
ownershipGate.resolve();

const complete = await nextEvent(reader);
assert.equal(complete.phase, 'complete');
const { rankTimeline, ...completedRankings } = complete.data;
assert.ok(rankTimeline && !ranked.data.rankTimeline, 'the longer history travels once, with the completed scan');
assert.deepEqual(withoutEnrichment(completedRankings), withoutEnrichment(ranked.data), 'all interim rankings, history and identity fields are preserved');
assert.deepEqual(candidate(complete.data, 'AAPL').ownership, ownership);
assert.deepEqual(candidate(complete.data, 'AAPL').catalyst, catalyst);
assert.equal(candidate(parse(complete.data), 'MSFT').nextEarnings.date, '2027-03-01');
assert.equal(candidate(complete.data, 'MSFT').catalyst, null, 'Long estimates never add legacy catalyst points');
assert.deepEqual(candidate(parse(complete.data), 'AAPL').catalyst, catalyst, 'Discover accepts and retains the fallback source.');
assert.equal(candidate(complete.data, 'MSFT').ownership, null);
assert.ok(complete.data.warnings.includes('1 candidates have no current institutional-ownership coverage.'));
assert.deepEqual(await nextEvent(lateReader), complete);
assert.equal(await nextEvent(reader), null);
assert.equal(await nextEvent(lateReader), null);
const json = await legacy;
assert.match(json.headers.get('content-type'), /application\/json/);
assert.deepEqual(await json.json(), { success: true, data: complete.data });
assert.equal(snapshotWrites, priorWrites + 1);
assert.equal(quoteReads, priorQuotes + ranked.data.universeSize);
assert.equal(catalystReads, 1);
assert.equal(stored.get(now).generated_at, ranked.data.generatedAt);
const warmReader = await stream();
assert.deepEqual(await nextEvent(warmReader), complete, 'a completed cache hit emits no pending phase');
assert.equal(await nextEvent(warmReader), null);
assert.deepEqual(await (await request(`${DISCOVERY_NDJSON_TYPE};q=0`)).json(), { success: true, data: complete.data });
assert.equal(snapshotWrites, priorWrites + 1);

now = '2027-01-02T11:00:00.000Z';
cacheStale = true;
const staleGate = deferred();
ownershipFixture = async () => staleGate.promise;
catalystFixture = async () => { throw new Error('Fixture calendar outage'); };
for (let index = 0; index < 2; index++) {
    const staleReader = await stream();
    assert.deepEqual(await nextEvent(staleReader), complete, 'serve only the stale completed scan during background refresh');
    assert.equal(await nextEvent(staleReader), null);
}
assert.equal(snapshotWrites, priorWrites + 1);
staleGate.resolve(ownership);
await Promise.all(revalidations);
const refreshed = await nextEvent(await stream());
assert.equal(refreshed.phase, 'complete');
assert.equal(refreshed.data.generatedAt, now);
assert.ok(refreshed.data.warnings.includes('Upcoming earnings coverage is temporarily unavailable.'));
assert.ok(allRows(refreshed.data).every(({ catalyst }) => catalyst === null));
assert.equal(snapshotWrites, priorWrites + 2, 'overlapping stale callbacks coalesce the refresh scan and its history write');

now = '2027-01-02T12:00:00.000Z';
cacheValue = undefined;
const failedGate = deferred();
ownershipFixture = async () => failedGate.promise;
const [failingReader, failingLegacyReader] = await Promise.all([stream(), stream()]);
const failingLegacy = request();
assert.equal((await nextEvent(failingReader)).phase, 'ranked');
assert.equal((await nextEvent(failingLegacyReader)).phase, 'ranked');
failedGate.reject('Fixture unexpected failure');
const terminalError = { phase: 'error', error: 'Trend discovery is temporarily unavailable.' };
assert.deepEqual(await nextEvent(failingReader), terminalError);
assert.deepEqual(await nextEvent(failingLegacyReader), terminalError);
assert.equal(await nextEvent(failingReader), null);
assert.equal(await nextEvent(failingLegacyReader), null);
const legacyError = await failingLegacy;
assert.equal(legacyError.status, 502);
assert.deepEqual(await legacyError.json(), { success: false, error: terminalError.error });
assert.equal(snapshotWrites, priorWrites + 2);
assert.equal(cacheValue, undefined);
ownershipFixture = async () => ownership;
const recoveredReader = await stream();
assert.equal((await nextEvent(recoveredReader)).phase, 'ranked');
assert.equal((await nextEvent(recoveredReader)).phase, 'complete');
assert.equal(await nextEvent(recoveredReader), null);
assert.equal(snapshotWrites, priorWrites + 3, 'a retry can commit its single completed snapshot after an unsuccessful stream');
assert.equal(statements.filter(statement => statement === 'WITH').length, snapshotWrites,
    'cache hits and overlapping requests never attempt duplicate writes');
console.log('Discover progressive route passed rank, completion, cache, history, abort and error scenarios.');

const historyWarnings = (scan) => scan.warnings.filter(warning => /Discovery history/i.test(warning));
const outage = code => Object.assign(new Error('SQL fixture failure'), { code });
now = '2027-01-02T13:00:00.000Z';
failRead = () => {
    failRead = undefined;
    throw outage('57P03');
};
loseAcknowledgement = true;
const beforeRetry = snapshotWrites;
const retried = await getTrendDiscovery();
assert.deepEqual(statements.slice(-4), ['SELECT', 'SELECT', 'WITH', 'WITH']);
assert.equal(snapshotWrites, beforeRetry + 1, 'a lost acknowledgement cannot write the same scan twice');
assert.equal(retried.scanComparison.previousGeneratedAt, '2027-01-02T12:00:00.000Z');
assert.deepEqual(historyWarnings(retried), []);

now = '2027-01-02T14:00:00.000Z';
failWrite = () => { throw outage('42501'); };
const failedSave = await getTrendDiscovery();
assert.equal(failedSave.historySnapshotCount, stored.size);
assert.equal(failedSave.scanComparison.previousGeneratedAt, retried.generatedAt);
assert.match(historyWarnings(failedSave).join(), /Could not confirm/);
assert.equal(stored.has(now), false);
assert.deepEqual(statements.slice(-2), ['SELECT', 'WITH'], 'permission errors are not retried');
failWrite = undefined;
failRead = () => { throw outage('42501'); };
const failedRead = await getTrendDiscovery();
assert.equal(failedRead.scanComparison, null);
assert.equal(failedRead.historySnapshotCount, 0);
assert.equal(failedRead.rankTimeline, undefined);
assert.match(historyWarnings(failedRead).join(), /could not be loaded/);
assert.ok(stored.has(now), 'the current scan still saves after a failed read');

now = '2027-01-02T15:00:00.000Z';
failRead = () => {
    failRead = undefined;
    throw outage('42P01');
};
stored.clear();
const bootstrap = await getTrendDiscovery();
assert.deepEqual(statements.slice(-5), ['SELECT', 'CREATE', 'CREATE', 'SELECT', 'WITH']);
assert.deepEqual(historyWarnings(bootstrap), []);
assert.equal(stored.size, 1);
console.log('Discover history passed cold setup, transient retry, lost acknowledgement and separate read/write warnings.');

const { captureDiscoverySession } = load('src/lib/research/discovery-sessions.ts');
const { encodeDiscoverySnapshot, parseDiscoverySnapshot, selectDiscoveryDailyChanges } = load('src/lib/research/discovery-history.ts');
const { scoreDiscoveryCandidate } = load('src/lib/research/discovery-score.ts');
const symbols = ['AAPL', 'MSFT', 'NVDA'];
const scope = { market: 'US', universe: symbols, rankingVersion: DISCOVERY_RANKING_VERSION };
const prior = '2027-01-14';
const friday = '2027-01-15';
const tuesday = '2027-01-19';
const sessionScan = (date, previousDate, generatedAt, spikes, coveredSymbols = symbols) => {
    const rows = symbols.map(symbol => scoreDiscoveryCandidate({ ...first.candidates[0], symbol,
        riskMissingChecks: [], volumeSpikeRatio: spikes.includes(symbol) ? 5 : 1 }));
    const quotes = new Map(symbols.map(symbol => [symbol, { observedAt: date + 'T20:00:00Z', chartDate: date, previousDate }]));
    const session = captureDiscoverySession(generatedAt, quotes, [...rows, rows[0]]);
    const scan = { scope, session, coveredSymbols };
    const storedRows = encodeDiscoverySnapshot(rows, [rows[0]], symbols, scan, []);
    return { scan, quotes, rows, storedRows, snapshot: parseDiscoverySnapshot(generatedAt, storedRows) };
};
const thursday = sessionScan(prior, '2027-01-13', prior + 'T21:00:00Z', ['MSFT']).snapshot;
const earlyFriday = sessionScan(friday, prior, friday + 'T21:00:00Z', ['AAPL']).snapshot;
const weekend = sessionScan(friday, prior, '2027-01-17T23:00:00Z', ['MSFT', 'NVDA']);
const refresh = sessionScan(tuesday, friday, tuesday + 'T20:01:00Z', ['NVDA']).snapshot;
const currentTime = '2027-01-20T02:00:00Z';
const live = sessionScan(tuesday, friday, currentTime, ['AAPL', 'MSFT']);
const daily = (...archive) => selectDiscoveryDailyChanges(currentTime, live.scan, archive);
const compared = daily(earlyFriday, refresh, thursday, weekend.snapshot);
assert.equal(compared.date, tuesday, 'the quote date survives a UTC midnight and a holiday');
assert.equal(compared.comparison.previousGeneratedAt, weekend.snapshot.generatedAt);
const lateThursday = sessionScan(prior, '2027-01-13', '2027-01-18T19:00:00Z', ['MSFT']).snapshot;
assert.deepEqual(daily(lateThursday, weekend.snapshot), compared,
    'a late refresh of an older quote date cannot hide an actual intervening session');
assert.equal(daily(lateThursday).comparison, null, 'a missing Friday cannot be bridged');
assert.equal(compared.comparison.candidates[1].symbol, 'MSFT');
assert.equal(compared.comparison.earlyCandidates.length, 1);
assert.deepEqual(compared.warningHistory, [
    { symbol: 'AAPL', warnings: [{ key: 'volumeSpikeRatio', status: 'new', sessions: 1 }] },
    { symbol: 'MSFT', warnings: [{ key: 'volumeSpikeRatio', status: 'persistent', sessions: 3 }] },
    { symbol: 'NVDA', warnings: [{ key: 'volumeSpikeRatio', status: 'resolved', sessions: 1 }] },
]);
assert.equal(live.scan.session.checks.length, 3, 'overlapping ranked lists share the same checks');
assert.equal(Object.keys(live.scan.session.checks[0].flags).length, 5);
assert.equal(daily(refresh, thursday).comparison, null, 'no comparison across the missing Friday');
assert.equal(daily(weekend.snapshot).warningHistory[1].warnings[0].sessions, 2, 'no duration beyond observed history');
assert.equal(daily({ ...weekend.snapshot, scanScope: { ...scope, rankingVersion: 'older' } }).comparison, null);
const partialFriday = sessionScan(friday, prior, '2027-01-18T10:00:00Z', ['NVDA'], ['AAPL', 'MSFT']).snapshot;
const partialDaily = selectDiscoveryDailyChanges(currentTime, { ...live.scan, coveredSymbols: [] }, [weekend.snapshot, partialFriday]);
assert.equal(partialDaily.comparison.partialCoverage, true);
assert.deepEqual(partialDaily.comparison.currentScannedSymbols, []);
assert.deepEqual(partialDaily.comparison.previousScannedSymbols, ['AAPL', 'MSFT']);
assert.deepEqual(partialDaily.warningHistory[2], compared.warningHistory[2], 'SEC gaps on both dates do not erase complete trading checks');
const responseWithPartialSec = { ...first, generatedAt: currentTime, candidates: live.rows, emergingCandidates: [], contenders: [],
    scanCoverage: { universe: symbols, checkedSymbols: [], partialSymbols: symbols }, universeSize: 3, scannedCount: 3, dailyChanges: partialDaily };
assert.deepEqual(parse(responseWithPartialSec).dailyChanges.warningHistory, partialDaily.warningHistory);
const missingCurrent = parse({ ...responseWithPartialSec, candidates: [
    { ...live.rows[0], riskMissingChecks: ['volumeSpikeRatio'] }, { ...live.rows[2], flags: ['Abnormal volume spike'] },
] });
assert.deepEqual(missingCurrent.dailyChanges.warningHistory, [], 'missing inputs, absent rows and inconsistent resolutions are withheld');
const missingInputs = captureDiscoverySession(currentTime, live.quotes, [
    { ...live.rows[0], riskMissingChecks: ['maxDailyMovePercent'] }, { ...live.rows[1], riskMissingChecks: undefined },
]);
assert.deepEqual(missingInputs.checks, [], 'partial or estimated evidence cannot stand in for recorded checks');
const damagedSession = structuredClone(weekend.storedRows);
delete damagedSession.at(-1).scan.session.checks[2].flags.maxDailyMovePercent;
const incompleteSession = parseDiscoverySnapshot(weekend.snapshot.generatedAt, damagedSession);
assert.equal(daily(incompleteSession).warningHistory.some(row => row.symbol === 'NVDA'), false);
delete damagedSession.at(-1).scan.session;
const legacySession = parseDiscoverySnapshot(weekend.snapshot.generatedAt, damagedSession);
assert.equal(daily(legacySession).comparison, null);
assert.equal(legacySession.candidates.length, 3);
const staleQuotes = new Map(live.quotes);
staleQuotes.set('NVDA', weekend.quotes.get('NVDA'));
const mixed = captureDiscoverySession(currentTime, staleQuotes, live.rows);
assert.deepEqual(mixed.alignedSymbols, ['AAPL', 'MSFT']);
assert.equal(selectDiscoveryDailyChanges(currentTime, { ...live.scan, session: mixed }, [weekend.snapshot])
    .warningHistory.some(row => row.symbol === 'NVDA'), false, 'a stale price cannot clear a warning');
assert.equal(captureDiscoverySession('2027-01-25T21:00:00Z', live.quotes, live.rows), undefined);
assert.equal(captureDiscoverySession('2027-01-19T18:00:00Z', live.quotes, live.rows), undefined);
assert.equal(captureDiscoverySession(currentTime, new Map([['AAPL', { ...live.quotes.get('AAPL'), chartDate: friday }]]), live.rows), undefined);
const lagging = new Map(live.quotes);
lagging.set('NVDA', { ...live.quotes.get('NVDA'), chartDate: friday, previousDate: '2027-01-18' });
assert.deepEqual(captureDiscoverySession(currentTime, lagging, live.rows)?.alignedSymbols, ['AAPL', 'MSFT'],
    'an inconsistent chart cannot choose the baseline for stocks with aligned data');
lagging.set('NVDA', { ...live.quotes.get('NVDA'), observedAt: '2027-01-20T15:01:00Z', previousDate: friday });
assert.deepEqual(captureDiscoverySession('2027-01-20T15:02:00Z', lagging, live.rows)?.alignedSymbols, ['AAPL', 'MSFT'],
    'a newer quote with a lagging chart must not suppress the last verified session');
console.log('Discover daily ranks and warnings passed quote dates, deduplication, continuity, coverage and legacy checks.');

await checkSecReaders(load('src/lib/research/sec-edgar.ts'));
