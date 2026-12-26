import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { neon, neonConfig } from '@neondatabase/serverless';
import ts from 'typescript';

const config = { market: 'US', mode: 'standard', enableSocial: true };
const myConfig = { market: 'MY', mode: 'contrarian', enableSocial: false };
const modules = new Map();

function load(filename) {
    const file = path.resolve(filename);
    if (modules.has(file)) return modules.get(file).exports;
    const compiled = { exports: {} };
    modules.set(file, compiled);
    const require = dependency => {
        if (dependency === 'server-only') return {};
        if (dependency === '@neondatabase/serverless') return { neon };
        assert.ok(dependency.startsWith('.'), `Unexpected dependency ${dependency}`);
        return load(path.resolve(path.dirname(file), `${dependency}.ts`));
    };
    const code = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    new Function('require', 'module', 'exports', code)(require, compiled, compiled.exports);
    return compiled.exports;
}

const fields = Object.entries({
    market_type: 25, mode: 25, enable_social: 16, snapshot_date: 25, composite_score: 23,
    tier: 25, origin: 25, coverage_note: 25, has_evidence: 16, updated_at: 1184, components: 3802,
}).map(([name, dataTypeID]) => ({ name, dataTypeID }));
const requests = [];
let rows = [];
let unavailable = false;
neonConfig.fetchFunction = async (url, init) => {
    requests.push({ url, payload: JSON.parse(init.body), signal: init.signal });
    if (unavailable) throw new Error('Private archive failure');
    return Response.json({ fields, rows });
};

const { readSavedMarketPulses } = load('src/lib/v9-market-pulse.ts');
const { compareMarketDivergence } = load('src/lib/market-divergence.ts');

const recorded = {
    market: 'US', mode: 'standard', enableSocial: false,
    summaries: [
        ['2026-11-24', 30],
        ['2026-11-21', 70],
        ['2026-11-26', 55],
        ['2026-11-22', 70],
        ['2026-11-27', 55, 'reconstructed'],
        ['2026-11-23', 30],
        ['2026-11-28', 55, 'observed', false],
    ].map(([date, score, origin = 'observed', hasFullEvidence = true]) => ({ date, score, origin, hasFullEvidence })),
};
const cnn = [
    ['2026-11-21', 50], ['2026-11-22', 50.1], ['2026-11-23', 49.9], ['2026-11-24', 50],
    ['2026-11-25', 10], ['2026-11-27', 10], ['2026-11-28', 10], ['2026-11-26T00:00:00-08:00', 10],
].map(([date, score]) => ({ date, score }));
assert.deepEqual(compareMarketDivergence(recorded, cnn), [
    { date: '2026-11-24', signal: 30, cnn: 50, gap: -20, notable: true },
    { date: '2026-11-23', signal: 30, cnn: 49.9, gap: -19.9, notable: false },
    { date: '2026-11-22', signal: 70, cnn: 50.1, gap: 19.9, notable: false },
    { date: '2026-11-21', signal: 70, cnn: 50, gap: 20, notable: true },
]);
assert.deepEqual(compareMarketDivergence(recorded, [{ date: '2026-11-29', score: 50 }]), []);
for (const mismatch of [{ market: 'MY' }, { mode: 'contrarian' }, { enableSocial: true }]) {
    assert.deepEqual(compareMarketDivergence({ ...recorded, ...mismatch }, cnn), []);
}
console.log('Market divergence regression passed for recorded US Momentum, sparse UTC dates, no overlap and both signed thresholds.');
delete process.env.DATABASE_URL;
assert.equal(await readSavedMarketPulses(), null);
assert.equal(requests.length, 0);
process.env.DATABASE_URL = 'postgresql://fixture:fixture@archive.test/signal';

const row = (date, score, {
    market = 'US', mode = 'standard', social = 't', tier = 'neutral', origin = 'observed',
    note = null, hasEvidence = origin === 'observed' ? 't' : 'f', updatedAt = null,
    components = null,
} = {}) => [market, mode, social, date, String(score), tier, origin, note, hasEvidence, updatedAt, JSON.stringify(components)];

