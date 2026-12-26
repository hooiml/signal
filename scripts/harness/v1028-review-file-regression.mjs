import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as originModule from '../../src/components/v9/discover-research-origin.ts';

const fileName = 'src/components/v9/discovery-review-file.ts';
const { outputText } = ts.transpileModule(readFileSync(new URL(`../../${fileName}`, import.meta.url), 'utf8'), {
    fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const reviewModule = {};
new Function('require', 'exports', outputText)(id => {
    assert.equal(id, './discover-research-origin');
    return originModule;
}, reviewModule);
const { discoveryOrigin, downloadDiscoveryReview } = originModule;
const { decisionOutcome, parseReviewFile, reviewFilePreview, reviewFileBytes, reviewHistoryOutcome, reviewLimit } = reviewModule;

const source = {
    row: { symbol: 'BRK.B', price: 100, discoveryScore: 91, priceObservedAt: '2026-01-01T20:00:00Z', reasons: ['Above average'] },
    generatedAt: '2026-01-01T21:00:00Z', group: 'Leaders', list: 'Trending', rank: 1, rankingVersion: '4',
    warnings: ['Unusual volume'], gaps: ['Coverage incomplete'], earningsPending: false,
};
const original = discoveryOrigin(source);
const next = discoveryOrigin({ ...source, generatedAt: '2026-01-03T21:00:00Z',
    row: { ...source.row, price: 120, priceObservedAt: '2026-01-03T20:00:00Z' }, warnings: [], rankingVersion: '5' });
const start = Date.parse('2026-01-02T21:00:00Z');
const end = Date.parse('2026-01-04T21:00:00Z');
const review = { assessment: 'Needs review', rationale: '  Private <script>\n成本  ' };
const initial = reviewFilePreview(original, original, review, undefined, start);
const read = text => parseReviewFile(text, original.symbol, end);
const file = read(initial);
assert.deepEqual(file.origin, original);
assert.deepEqual(file.decisions[0].review, review);
assert.ok(!JSON.stringify(file.origin).includes('Private'));
assert.equal(parseReviewFile(initial, 'AAPL', end), null);
assert.equal(parseReviewFile(initial, original.symbol, start - 1), null);
const updated = reviewFilePreview(next, next, { assessment: 'Still supported', rationale: '' }, file, end);
const reopened = read(updated);
assert.deepEqual(reopened.origin, file.origin);
assert.deepEqual(reopened.decisions[0], file.decisions[0]);
assert.deepEqual(reopened.decisions[1].scan, next);
assert.equal(file.decisions.length, 1);
assert.equal(reopened.decisions[1].review.assessment, 'Still supported');
assert.match(decisionOutcome(file.decisions[0], next), /\+20\.00%.*2026-01-01.*2026-01-03/);

const repeated = read(reviewFilePreview(original, original, review, file, start + 1));
const cached = { ...next, generatedAt: '2026-01-02T23:00:00Z', observedAt: '2026-01-02T20:00:00Z' };
const withCached = read(reviewFilePreview(original, cached, review, repeated, Date.parse('2026-01-03T00:00:00Z')));
const withLater = read(reviewFilePreview(original, next, review, withCached, end));
const current = { ...next, generatedAt: '2026-01-05T21:00:00Z', observedAt: '2026-01-05T20:00:00Z', price: 130 };
for (const index of [0, 1]) {
    const fromSaved = reviewHistoryOutcome(withLater.decisions, index, current);
    assert.equal(fromSaved?.source, 'saved');
    assert.match(fromSaved.outcome, /\+20\.00%.*2026-01-03/);
    const fromCurrent = reviewHistoryOutcome(withCached.decisions, index, current);
    assert.equal(fromCurrent?.source, 'current');
    assert.match(fromCurrent.outcome, /\+30\.00%.*2026-01-05/);
    assert.equal(reviewHistoryOutcome(withCached.decisions, index, cached), null);
}
assert.equal(reviewHistoryOutcome(withLater.decisions, 3, next), null);

for (const change of [{ symbol: 'MSFT' }, { observedAt: undefined }, { observedAt: '2026-01-02T12:00:00Z' },
    { observedAt: file.decisions[0].recordedAt }, { observedAt: '2026-01-04T21:00:00Z' }, { price: 0 }]) {
    assert.equal(decisionOutcome(file.decisions[0], { ...next, ...change }), null);
}
for (const scan of [
    discoveryOrigin({ ...source, list: 'Recovery', group: 'Recovery' }),
    discoveryOrigin({ ...source, list: 'Early trends', group: 'Early uptrend', rankingVersion: undefined }),
    { ...original, observedAt: undefined },
]) assert.ok(read(reviewFilePreview(scan, scan, review, undefined, start)));

for (const change of [
    { format: 'other' }, { version: 2 }, { market: 'MY' }, { currency: 'MYR' }, { unknown: [] },
    { decisions: [] }, { decisions: [null] }, { decisions: [file.decisions[0], file.decisions[0]] },
    { decisions: Array.from({ length: reviewLimit + 1 }, (_, i) => ({ ...file.decisions[0], recordedAt: new Date(start + i).toISOString() })) },
]) assert.equal(read(JSON.stringify({ ...file, ...change })), null);
for (const change of [
    { symbol: 'AAPL' }, { group: 'Recovery' }, { generatedAt: '2026-02-30T01:00:00Z' },
    { price: 0 }, { observedAt: '2026-01-01T22:00:00Z' }, { warnings: [] }, { gaps: [1] },
    { rankingVersion: {} }, { reasons: ['x'.repeat(513)] }, { summary: 'Score 0' }, { rationale: 'injected' },
]) {
    const scan = { ...original, ...change };
    assert.equal(read(JSON.stringify({ ...file, origin: scan })), null);
    assert.equal(read(JSON.stringify({ ...file, decisions: [{ ...file.decisions[0], scan }] })), null);
}
for (const change of [{ assessment: 'Buy' }, { assessment: '', rationale: ' ' }, { rationale: 'x'.repeat(4001) }, { price: 50 }]) {
    assert.equal(reviewFilePreview(original, original, { ...review, ...change }, undefined, start), null);
}
assert.equal(reviewFilePreview(original, next, review, undefined, start), null);
assert.equal(reviewFilePreview(next, original, review, undefined, end), null);
assert.equal(reviewFilePreview(original, original, review, reopened, end + 1), null);
for (const bad of ['{}', '[]', 'null', 'not JSON', initial + ' '.repeat(reviewFileBytes)]) assert.equal(read(bad), null);

// The confirmed bytes must match the frozen preview even if the row changes afterwards.
const { createObjectURL, revokeObjectURL } = URL;
const anchor = { click() { this.clicked = true; } };
let blob, revoked;
try {
    globalThis.document = { createElement: () => anchor };
    globalThis.window = { setTimeout: callback => callback() };
    URL.createObjectURL = value => { blob = value; return 'blob:review'; };
    URL.revokeObjectURL = value => { revoked = value; };
    next.price = 10;
    downloadDiscoveryReview(original, updated, 'json');
    assert.equal(anchor.download, 'signal-discovery-US-BRK.B-2026-01-01.json');
    assert.equal(anchor.clicked, true);
    assert.equal(blob.type, 'application/json;charset=utf-8');
    assert.equal(await blob.text(), updated);
    assert.equal(revoked, 'blob:review');
} finally {
    delete globalThis.document;
    delete globalThis.window;
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
}
console.log('V10.28 discovery review file regression passed');
