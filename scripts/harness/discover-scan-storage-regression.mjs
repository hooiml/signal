import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

let now = '2026-11-29T08:00:00.000Z';
let gap = false;
let shortHistory = false;
class ScanDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
}

const stored = new Map();
const sql = async (parts, ...values) => {
    const query = parts.join('?').trim().replace(/\s+/g, ' ');
    if (query.startsWith('CREATE ') || query.startsWith('DELETE FROM discovery_snapshots ')) return [];
    if (query.startsWith('SELECT generated_at, candidates FROM discovery_snapshots ')) return structuredClone([...stored.values()]);
    if (query.startsWith('INSERT INTO discovery_snapshots ')) {
        const [hour, generated_at, candidates] = values;
        stored.set(hour, { generated_at, candidates: JSON.parse(candidates) });
        return [];
    }
    assert.fail(`Unexpected Discover fixture statement: ${query}`);
};

const closes = Array.from({ length: 210 }, (_, index) => 70 + index / 6);
const volume = 1_000_000;
const quote = async (symbol, market) => {
    assert.equal(market, 'US');
    const availableCloses = shortHistory && symbol === 'AAPL'
        ? Array.from({ length: 126 }, (_, index) => 60 + index)
        : closes;
    return {
        name: symbol, price: availableCloses.at(-1), currency: gap && symbol === 'GOOGL' ? 'EUR' : 'USD', observedAt: now,
        splitDates: [],
        splitCoverage: { startDate: gap && symbol === 'META' ? '2026-10-01' : '2026-08-01', endDate: now.slice(0, 10) },
        technicals: { ma50: shortHistory && symbol === 'AAPL' ? 180 : 100, ma200: 90, averageVolume20: gap && symbol === 'AAPL' ? null : volume },
        history: { closes: availableCloses, volumes: availableCloses.map(() => volume) },
        chart: { points: availableCloses.map((_, index) => ({ volume: gap && symbol === 'MSFT' && index === 209 ? null : volume })) },
    };
};
const fundamentals = async (symbol) => {
    if (gap && symbol === 'AMZN') throw new Error('Fixture SEC outage');
    const instant = (val, end) => ({ val, end, fp: 'Q3', filed: '2026-11-01', form: '10-Q', accn: '0000000001-26-000010' });
    const period = '2026-09-30';
    const parsed = parseSecCompanyFacts({ facts: {
        'us-gaap': {
            CashAndCashEquivalentsAtCarryingValue: { units: { USD: [instant(300, period)] } },
            LongTermDebt: { units: { USD: [instant(150, gap && symbol === 'META' ? '2026-06-30' : period)] } },
        },
        dei: { EntityCommonStockSharesOutstanding: { units: { shares: [instant(200, period)] } } },
    } });
    return {
        ...parsed,
        revenueGrowthPercent: 25, grossMarginPercent: gap && symbol === 'NVDA' ? null : 60,
        operatingMarginPercent: ['AAPL', 'META', 'GOOGL'].includes(symbol) ? 30 : 1,
        freeCashFlow: 200, shareChangePercent: 0, annualRevenue: 1_000, annualNetIncome: 100,
    };
};

const stubs = {
    '@/lib/db': { sql },
    './yahoo-research': { fetchYahooResearch: quote },
    './sec-edgar': { fetchSecFundamentals: fundamentals },
    'next/cache': { unstable_cache: fn => fn },
    './catalysts': { fetchUpcomingCatalysts: async () => [] },
    './institutional-ownership': { fetchInstitutionalOwnership: async () => null },
};
const modules = new Map();
function load(file) {
    const absolute = path.resolve(file);
    if (modules.has(absolute)) return modules.get(absolute).exports;
    const compiled = { exports: {} };
    modules.set(absolute, compiled);
    const resolve = (id) => {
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
const { parseSecCompanyFacts } = load('src/lib/research/sec-edgar.ts');
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { defaultDiscoveryFilterState, discoveryCandidateRankHistory } = load('src/lib/research/discover-v9.ts');
const first = await getTrendDiscovery();
assert.equal(first.scanComparison, null);
assert.deepEqual(first.rankHistory, []);
assert.equal(first.candidates[0].symbol, 'AAPL');

now = '2026-11-29T09:00:00.000Z';
gap = true;
const partial = await getTrendDiscovery();
assert.equal(partial.scannedCount, partial.universeSize, 'all Yahoo requests returned individually scannable prices');
assert.equal([...partial.candidates, ...partial.contenders].some(({ symbol }) => symbol === 'AAPL'), false, 'the existing missing-volume fallback excludes AAPL from Trending');
assert.equal(partial.scanComparison.previousGeneratedAt, first.generatedAt);
assert.deepEqual(partial.scanComparison.candidates[0], { symbol: 'AAPL', rank: 1, sector: 'Technology', risk: 'low' });
assert.equal(partial.scanComparison.partialCoverage, true);
assert.equal(partial.scanComparison.previousScannedSymbols.length, first.universeSize);
for (const symbol of ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'META']) {
    assert.equal(partial.scanComparison.currentScannedSymbols.includes(symbol), false, `${symbol} has no absence evidence`);
}
const candidate = (scan, symbol) => [...scan.candidates, ...scan.contenders, ...scan.emergingCandidates].find(row => row.symbol === symbol);
assert.equal(candidate(first, 'META').qualityScore - candidate(partial, 'META').qualityScore, 10,
    'Mismatched balance dates cannot earn the Discover balance points');
assert.equal(candidate(first, 'GOOGL').valuation.priceEarnings, Number((closes.at(-1) * 200 / 100).toFixed(2)),
    'Discover values the verified DEI outstanding count');
assert.equal(candidate(partial, 'GOOGL').valuation.priceEarnings, null, 'Discover withholds cross-currency multiples');
assert.equal(candidate(partial, 'META').valuation.priceEarnings, null, 'Discover withholds an SEC share date outside split coverage');
assert.equal(candidate(partial, 'META').valuation.secShare, undefined);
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

const parse = (data) => parseDiscoveryResponseV6({ success: true, data });
const parsed = parse(restored);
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
assert.equal(aapl.momentum3MonthAvailable, true);
assert.equal(aapl.momentum6MonthAvailable, false, 'missing 6M baseline stays distinguishable from a zero return');
assert.equal(aapl.momentum6MonthPercent, 0, 'preserve the numeric scoring fallback');
assert.equal(short.scanComparison.currentScannedSymbols.includes('AAPL'), false);
for (const scan of stored.values()) scan.candidates.at(-1).scan.scope.rankingVersion = '1';
now = '2026-11-30T11:00:00.000Z';
const afterUpgrade = await getTrendDiscovery();
assert.equal(afterUpgrade.scanComparison, null);
assert.deepEqual(afterUpgrade.rankHistory, []);
assert.equal(afterUpgrade.candidates[0].scoreChange1Day, null, 'A prior ranking version cannot supply a current score change');
console.log('Discover scan history roundtrip passed through the service and isolated SQL boundary.');