const latest = row('2026-11-26', 71, { tier: 'buy', updatedAt: '2026-11-26 20:01:30+00' });
const earlier = row('2026-11-25', 49);
const reconstructed = row('2026-11-24', 37, { tier: 'sell', origin: 'reconstructed', note: 'Limited reconstructed evidence.' });
const emptyObserved = row('2026-11-23', 50, { hasEvidence: 'f' });
rows = [latest, row('2026-11-25', 90, { mode: 'contrarian' }), earlier, reconstructed, emptyObserved];
assert.deepEqual(await readSavedMarketPulses(), [{
    config, snapshotDate: '2026-11-26', savedAt: '2026-11-26T20:01:30.000Z', score: 71, tier: 'buy',
    history: [
        { date: '2026-11-24', score: 37, tier: 'sell', origin: 'reconstructed', coverageNote: 'Limited reconstructed evidence.' },
        { date: '2026-11-25', score: 49, tier: 'neutral', origin: 'observed', coverageNote: null },
        { date: '2026-11-26', score: 71, tier: 'buy', origin: 'observed', coverageNote: null },
    ],
}]);
const [{ payload, signal }] = requests;
assert.deepEqual(payload.params, []);
const statement = payload.query.replace(/\s+/g, ' ').trim();
assert.match(statement, /\(VALUES \('US'\), \('MY'\)\).*\(VALUES \('standard'\), \('contrarian'\)\).*\(VALUES \(TRUE\), \(FALSE\)\)/);
assert.match(statement, /archive AS NOT MATERIALIZED .*FROM signal_snapshots/);
assert.match(statement, /jsonb_each\(CASE WHEN jsonb_typeof\(components\) = 'object' THEN components ELSE '\{\}'::jsonb END\)/);
assert.match(statement, /jsonb_typeof\(reading->'weight'\) = 'number'.*jsonb_typeof\(reading->'score'\) = 'number'.*jsonb_typeof\(reading->'raw_value'\) = 'number'.*\(reading->>'weight'\)::numeric > 0/);
assert.match(statement, /CROSS JOIN LATERAL \( SELECT snapshot_date FROM archive WHERE market_type = p.market_type AND mode = p.mode AND enable_social = p.enable_social AND origin = 'observed' AND has_evidence .* ORDER BY snapshot_date DESC LIMIT 1 \) AS latest/);
assert.match(statement, /CROSS JOIN LATERAL \( SELECT \* FROM archive WHERE market_type = p.market_type AND mode = p.mode AND enable_social = p.enable_social AND snapshot_date <= latest.snapshot_date AND \(origin = 'reconstructed' OR \(origin = 'observed' AND has_evidence\)\) ORDER BY snapshot_date DESC LIMIT 90 \) AS s/);
assert.doesNotMatch(statement, /\b(INSERT|UPDATE|DELETE|ALTER|CREATE)\b/);
assert.ok(signal instanceof AbortSignal);
assert.match(statement, /CASE WHEN s.snapshot_date = latest.snapshot_date THEN s.components END AS components/);
const { savedIndicators, latestArchivedPulse, replayIndicators } = load('src/lib/v9-archived-pulse.ts');
const archiveTime = '2026-11-26T20:00:00.000Z';
const vixReading = { display_name: 'VIX', raw_value: 23.4, weight: 0.35, score: 30,
    unit: 'points', timestamp_basis: 'observed', last_updated: '2026-11-25' };
