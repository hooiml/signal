import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { makeDiscoveryRow } from './discover-rankings-fixture.mjs';

const modules = new Map();
let fixtureSql;
function load(file) {
    const absolute = path.resolve(file);
    if (modules.has(absolute)) return modules.get(absolute);
    const exports = {};
    modules.set(absolute, exports);
    const resolve = id => {
        if (id === '@/lib/db') return { sql: fixtureSql };
        if (id === 'react') return React;
        if (id === 'react/jsx-runtime') return jsx;
        if (id.endsWith('.css')) return {};
        assert.ok(id.startsWith('.') || id.startsWith('@/'), `Unexpected dependency ${id}`);
        return load((id.startsWith('@/') ? path.resolve('src', id.slice(2)) : path.resolve(path.dirname(absolute), id)) + '.ts');
    };
    const output = ts.transpileModule(readFileSync(absolute, 'utf8'), { fileName: absolute, compilerOptions: {
        target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    } });
    new Function('require', 'exports', output.outputText)(resolve, exports);
    return exports;
}

const { encodeDiscoverySnapshot, parseDiscoverySnapshot, selectDiscoveryRankTimeline, selectDiscoveryRankHistory } =
    load('src/lib/research/discovery-history.ts');
const { discoveryRankWindow } = load('src/lib/research/discovery-timeline.ts');
const { defaultDiscoveryFilterState } = load('src/lib/research/discover-v9.ts');
const { DiscoveryScanChanges } = load('src/components/v9/DiscoveryScanChanges.tsx');
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const date = (days, hour = 18) => new Date(Date.UTC(2026, 11, 26 - days, hour)).toISOString();
const a = makeDiscoveryRow({ symbol: 'AAA', price: 125, priceObservedAt: date(1, 8), discoveryScore: 90 });
const b = makeDiscoveryRow({ symbol: 'BBB', sector: 'Energy', discoveryScore: 84 });
const c = makeDiscoveryRow({ symbol: 'CCC', sector: 'Energy', discoveryScore: 86 });
const old = { ...a, price: 100, priceObservedAt: date(4, 15), discoveryScore: 80 };
const universe = ['AAA', 'BBB', 'CCC'];
const scope = { market: 'US', universe, rankingVersion: '4' };
const scan = { scope, coveredSymbols: universe, filterEvidence: [a, b, c] };
const snapshot = (days, trending = [old], early = [old], meta = scan, hour = 18) =>
    parseDiscoverySnapshot(date(days, hour), encodeDiscoverySnapshot(trending, early, universe, meta));
const archive = [
    snapshot(0, [old], [], scan, 12), snapshot(-1), snapshot(1, [b, old], [old, b]),
    snapshot(1, [old], [], scan, 8), snapshot(3, [c, b, old]), snapshot(4, [b], [], { ...scan, coveredSymbols: ['BBB'] }),
    snapshot(5, [b], [old]), snapshot(6, [{ ...old, sector: 'Energy' }, b]),
    snapshot(7), snapshot(8), { ...snapshot(8, [], [old], scan, 21), candidates: null },
    snapshot(29), snapshot(30), snapshot(89), snapshot(90),
    ...[{ market: 'MY' }, { universe: [...universe].reverse() }, { rankingVersion: '3' }]
        .map(change => snapshot(2, [old], [], { ...scan, scope: { ...scope, ...change } })),
];
const generatedAt = date(0);
const rankTimeline = selectDiscoveryRankTimeline(generatedAt, scan, archive);
assert.equal(selectDiscoveryRankHistory(generatedAt, scan, archive).length, 5);
assert.deepEqual(rankTimeline.days.map(day => day.generatedAt), [date(1), date(3), date(4), date(5), date(6),
    date(7), date(8, 21), date(29), date(30), date(89)]);
const data = parseDiscoveryResponseV6({ success: true, data: {
    generatedAt, rankingVersion: '4', universeSize: 3, scannedCount: 3, scanCoverage: { universe, checkedSymbols: universe },
    candidates: [a], contenders: [], emergingCandidates: [b, a], performance: [], historySnapshotCount: 8, warnings: [], rankTimeline,
} });
const filters = { ...defaultDiscoveryFilterState, sector: 'Technology' };
const savedSymbols = new Set();
const view = (days, list = 'candidates', response = data) =>
    discoveryRankWindow(response, list, 'AAA', days, filters, savedSymbols);
