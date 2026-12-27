import assert from 'node:assert/strict';
import { load } from './v1063-fixture.mjs';
import { quarterlyQuestionFixture } from './v1086-fixture.mjs';

const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const {
    readQuarterlyQuestions, saveQuarterlyQuestion, clearQuarterlyQuestion, quarterlyQuestionKey,
    quarterlyQuestionLimit, evaluateQuarterlyQuestion, quarterlyEvidence, quarterlyInboxRow, updateQuarterReview,
} = load('src/lib/research/v1086-quarterly-questions.ts');
const { questionKey, questionV2Key } = load('src/lib/research/v10-research-questions.ts');
const now = Date.parse('2026-11-10T10:00:00Z');
const later = now + 86_400_000;
const snapshot = (stage, time = later) =>
    parseResearchSnapshotResponse(quarterlyQuestionFixture(new Date(time).toISOString(), stage));
const saved = snapshot('saved', now);
const next = snapshot('next');
const values = new Map([[questionKey, 'annual v1'], [questionV2Key, 'annual v2'], ['other', 'keep']]);
const original = new Map(values);
const store = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
};
const draft = { text: '  Will sales growth hold up?  ', metric: 'growth', direction: 'higher', threshold: 19.5 };
assert.equal(quarterlyQuestionKey, 'signal-v10-quarterly-questions-v1');
assert.deepEqual(readQuarterlyQuestions(store, now), []);
assert.equal(quarterlyEvidence(saved, 'growth', now).value, 28);
assert.deepEqual(values, original);
const [growth] = saveQuarterlyQuestion(store, saved, draft, now);
assert.deepEqual(growth.target, { fiscalPeriod: 'Q3', start: '2026-01-01' });
assert.equal(growth.text, draft.text.trim());
assert.equal(growth.baseline.priorEnd, '2024-12-31');
const [margin] = saveQuarterlyQuestion(store, saved, {
    text: 'Will the margin fall?', metric: 'margin', direction: 'lower',
}, now + 1);
assert.equal(margin.baseline.value, 15);
const raw = values.get(quarterlyQuestionKey);
assert.deepEqual(readQuarterlyQuestions(store, later), JSON.parse(raw));
const evaluate = (reading, question = growth) => evaluateQuarterlyQuestion(question, reading, later);
assert.equal(evaluate(saved).kind, 'waiting');
assert.equal(evaluate(snapshot('saved')).kind, 'waiting');
assert.equal(evaluate(snapshot('revision')).kind, 'revision');
assert.equal(evaluate(snapshot('revision')).latest.value, 30);
assert.equal(evaluate(snapshot('revision'), margin).kind, 'revision');
const amendment = snapshot('revision');
amendment.quarterly.current.revenue = 320;
assert.match(evaluate(amendment).status, /Amended filing.*unchanged/);
const restated = snapshot('saved');
restated.quarterly.prior.revenue = 200;
assert.equal(evaluate(restated).kind, 'revision');
assert.equal(evaluate(next).kind, 'met');
assert.equal(evaluate(next).latest.value, 20); // 360 vs Q3 sales of 300, never 320 or 250.
assert.equal(evaluate(next).latest.priorEnd, '2025-03-31');
assert.equal(evaluate(next).latest.priorAccession, '0000000001-25-000004');
assert.equal(evaluate(next, { ...growth, threshold: undefined }).kind, 'missed');
for (const direction of ['higher', 'lower']) {
    assert.equal(evaluate(next, { ...growth, direction, threshold: 20 }).kind, 'missed');
}
assert.equal(evaluate(next, margin).latest.value, 10);
assert.equal(evaluate(next, margin).kind, 'met');
assert.equal(evaluate(snapshot('missing'), margin).kind, 'met');
assert.equal(evaluate(snapshot('partial'), margin).kind, 'unavailable');
assert.equal(evaluate(snapshot('partial')).kind, 'met');
const loss = snapshot('next');
loss.quarterly.current.operatingIncome = -36;
assert.equal(evaluate(loss, margin).latest.value, -10);
loss.quarterly.current.revenue = 0;
assert.equal(evaluate(loss, margin).kind, 'unavailable');
assert.equal(evaluate(loss).latest.value, -100);
for (const reading of [null, snapshot('absent'), snapshot('missing'), snapshot('q4'), snapshot('next', now),
    snapshot('next', now - 1), snapshot('revision', now), { ...next, market: 'MY' }, { ...next, symbol: 'MSFT' }]) {
    assert.equal(evaluate(reading).kind, 'unavailable');
}
for (const edit of [
    q => { q.cik = '0000000002'; }, q => { q.revenueConcept = 'SalesRevenueNet'; }, q => { q.currency = 'MYR'; },
    q => { q.prior.revenue = 0; }, q => { q.prior.revenue = -5; }, q => { q.prior.end = '2025-02-28'; },
    q => { q.current.start = '2026-01-02'; }, q => { q.fiscalPeriod = 'Q2'; },
    q => { q.current.accession = growth.baseline.accession; }, q => { q.current.filed = '2026-12-31'; },
]) {
    const sample = snapshot('next');
    edit(sample.quarterly);
    assert.equal(evaluate(sample).kind, 'unavailable', String(edit));
}
assert.equal(evaluate({ ...next, quote: { ...next.quote, classification: null } }).kind, 'unavailable');
assert.equal(evaluateQuarterlyQuestion(growth, next, later + 3 * 86_400_000).kind, 'unavailable');
assert.equal(values.get(quarterlyQuestionKey), raw);
const [yearEnd] = saveQuarterlyQuestion(store, snapshot('q4', now), draft, now + 2);
assert.deepEqual(yearEnd.target, { fiscalPeriod: 'Q1', start: '2026-07-01' });
assert.equal(evaluate(snapshot('rollover'), yearEnd).latest.value, 25);
const [q3] = saveQuarterlyQuestion(store, snapshot('next', now), draft, now + 3);
assert.equal(evaluate(snapshot('q4'), q3).kind, 'met');
clearQuarterlyQuestion(store, q3.savedAt, later);
clearQuarterlyQuestion(store, yearEnd.savedAt, later);
assert.equal(values.get(quarterlyQuestionKey), raw);
assert.throws(() => saveQuarterlyQuestion(store, snapshot('missing'), draft, later));
for (const change of [{ text: '  ' }, { text: 'x'.repeat(241) }, { metric: 'income' }, { direction: 'equal' },
    { threshold: NaN }, { threshold: '2' }, { threshold: Infinity }]) {
    assert.throws(() => saveQuarterlyQuestion(store, saved, { ...draft, ...change }, now + 4));
}
assert.throws(() => saveQuarterlyQuestion({ ...store, setItem() { throw new Error('Blocked'); } }, saved, draft, now + 5));
assert.throws(() => readQuarterlyQuestions(store, now));
assert.equal(values.get(quarterlyQuestionKey), raw);
assert.deepEqual(clearQuarterlyQuestion(store, margin.savedAt, later), [growth]);
assert.throws(() => updateQuarterReview(store, growth, snapshot('revision'), 'review', later));
assert.throws(() => updateQuarterReview({ ...store, setItem() { throw new Error('Blocked'); } }, growth, next, 'review', later));
assert.deepEqual(readQuarterlyQuestions(store, later), [growth]);
const [reviewed] = updateQuarterReview(store, growth, next, 'review', later);
assert.throws(() => updateQuarterReview(store, growth, next, 'review', later));
const frozen = quarterlyInboxRow(readQuarterlyQuestions(store, later)[0], null, later);
assert.equal(frozen.group, 'Reviewed');
assert.equal(frozen.result.kind, 'met');
assert.equal(frozen.result.latest.value, 20);
const [carried] = updateQuarterReview(store, reviewed, null, 'carry', later);
const live = quarterlyInboxRow(carried, next, later);
assert.equal(live.group, 'Unchanged evidence');
assert.equal(live.question.target.fiscalPeriod, 'Q4');
assert.equal(live.question.threshold, 19.5);
assert.equal(live.question.baseline.value, 20);
assert.equal(live.original.baseline.value, 28);
assert.equal(live.history.length, 1);
const tampered = structuredClone(carried);
tampered.reviews[0].latest.value = 0;
assert.throws(() => readQuarterlyQuestions({ getItem: () => JSON.stringify([tampered]) }, later));
assert.deepEqual(updateQuarterReview(store, carried, null, 'undo', later), [reviewed]);
assert.deepEqual(updateQuarterReview(store, reviewed, null, 'undo', later), [growth]);
const padded = { ...growth, padding: 'x'.repeat(127950 - JSON.stringify([growth]).length) };
assert.throws(() => updateQuarterReview({ ...store, getItem: () => JSON.stringify([padded]) }, padded, next, 'review', later),
    /storage limit/);