const expectedVix = { key: 'vix', name: 'VIX', value: 23.4, weight: 0.35, score: 30, unit: 'points', observedAt: '2026-11-25' };
rows = [row('2026-11-26', 71, { updatedAt: '2026-11-26 20:00:00+00', components: { vix: vixReading, bad: {}, missing: { ...vixReading, raw_value: null } } }), earlier];
assert.deepEqual((await readSavedMarketPulses())[0].indicators, [expectedVix]);
assert.deepEqual(savedIndicators(myConfig, archiveTime, { news: vixReading, social: vixReading }), []);
assert.deepEqual(savedIndicators(config, archiveTime, { vix: vixReading, aaii: { ...vixReading, weight: 0.8 } }), []);
for (const bad of [{ score: 101 }, { weight: 0 }, { weight: -1 }, { weight: 1.1 }, { raw_value: '23' }]) {
    assert.deepEqual(savedIndicators(config, archiveTime, { vix: { ...vixReading, ...bad } }), []);
}
for (const unknown of [{ timestamp_basis: 'retrieved' }, { last_updated: '2026-11-27' }, { last_updated: '2026-11-26T21:00:00Z' }]) {
    assert.equal(savedIndicators(config, archiveTime, { vix: { ...vixReading, ...unknown } })[0].observedAt, null);
}
const summary = { date: '2026-11-26', updatedAt: archiveTime, score: 71, tier: 'buy', origin: 'observed', hasFullEvidence: true, coverageNote: null };
const index = { ...config, summaries: [
    { ...summary, date: '2026-11-27', origin: 'reconstructed' }, { ...summary, date: '2026-11-25' },
    { ...summary, date: '2026-11-28', updatedAt: '2026-11-28T10:00:00Z' }, summary,
] };
const recovered = latestArchivedPulse(index, config, Date.parse(archiveTime));
assert.deepEqual(recovered.history.map(point => point.date), ['2026-11-25', '2026-11-26']);
for (const mismatch of [{ market: 'MY' }, { mode: 'contrarian' }, { enableSocial: false }]) {
    assert.equal(latestArchivedPulse({ ...index, ...mismatch }, config, Date.parse(archiveTime)), null);
}
const detail = { summary, components: [{ key: 'vix', displayName: 'VIX', rawValue: 23.4, weight: 0.35, score: 30,
    unit: 'points', timestampBasis: 'observed', lastUpdated: '2026-11-25' }] };
assert.deepEqual(replayIndicators(recovered, detail), [expectedVix]);
for (const changed of [{ score: 72 }, { tier: 'sell' }, { origin: 'reconstructed' }, { date: '2026-11-25' },
    { hasFullEvidence: false }, { updatedAt: '2026-11-26T20:10:00Z' }]) {
    assert.deepEqual(replayIndicators(recovered, { ...detail, summary: { ...summary, ...changed } }), []);
}

const myLatest = row('2026-11-26', 0, { market: 'MY', mode: 'contrarian', social: 'f', tier: 'strong-sell', updatedAt: '2026-11-26 20:20:00+00' });
rows = [myLatest, latest, earlier];
const beforeBatch = requests.length;
assert.deepEqual((await readSavedMarketPulses()).map(profile => [profile.config, profile.score, profile.history.length]), [[myConfig, 0, 1], [config, 71, 2]]);
assert.equal(requests.length, beforeBatch + 1);

for (const invalid of [reconstructed, row('2026-11-26', 101, { updatedAt: '2026-11-26 20:01:30+00' }),
    row('2026-11-26', 51, { tier: 'unknown', updatedAt: '2026-11-26 20:01:30+00' }),
    row('2026-11-31', 60, { updatedAt: '2026-11-30 20:01:30+00' }), row('2026-11-26', 54),
    row('2026-11-26', 50, { hasEvidence: 'f', updatedAt: '2026-11-26 20:01:30+00' }),
    row('2026-11-26', 54, { updatedAt: '2026-11-25 20:01:30+00' })]) {
    rows = [invalid, earlier];
    assert.deepEqual(await readSavedMarketPulses(), []);
}

rows = [];
assert.deepEqual(await readSavedMarketPulses(), []);
unavailable = true;
assert.equal(await readSavedMarketPulses(), null);
console.log('Saved Market Pulse regression passed for config batches, bounded reads, positive evidence, archive ordering, persisted provenance and fallbacks.');