const week = view(7);
assert.deepEqual(week.points.map(point => point.status), ['ranked', 'ranked', 'ranked', 'unknown', 'unranked', 'outside-filters']);
assert.equal(week.missing, 1);
assert.deepEqual(week.pace, { prior: 0.5, latest: 1 });
assert.deepEqual(week.outcome, { since: date(4, 15), through: date(1, 8), from: 100, to: 125, percent: 25 });
assert.equal(week.points[2].score, 80);
assert.equal(view(7, 'earlyCandidates').points[2].priceObservedAt, date(4, 15));
for (const priceObservedAt of [undefined, '2026-12-25', '2026-02-30T10:00:00Z', date(0, 19),
    date(4, 15), date(5), date(4, 16), date(3)]) {
    const changed = { ...data, candidates: [{ ...a, priceObservedAt }] };
    assert.equal(view(7, 'candidates', changed).outcome, null, `invalid or reused current quote: ${priceObservedAt}`);
}
for (const priceObservedAt of [undefined, date(3, 19), '2026-12-20', '2026-02-30T10:00:00Z']) {
    const changed = structuredClone(data);
    changed.rankTimeline.days[1].candidates[2].priceObservedAt = priceObservedAt;
    const checked = parseDiscoveryResponseV6({ success: true, data: changed });
    assert.equal(view(7, 'candidates', checked).outcome, null, 'do not replace a missing or invalid original quote');
    assert.equal(view(7, 'candidates', checked).points[2].rank, 3);
}
assert.deepEqual(week.rotation, [{ sector: 'Energy', from: 2, to: 0 }, { sector: 'Technology', from: 0, to: 1 }]);
assert.equal(view(30).points.at(-1).generatedAt, date(29));
assert.equal(view(90).points.at(-1).generatedAt, date(89));
assert.equal(view(30).points.find(point => point.generatedAt === date(8, 21)).status, 'unknown');
assert.equal(view(30, 'earlyCandidates').points.find(point => point.generatedAt === date(8, 21)).rank, 1);
assert.deepEqual(view(7, 'earlyCandidates').points.slice(0, 2).map(point => point.rank), [2, 1]);
const partial = view(7, 'candidates', { ...data, scanCoverage: { universe, checkedSymbols: ['BBB'] } });
assert.equal(partial.points[0].rank, 1);
for (const key of ['pace', 'rotation', 'outcome']) assert.equal(partial[key], null);
assert.equal(view(90, 'candidates', { ...data, rankTimeline: undefined }), null);
const render = (response, active = filters) => renderToStaticMarkup(React.createElement(DiscoveryScanChanges, {
    data: response, list: 'candidates', rows: [{ ...a, rank: 1 }], filters: active, savedSymbols,
}));
const html = render(data);
for (const text of ['7 days', '30 days', '90 days', '6 of 7 UTC dates', '+25.00%', 'Unranked', 'Outside filters', 'Unavailable',
    'Energy 2 → 0', '+0.50 → +1.00', date(1)]) assert.ok(html.includes(text), text);
assert.ok(!html.includes(date(2)));
assert.ok(html.includes('2026-12-22 15:00:00') && html.includes('2026-12-25 08:00:00'), 'label actual quote instants');
assert.ok(!render({ ...data, candidates: [{ ...a, priceObservedAt: old.priceObservedAt }] }).includes('+25.00%'));
assert.ok(!render(data, { ...filters, rules: { minScore: 80 } }).includes('AAA dated ranks'));
assert.match(render({ ...data, rankTimeline: undefined }), /Dated rank history is unavailable/);
console.log('Discover timeline passed scope, dates, gaps, rank pace, rotation, price outcomes and static rendering.');

// Exercise the same driver, SQL, serialized parameters and boolean decoding as the documented local preload.
const originalFetch = globalThis.fetch;
const originalMode = process.env.SIGNAL_DISCOVERY_SAMPLE;
const originalNow = Date.now;
try {
    globalThis.fetch = async () => assert.fail('No network allowed in the discovery history fixture');
    process.env.SIGNAL_DISCOVERY_SAMPLE = 'fixture';
    Date.now = () => Date.parse(date(0));
    await import('../discovery-latency-providers.cjs');
    const { neon } = await import('@neondatabase/serverless');
    const sql = neon('postgresql://fixture:fixture@db.discovery.invalid/fixture');
    let read;
    fixtureSql = { query: (statement, params, options) => {
        if (statement.trim().startsWith('SELECT')) read = { statement, params };
        return sql.query(statement, params, options);
    } };
    const { listDiscoverySnapshots, saveDiscoverySnapshot } = load('src/lib/research/discovery-store.ts');
    const { signal } = new AbortController();
    const save = (days, hour, change = {}) => saveDiscoverySnapshot(date(days, hour), [a], [b], universe,
        { ...scan, scope: { ...scope, ...change } }, [], signal);
    await save(1, 9);
    await save(1, 15, { rankingVersion: '3' });
    await save(35, 18);
    await save(35, 17);
    await save(50, 8);
    await save(50, 16);
    await save(50, 17, { market: 'MY' });
    await save(50, 18, { universe: [...universe].reverse() });
    await save(50, 19, { rankingVersion: '3' });
    await save(90, 18);
    await save(90, 17);
    await save(-1, 9);
    const results = await listDiscoverySnapshots(signal, scope);
    assert.deepEqual(read.params, [JSON.stringify(scope)]);
    assert.deepEqual(results.map(row => [row.generatedAt, row.timelineOnly]), [
        [date(1, 15), false], [date(1, 9), false], [date(35, 18), false],
        [date(35, 17), true], [date(50, 16), true], [date(90, 18), true],
    ]);
    assert.equal(results.at(-1).candidates[0].symbol, 'AAA');
    assert.equal(results[1].candidates[0].priceObservedAt, a.priceObservedAt);
    assert.equal(results.at(-1).candidates[0].priceObservedAt, undefined, 'future timestamps cannot survive storage');
    const legacy = "SELECT generated_at, candidates FROM discovery_snapshots WHERE generated_at BETWEEN NOW() - INTERVAL '35 days' AND NOW() ORDER BY generated_at DESC LIMIT 841";
    const recent = await sql.query(legacy, []);
    assert.deepEqual(recent.map(row => row.generated_at), [date(1, 15), date(1, 9), date(35, 18)]);
    assert.deepEqual(Object.keys(recent[0]), ['generated_at', 'candidates']);
    for (const [query, params] of [[legacy, read.params], [read.statement, []], [read.statement, ['{}']]]) {
        await assert.rejects(async () => await sql.query(query, params), /discovery history (parameters|scope)/);
    }
    console.log('Discovery latency preload passed both SQL shapes, parameter checks, scope filtering and UTC retention boundaries.');
} finally {
    Date.now = originalNow;
    globalThis.fetch = originalFetch;
    if (originalMode === undefined) delete process.env.SIGNAL_DISCOVERY_SAMPLE;
    else process.env.SIGNAL_DISCOVERY_SAMPLE = originalMode;
}
