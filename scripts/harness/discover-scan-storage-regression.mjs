import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

let now = '2026-11-29T08:00:00.000Z';
let gap = false;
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
    return {
        name: symbol, price: closes.at(-1),
        technicals: { ma50: 100, ma200: 90, averageVolume20: gap && symbol === 'AAPL' ? null : volume },
        history: { closes, volumes: closes.map(() => volume) },
        chart: { points: closes.map((_, index) => ({ volume: gap && symbol === 'MSFT' && index === 209 ? null : volume })) },
    };
};
const fundamentals = async (symbol) => {
    if (gap && symbol === 'AMZN') throw new Error('Fixture SEC outage');
    return {
        revenueGrowthPercent: 25, grossMarginPercent: gap && symbol === 'NVDA' ? null : 60,
        operatingMarginPercent: 30, freeCashFlow: 200, debt: 150, cash: 300, shareChangePercent: 0,
        shares: 200, annualRevenue: 1_000, annualNetIncome: 100,
    };
};

const stubs = {
    '@/lib/db': { sql },
    './yahoo-research': { fetchYahooResearch: quote },
    './sec-edgar': { fetchSecFundamentals: fundamentals },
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
const first = await getTrendDiscovery();
assert.equal(first.scanComparison, null);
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
for (const symbol of ['AAPL', 'MSFT', 'NVDA', 'AMZN']) {
    assert.equal(partial.scanComparison.currentScannedSymbols.includes(symbol), false, `${symbol} has no absence evidence`);
}

now = '2026-11-29T10:00:00.000Z';
gap = false;
const restored = await getTrendDiscovery();
assert.equal(stored.size, 3);
assert.equal(restored.scanComparison.previousGeneratedAt, partial.generatedAt);
assert.deepEqual(restored.scanComparison.previousScannedSymbols, partial.scanComparison.currentScannedSymbols);
assert.equal(restored.scanComparison.currentScannedSymbols.length, restored.universeSize);
assert.equal(restored.scanComparison.partialCoverage, true);
console.log('Discover scan history roundtrip passed through the service and isolated SQL boundary.');