const { getLivePulseSnapshot, getLongerTermComparison, isCompletePulse, isOlderPulse, socialScoreExplanation } = load('src/lib/v9-live-market-pulse.ts');
const savedDate = '2026-11-26';
const savedAt = `${savedDate}T20:01:30.000Z`;
const nextDate = '2026-11-27';
const priorPoint = { date: '2026-11-25', score: 65, tier: 'buy', origin: 'observed' };
const point = { date: savedDate, score: 73, tier: 'buy', origin: 'observed' };
const baseline = { snapshotDate: savedDate, savedAt, history: [priorPoint, { ...point, score: 71 }] };
const livePulse = (options = {}) => ({
    mode: options.mode ?? 'standard',
    composite_score: point.score,
    tier: point.tier,
    components: { vix: { enabled: true, weight: options.weight ?? 0.35 } },
    metadata: {
        market: options.market ?? 'US',
        source_included: options.social ?? true,
        snapshot_persistence: {
            status: 'persisted',
            snapshot_date: options.date ?? savedDate,
            updated_at: 'updatedAt' in options ? options.updatedAt : `${savedDate}T21:00:00.000Z`,
        },
        score_history: options.history ?? [priorPoint, point],
    },
});

const refreshed = livePulse();
assert.deepEqual(getLivePulseSnapshot(refreshed), {
    snapshotDate: savedDate,
    savedAt: `${savedDate}T21:00:00.000Z`,
    history: [priorPoint, point],
});
assert.equal(isCompletePulse(refreshed, config, baseline), true);
const older = { updatedAt: savedDate + 'T19:00:00.000Z' };
assert.equal(isOlderPulse(livePulse(older), config, baseline), true);
assert.equal(isOlderPulse(refreshed, config, baseline), false);
assert.equal(isOlderPulse(livePulse({ ...older, market: 'MY' }), config, baseline), false);
assert.equal(isOlderPulse(livePulse({ ...older, history: [] }), config, baseline), false);
assert.equal(isOlderPulse(livePulse({ updatedAt: undefined }), config, baseline), false);
assert.equal(isCompletePulse(refreshed, config, getLivePulseSnapshot(refreshed)), true, 'A valid retry can return the same stored reading');
assert.equal(isCompletePulse(livePulse({ date: nextDate, updatedAt: undefined, history: [point, { ...point, date: nextDate }] }), config, baseline), true, 'A later UTC day establishes freshness');
assert.equal(isCompletePulse(livePulse({ history: [point] }), config, { ...baseline, history: [point] }), true, 'An archive can start with a single point');

for (const [label, options] of [
    ['wrong market', { market: 'MY' }],
    ['wrong mode', { mode: 'contrarian' }],
    ['wrong source setting', { social: false }],
    ['zero scored weight', { weight: 0 }],
    ['earlier snapshot', { date: priorPoint.date, history: [priorPoint] }],
    ['earlier save on the same day', { updatedAt: `${savedDate}T19:00:00.000Z` }],
    ['unknown save on the same day', { updatedAt: undefined }],
    ['invalid save clock', { updatedAt: 'Malformed' }],
    ['history missing', { history: [] }],
    ['existing trend collapsed to a single point', { history: [point] }],
    ['history excludes the reported snapshot', { history: [priorPoint] }],
    ['history uses a different score', { history: [priorPoint, { ...point, score: 76 }] }],
    ['history uses a different tier', { history: [priorPoint, { ...point, tier: 'neutral' }] }],
    ['matching point was reconstructed', { history: [priorPoint, { ...point, origin: 'reconstructed' }] }],
    ['plotted observed duplicate carries the wrong score', { history: [priorPoint, point, { ...point, score: 76 }] }],
    ['chart ends after the reported snapshot', { history: [priorPoint, point, { ...point, date: nextDate }] }],
]) assert.equal(isCompletePulse(livePulse(options), config, baseline), false, label);

const transient = livePulse({ history: [] });
delete transient.metadata.snapshot_persistence;
assert.equal(getLivePulseSnapshot(transient), null, 'An unsaved response has no snapshot time');
assert.equal(isCompletePulse(transient, config, baseline), false, 'An unsaved response cannot displace a complete archive');
assert.equal(isCompletePulse(transient, config), true, 'A usable unsaved score can show when no archive exists');
console.log('Live Market Pulse regression passed for score/chart pairing, freshness, configuration, and partial responses.');

