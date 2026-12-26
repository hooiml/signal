import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

function loadFixture(modules, fetch, schedule = setTimeout) {
    const cache = new Map();
    function load(file) {
        const absolute = path.resolve(file);
        if (cache.has(absolute)) return cache.get(absolute).exports;
        const compiledModule = { exports: {} };
        cache.set(absolute, compiledModule);
        const require = (id) => {
            if (Object.hasOwn(modules, id)) return modules[id];
            assert.ok(id.startsWith('.'), `Unexpected fixture import ${id}`);
            return load(`${path.resolve(path.dirname(file), id)}.ts`);
        };
        const { outputText } = ts.transpileModule(readFileSync(absolute, 'utf8'), {
            compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
        });
        new Function('require', 'module', 'exports', 'fetch', 'setTimeout', outputText)(require, compiledModule, compiledModule.exports, fetch, schedule);
        return compiledModule.exports;
    }
    return load;
}

const day = 86_400_000;
const latest = Math.floor(Date.now() / day) * day - day;
const timestamps = Array.from({ length: 210 }, (_, index) => (latest - (209 - index) * day) / 1000);
const prices = {
    flat: timestamps.map(() => 100),
    extended: timestamps.map((_, index) => 90 * 1.007 ** index),
    confirmed: timestamps.map((_, index) => 90 * 1.004 ** index),
    emerging: timestamps.map((_, index) => 80 + index * 0.13),
    recovery: timestamps.map((_, index) => index < 85 ? 145 - index * 0.25 : index < 150 ? 80 : 80 + (index - 150) * 0.25),
};
function chart(symbol, series, { timestamp = timestamps, currency = 'USD', volume = 2_000_000, missingVolume = false, missingBaseline = false } = {}) {
    const close = series.slice();
    if (missingBaseline) close[close.length - 64] = null;
    const volumes = timestamp.map(() => volume);
    if (missingVolume) volumes[volumes.length - 1] = null;
    const split = symbol === 'AAPL' ? timestamp[1] : symbol === 'MSFT' ? timestamp.at(-1) : null;
    return Response.json({ chart: { result: [{
        timestamp,
        meta: { symbol, currency, range: '5y', dataGranularity: '1d', regularMarketTime: timestamp.at(-1), regularMarketPrice: close.at(-1),
            instrumentType: 'EQUITY', firstTradeDate: timestamp[0] - 86400, exchangeName: 'NMS', exchangeTimezoneName: 'America/New_York' },
        ...(split && { events: { splits: { [split]: { date: split, numerator: 2, denominator: 1 } } } }),
        indicators: { quote: [{ open: close, high: close, low: close, close, volume: volumes }] },
    }] } });
}

const calls = new Map();
const historyReads = [];
const secReads = [];
const writes = [];
const requestedEarnings = [];
let active = 0;
let peakConcurrent = 0;
let releaseOwnership;
const ownershipWait = new Promise((resolve) => { releaseOwnership = resolve; });
const fundamentals = {
    source: 'fixture', revenueGrowthPercent: 15, grossMarginPercent: 50, operatingMarginPercent: 20,
    cash: 20_000, debt: 10_000, freeCashFlow: 5_000, shareChangePercent: 0, shares: null, annualRevenue: null, annualNetIncome: null,
    metricProvenance: Object.fromEntries(['cash', 'debt', 'shareChange', 'shares'].map((key) => [key, { currency: 'USD', reportingPeriods: ['2024-12-31'] }])),
};
const modules = {
    './nasdaq-splits': {
        recentNasdaqSplits: async (symbol, days) => {
            assert.equal(symbol, 'AMZN');
            return { source: 'Nasdaq split calendar', dates: [], coverage: { startDate: days[120], endDate: days.at(-1) } };
        },
    },
    './discovery-store': {
        listDiscoverySnapshots: async () => [],
        saveDiscoverySnapshot: async (...args) => writes.push(args),
    },
    './sec-edgar': {
        createScanSecReader: () => async (symbol) => {
            secReads.push(symbol);
            if (symbol === 'MCD') throw new Error('SEC fixture unavailable');
            if (['AAPL', 'MSFT', 'NVDA', 'MA', 'AMZN'].includes(symbol)) {
                const reportingDate = new Date(timestamps[150] * 1000).toISOString().slice(0, 10);
                return { ...fundamentals, shares: 100, annualNetIncome: 1000, annualRevenue: 2000,
                    metricProvenance: { ...fundamentals.metricProvenance, shares: { reportingPeriods: [reportingDate],
                        secShare: { basis: 'outstanding', reportingDate, filedDate: reportingDate } } } };
            }
            return fundamentals;
        },
    },
    './institutional-ownership': { fetchInstitutionalOwnership: async () => { await ownershipWait; return null; } },
    './catalysts': {
        earningsCoverageWarning: () => 'Fixture earnings coverage is partial.',
        fetchUpcomingCatalysts: async (symbols, rangeDays) => {
            assert.equal(rangeDays, 90);
            requestedEarnings.push(...symbols);
            return { catalysts: new Map(), coverage: 'partial' };
        },
    },
};