for (let i = 1; i < quarterlyQuestionLimit; i++) saveQuarterlyQuestion(store, saved, draft, now + i);
assert.throws(() => saveQuarterlyQuestion(store, saved, draft, later));
assert.equal(readQuarterlyQuestions(store, later).length, quarterlyQuestionLimit);
for (const bad of ['{', '{}', '[null]', JSON.stringify([growth, growth]),
    ...[{ target: { ...growth.target, fiscalPeriod: 'Q4' } }, { savedAt: 'garbage' }, { market: 'MY' },
        { baseline: { ...growth.baseline, value: 99 } }, { baseline: { ...growth.baseline, accession: '../invalid' } },
        { baseline: { ...growth.baseline, priorAccession: 'invalid' } },
        { baseline: { ...growth.baseline, priorEnd: '2025-01-31' } }].map(change => JSON.stringify([{ ...growth, ...change }]))]) {
    values.set(quarterlyQuestionKey, bad);
    assert.throws(() => readQuarterlyQuestions(store, later));
    assert.throws(() => saveQuarterlyQuestion(store, next, draft, later));
    assert.equal(values.get(quarterlyQuestionKey), bad);
}
assert.deepEqual(clearQuarterlyQuestion(store, null, later), []);
assert.deepEqual(values, original);
console.log('V10.86 quarterly evidence, revisions, fiscal rollover and isolated storage checks passed.');
