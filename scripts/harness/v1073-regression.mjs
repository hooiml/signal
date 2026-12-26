import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { questionFixture } from '../qa/v1061-fixture.mjs';
import { annualTestFixture } from '../qa/v1073-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { listingVisitReading } = load('src/lib/research/v10-listing-visit.ts');
const {
    ideaQuestionDraft, isQuestionStorageKey, questionEvidence, saveQuestion, compareQuestion, readQuestions, clearQuestion,
    questionKey, questionV2Key, questionLimit,
} = load('src/lib/research/v10-research-questions.ts');
const now = Date.parse('2026-01-15T00:00:00Z');
function visit(stage, market = 'US') {
    const time = stage === 'saved' ? now : now + 86_400_000;
    const data = questionFixture(new Date(time).toISOString(), stage, market);
    return listingVisitReading(parseResearchSnapshotResponse(data), true, time, null);
}
const saved = visit('saved');
const next = visit('next');
const change = annual => ({ ...next, annual: { ...next.annual, ...annual } });
const route = 'view=research&market=US&ticker=AAPL&scanRow=AAPL&fromScan=trending&scanMarket=US&idea=';
const draft = (idea, reading = saved) => ideaQuestionDraft(new URLSearchParams(route + idea), reading);
const quality = draft('quality');
assert.deepEqual(quality, { text: 'Did cash flow keep up with earnings?', metric: 'conversion' });
assert.deepEqual(draft('improving'), { text: 'Did business results improve too?', metric: 'revenue' });
for (const id of ['emerging', 'other', 'quality&idea=quality', 'improving&scanRow=AAPL']) assert.equal(draft(id), null);
assert.equal(draft('quality', { ...saved, symbol: 'MSFT' }), null);
assert.equal(draft('quality', visit('saved', 'MY')), null);
assert.deepEqual(draft('quality&threshold=12&text=ignored'), quality);

const values = new Map();
const store = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
};
const evidence = reading => questionEvidence(reading, 'conversion');
for (const [stage, value] of [['saved', 100], ['next', 50], ['missing', null]]) {
    const snapshot = parseResearchSnapshotResponse(annualTestFixture(new Date(now).toISOString(), stage));
    const reading = listingVisitReading(snapshot, true, now, null);
    assert.equal(evidence(reading)?.value ?? null, value);
    assert.equal(questionEvidence(reading, 'revenue').period, stage === 'saved' ? '2024-06-30' : '2025-06-30');
}
const baseline = evidence(saved);
assert.equal(baseline.value, 100);
assert.equal(baseline.start, '2023-07-01');
assert.equal(evidence(next).value, 50);
assert.equal(evidence(visit('next', 'MY')).value, 50);
assert.equal(evidence(change({ flow: 0 })).value, 0);
assert.equal(evidence(change({ flow: -20 })).value, -25);
for (const broken of [{ income: 0 }, { income: -10 }, { income: null }, { income: Infinity }, { flow: null },
    { flow: Infinity }, { flow: '40' }, { flowStart: '2024-07-02' }, { flowStart: null, incomeStart: null }, { currency: 'MYR' }])
    assert.equal(evidence(change(broken)), null);
assert.equal(evidence({ ...next, annualOrigin: saved }), null);

