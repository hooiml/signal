import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import {
    createResearchValuationPlan, discountRateSensitivity, evaluateResearchValuationPlan,
} from '../../src/lib/research/research-valuation-plan.ts';

const { load } = isolatedSnapshot();
const { buildHistoricalValuationReport } = load('src/lib/research/historical-valuation.ts');
const { historicalValuationWindow, historicalValuationBand } = load('src/lib/research/historical-valuation-window.ts');
const { comparablePeerMargins } = load('src/lib/research/peer-benchmark.ts');
const fetchedAt = '2026-03-01T12:00:00Z';
const now = Date.parse(fetchedAt);
const years = [2022, 2023, 2024, 2025];
const facts = (values, unit = 'USD') => ({ units: { [unit]: years.map((year, index) => ({
    val: values[index], start: year + '-01-01', end: year + '-12-31', filed: (year + 1) + '-02-01',
    fp: 'FY', form: '10-K', accn: '0000000001-' + String(year).slice(2) + '-000001',
})) } });
const report = buildHistoricalValuationReport({
    market: 'US', symbol: 'ABC', generatedAt: fetchedAt, cik: '0000000001', companyName: 'Fixture',
    companyFacts: { facts: { 'us-gaap': {
        Revenues: facts([100, 100, 100, 100]), NetIncomeLoss: facts([10, 10, 10, 10]),
        NetCashProvidedByUsedInOperatingActivities: facts([10, 15, 5, 2]),
        PaymentsToAcquirePropertyPlantAndEquipment: facts([5, 5, 5, 5]),
        WeightedAverageNumberOfDilutedSharesOutstanding: facts([5, 5, 10, 10], 'shares'),
    } } },
    chartPayload: { chart: { result: [{
        meta: { currency: 'USD' }, timestamp: years.map(year => Date.parse((year + 1) + '-02-02') / 1000),
        indicators: { quote: [{ close: [10, 30, 40, 20] }] },
        events: { splits: { one: { date: Date.parse('2024-05-10') / 1000, numerator: 2, denominator: 1 } } },
    }] } },
});
function band(data = report, key = 'priceEarnings', window = 'all') {
    return historicalValuationBand(data, historicalValuationWindow(data, key, window).filings, key, now);
}
const range = band();
assert.deepEqual([range.low, range.median, range.high, range.latest, range.count], [10, 25, 40, 20, 4]);
assert.equal(range.medianPosition, 50);
assert.equal(band(report, 'priceSales', 3).count, 3);
assert.equal(band(report, 'freeCashFlowYield').low, -1.5);
const [last, prior, ...older] = report.observations;
const withRows = (...observations) => ({ ...report, observations });
assert.equal(band(withRows(last, ...older)), null);
assert.equal(band(withRows(last, prior)), null);
assert.equal(band(withRows(last, { ...last }, prior, ...older)), null);
assert.equal(band(withRows({ ...last, form: '10-K/A', isAmendment: true }, ...report.observations)).count, 4);
assert.equal(band({ ...report, market: 'MY' }), null);
assert.equal(band({ ...report, generatedAt: '2026-04-01T00:00:00Z' }), null);
for (const change of [
    { priceCurrency: 'MYR' }, { priceDate: last.filedAt }, { priceDate: '2026-02-09' }, { priceDate: null },
    { splitAdjustmentFactor: null }, { splitAdjustedShares: 50 }, { facts: [] }, { annualNetIncome: -1 },
    { priceEarnings: { ...last.priceEarnings, value: null } }, { priceEarnings: { ...last.priceEarnings, value: 999 } },
    { fiscalPeriodStart: '2025-03-01' },
]) assert.equal(band(withRows({ ...last, ...change }, prior, ...older)), null, JSON.stringify(change));

