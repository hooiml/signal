import assert from 'node:assert/strict';
import { discoveryOrigin, discoveryPriceChange, discoveryReviewText, downloadDiscoveryReview } from '../../src/components/v9/discover-research-origin.ts';

const scan = {
    row: { symbol: 'ABC', discoveryScore: 71, name: 'Example', price: 80, priceObservedAt: '2026-12-21T16:00:00Z', reasons: ['Positive trend.'] },
    generatedAt: '2026-12-21T17:00:00.000Z', list: 'Trending', rank: 12,
    group: 'Contenders', rankingVersion: 'v1',
    warnings: ['Volume spike.'], gaps: ['P/E unavailable.'], earningsPending: false,
};
const origin = discoveryOrigin(scan);
scan.row.discoveryScore = 0;
scan.row.price = 90;
scan.row.priceObservedAt = '2026-12-22T16:00:00Z';
scan.row.reasons[0] = 'New reason.';
scan.group = 'Leaders';
scan.rank = 4;
scan.warnings.length = 0;
scan.gaps.push('P/S unavailable.');
scan.generatedAt = '2026-12-22T17:00:00.000Z';
assert.deepEqual(origin, {
    symbol: 'ABC', generatedAt: '2026-12-21T17:00:00.000Z',
    group: 'Contenders', rankingVersion: 'v1', reasons: ['Positive trend.'],
    price: 80, observedAt: '2026-12-21T16:00:00Z',
    summary: 'Trending · #12 · Score 71 · 1 warning',
    warnings: ['Volume spike.'], gaps: ['P/E unavailable.'],
}, 'Later scan updates must not change the original evidence or retain the whole row');
assert.equal(discoveryOrigin({ ...scan, list: 'Early trends' }).summary, 'Early trends · #4 · Score 0 · 0 warnings');
const recovery = discoveryOrigin({ ...scan, list: 'Recovery', group: 'Recovery', earningsPending: true, retainedEarnings: true });
assert.equal(recovery.summary, 'Recovery · Unranked · Score 0 · 0 warnings');
assert.deepEqual(recovery.gaps, [...scan.gaps, 'Earnings were still loading.', 'The earnings estimate may be stale.']);
assert.match(discoveryOrigin({ ...scan, rank: undefined }).summary, /Rank unavailable/);

const later = discoveryOrigin(scan);
const review = { rationale: '  Check debt & costs.\n<literal> 株  ', assessment: 'Needs review' };
const text = discoveryReviewText(origin, later, review);
for (const phrase of ['US · ABC', 'Contenders', 'Leaders', 'Score 71', 'Score 0', 'Warning · Volume spike.',
    'Data gap · P/S unavailable.', 'Positive trend.', 'New reason.', 'Needs review', review.rationale, '+12.50%',
    origin.observedAt, later.observedAt, origin.generatedAt, later.generatedAt]) assert.ok(text.includes(phrase), phrase);
assert.equal(text.split(review.rationale).length, 2);
assert.match(discoveryReviewText(origin, { ...later, rankingVersion: undefined }, review), /differ or are unknown/);
assert.match(discoveryReviewText(origin, { ...later, rankingVersion: 'v2' }, review), /differ or are unknown/);
for (const other of [undefined, origin, { ...later, symbol: 'XYZ' }, { ...later, generatedAt: '2026-12-19T16:00:00Z' }]) {
    assert.doesNotMatch(discoveryReviewText(origin, other, { rationale: '', assessment: '' }), /Later preview|My rationale|New reason|XYZ/);
    assert.equal(discoveryPriceChange(origin, other), null);
}
for (const invalid of [{ price: 0 }, { price: NaN }, { observedAt: undefined }, { observedAt: '2026-12-22' },
    { observedAt: origin.generatedAt }, { observedAt: '2026-12-23T01:00:00Z' }, { observedAt: '2026-02-30T01:00:00Z' }]) {
    assert.equal(discoveryPriceChange(origin, { ...later, ...invalid }), null);
    assert.match(discoveryReviewText(origin, { ...later, ...invalid }, review), /No comparable price/);
}
assert.equal(discoveryPriceChange({ ...origin, observedAt: undefined }, later), null);
assert.match(discoveryPriceChange(origin, { ...later, price: 72 }), /-10.00%/);
assert.match(discoveryPriceChange(origin, { ...later, price: 80 }), /0.00%/);

// Exercise the real download boundary without filesystem, browser or storage access.
const { createObjectURL, revokeObjectURL } = URL;
const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
let blob, clicks = 0, revoked = 0;
const anchor = { click() { clicks++; } };
try {
    globalThis.document = { createElement(tag) { assert.equal(tag, 'a'); return anchor; } };
    globalThis.window = { setTimeout(callback) { callback(); } };
    URL.createObjectURL = value => { blob = value; return 'blob:fixture'; };
    URL.revokeObjectURL = url => { assert.equal(url, 'blob:fixture'); revoked++; };
    discoveryReviewText(origin, later, review);
    assert.equal(blob, undefined, 'Reviewing a draft must not create a download');
    downloadDiscoveryReview(origin, text);
    assert.equal(anchor.download, 'signal-discovery-US-ABC-2026-12-21.txt');
    assert.equal(anchor.href, 'blob:fixture');
    assert.equal(blob.type, 'text/plain;charset=utf-8');
    assert.equal(await blob.text(), text);
    assert.equal(clicks, 1);
    assert.equal(revoked, 1);
    anchor.click = () => { throw new Error('blocked'); };
    assert.throws(() => downloadDiscoveryReview(origin, text), /blocked/);
    assert.equal(revoked, 2);
} finally {
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
}

console.log('Discover Research origin regression passed');