const socialOff = livePulse({ social: false });
const historyConfig = { ...config, enableSocial: false };
const datedSignal = { ...socialOff, composite_score: 70, metadata: {
    ...socialOff.metadata, score_delta: { snapshot_date: savedDate, previous_date: priorPoint.date },
} };
const recordedFirst = { date: '2026-10-02', value: 20, modelVersion: '2.2.0', origin: 'reconstructed' };
const recordedLast = { date: savedDate, value: 70, modelVersion: '2.2.0', origin: 'observed' };
const recordedChange = (first, last = recordedLast) => getLongerTermComparison(datedSignal, historyConfig, [first, last], 'recorded');
assert.deepEqual(recordedChange(recordedFirst), { date: recordedFirst.date, delta: 50 });
assert.deepEqual(getLongerTermComparison(datedSignal, historyConfig, [
    { ...recordedFirst, value: 60, modelVersion: '2.1.0' }, recordedLast,
], 'recalculated'), { date: recordedFirst.date, delta: 10 }, 'Historical inputs recalculated under one model can span earlier recorded versions');
assert.deepEqual(getLongerTermComparison(datedSignal, historyConfig, [
    { ...recordedFirst, value: 60 }, { ...recordedLast, value: 68 },
], 'recalculated'), { date: recordedFirst.date, delta: 8 }, 'Use the recalculated endpoint even when it differs from the recorded reading');
assert.equal(recordedChange({ ...recordedFirst, modelVersion: '2.1.0' }), null);
assert.equal(recordedChange({ ...recordedFirst, modelVersion: null }), null);
assert.equal(recordedChange({ ...recordedFirst, date: priorPoint.date }), null);
assert.equal(recordedChange(recordedFirst, { ...recordedLast, value: 68 }), null);
assert.equal(getLongerTermComparison(datedSignal, historyConfig, [recordedFirst], 'recalculated'), null);
for (const settings of [{ ...historyConfig, mode: 'contrarian' }, { ...historyConfig, enableSocial: true }, { ...historyConfig, market: 'MY' }]) {
    assert.equal(getLongerTermComparison(datedSignal, settings, [recordedFirst, recordedLast], 'recorded'), null);
}
const newsConfig = { ...myConfig, enableSocial: true };
const newsSignal = { ...datedSignal, mode: newsConfig.mode, metadata: { ...datedSignal.metadata,
    market: 'MY', source_included: true, my_news_eligibility_version: 2 } };
for (const policy of [undefined, 1, 2]) {
    const result = getLongerTermComparison(newsSignal, newsConfig, [
        { ...recordedFirst, newsEligibilityVersion: policy }, { ...recordedLast, newsEligibilityVersion: 2 },
    ], 'recorded');
    assert.deepEqual(result, policy === 2 ? { date: recordedFirst.date, delta: 50 } : null);
}

const toggle = { source: 'social', active: false, with_source_score: 72.9, without_source_score: point.score, current_score: point.score };
socialOff.metadata.counterfactuals = { source_toggle: toggle };
assert.match(socialScoreExplanation(socialOff, false), /Both settings give the same rounded score/);
assert.equal(socialScoreExplanation(socialOff, true), null);
for (const inconsistent of [
    { source: 'news' }, { active: true }, { current_score: 72 }, { without_source_score: 72 },
    { with_source_score: null }, { with_source_score: NaN }, { with_source_score: 101 },
]) {
    socialOff.metadata.counterfactuals.source_toggle = { ...toggle, ...inconsistent };
    assert.equal(socialScoreExplanation(socialOff, false), null, JSON.stringify(inconsistent));
}

