import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { marketRequestFixture } from './market-request-fixture.mjs';

const baseline = process.argv.includes('--capture-baseline');
const compareIndex = process.argv.indexOf('--compare');
const outputIndex = process.argv.indexOf('--output');
const sourceIndex = process.argv.indexOf('--baseline-source');
const signalSource = sourceIndex < 0 ? undefined : await readFile(process.argv[sourceIndex+1], 'utf8');
assert.ok(!signalSource || baseline, '--baseline-source requires --capture-baseline');
const fixtureOptions = { allowSchema: baseline, signalSource };
const results = [];
const request = async (fixture, query = '') => {
    const response = await fixture.route.GET(fixture.request(query));
    return { status: response.status, body: await response.json(), cache: response.headers.get('x-signal-cache'), timing: response.headers.get('server-timing') };
};
const assertTimings = result => {
    assert.match(result.timing, /(?:^|, )signal;dur=\d+\.\d(?:,|$)/);
    for (const entry of result.timing.split(', ')) assert.match(entry, /^[a-z_]+;dur=\d+\.\d$/);
};
const assertUsScoreHistory = async () => {
    const snapshots = Array.from({ length: 400 }, (_, index) => ({
        snapshot_date: new Date(Date.UTC(2026, 8, 11 - index)).toISOString().slice(0, 10),
        composite_score: 73,
        tier: 'buy',
        origin: index === 0 ? 'observed' : 'reconstructed',
        coverage_note: index === 0 ? null : 'Weekly reconstruction',
        model_version: index === 0 ? '2.1.0' : '2.2.0',
        my_news_eligibility_version: 1,
        components: index === 1 ? {} : {
            vix: { raw_value: 20, score: 99, weight: 0.85 },
            naaim: { raw_value: 90, score: 100, weight: 0.15 },
        },
    }));

    for (const [market, mode, social] of [
        ['US', 'standard', false], ['US', 'standard', true], ['US', 'contrarian', false], ['MY', 'standard', false], ['MY', 'contrarian', true],
    ]) {
        const fixture = marketRequestFixture({ historySnapshots: snapshots, providerOverrides: {} });
        const response = await request(fixture, `market=${market}&mode=${mode}&enableSocial=${social}`);
        assert.equal(response.status, 200);
        const history = response.body.data.metadata.score_history;
        const eligible = market === 'US' && mode === 'standard' && !social;
        const archiveRead = fixture.calls.find(call => call.query.includes('AS model_version'));
        assert.deepEqual(archiveRead.values, [eligible, market, mode, social, eligible ? null : 366]);
        assert.equal(response.body.data.metadata.scoring_model_version, '2.2.0');
        assert.equal(history.at(-2).model_version, '2.1.0', 'Leave the stored model attribution intact in every configuration.');
        assert.equal(history.at(-1).model_version, '2.2.0');
        assert.ok(history.every(row => row.my_news_eligibility_version === (market === 'MY' && social ? 1 : undefined)));
        assert.equal(history.length, eligible ? 401 : 366);
        if (!eligible) assert.equal(history[0].date, snapshots[364].snapshot_date);
        assert.equal(history.at(-2).score, 73, 'History preserves the original observed composite.');
        assert.equal(history.at(-3).origin, 'reconstructed', 'History preserves reconstructed provenance.');
        assert.equal(history.at(-3).coverage_note, 'Weekly reconstruction');
        assert.equal(history.at(-3).recalculated_v220, undefined, 'No usable raw inputs leaves a gap.');
        if (eligible) {
            assert.equal(history.at(0).date, snapshots.at(-1).snapshot_date, 'Read dates beyond the recent history cap.');
            assert.deepEqual(history.at(-2).recalculated_v220, { score: 58, missing_inputs: ['put_call', 'aaii'] });
            assert.equal(history.at(-1).recalculated_v220.score, history.at(-1).score, 'The current history point uses the just-archived v2.2.0 raw inputs.');
        } else {
            assert.ok(history.every(row => !('recalculated_v220' in row)));
        }
        assert.equal(fixture.calls.filter(call => call.query.startsWith('INSERT')).length, 1, 'Recalculation adds no storage write.');
    }
};
const assertProviderIsolation = async () => {
    const unavailableVix = () => { throw new Error('Fixture VIX unavailable'); };
    const fx = { currentPrice: 4.2, vol20d: .003, change: .01, observedAt: new Date('2026-09-11T08:00:00.000Z') };
    const writes = fixture => fixture.calls.filter(call => call.query.startsWith('INSERT INTO signal_snapshots'));
    const persistedVix = fixture => writes(fixture)[0].values
        .filter(value => typeof value === 'string').map(value => { try { return JSON.parse(value); } catch { return null; } })
        .find(value => value?.vix?.raw_value !== undefined).vix;

    // Model v2.2.0 outputs under opt-out weight redistribution (enableSocial=false).
    for (const [market, value, score, composite, components] of [
        ['US', 20, 60, 58, { vixScore: 66.08, socialScore: 50, vixWeight: .6, socialWeight: .4 }],
        ['MY', 12, 61, 63, { vixScore: 88.08, socialScore: 50, vixWeight: .3, socialWeight: .7 }],
    ]) {
        const healthy = marketRequestFixture({ providerOverrides: {} });
        const raw = await healthy.signal.fetchRawMarketData(market, false, false);
        assert.equal(raw.fearGauge.value, value);
        assert.deepEqual(raw.sentimentOutput, { score, auraLevel: 'NEUTRAL', components });
        const result = await request(healthy, `market=${market}&enableSocial=false`);
        assert.equal(result.body.data.composite_score, composite, 'Healthy scoring remains unchanged.');
        assert.equal(result.body.data.metadata.signal_quality.market_regime, 'Mixed / Neutral');
        if (market === 'US') assert.ok(!healthy.events.includes('fetchHistoricalCurrencyVol'));
    }

    for (const mode of ['standard', 'contrarian']) for (const social of [true, false]) {
        const query = `market=MY&mode=${mode}&enableSocial=${social}`;
        const healthy = await request(marketRequestFixture({ providerOverrides: {} }), query);
        const isolated = marketRequestFixture({ providerOverrides: { fetchVIX: unavailableVix } });
        const result = await request(isolated, query);
        assert.equal(result.status, 200, 'MY succeeds from valid FX when the independent VIX provider rejects.');
        isolated.parseSignal(result.body, 'MY', mode);
        assert.equal(result.body.data.composite_score, healthy.body.data.composite_score);
        assert.deepEqual(result.body.data.components, healthy.body.data.components, 'VIX availability cannot change selected FX scoring, weighting or provenance.');
        assert.equal(writes(isolated).length, 1);
        assert.equal(persistedVix(isolated).raw_value, 12);
        assert.equal(persistedVix(isolated).last_updated, fx.observedAt.toISOString());
        assert.equal(persistedVix(isolated).unit, 'scaled model points');
        assert.deepEqual(isolated.providerTimeouts, [3000]);
    }
    for (const auraRows of [[], [{ signal_date: '2026-09-12', summary: 'VIX at 99 signals stress.', key_drivers: [{ factor: 'VIX Index', impact: 'negative', description: 'VIX at 99.' }], outlook: 'VIX at 99 may persist.' }]]) {
        const isolated = marketRequestFixture({ auraRows, providerOverrides: {
            fetchVIX: unavailableVix,
            fetchMarketNews: () => [{ title: 'Fixture company update', pubDate: '2026-09-12T00:00:00.000Z' }],
        } });
        const result = await isolated.signal.getSmartSignal('MY', 'standard', false);
        assert.equal(result.meta.status, 'OK', 'Legacy Aura callers also survive VIX failure.');
        assert.equal(result.rawMetrics.vix, null);
        assert.equal(result.rawMetrics.vixChange, null);
        assert.equal(result.meta.dataQuality, 'GOOD', 'Quality is assessed from the selected usable gauge.');
        assert.equal(result.meta.vixSource, 'USD/MYR_VOL_PROXY');
        assert.match(result.marketAura.keyDrivers[0].factor, /USD\/MYR/);
        assert.match(result.marketAura.keyDrivers[0].description, /12\.00.*scaled model points/);
        assert.doesNotMatch(JSON.stringify(result.marketAura), /VIX(?: Index)? (?:at|is)|99/);
        assert.equal(writes(isolated).length, 1, 'A successful write cannot be followed by a late raw-VIX dereference error.');
    }
    const highFx = marketRequestFixture({ providerOverrides: { fetchVIX: unavailableVix, fetchHistoricalCurrencyVol: () => ({ ...fx, vol20d: .01 }) } });
    const high = await highFx.signal.getSmartSignal('MY', 'standard', false, undefined, { includeAura: false });
    assert.equal(high.v2.metadata.signal_quality.market_regime, 'High-Volatility Stress');

    for (const fxReading of [null, { ...fx, vol20d: 0 }, { ...fx, vol20d: NaN }, { ...fx, vol20d: Infinity }]) {
        const fallback = marketRequestFixture({ providerOverrides: { fetchHistoricalCurrencyVol: () => fxReading } });
        const result = await fallback.signal.getSmartSignal('MY', 'standard', false, undefined, { includeAura: false });
        assert.equal(result.meta.status, 'OK');
        assert.equal(result.meta.vixSource, 'CBOE_VIX');
        assert.match(result.meta.vixDisclaimer, /USD\/MYR.*unavailable.*US VIX/i);
        assert.equal(result.v2.components.vix.value, 20);
        assert.equal(result.v2.components.vix.last_updated, '2026-09-11T20:00:00.000Z');
        assert.equal(result.v2.components.vix.metadata.unit, 'VIX points');
        assert.match(result.v2.components.vix.display_name, /US VIX/);
    }
    for (const price of [0, NaN, Infinity]) {
        const invalidVix = marketRequestFixture({ providerOverrides: { fetchVIX: () => ({ price, change: 0 }) } });
        const result = await invalidVix.signal.getSmartSignal('MY', 'standard', false, undefined, { includeAura: false });
        assert.equal(result.meta.status, 'OK');
        assert.equal(result.rawMetrics.vix, null, 'An invalid optional VIX reading stays unavailable instead of becoming a fabricated raw value.');
        assert.equal(result.v2.components.vix.value, 12);
    }
    let fxAvailable = false;
    const unavailable = marketRequestFixture({ providerOverrides: { fetchVIX: unavailableVix, fetchHistoricalCurrencyVol: () => fxAvailable ? fx : null } });
    const failed = await request(unavailable, 'market=MY&enableSocial=false');
    assert.equal(failed.status, 500);
    assert.equal(failed.body.success, false);
    assert.equal(writes(unavailable).length, 0, 'No usable fear gauge means no snapshot.');
    fxAvailable = true;
    assert.equal((await request(unavailable, 'market=MY&enableSocial=false')).cache, 'miss', 'Unavailable results cannot become cached successes.');
    const failedUs = marketRequestFixture({ providerOverrides: { fetchVIX: unavailableVix } });
    assert.equal((await request(failedUs, 'market=US')).status, 500, 'US retains its required VIX dependency.');
    assert.equal(writes(failedUs).length, 0);
    assert.deepEqual(failedUs.providerTimeouts, [], 'The optional MY timeout does not change US requests.');

    // Run the real Yahoo adapter with a held HTTP response that only ends through its AbortSignal.
    let cancelled = false;
    const held = marketRequestFixture({ providerOverrides: {}, providerFetch: async (url, init) => {
        assert.match(url, /\^VIX\?interval=1d&range=1d$/);
        assert.ok(init.signal instanceof AbortSignal, 'The MY cancellation signal reaches the actual fetch boundary.');
        return new Promise((resolve, reject) => {
            const watchdog = setTimeout(() => reject(new Error('VIX cancellation did not arrive')), 10_000);
            init.signal.addEventListener('abort', () => {
                clearTimeout(watchdog);
                cancelled = true;
                reject(init.signal.reason);
            }, { once: true });
        });
    } });
    const recovered = await request(held, 'market=MY&enableSocial=false');
    assert.equal(cancelled, true);
    assert.equal(recovered.status, 200);
    assert.equal(recovered.body.data.components.vix.value, 12);
    assert.deepEqual(held.providerTimeouts, [3000]);

    const previousSecret = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'fixture-debug-secret';
    try {
        const debug = marketRequestFixture({ providerOverrides: { fetchVIX: unavailableVix } });
        const route = debug.debugRoute();
        assert.equal((await route.GET(new Request('http://fixture.invalid/api/signals/debug'))).status, 401);
        assert.deepEqual(debug.events, [], 'Unauthorized diagnostics do not fetch providers.');
        const response = await route.GET(new Request('http://fixture.invalid/api/signals/debug', { headers: { authorization: 'Bearer fixture-debug-secret' } }));
        const body = await response.json();
        assert.equal(response.status, 200);
        assert.equal(body.US.status, 'UNAVAILABLE');
        assert.equal(body.MY.status, 'OK');
        assert.equal(body.MY.raw_inputs.vix_value, null);
        assert.equal(body.MY.raw_inputs.vix_available, false);
        assert.equal(body.MY.raw_inputs.fear_gauge_value, 12);
        assert.equal(body.MY.raw_inputs.fear_gauge_unit, 'scaled model points');
        assert.equal(body.MY.FINAL_SCORE, 61);
        assert.deepEqual(writes(debug), [], 'Diagnostics never persist a signal.');
    } finally {
        if (previousSecret === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = previousSecret;
    }
};
const assertRefreshPersistence = async () => {
    const secrets = { CRON_SECRET: process.env.CRON_SECRET, ADMIN_SECRET: process.env.ADMIN_SECRET };
    const saved = { status: 'persisted', snapshot_date: '2026-09-12' };
    const unavailable = { status: 'unavailable', snapshot_date: null };
    const writes = fixture => fixture.calls.filter(call => call.query.startsWith('INSERT INTO signal_snapshots'));
    const refresh = async (fixture, query = '', secret = 'fixture-cron-secret') => {
        const response = await fixture.refreshRoute().GET(new Request(`http://fixture.invalid/api/signals/refresh?${query}`, {
            headers: secret ? { authorization: `Bearer ${secret}` } : {},
        }));
        return { status: response.status, body: await response.json() };
    };
    try {
        delete process.env.CRON_SECRET;
        delete process.env.ADMIN_SECRET;
        const unconfigured = marketRequestFixture();
        assert.equal((await refresh(unconfigured)).status, 500);
        assert.deepEqual(unconfigured.events, []);
        assert.deepEqual(unconfigured.calls, [], 'Unconfigured refresh cannot reach SQL or providers.');

        process.env.CRON_SECRET = 'fixture-cron-secret';
        process.env.ADMIN_SECRET = 'fixture-admin-secret';
        for (const secret of ['', 'wrong-secret']) {
            const unauthorized = marketRequestFixture();
            assert.equal((await refresh(unauthorized, 'includeSourceOff=true', secret)).status, 401);
            assert.deepEqual(unauthorized.events, []);
            assert.deepEqual(unauthorized.calls, [], 'Auth protects source-off targets too.');
        }

        const defaultTargets = [['US', 'standard', true], ['US', 'contrarian', true], ['MY', 'standard', true], ['MY', 'contrarian', true]];
        for (const [query, secret, targets] of [
            ['', 'fixture-cron-secret', defaultTargets],
            ['includeSourceOff=true', 'fixture-admin-secret', [...defaultTargets, ...defaultTargets.map(([market, mode]) => [market, mode, false])]],
        ]) {
            const fixture = marketRequestFixture();
            const result = await refresh(fixture, query, secret);
            assert.equal(result.status, 200);
            assert.equal(result.body.success, true);
            assert.equal(result.body.targetCount, targets.length);
            assert.equal(result.body.succeeded, targets.length);
            assert.equal(result.body.failed, 0);
            assert.deepEqual(writes(fixture).map(write => write.values.slice(0, 3)), targets);
            for (const target of result.body.results) {
                assert.equal(target.success, true);
                assert.deepEqual(target.snapshotPersistence, saved);
            }
        }

        const failed = marketRequestFixture();
        failed.setFailure('INSERT INTO signal_snapshots');
        const allFailed = await refresh(failed);
        assert.equal(allFailed.status, 503, 'The scheduler must see a non-success status when persistence fails.');
        assert.deepEqual([allFailed.body.success, allFailed.body.succeeded, allFailed.body.failed], [false, 0, 4]);
        assert.equal(writes(failed).length, 4, 'A failed target does not skip later targets.');
        for (const target of allFailed.body.results) {
            assert.equal(target.success, false);
            assert.deepEqual(target.snapshotPersistence, unavailable);
            assert.equal(typeof target.score, 'number', 'A usable reading does not prove persistence.');
        }
        assert.doesNotMatch(JSON.stringify(allFailed.body), /Fixture|database unavailable/);

        const partial = marketRequestFixture();
        partial.setSqlFailure((query, values) => query.startsWith('INSERT INTO signal_snapshots') && values[0] === 'MY' && values[1] === 'standard');
        const partiallyFailed = await refresh(partial);
        assert.equal(partiallyFailed.status, 503, 'Partial failure is not a successful cron run.');
        assert.deepEqual([partiallyFailed.body.success, partiallyFailed.body.succeeded, partiallyFailed.body.failed], [false, 3, 1]);
        assert.deepEqual(partiallyFailed.body.results.map(target => target.success), [true, true, false, true]);
        assert.deepEqual(partiallyFailed.body.results.map(target => target.snapshotPersistence), [saved, saved, unavailable, saved]);
        assert.doesNotMatch(JSON.stringify(partiallyFailed.body), /Fixture|private database/);
        partial.setSqlFailure(null);
        const retried = await refresh(partial);
        assert.equal(retried.status, 200);
        assert.deepEqual([retried.body.success, retried.body.succeeded, retried.body.failed], [true, 4, 0]);
        assert.equal(writes(partial).length, 8);
        for (const write of writes(partial)) assert.match(write.query, /ON CONFLICT \(market_type, mode, enable_social, snapshot_date\) DO UPDATE/);

        const providers = marketRequestFixture();
        providers.setFailure('providers');
        const noReadings = await refresh(providers);
        assert.equal(noReadings.status, 503);
        assert.deepEqual([noReadings.body.succeeded, noReadings.body.failed], [0, 4]);
        assert.equal(writes(providers).length, 0);
        assert.doesNotMatch(JSON.stringify(noReadings.body), /Fixture providers unavailable/);

        const calibration = marketRequestFixture();
        calibration.setFailure('calibration');
        const withoutCalibration = await refresh(calibration);
        assert.equal(withoutCalibration.status, 200, 'Unavailable calibration cannot undo confirmed persistence.');
        assert.equal(withoutCalibration.body.succeeded, 4);
        for (const target of withoutCalibration.body.results) assert.deepEqual(target.snapshotPersistence, saved);

        const context = marketRequestFixture({ previousSnapshot: {
            snapshot_date: '2026-09-11', composite_score: 45, tier: 'neutral',
            get components() { throw new Error('Fixture private history failure'); },
        } });
        const withoutContext = await refresh(context);
        assert.equal(withoutContext.status, 200, 'A context-assembly error after INSERT does not erase its acknowledgement.');
        assert.equal(withoutContext.body.succeeded, 4);
        assert.equal(writes(context).length, 4);
        for (const target of withoutContext.body.results) assert.deepEqual(target.snapshotPersistence, saved);
        assert.doesNotMatch(JSON.stringify(withoutContext.body), /Fixture|private history/);

        const noAcknowledgement = await refresh(marketRequestFixture({ snapshotWriteRows: [] }));
        assert.equal(noAcknowledgement.status, 503, 'An INSERT without a returned row is not confirmed persistence.');
        assert.equal(noAcknowledgement.body.failed, 4);

        const nextDay = marketRequestFixture({ snapshotWriteRows: [{ snapshot_date: '2026-09-13', updated_at: '2026-09-13 08:05:30+08' }] });
        const datedReading = await request(nextDay);
        assert.deepEqual(datedReading.body.data.metadata.snapshot_persistence, {
            status: 'persisted', snapshot_date: '2026-09-13', updated_at: '2026-09-13T00:05:30.000Z',
        });
        assert.equal(datedReading.body.data.metadata.score_delta.snapshot_date, '2026-09-13', 'The confirmed database day takes precedence over the clock before async reads.');

        const publicRetry = marketRequestFixture();
        publicRetry.setFailure('INSERT INTO signal_snapshots');
        const reading = await request(publicRetry);
        assert.equal(reading.status, 200, 'Public reading remains available while its history write fails.');
        assert.equal(reading.body.success, true);
        publicRetry.parseSignal(reading.body, 'US', 'standard');
        assert.deepEqual(reading.body.data.metadata.snapshot_persistence, unavailable);
        assert.doesNotMatch(JSON.stringify(reading.body), /Fixture database unavailable/);
        publicRetry.setFailure('');
        const recovered = await request(publicRetry);
        assert.equal(recovered.cache, 'miss', 'An unconfirmed write must not prevent the next request from retrying persistence.');
        assert.deepEqual(recovered.body.data.metadata.snapshot_persistence, saved);
        const cached = await request(publicRetry);
        assert.equal(cached.cache, 'hit');
        assert.deepEqual(cached.body, recovered.body);
        assert.equal(writes(publicRetry).length, 2);
    } finally {
        for (const [name, value] of Object.entries(secrets)) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    }
};
const originalError = console.error, originalWarn = console.warn;
try {
    // Expected dependency failures below must retain the existing graceful error contracts.
    console.error = () => {};
    console.warn = () => {};
    for (const market of ['US', 'MY']) for (const mode of ['standard', 'contrarian']) for (const social of [true, false]) {
        const fixture = marketRequestFixture(fixtureOptions);
        const query = `market=${market}&mode=${mode}&enableSocial=${social}`;
        const result = await request(fixture, query);
        assert.equal(result.status, 200);
        assert.equal(result.body.success, true);
        fixture.parseSignal(result.body, market, mode);
        assert.equal(result.body.data.metadata.market, market);
        assert.equal(result.body.data.mode, mode);
        assert.equal(result.cache, 'miss');
        assertTimings(result);
        if (!baseline) assert.doesNotMatch(result.timing, /(?:^|, )aura;/);
        assert.equal(fixture.calls.length, baseline ? 8 : 3);
        assert.equal(fixture.calls.filter(c => /^(CREATE|ALTER)/.test(c.query)).length, baseline ? 4 : 0);
        const write = fixture.calls.find(c => c.query.startsWith('INSERT'));
        assert.deepEqual(write.values.slice(0,3), [market, mode, social]);
        assert.match(write.query, /origin = 'observed', coverage_note = NULL/);
        assert.equal(result.body.data.metadata.score_delta.previous_score, 45);
        assert.equal(result.body.data.metadata.score_history.length, 2);
        if (!baseline) assert.deepEqual(result.body.data.metadata.snapshot_persistence, { status: 'persisted', snapshot_date: '2026-09-12' });
        assert.deepEqual(fixture.events, ['providers', 'institutional', 'calibration']);
        results.push({ scenario: query, ...result, calls: structuredClone(fixture.calls) });
        const hit = await request(fixture, query);
        assert.equal(hit.cache, 'hit');
        assert.deepEqual(hit.body, result.body);
        assert.doesNotMatch(hit.timing, /providers|snapshot|calibration/);
        assert.equal(fixture.calls.length, baseline ? 8 : 3);
        const refresh = await request(fixture, `${query}&refresh=true`);
        assert.equal(refresh.cache, 'bypass');
        assert.equal(fixture.calls.length, baseline ? 16 : 6);
    }
    const previousSnapshotQuery = "snapshot_date < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date";
    const historySnapshotQuery = signalSource ? 'LIMIT 89' : 'LIMIT ?';
    for (const failure of ['providers', 'FROM market_signals', previousSnapshotQuery, historySnapshotQuery, 'INSERT INTO signal_snapshots', 'calibration']) {
        const fixture = marketRequestFixture(fixtureOptions);
        fixture.setFailure(failure);
        const result = await request(fixture);
        assertTimings(result);
        assert.equal(result.status, failure === 'providers' ? 500 : 200);
        if (failure === 'providers') {
            assert.equal(fixture.calls.length, baseline ? 0 : 2);
            assert.ok(fixture.calls.every(call => call.query.startsWith('SELECT')), 'Provider failure never writes a snapshot');
            fixture.setFailure('');
            assert.equal((await request(fixture)).cache, 'miss', 'Engine errors must not be cached');
        } else if ([previousSnapshotQuery, historySnapshotQuery, 'INSERT INTO signal_snapshots'].includes(failure)) {
            assert.equal(result.body.data.metadata.score_history, undefined);
            if (!baseline) assert.deepEqual(result.body.data.metadata.snapshot_persistence, { status: 'unavailable', snapshot_date: null });
            assert.ok(!fixture.events.includes('calibration'), 'Do not calibrate after failed persistence');
        } else if (failure === 'calibration') assert.equal(result.body.data.metadata.historical_validation, undefined);
        results.push({ scenario: failure, status: result.status, body: result.body });
    }
    for (const query of ['market=bad', 'mode=bad', 'enableSocial=bad', 'refresh=bad']) {
        const fixture = marketRequestFixture();
        const result = await request(fixture, query);
        assert.equal(result.status, 400);
        assertTimings(result);
        assert.deepEqual(fixture.events, []);
        assert.deepEqual(fixture.calls, []);
    }
    const shared = marketRequestFixture(fixtureOptions);
    let release;
    shared.setHold(new Promise(resolve => { release = resolve; }));
    const first = request(shared);
    const second = request(shared);
    release();
    const [owner, waiter] = await Promise.all([first, second]);
    assert.equal(owner.cache, 'miss');
    assert.equal(waiter.cache, 'shared');
    assert.deepEqual(owner.body, waiter.body);
    assert.doesNotMatch(waiter.timing, /providers|snapshot|calibration/);
    assert.equal(shared.events.filter(e => e === 'providers').length, 1);
    if (!baseline) {
        const concurrent = marketRequestFixture();
        let releaseProviders;
        concurrent.setHold(new Promise(resolve => { releaseProviders = resolve; }));
        const pending = request(concurrent);
        assert.deepEqual(concurrent.events, ['providers', 'institutional'], 'Start independent inputs together');
        assert.equal(concurrent.calls.filter(c => c.query.includes('FROM signal_snapshots')).length, 2,
            'Read the previous score and full chart while providers are pending');
        assert.ok(concurrent.calls.every(c => c.query.startsWith('SELECT')));
        releaseProviders();
        await pending;
        const snapshots = marketRequestFixture();
        let releaseSql;
        snapshots.setSqlHold(new Promise(resolve => { releaseSql = resolve; }));
        const snapshotRequest = request(snapshots);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(snapshots.calls.filter(c => c.query.includes('FROM signal_snapshots')).length, 2);
        assert.equal(snapshots.calls.some(c => c.query.startsWith('INSERT')), false, 'Do not write until reads resolve');
        releaseSql();
        await snapshotRequest;
        const modes = marketRequestFixture({ providerOverrides: {} });
        const pair = await Promise.all([request(modes, 'mode=standard'), request(modes, 'mode=contrarian')]);
        assert.deepEqual(pair.map(r => r.body.data.mode), ['standard', 'contrarian']);
        for (const provider of ['fetchVIX', 'fetchMarketNews']) {
            assert.equal(modes.events.filter(e => e === provider).length, 1, 'Share concurrent inputs across modes');
        }
        await request(modes, 'mode=standard&refresh=true');
        assert.equal(modes.events.filter(e => e === 'fetchVIX').length, 2, 'Completed reads cannot delay fresh observations');
        const legacy = marketRequestFixture();
        const full = await legacy.signal.getSmartSignal();
        assert.ok(full.marketAura, 'Legacy callers retain Aura');
        assert.ok(legacy.calls.some(c => c.query.includes('FROM market_signals')));
        await assertProviderIsolation();
        await assertUsScoreHistory();
        await assertRefreshPersistence();
    }
    if (compareIndex >= 0) {
        const before = JSON.parse(await readFile(process.argv[compareIndex+1], 'utf8'));
        assert.equal(before.results.length, results.length);
        for (const [i, result] of results.entries()) {
            assert.equal(result.scenario, before.results[i].scenario);
            assert.equal(result.status, before.results[i].status);
            assert.deepEqual(result.body, before.results[i].body);
            if (result.calls) assert.deepEqual(result.calls, before.results[i].calls.filter(c => !/^(CREATE|ALTER)/.test(c.query) && !c.query.includes('FROM market_signals')));
        }
    }
} finally {
    console.error = originalError;
    console.warn = originalWarn;
}
if (outputIndex >= 0) {
    const file = process.argv[outputIndex+1];
    await mkdir((await import('node:path')).dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify({ dataMode: 'isolated SQL/providers; no real latency claim', baseline, results }, null, 2));
}
console.log(`Market request regression passed: ${results.length} payload scenarios; cache hit/bypass/shared, validation, and failure checks passed; ${baseline ? 'baseline DDL intercepted' : 'zero DDL; real MY provider isolation, timeout, Aura, snapshot, debug and authenticated refresh persistence/retry checks passed'}.`);