const input = { market: 'US', symbol: 'AAPL', direction: 'higher', ...quality, baseline, threshold: 49.5 };
assert.equal(questionKey, 'signal-v10-research-questions-v1');
assert.equal(questionV2Key, 'signal-v10-research-questions-v2');
for (const key of [null, questionKey, questionV2Key]) assert.equal(isQuestionStorageKey(key), true);
assert.equal(isQuestionStorageKey('unrelated'), false);
assert.equal(values.size, 0);
const legacyInput = { ...input, ...draft('improving'), threshold: undefined, baseline: questionEvidence(saved, 'revenue') };
const [legacy] = saveQuestion(store, legacyInput, now);
const original = values.get(questionKey);
assert.ok(!Object.hasOwn(legacy, 'threshold'));
assert.equal(values.has(questionV2Key), false);
const [test] = saveQuestion(store, input, now + 1);
const extended = values.get(questionV2Key);
assert.deepEqual(JSON.parse(original), [legacy]);
assert.deepEqual(JSON.parse(extended), [test]);
assert.deepEqual(readQuestions(store, now + 1), [test, legacy]);
assert.match(compareQuestion(legacy, next).status, /criterion met/);
const result = (reading, changes = {}) => compareQuestion({ ...test, ...changes }, reading).status;
assert.match(result(next), /criterion met/);
assert.match(result(next, { threshold: undefined }), /criterion not met/);
assert.match(result(next, { threshold: 0 }), /criterion met/);
assert.match(result(next, { threshold: 55, direction: 'lower' }), /criterion met/);
for (const direction of ['higher', 'lower']) assert.match(result(next, { threshold: 50, direction }), /criterion not met/);
assert.match(result(visit('quote')), /Waiting/);
assert.match(result({ ...visit('quote'), annual: { ...saved.annual, flow: 90 } }), /Same period/);
for (const reading of [null, { ...next, symbol: 'MSFT' }, visit('next', 'MY'), change({ income: 0 }),
    change({ incomeStart: '2024-07-02', flowStart: '2024-07-02' }), { ...next, fetchedAt: saved.fetchedAt }])
    assert.doesNotMatch(result(reading), /criterion/);
for (const threshold of [null, '', '50', Infinity, NaN, false]) {
    assert.throws(() => saveQuestion(store, { ...input, threshold }, now + 2));
    assert.throws(() => readQuestions({
        getItem: key => key === questionV2Key ? JSON.stringify([{ ...test, threshold }]) : original,
    }, now + 2));
}
assert.throws(() => readQuestions({ getItem: key => key === questionKey ? extended : null }, now + 2));
assert.throws(() => readQuestions({ getItem: key => key === questionV2Key ? original : null }, now + 2));
assert.equal(values.get(questionKey), original);
assert.equal(values.get(questionV2Key), extended);
assert.deepEqual(clearQuestion(store, legacy, now + 2), [test]);
assert.equal(values.has(questionKey), false);
assert.equal(values.get(questionV2Key), extended);
values.set(questionKey, original);
assert.deepEqual(clearQuestion(store, test.savedAt, now + 2), [legacy]);
assert.equal(values.get(questionKey), original);
assert.equal(values.has(questionV2Key), false);

const [conversion] = saveQuestion(store, { ...input, threshold: undefined }, now + 2);
const [numeric] = saveQuestion(store, { ...legacyInput, threshold: 0 }, now + 3);
assert.deepEqual(JSON.parse(values.get(questionV2Key)), [numeric, conversion]);
assert.equal(values.get(questionKey), original);
assert.equal(saveQuestion(store, legacyInput, now + 4).length, 4);
assert.deepEqual(JSON.parse(values.get(questionV2Key)), [numeric, conversion]);
for (let i = 5; i <= questionLimit; i++) saveQuestion(store, legacyInput, now + i);
assert.equal(readQuestions(store, now + 100).length, questionLimit);
assert.throws(() => saveQuestion(store, input, now + 100));
assert.throws(() => saveQuestion(store, legacyInput, now + 100));

// An older tab can fill its own store and independently use a millisecond already present in v2.
const earlier = JSON.parse(values.get(questionKey));
const colliding = { ...legacy, savedAt: numeric.savedAt };
const olderTab = JSON.stringify([colliding, ...earlier]);
values.set(questionKey, olderTab);
assert.equal(readQuestions(store, now + 100).length, questionLimit + 1);
assert.throws(() => saveQuestion(store, input, now + 100));
assert.throws(() => clearQuestion(store, numeric.savedAt, now + 100));
assert.equal(clearQuestion(store, numeric, now + 100).length, questionLimit);
assert.equal(values.get(questionKey), olderTab);
assert.deepEqual(JSON.parse(values.get(questionV2Key)), [conversion]);

values.set('unrelated', 'keep');
values.set(questionV2Key, '{');
assert.throws(() => readQuestions(store, now + 100));
assert.throws(() => saveQuestion(store, legacyInput, now + 100));
assert.throws(() => clearQuestion(store, colliding, now + 100));
assert.equal(values.get(questionKey), olderTab);
assert.equal(values.get(questionV2Key), '{');
clearQuestion(store, null, now + 2);
assert.deepEqual([...values], [['unrelated', 'keep']]);
console.log('V10.73 idea question regressions passed.');