const { getMarketModeComparison } = load('src/lib/v9-market-mode-comparison.ts');
const { calculateCompositeScoreV2 } = load('src/lib/sentiment-calculator-v2.ts');
const { MARKET_SCORE_MODEL_VERSION } = load('src/lib/market-calibration.ts');
const scoredObservation = (name, rawValue, score) => ({
    name, value: rawValue, score, enabled: true, weight: 0, signal: 'neutral', last_updated: savedDate,
});
const modeReading = (settings, observations) => {
    const reading = calculateCompositeScoreV2(observations, settings);
    reading.metadata.scoring_model_version = MARKET_SCORE_MODEL_VERSION;
    return reading;
};
const vixOnly = [scoredObservation('vix', 18, 100)];
const momentumReading = modeReading(config, vixOnly);
const originalReading = structuredClone(momentumReading);
const pairedModes = getMarketModeComparison(momentumReading, config);
assert.equal(pairedModes.momentum.composite_score, 70);
assert.equal(pairedModes.contrarian.composite_score, 70);
assert.equal(pairedModes.momentum.tier, 'buy');
assert.equal(pairedModes.contrarian.tier, 'sell');
assert.equal(pairedModes.momentum.components.vix.signal, 'strong-buy');
assert.equal(pairedModes.contrarian.components.vix.signal, 'strong-sell');
assert.deepEqual(momentumReading, originalReading, 'Comparing lenses must not alter the selected response');

const revisedSameDay = modeReading(config, [scoredObservation('vix', 18.1, 99)]);
const revisedPair = getMarketModeComparison(revisedSameDay, config);
assert.equal(revisedPair.momentum.composite_score, 70);
assert.equal(revisedPair.contrarian.composite_score, 70);
assert.equal(revisedPair.momentum.components.vix.score, 99);
assert.equal(revisedPair.contrarian.components.vix.score, 99, 'Both lenses use the updated component on the same date');

for (const settings of [{ ...config, mode: 'contrarian', enableSocial: false }, myConfig, { ...myConfig, enableSocial: true }]) {
    const observations = [scoredObservation('vix', 33, 31), scoredObservation('put_call', 1, 33),
        scoredObservation('klci_trend', 80, 81), scoredObservation('news', 0.3, 70)];
    const selected = modeReading(settings, observations);
    const comparison = getMarketModeComparison(selected, settings);
    for (const mode of ['standard', 'contrarian']) {
        const direct = calculateCompositeScoreV2(observations, { ...settings, mode });
        const paired = mode === 'standard' ? comparison.momentum : comparison.contrarian;
        assert.deepEqual(paired.components, direct.components, 'Use each lens’s actual scored observations and effective weights');
        assert.equal(paired.composite_score, direct.composite_score);
    }
}

for (const [label, change] of [
    ['same date but changed component score', reading => { reading.components.vix.score = 99; }],
    ['different observation date', reading => { reading.metadata.data_freshness.vix = nextDate; }],
    ['different delivered weight', reading => { reading.metadata.weight_distribution.vix = 0.3; }],
    ['different reproduced weight', reading => { reading.components.vix.value = 40; }],
    ['partial components', reading => { delete reading.components.vix; }],
    ['partial freshness', reading => { delete reading.metadata.data_freshness.vix; }],
    ['partial coverage', reading => { delete reading.metadata.coverage_adjustment; }],
    ['missing model version', reading => { delete reading.metadata.scoring_model_version; }],
    ['different model version', reading => { reading.metadata.scoring_model_version = '2.1.0'; }],
]) {
    const inconsistent = structuredClone(momentumReading);
    change(inconsistent);
    assert.equal(getMarketModeComparison(inconsistent, config), null, label);
}
assert.equal(getMarketModeComparison(null, config), null);
for (const settings of [{ ...config, market: 'MY' }, { ...config, mode: 'contrarian' }, { ...config, enableSocial: false }]) {
    assert.equal(getMarketModeComparison(momentumReading, settings), null, 'A response from another configuration cannot supply the comparison');
}
console.log('Market mode comparison regression passed for same-response readings, component changes, weights, coverage, versions and settings.');