function equity(symbol, operatingMarginPercent, industry = 'Software', reportingPeriod = '2025-12-31') {
    const row = { source: 'SEC EDGAR', currency: 'USD', reportingPeriod, annualRevenue: 100, operatingMarginPercent };
    return { symbol, market: 'US', fetchedAt, fundamentals: { ...row, history: [row] },
        quote: { instrumentType: 'EQUITY', classification: { source: 'Yahoo Finance', instrumentType: 'EQUITY', industry, retrievedAt: fetchedAt } } };
}
const subject = equity('ABC', 10);
const comparison = comparablePeerMargins(subject, [
    equity('A', 0), equity('B', -10, ' software '), equity('C', 99, 'Retail'),
    equity('D', 50, 'Software', '2025-06-30'), equity('E', null), subject,
], now);
assert.equal(comparison.peerMedian, -5);
assert.equal(comparison.difference, 15);
assert.deepEqual(comparison.included.map(item => item.symbol), ['A', 'B']);
assert.equal(comparison.excluded.length, 4);
assert.equal(comparablePeerMargins(subject, [], now).peerMedian, null);
assert.equal(comparablePeerMargins(subject, [equity('A', 9)], now + 3 * 86_400_000), null);
const invalid = equity('A', 9);
invalid.fundamentals.history[0].currency = 'EUR';
assert.equal(comparablePeerMargins(subject, [invalid], now).peerMedian, null);

// Drive the panel's actual async receipt callback with a local clock and no provider reads.
async function idlePeerPanel() {
    const fileName = 'src/components/shared/ResearchPeers.tsx';
    const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
        fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    });
    const state = [], effects = [], reads = [];
    let index, clock = now, result;
    const hooks = {
        useState(initial) {
            const slot = index++;
            if (!(slot in state)) state[slot] = typeof initial === 'function' ? initial() : initial;
            return [state[slot], next => { state[slot] = typeof next === 'function' ? next(state[slot]) : next; }];
        },
        useRef: () => ({ current: null }), useEffect: effect => effects.push(effect),
    };
    const mocks = {
        react: hooks, 'react/jsx-runtime': createRequire(import.meta.url)('react/jsx-runtime'),
        '@/components/v9/v9-navigation': { useV10: () => true },
        '@/lib/research/comparison': { buildComparisonMetrics: () => null },
        '@/lib/research/peer-benchmark': {
            buildPeerBenchmark: () => ({ metrics: [] }),
            comparablePeerMargins: (...args) => { result = comparablePeerMargins(...args); return result; },
        },
        './read-research-snapshot': { readResearchSnapshot: () => new Promise(resolve => reads.push(resolve)) },
    };
    const view = {};
    new Function('require', 'exports', 'Date', 'window', outputText)(id => mocks[id] ?? { default: {} }, view,
        { now: () => clock }, { setTimeout: callback => callback() });
    function render(defaultPeers) {
        index = 0;
        effects.length = 0;
        view.ResearchPeersV8({ symbol: 'ABC', market: 'US', snapshot: subject, saved: [], defaultPeers });
        effects.forEach(effect => effect());
    }
    render([]);
    clock += 15 * 60_000;
    render(['NEW', 'FUTURE']);
    for (const [i, symbol] of ['NEW', 'FUTURE'].entries()) {
        const peer = equity(symbol, i ? 99 : 7);
        peer.fetchedAt = peer.quote.classification.retrievedAt = new Date(clock + i * 11 * 60_000).toISOString();
        reads[i](peer);
    }
    await Promise.resolve();
    render(['NEW', 'FUTURE']);
    assert.deepEqual(result.included, [{ symbol: 'NEW', margin: 7 }]);
    assert.equal(result.excluded.length, 1);
}
await idlePeerPanel();

const plan = createResearchValuationPlan('ABC');
const evaluate = (overrides = {}) => evaluateResearchValuationPlan({
    ...plan, currentEps: 2, epsProvenance: { currency: 'USD' }, ...overrides,
}, 200, 'MYR');
const evaluated = evaluate();
assert.equal(evaluated.comparableMarketPrice, null);
for (const scenario of evaluated.scenarioResults) {
    const rates = discountRateSensitivity(evaluated, scenario.id);
    assert.deepEqual(rates.map(row => row.annualDiscountRatePct), [8, 10, 12]);
    assert.equal(rates[1].presentValue, scenario.presentValue);
    assert.ok(rates[0].presentValue > scenario.presentValue && rates[2].presentValue < scenario.presentValue);
}
assert.equal(discountRateSensitivity(evaluate({ annualDiscountRatePct: 0 }), 'base')[0].presentValue, null);
assert.equal(discountRateSensitivity(evaluate({ annualDiscountRatePct: 50 }), 'base')[2].presentValue, null);
assert.equal(discountRateSensitivity(evaluate({ epsProvenance: {} }), 'base'), null);
assert.equal(discountRateSensitivity(evaluate({ currentEps: null }), 'base'), null);
console.log('V10.11 historical bands, matched peers and discount sensitivity passed.');
