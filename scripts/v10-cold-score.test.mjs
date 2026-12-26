import assert from 'node:assert/strict';
import test from 'node:test';
import { trackScoreReads } from './v10-cold-score.mjs';

const normal = new URL('http://localhost/api/signals/v2');
const bypass = new URL('?refresh=true', normal);
const response = { status: 200, body: { data: { composite_score: 37.2 } } };

test('a miss or hit flags duplicate work before the extra response arrives', async () => {
    for (const profile of ['miss', 'hit']) {
        const row = { profile, failures: [] };
        const read = trackScoreReads(row, async () => response);
        assert.equal(await read(normal), response);
        assert.equal(row.expectedScore, 37);
        assert.deepEqual(row.failures, []);
        const extra = read(normal);
        assert.deepEqual(row.failures, ['unexpected-score-read']);
        assert.equal(row.scoreReads[1].durationMs, null);
        await extra;
    }
});

test('recovery separates proxy work from the gap before the single bypass', async () => {
    const row = { profile: 'recovery', failures: [] };
    const times = [100, 125, 480, 1080];
    const read = trackScoreReads(row, async () => response, () => times.shift());
    await read(normal);
    await read(bypass);
    assert.deepEqual(row.failures, []);
    assert.deepEqual(row.scoreReads, [{ refresh: false, durationMs: 25 }, { refresh: true, durationMs: 600 }]);
    assert.equal(row.recoveryGapMs, 355);
});

test('recovery rejects an initial bypass, duplicate hit, repeated bypass or overlapping reads', async () => {
    for (const sequence of [[bypass], [normal, normal], [normal, bypass, bypass]]) {
        const row = { profile: 'recovery', failures: [] };
        const read = trackScoreReads(row, async () => response);
        for (const url of sequence) await read(url);
        assert.deepEqual(row.failures, ['unexpected-score-read']);
    }
    const row = { profile: 'recovery', failures: [] };
    const read = trackScoreReads(row, async () => response);
    await Promise.all([read(normal), read(bypass)]);
    assert.deepEqual(row.failures, ['unexpected-score-read']);
    assert.equal(row.recoveryGapMs, undefined);
});

test('a bypass requires the recovery profile and a successful first read', async () => {
    for (const [profile, status] of [['hit', 200], ['miss', 200], ['recovery', 503]]) {
        const row = { profile, failures: [] };
        const read = trackScoreReads(row, async () => ({ ...response, status }));
        await read(normal);
        await read(bypass);
        assert.deepEqual(row.failures, ['unexpected-score-read']);
        assert.equal(row.recoveryGapMs, undefined);
    }
});

test('failed reads retain elapsed time and propagate the original failure', async () => {
    const row = { profile: 'recovery', failures: [] };
    const times = [10, 30];
    const error = new Error('fixture failed');
    const read = trackScoreReads(row, async () => { throw error; }, () => times.shift());
    await assert.rejects(read(normal), cause => cause === error);
    assert.deepEqual(row.scoreReads, [{ refresh: false, durationMs: 20 }]);
});