const { pulseHistory, pulseConflict, pulseScoreChange } = load('src/lib/v9-pulse-context.ts');
const comparable = { comparisonDate: '2026-11-25', change: { code: 'strengthened' } };
const changeSignal = { composite_score: 71, metadata: { score_delta: {
    snapshot_date: '2026-11-26', previous_date: comparable.comparisonDate, previous_score: 69, delta: 2,
} } };
assert.deepEqual(pulseScoreChange(changeSignal, comparable), { previous_date: comparable.comparisonDate, delta: 2 });
for (const code of ['unavailable', 'configuration', 'compatibility-unknown', 'coverage-or-weights', 'observation-uncertain', 'scored-change']) {
    assert.equal(pulseScoreChange(changeSignal, { ...comparable, change: { code } }), null, code);
}
for (const fields of [{ delta: null }, { previous_score: 70 }, { previous_date: null }, { snapshot_date: comparable.comparisonDate }]) {
    assert.equal(pulseScoreChange({ ...changeSignal, metadata: { score_delta: { ...changeSignal.metadata.score_delta, ...fields } } }, comparable), null);
}
const { buildMarketBrief } = load('src/lib/market-brief.ts');
const { marketAlignment } = load('src/lib/market-display.ts');
for (const settings of [config, { ...config, mode: 'contrarian' }, myConfig, { ...myConfig, enableSocial: true }]) {
    const observations = [scoredObservation('vix', 18, 75), scoredObservation(settings.market === 'MY' ? 'klci_trend' : 'put_call', 1, 20)];
    const reading = modeReading(settings, observations.map(item => ({
        ...item, display_name: item.name, metadata: { timestamp_basis: 'observed' },
    })));
    const brief = buildMarketBrief(reading, savedDate);
    const explanation = pulseConflict(reading, brief);
    assert.match(explanation, settings.mode === 'standard' ? /Momentum reads high scores as strength/ : /Contrarian reads high scores as crowding risk/);
    assert.ok(explanation.includes(`vix added ${(reading.components.vix.weight * 25).toFixed(2)}`));
    assert.ok(explanation.includes(`subtracted ${(reading.components[observations[1].name].weight * 30).toFixed(2)}`));
    assert.equal(pulseConflict(reading, { ...brief, accountingVerified: false }), null);
    assert.equal(pulseConflict(reading, { ...brief, status: 'unavailable' }), null);
    const dated = structuredClone(reading);
    dated.components.vix.last_updated = '2026-11-01';
    assert.match(pulseConflict(dated, buildMarketBrief(dated, savedDate)), /vix \(stale\)/);
    const single = modeReading(settings, [{ ...observations[0], display_name: 'VIX', metadata: { timestamp_basis: 'observed' } }]);
    const singleBrief = buildMarketBrief(single, savedDate);
    assert.equal(marketAlignment(single).matching, undefined);
    assert.match(pulseConflict(single, singleBrief), settings.mode === 'standard'
        ? /Under Momentum, VIX was leaning positive and added .*overall reading was neutral/
        : /Under Contrarian, VIX was leaning negative and added .*overall reading was neutral/);
    assert.equal(marketAlignment(reading).matching, 0);
    assert.equal(marketAlignment({ ...reading, confidence: { ...reading.confidence, agreement_pct: 100 } }).matching, undefined);
    const pointFor = (days, score = reading.composite_score) => ({
        date: new Date(Date.parse(savedDate) - days * 86400000).toISOString().slice(0, 10),
        score, tier: reading.tier, model_version: MARKET_SCORE_MODEL_VERSION, origin: 'observed', my_news_eligibility_version: 1,
    });
    const sample = [...Array.from({ length: 14 }, (_, i) => pointFor(i + 1, i < 6 ? 90 : 40)), pointFor(30)];
    reading.metadata.score_delta = { snapshot_date: savedDate };
    reading.metadata.my_news_eligibility_version = 1;
    const compare = (rows, current = pointFor(0)) => {
        reading.metadata.score_history = [...rows, current];
        return pulseHistory(reading, settings);
    };
    const annual = Array.from({ length: 182 }, (_, i) => pointFor(i + 1, i < 120 ? 0 : 100));
    compare([...annual, pointFor(366), { ...pointFor(190), origin: 'reconstructed' },
        { ...pointFor(200), model_version: 'old' }, pointFor(220), pointFor(220)]);
    assert.equal(pulseHistory(reading, settings, 365).percentile, null);
    compare([...annual, pointFor(365), pointFor(366)]);
    const year = pulseHistory(reading, settings, 365);
    assert.equal(year.start, pointFor(365).date);
    assert.equal(year.count, 183);
    assert.equal(year.atOrBelow, 121);
    assert.equal(year.percentile, 66);
    const result = compare([...sample, pointFor(-1), pointFor(31), { ...pointFor(17), origin: 'reconstructed' },
        { ...pointFor(18), model_version: null }, { ...pointFor(19), model_version: 'old' }, pointFor(20, 101),
        { ...pointFor(21), date: '2026-11-00' }, { ...pointFor(22), origin: undefined }]);
    assert.equal(result.count, 15);
    assert.equal(result.start, pointFor(30).date);
    assert.equal(result.end, pointFor(1).date);
    assert.equal(result.percentile, 60, 'Nine at or below including one tie, excluding the current score');
    assert.equal(result.change.delta, reading.composite_score - 40);
    const prior = pointFor(1, reading.composite_score - 2);
    const recordedBrief = { comparisonDate: prior.date, change: { code: 'unavailable' } };
    const paired = { ...reading, metadata: { ...reading.metadata, score_history: [prior, pointFor(0)],
        score_delta: { snapshot_date: savedDate, previous_date: prior.date, previous_score: prior.score, delta: 2 } } };
    assert.deepEqual(pulseScoreChange(paired, recordedBrief, settings), { previous_date: prior.date, delta: 2 });
    assert.equal(pulseScoreChange(paired, recordedBrief), null, 'a pair alone cannot explain a move in the daily brief');
    for (const invalid of [{ score: 0 }, { model_version: null }, { origin: 'reconstructed' }]) {
        paired.metadata.score_history = [{ ...prior, ...invalid }, pointFor(0)];
        assert.equal(pulseScoreChange(paired, recordedBrief, settings), null);
    }
    assert.equal(compare(sample.slice(0, 14)).percentile, null);
    assert.equal(compare(Array.from({ length: 30 }, (_, i) => pointFor(i + 1, 100))).percentile, 0);
    assert.equal(compare(Array.from({ length: 30 }, (_, i) => pointFor(i + 1, 0))).percentile, 100);
    assert.equal(compare([...sample, pointFor(7)]).change.days, 6);
    assert.equal(compare([...sample, pointFor(7)]).percentile, null, 'Duplicate date is ambiguous');
    assert.equal(compare(sample.slice(7)).change, null);
    assert.equal(compare(sample, pointFor(0, 99)), null);
    assert.equal(compare(sample, { ...pointFor(0), origin: 'reconstructed' }), null);
    reading.metadata.snapshot_persistence = { status: 'persisted', snapshot_date: nextDate };
    assert.equal(compare(sample), null, 'Conflicting capture dates must not establish a current score');
    delete reading.metadata.snapshot_persistence;
    const policy = compare([...sample, { ...pointFor(29), my_news_eligibility_version: 2 }]);
    assert.equal(policy.count, settings.market === 'MY' && settings.enableSocial ? 15 : 16);
    assert.equal(pulseHistory(reading, { ...settings, enableSocial: !settings.enableSocial }), null);
    assert.equal(pulseHistory(reading, { ...settings, mode: settings.mode === 'standard' ? 'contrarian' : 'standard' }), null);
    assert.equal(pulseHistory(reading, { ...settings, market: settings.market === 'MY' ? 'US' : 'MY' }), null);
    if (settings.market === 'MY' && settings.enableSocial) {
        delete reading.metadata.my_news_eligibility_version;
        assert.equal(pulseHistory(reading, settings), null);
    }
}
console.log('Market Pulse context passed for calendar boundaries, coverage, provenance, policy, ties and both modes.');