const confirmed = ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'AVGO', 'TSLA', 'JPM', 'V', 'MA', 'UNH', 'XOM'];
const load = loadFixture(modules, async (url) => {
    const parsed = new URL(url);
    assert.equal(parsed.host, 'query1.finance.yahoo.com');
    const symbol = parsed.pathname.split('/').at(-1);
    if (parsed.searchParams.has('period1')) {
        historyReads.push(symbol);
        if (!['MA', 'AMZN'].includes(symbol)) return new Response(null, { status: 429 });
        const payload = await chart(symbol, prices.confirmed).json();
        payload.chart.error = null;
        const row = payload.chart.result[0];
        row.meta.range = '';
        const event = row.meta.firstTradeDate;
        row.timestamp.unshift(event);
        row.indicators.quote[0].close.unshift(40);
        if (symbol === 'MA') row.events = { splits: { [event]: { date: event, numerator: 10, denominator: 1 } } };
        return Response.json(payload);
    }
    assert.equal(parsed.search, '?interval=1d&range=5y&events=splits');
    calls.set(symbol, (calls.get(symbol) ?? 0) + 1);
    active++;
    peakConcurrent = Math.max(peakConcurrent, active);
    await new Promise(setImmediate);
    active--;
    if (symbol === 'NKE') return new Response(null, { status: 429 });
    if (symbol === 'MCD' && calls.get(symbol) === 1) return new Response(null, { status: 503 });
    if (symbol === 'TGT') return chart(symbol, prices.confirmed, { timestamp: timestamps.map((timestamp) => timestamp - 8 * day / 1000) });
    if (symbol === 'LOW') return chart(symbol, prices.emerging, { volume: 10 });
    if (symbol === 'DUK') return chart(symbol, prices.emerging, { currency: 'EUR' });
    if (symbol === 'DE') return chart(symbol, prices.emerging, { missingVolume: true });
    if (symbol === 'RTX') return chart(symbol, prices.emerging, { missingBaseline: true });
    if (symbol === 'SBUX') return chart(symbol, prices.recovery);
    if (symbol === 'HD') return chart(symbol, prices.extended);
    if (symbol === 'MCD') return chart(symbol, prices.emerging);
    return chart(symbol, confirmed.includes(symbol) ? prices.confirmed : prices.flat);
});
const { discoveryUniverse } = load('src/lib/research/discovery-universe.ts');
const { sectorForSymbol } = load('src/lib/research/discovery-sectors.ts');
const { getTrendDiscovery } = load('src/lib/research/discovery.ts');
assert.equal(discoveryUniverse.length, 74);
assert.equal(new Set(discoveryUniverse).size, discoveryUniverse.length);
assert.ok(discoveryUniverse.every((symbol) => sectorForSymbol(symbol) !== 'Other'));
assert.ok(new Set(discoveryUniverse.map(sectorForSymbol)).size >= 10);

