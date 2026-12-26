import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { pullbackFixture } from './v1054-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { qualityPullbacks } = load('src/lib/research/discovery-pullbacks.ts');
const { captureDiscoverySession } = load('src/lib/research/discovery-sessions.ts');
const { selectDiscoveryDailyChanges } = load('src/lib/research/discovery-history.ts');
const scan = parseDiscoveryResponseV6(pullbackFixture());
const baseline = structuredClone(scan);
const result = qualityPullbacks(scan.candidates, scan);
assert.deepEqual(scan, baseline);
assert.equal(result.financialGaps, 1);
assert.equal(result.priceGaps, 1);
assert.equal(result.matches.length, 1);
const [match] = result.matches;
assert.equal(match.row.symbol, 'AAPL');
assert.equal(match.quality, 75);
assert.equal(match.growth, -3);
assert.equal(match.samples, 2);
assert.equal(match.peakDate, '2026-11-18');
assert.equal(match.peak, 100);
assert.equal(match.change.toFixed(1), '-5.0');

function check(edit) {
    const payload = pullbackFixture();
    const data = payload.data;
    edit(data.candidates[0], data.rankTimeline.days, data);
    const parsed = parseDiscoveryResponseV6(payload);
    return qualityPullbacks([parsed.candidates[0]], parsed);
}

for (const [reason, edit] of Object.entries({
    'low quality': row => row.qualityScore = 74,
    'missing quality': row => row.qualityScore = null,
    'unverified trend': row => delete row.momentum3MonthAvailable,
    'negative momentum': row => row.momentum3MonthPercent = -10,
    'no price decline': row => row.price = 100,
    'rounded threshold': row => row.price = 95.001,
    'zero price': row => row.price = 0,
    'mismatched session': row => row.priceObservedAt = '2026-11-25T01:00:00Z',
    'future quote': row => row.priceObservedAt = '2026-11-26T03:00:00Z',
    'no split proof': row => delete row.valuation.secShare,
    'split coverage starts too late': row => Object.assign(row.valuation.secShare, { reportingDate: '2026-11-19', filedDate: '2026-11-20' }),
    'cash/debt gap': row => row.qualityCoverage.balanceComparisonGap = 'basis',
    'different currencies': row => row.qualityCoverage.checks.find(c => c.key === 'cash').currency = 'CAD',
    'annual gap': row => row.qualityCoverage.checks[0].reportingPeriods[0] = '2023-12-31',
    'impossible period': row => row.qualityCoverage.checks[0].reportingPeriods[1] = '2025-02-30',
    'mixed years': row => row.qualityCoverage.checks[2].reportingPeriods[0] = '2024-12-31',
    'undated financials': row => delete row.qualityCoverage,
    'one prior quote plus below MA': (row, days) => { row.aboveMa50 = false; days.splice(1); },
    'repeated quote date': (_, days) => days[0].candidates[0].priceObservedAt = days[1].candidates[0].priceObservedAt,
    'undated peak': (_, days) => delete days[1].candidates[0].priceObservedAt,
    'unchecked history': (_, days) => days[1].checkedCandidates = [],
    'future historical quote': (_, days) => days[1].candidates[0].priceObservedAt = '2026-11-18T23:00:00Z',
    'version mismatch': (_, days, data) => data.rankTimeline.rankingVersion = 'old',
    'universe mismatch': (_, days, data) => data.rankTimeline.universe = ['AAPL'],
    'missing history': (_, days, data) => delete data.rankTimeline,
    'missing session': (_, days, data) => delete data.dailyChanges,
    'legacy session without alignment': (_, days, data) => delete data.dailyChanges.alignedSymbols,
    'duplicate alignment': (_, days, data) => data.dailyChanges.alignedSymbols = ['AAPL', 'AAPL'],
    'alignment outside the scan universe': (_, days, data) => data.dailyChanges.alignedSymbols = ['AAPL', 'TSLA'],
})) assert.equal(check(edit).matches.length, 0, reason);

for (const [label, dates, expected] of [
    ['same chart session', { chartDate: '2026-11-25', previousDate: '2026-11-24' }, 1],
    ['stale chart with a current quote', { chartDate: '2026-11-24', previousDate: '2026-11-23' }, 0],
    ['missing chart date', { previousDate: '2026-11-24' }, 0],
    ['mismatched previous session', { chartDate: '2026-11-25', previousDate: '2026-11-23' }, 0],
    ['missing previous session', { chartDate: '2026-11-25' }, 0],
]) {
    const result = check((row, days, data) => {
        const quotes = new Map([
            ['AAPL', { observedAt: row.priceObservedAt, ...dates }],
            ['LLY', { observedAt: row.priceObservedAt, chartDate: '2026-11-25', previousDate: '2026-11-24' }],
        ]);
        data.dailyChanges = selectDiscoveryDailyChanges(data.generatedAt, {
            scope: { market: 'US', universe: data.scanCoverage.universe, rankingVersion: data.rankingVersion },
            coveredSymbols: data.scanCoverage.checkedSymbols,
            session: captureDiscoverySession(data.generatedAt, quotes, data.candidates),
        }, []);
        assert.equal(data.dailyChanges.comparison, null);
        assert.equal(data.dailyChanges.alignedSymbols.includes('AAPL'), expected === 1);
    });
    assert.equal(result.matches.length, expected, label);
    assert.equal(result.priceGaps, 1 - expected, label);
}

assert.equal(check((row, days) => {
    row.priceObservedAt = '2026-11-26T00:30:00Z';
    days[1].earlyCandidates = days[1].candidates;
    days[1].candidates = null;
}).matches.length, 1);
const [apple, lily] = scan.candidates;
assert.deepEqual(qualityPullbacks([{ ...lily, price: 93 }, apple], scan).matches.map(item => item.row.symbol), ['LLY', 'AAPL']);

const { outputText, diagnostics } = ts.transpileModule(readFileSync('src/components/v9/V10QualityPullbacks.tsx', 'utf8'), {
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});
assert.deepEqual(diagnostics, []);
const dependencies = {
    'react/jsx-runtime': jsx,
    react: { useState: () => [true, () => {}] },
    './discovery-evidence-text': load('src/components/v9/discovery-evidence-text.ts'),
    './v10-quality-pullbacks.module.css': { default: {} },
};
const component = {};
new Function('require', 'exports', outputText)(id => dependencies[id] ?? load('src/' + id.slice(2) + '.ts'), component);
const render = data => renderToStaticMarkup(jsx.jsx(component.V10QualityPullbacks, { group: 'Leaders', rows: data.candidates, data }));
const html = render(scan);
for (const text of ['2/4 measured · 1 match', 'Revenue fell · 20-day peak volume vs. average 5×',
    '−5.0% from $100.00 on 2026-11-18 to $95.00 on 2026-11-25', 'Quality 75/100', 'Revenue −3.0% vs year ended 2024-12-31',
    'Operating margin 24.0%', 'Cash and debt at 2026-09-30', 'Preview pullback for AAPL']) assert.ok(html.includes(text), text);
assert.doesNotMatch(html, /bargain|undervalued|Preview pullback for LLY/i);
assert.match(render({ ...scan, dailyChanges: undefined }), /No verified US quote session/);
assert.match(render({ ...scan, rankTimeline: undefined }), /No comparable ranked price history/);
assert.match(render({ ...scan, candidates: [lily] }), /1\/1 measured · 0 matches/);
assert.match(render({ ...scan, candidates: scan.contenders }), /0\/1 measured · Insufficient evidence/);
console.log('V10.54 passed coverage, dated quotes, split checks, thresholds, unchanged scan order and static rendering.');
