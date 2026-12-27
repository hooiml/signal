import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { rules, scan } from './v1078-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { defaultDiscoveryFilterState: defaults, filterDiscoveryRows } = load('src/lib/research/discover-v9.ts');
const { previewRuleChange } = load('src/lib/research/discovery-rule-preview.ts');
const data = parseDiscoveryResponseV6(scan());
const { candidates: rows, generatedAt } = data;
const saved = new Set(['MSFT']);
const current = { ...defaults, rules };
const draft = { ...defaults, rules: { minOperatingMargin: 15, minScore: 76 } };
const original = structuredClone({ data, current, draft, saved });
const preview = (from, to, group = rows, retained) => previewRuleChange(from, to, group, saved, generatedAt, retained);
const matched = filters => filterDiscoveryRows(rows, filters, saved, generatedAt).map(row => row.symbol);

assert.deepEqual(matched(current), ['AAPL', 'MSFT']);
assert.deepEqual(matched(draft), ['AAPL', 'LLY', 'CAT', 'MSFT']);
assert.deepEqual(preview(current, draft), {
    entered: ['LLY', 'CAT'], exited: [], unknown: ['NVDA'],
    pair: {
        first: { key: 'minScore', before: 80, after: 76, entered: [] },
        second: { key: 'minOperatingMargin', before: 19, after: 15, entered: ['LLY'] },
        both: ['CAT'], either: [], unclear: [],
    },
});
for (const edit of [{ minScore: 76 }, { minOperatingMargin: 15 }]) {
    const one = preview(current, { ...defaults, rules: { ...rules, ...edit } });
    assert.ok(!one.entered.includes('CAT'));
    assert.ok(!('pair' in one));
}
assert.deepEqual(preview(draft, current).exited, ['LLY', 'CAT']);
assert.deepEqual(preview(current, draft, data.contenders).entered, []);
assert.deepEqual(preview(current, draft, []).unknown, []);

const strict = { ...defaults, rules: { ...rules, minScore: 88 } };
const swap = preview(strict, { ...defaults, rules: { ...rules, minOperatingMargin: 20 } });
assert.deepEqual(swap.entered, ['MSFT']);
assert.deepEqual(swap.pair.first.entered, ['MSFT']);
assert.deepEqual(swap.exited, ['AAPL']);
assert.deepEqual(swap.unknown, ['NVDA']);
for (const scope of [{ sector: 'Healthcare' }, { hideSaved: true, lowRiskOnly: true }]) {
    const limited = preview({ ...strict, ...scope }, { ...draft, ...scope });
    assert.deepEqual(limited.entered, ['LLY']);
    assert.deepEqual(limited.unknown, []);
    assert.equal(preview(current, { ...draft, ...scope }), null);
}
for (const extra of [{ minQuality: 0 }, { stage: 'emerging' }, { coverage: 'full' }, { valuation: 'fair' }]) {
    assert.equal(preview(current, { ...draft, rules: { ...draft.rules, ...extra } }), null);
}
assert.deepEqual(preview(current, defaults).entered, ['LLY', 'CAT']);
assert.deepEqual(preview(defaults, current).unknown, ['NVDA']);
// NVDA missed the old score. Lowering it alone leaves the margin unknown.
const noMargin = preview(strict, { ...defaults, rules: { minScore: 80 } }, [rows[2]]);
assert.deepEqual(noMargin.entered, ['NVDA']);
assert.deepEqual(noMargin.pair.unclear, ['NVDA']);
assert.deepEqual(noMargin.pair.both, []);
assert.deepEqual(noMargin.unknown, []);
const earnings = { ...defaults, rules: { minScore: 80, earningsDays: 0 } };
const later = { ...defaults, rules: { minScore: 76, earningsDays: 6 } };
assert.deepEqual(preview(earnings, later).entered, ['AAPL', 'LLY', 'MSFT']);
const retained = preview(earnings, later, rows, new Map([['AAPL', generatedAt]]));
assert.deepEqual(retained.unknown, ['AAPL', 'NVDA', 'CAT']);
assert.deepEqual(retained.entered, ['LLY', 'MSFT']);

// Changing both custom inputs can make either edit sufficient. Count the entrant once.
const custom = (trendWeight, minCustomScore) => ({ ...defaults, rules: { trendWeight, minCustomScore } });
const either = preview(custom(0, 90), custom(100, 87), [rows[0]]);
assert.deepEqual(either.entered, ['AAPL']);
assert.deepEqual(either.pair.either, ['AAPL']);
assert.deepEqual(either.pair.first.entered, []);
assert.deepEqual(either.pair.second.entered, []);
const dependent = preview(custom(0, 90), defaults, [rows[0]]);
assert.deepEqual(dependent.pair.unclear, ['AAPL']);
assert.deepEqual(dependent.pair.both, []);
const move = (min3m, max3m) => ({ ...defaults, rules: { min3m, max3m } });
const shifted = preview(move(-10, 0), move(10, 20), [rows[0]]);
assert.deepEqual(shifted.pair.unclear, ['AAPL']);
assert.deepEqual(shifted.pair.both, []);
assert.deepEqual({ data, current, draft, saved }, original);
console.log('V10.93 paired rule attribution, scope, evidence gaps and input preservation passed.');