let releaseRanked;
const ranked = new Promise((resolve) => { releaseRanked = resolve; });
const completed = getTrendDiscovery(releaseRanked);
const result = await ranked;
assert.equal(peakConcurrent, 8);
assert.equal(calls.size, discoveryUniverse.length);
assert.equal(calls.get('MCD'), 2, 'Transient HTTP failures are retried once');
assert.equal(calls.get('NKE'), 1, 'HTTP 429 does not amplify provider load');
assert.deepEqual(result.scanCoverage.missingSymbols, ['NKE', 'TGT', 'RTX', 'DE', 'DUK']);
assert.deepEqual(result.scanCoverage.partialSymbols, ['MCD']);
assert.equal(result.scannedCount + result.scanCoverage.missingSymbols.length, result.universeSize);
for (const row of [...result.candidates, ...result.contenders, ...result.emergingCandidates, ...result.recoveryCandidates]) {
    assert.equal(row.priceObservedAt, new Date(latest).toISOString(), `${row.symbol} must keep the provider observation time`);
}
assert.equal(result.scanCoverage.checkedSymbols.length + result.scanCoverage.partialSymbols.length, result.scannedCount);
assert.equal(result.scanCoverage.checkedSymbols.includes('LOW'), true, 'Measured but ineligible charts still establish coverage');
const reasons = result.scanCoverage.unrankedReasons;
assert.match(reasons.LOW, /trading value \$1,072 is \$19,998,928 below the \$20,000,000 minimum/);
assert.match(reasons.SBUX, /6-month return -[\d.]+% must exceed 0%/);
assert.match(reasons.COST, /must exceed the 50-day average of \$100.*3-month return 0%.*200-day average of \$100.*6-month return 0%/);
for (const symbol of [...result.scanCoverage.missingSymbols, 'AAPL', 'MCD']) assert.equal(reasons[symbol], undefined);
const { assessDiscoveryTrend } = load('src/lib/research/discovery-opportunity.ts');
const boundary = { ...result.candidates[0], price: 5, averageDollarVolume: 20_000_000, risk: 'moderate', riskScore: 39 };
assert.deepEqual(assessDiscoveryTrend(boundary), { trend: 'trending', reason: '' });
const below = assessDiscoveryTrend({ ...boundary, price: 4.95, risk: 'high', riskScore: 40, aboveMa50: false,
    momentum3MonthAvailable: false, momentum3MonthPercent: 0 }, { ma50: 5.1, ma200: 4 });
assert.equal(below.trend, null);
assert.match(below.reason, /\$4.95 is \$0.05 below.*risk 40 must be below 40.*50-day average of \$5.1 \(\$0.15 below\).*3-month return unavailable/);
assert.doesNotMatch(below.reason, /return 0%/);
assert.equal(assessDiscoveryTrend({ ...boundary, momentum6MonthAvailable: false }).trend, null);
assert.equal(assessDiscoveryTrend({ ...boundary, momentum6MonthPercent: 0 }).trend, 'recovery');
const { describeRankCutoff } = load('src/lib/research/discovery-ranking.ts');
assert.match(describeRankCutoff('combined', 67, 70, 20), /67, 3 points below the cutoff of 70/);
const trending = [...result.candidates, ...result.contenders];
const bySymbol = symbol => trending.find(row => row.symbol === symbol);
assert.ok(bySymbol('AAPL').valuation.priceEarnings > 0);
assert.equal(bySymbol('MSFT').valuation.gap, 'split');
assert.equal(bySymbol('NVDA').valuation.gap, 'split-coverage-unavailable');
assert.ok(bySymbol('MA').valuation.priceEarnings > 0);
assert.equal(bySymbol('AMZN').valuation.splitSource, 'Nasdaq split calendar');
assert.equal(bySymbol('AMZN').valuation.priceEarnings, bySymbol('MA').valuation.priceEarnings);
assert.equal(bySymbol('AMZN').discoveryScore, bySymbol('NVDA').discoveryScore);
assert.equal(bySymbol('MA').discoveryScore, bySymbol('NVDA').discoveryScore);
assert.deepEqual(historyReads.sort(), secReads.filter(symbol => !['AAPL', 'MSFT'].includes(symbol)).sort(),
    'Only the unique shortlist without five-year evidence receives the optional request.');
