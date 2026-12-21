import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { marketRequestFixture } from './market-request-fixture.mjs';

const cache = new Map();
function loadTs(file) {
    const absolute = path.resolve(file);
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const mod = { exports: {} };
    cache.set(absolute, mod);
    const req = id => {
        const resolved = id.startsWith('@/')
            ? path.resolve('src', id.slice(2))
            : path.resolve(path.dirname(absolute), id);
        return loadTs(`${resolved}.ts`);
    };
    const code = ts.transpileModule(readFileSync(absolute, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    new Function('require', 'module', 'exports', code)(req, mod, mod.exports);
    return mod.exports;
}

const { computeScoreAnatomy } = loadTs('src/lib/market-score-anatomy.ts');
const { getIndicatorReleaseSchedule } = loadTs('src/lib/indicator-registry.ts');
const { marketIndicatorClock } = loadTs('src/lib/market-indicator-clock.ts');
const { marketEvidenceCoverage } = loadTs('src/lib/market-evidence-coverage.ts');
const { indicatorStatus } = loadTs('src/components/shared/MarketConnectedData.ts');

const fixture = marketRequestFixture({
    providerReadings: {
        putCallRatio: {
            ratio: 1.08,
            reportDate: '2026-09-11',
            observedAt: '2026-09-11T20:00:00Z',
            source: 'Cboe',
            totalCalls: 1200000,
            totalPuts: 1296000,
            sourceUrl: 'https://www.cboe.com/',
        },
    },
});
const res = await fixture.route.GET(fixture.request('market=US&mode=standard&enableSocial=false'));
const payload = await res.json();
const signal = payload.data;

// 1. Release expectations depend on the actual source and qualify uncertain timing.
assert.equal(getIndicatorReleaseSchedule('vix', 'US')?.expectation, 'Next expected: Cboe trading session');
assert.match(getIndicatorReleaseSchedule('vix', 'US')?.sourceUrl, /cboe\.com/);
assert.equal(getIndicatorReleaseSchedule('vix', 'MY', 'scaled model points')?.expectation, 'Next expected: next daily FX bar');
assert.equal(getIndicatorReleaseSchedule('vix', 'MY', 'VIX points')?.expectation, 'Next expected: Cboe trading session');
assert.equal(getIndicatorReleaseSchedule('vix', 'MY'), null);
assert.equal(getIndicatorReleaseSchedule('aaii', 'US')?.expectation, 'Next expected: Thursday morning ET');
assert.match(getIndicatorReleaseSchedule('aaii', 'US')?.detail, /holiday adjustments are unverified/);
assert.equal(getIndicatorReleaseSchedule('put_call', 'US')?.expectation, 'Next expected: next Cboe daily report');
assert.match(getIndicatorReleaseSchedule('naaim', 'US')?.detail, /three-month delay/);
assert.equal(getIndicatorReleaseSchedule('bofa', 'US')?.expectation, 'Next update: manual');
assert.equal(getIndicatorReleaseSchedule('unknown_xyz', 'US'), null);

// The age bar distinguishes calendar reporting dates, rolling observations and retrieval only.
const report = marketIndicatorClock(signal, 'put_call', '2026-09-12T17:00:00.000Z');
assert.equal(report.observedAt, '2026-09-11');
assert.equal(report.limitLabel, '4 calendar days');
assert.equal(report.ageFraction, 0.25);
assert.equal(report.stale, false);
const friday = structuredClone(signal);
friday.components.vix.last_updated = '2026-09-11T20:00:00Z';
friday.components.vix.metadata.timestamp_basis = 'observed';
for (const key of ['vix', 'put_call']) {
    for (const [day, stale] of [['2026-09-14', false], ['2026-09-15', false], ['2026-09-16', true]]) {
        assert.equal(marketIndicatorClock(friday, key, day).stale, stale);
        assert.equal(marketEvidenceCoverage(friday, day).staleKeys.includes(key), stale);
        assert.equal(indicatorStatus(friday, key, day), stale ? 'Stale · included by service' : 'Included');
    }
    assert.equal(marketIndicatorClock(friday, key, '2026-09-15').ageFraction, 1);
}
const malaysia = { ...friday, metadata: { ...friday.metadata, market: 'MY' } };
assert.equal(marketIndicatorClock(malaysia, 'vix', '2026-09-13').stale, true);
assert.equal(indicatorStatus(malaysia, 'vix', '2026-09-13'), 'Stale · included by service');
assert.equal(marketIndicatorClock(signal, 'aaii', '2026-09-14').ageFraction, null);

const evaluatedAt = '2026-09-12T00:00:00.000Z';
const retrievedAt = '2026-09-12T00:01:00.000Z';
const rolling = {
    ...signal.components.vix,
    name: 'social',
    last_updated: '2026-09-11T12:00:00.000Z',
    metadata: { timestamp_basis: 'observed', evaluated_at: evaluatedAt, retrieved_at: retrievedAt },
};
const rollingSignal = { ...signal, components: { social: rolling } };
const clock = marketIndicatorClock(rollingSignal, 'social', evaluatedAt);
assert.equal(clock.observedAt, rolling.last_updated);
assert.equal(clock.retrievedAt, retrievedAt);
assert.equal(clock.evaluatedAt, evaluatedAt);
assert.equal(clock.limitLabel, '24 hours');
assert.equal(clock.ageFraction, 0.5);
assert.equal(clock.release.expectation, 'Next update: on refresh');
assert.equal(marketIndicatorClock(rollingSignal, 'social', '2026-09-12T12:00:00.001Z').stale, true);
const retrievalOnly = { ...rolling, last_updated: retrievedAt, metadata: { ...rolling.metadata, timestamp_basis: 'retrieved' } };
const unknown = marketIndicatorClock({ ...signal, components: { social: retrievalOnly } }, 'social', retrievedAt);
assert.equal(unknown.status, 'Observation time unknown');
assert.equal(unknown.observedAt, null);
assert.equal(unknown.retrievedAt, retrievedAt);
assert.equal(unknown.ageFraction, null);

// 2. Empty exclusion reproduces the official composite score with zero delta.
const base = computeScoreAnatomy(signal, new Set());
assert.equal(base.officialScore, signal.composite_score);
assert.equal(base.exploringScore, signal.composite_score);
assert.equal(base.delta, 0);
assert.equal(base.excludedNames.length, 0);
assert.ok(base.items.length >= 2, 'Expected at least two active scored indicators');

// 3. Excluding VIX recalculates score proportionally across remaining active inputs without mutating signal.
const beforeScore = signal.composite_score;
const withoutVix = computeScoreAnatomy(signal, new Set(['vix']));
assert.equal(signal.composite_score, beforeScore, 'computeScoreAnatomy must not mutate signal');
assert.equal(withoutVix.excludedNames.length, 1);
assert.ok(withoutVix.exploringScore !== null && withoutVix.exploringScore >= 0 && withoutVix.exploringScore <= 100);
assert.equal(withoutVix.delta, withoutVix.exploringScore - Math.round(signal.composite_score));
assert.equal(withoutVix.items.find(i => i.key === 'vix')?.included, false);

// 4. Excluding all active indicators returns null exploringScore rather than inventing a number.
const allKeys = new Set(base.items.map(i => i.key));
const emptyActive = computeScoreAnatomy(signal, allKeys);
assert.equal(emptyActive.exploringScore, null);
assert.equal(emptyActive.exploringTier, null);
assert.equal(emptyActive.delta, null);

console.log('market-score-anatomy regression: ok');