assert.equal(new Set(historyReads).size, historyReads.length);
assert.equal(bySymbol('AAPL').discoveryScore, bySymbol('NVDA').discoveryScore);
assert.equal([...calls.values()].reduce((a, b) => a + b), discoveryUniverse.length + 1, 'Only the transient failure adds a primary request.');
assert.ok(trending.length > 10);
assert.ok(trending.every((row) => row.aboveMa50 && row.aboveMa200 && row.momentum3MonthPercent > 0 && row.momentum6MonthPercent > 0));
assert.deepEqual(result.recoveryCandidates.map(({ symbol }) => symbol), ['SBUX']);
assert.equal(trending.some(({ symbol }) => symbol === 'SBUX' || symbol === 'LOW'), false);
assert.equal(result.emergingCandidates[0].symbol, 'MCD', 'Emerging makes the SEC shortlist ahead of higher-scoring confirmed rows');
assert.equal(result.emergingCandidates[0].category, 'unconfirmed');
assert.ok(result.emergingCandidates.slice(1).every(({ earlyTrendStage }) => earlyTrendStage === 'confirmed'));
assert.equal(result.emergingCandidates.length, 8);
assert.equal(writes.length, 0, 'The ranked frame does not save history');
releaseOwnership();
const final = await completed;
assert.deepEqual(final.scanCoverage.unrankedReasons, reasons);
assert.ok(final.warnings.includes('Fixture earnings coverage is partial.'));
assert.ok(final.candidates.every(row => row.nextEarnings === null));
assert.ok(requestedEarnings.includes('SBUX'));
assert.equal(writes.length, 1);
assert.deepEqual(writes[0][5].map(({ symbol }) => symbol), ['SBUX']);

let expireChartScan;
let releaseRequested;
const requested = new Promise((resolve) => { releaseRequested = resolve; });
let deadlineRequests = 0;
let stalledSignal;
const stalled = loadFixture(modules, async (url, { signal }) => {
    const symbol = new URL(url).pathname.split('/').at(-1);
    if (++deadlineRequests === discoveryUniverse.length) releaseRequested();
    if (symbol === 'AAPL') {
        stalledSignal = signal;
        return new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
    }
    return chart(symbol, prices.flat);
}, (callback, milliseconds) => {
    if (milliseconds !== 14_000) return setTimeout(callback, milliseconds);
    expireChartScan = callback;
    return undefined;
});
const overdue = stalled('src/lib/research/discovery.ts').getTrendDiscovery();
await requested;
await new Promise(setImmediate);
expireChartScan();
const timely = await overdue;
assert.equal(stalledSignal.aborted, true, 'The chart phase cancels its outstanding requests');
assert.deepEqual(timely.scanCoverage.missingSymbols, ['AAPL']);
assert.ok(timely.warnings.some(warning => warning.includes('pending at the scan deadline: AAPL')));
assert.deepEqual(timely.emergingCandidates, [], 'Measured flat charts produce no Early trends entries');

const historyTimers = new Map();
let readSignal, writeSignal;
let chartsStarted = 0;
const hungStorage = loadFixture({
    ...modules,
    './discovery-store': {
        listDiscoverySnapshots: signal => {
            readSignal = signal;
            return new Promise(() => {});
        },
        saveDiscoverySnapshot: (...args) => {
            writeSignal = args.at(-1);
            return new Promise(() => {});
        },
    },
}, async (url) => {
    chartsStarted++;
    return chart(new URL(url).pathname.split('/').at(-1), prices.flat);
}, (callback, milliseconds) => {
    if (milliseconds !== 2_500 && milliseconds !== 3_000) return setTimeout(callback, milliseconds);
    historyTimers.set(milliseconds, { callback, chartsStarted });
    return undefined;
});
const stalledHistory = hungStorage('src/lib/research/discovery.ts').getTrendDiscovery();
await new Promise(setImmediate);
assert.equal(historyTimers.get(2_500).chartsStarted, discoveryUniverse.length, 'the rank wait starts after chart collection');
assert.equal(readSignal.aborted, false);
historyTimers.get(2_500).callback();
await new Promise(setImmediate);
assert.equal(readSignal.aborted, true);
assert.equal(writeSignal.aborted, false, 'a read timeout does not preempt the save');
historyTimers.get(3_000).callback();
const live = await stalledHistory;
assert.equal(writeSignal.aborted, true);
assert.equal(live.scannedCount, discoveryUniverse.length);
assert.equal(live.scanComparison, null);
assert.equal(live.warnings.filter(warning => /Discovery history/i.test(warning)).length, 2);

const offline = loadFixture(modules, async () => new Response(null, { status: 429 }));
const previousWrites = writes.length;
await assert.rejects(offline('src/lib/research/discovery.ts').getTrendDiscovery(() => assert.fail('A full outage cannot emit an empty ranked scan')), /No symbols returned usable/);
assert.equal(writes.length, previousWrites, 'A full chart outage cannot be persisted');
console.log('Discovery scan regression passed for bounded Yahoo reads, ranking lanes, stage priority, coverage, and one completed history write.');
