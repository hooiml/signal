import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { rules, scan, partial } from './v1078-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { defaultDiscoveryFilterState: defaults, filterDiscoveryRows } = load('src/lib/research/discover-v9.ts');
const { previewRuleChange } = load('src/lib/research/discovery-rule-preview.ts');
const { scanEarnings, calendarEarnings } = load('src/lib/research/discovery-earnings.ts');
const data = parseDiscoveryResponseV6(scan());
const { generatedAt, candidates: rows } = data;
const current = { ...defaults, rules };
const draft = { ...current, rules: { ...rules, minOperatingMargin: 18 } };
const saved = new Set(['AAPL']);
const original = structuredClone({ data, current, draft, saved });
const preview = (from, to, group = rows, retained) => previewRuleChange(from, to, group, saved, generatedAt, retained);
const matched = filters => filterDiscoveryRows(rows, filters, saved, generatedAt).map(row => row.symbol);
assert.deepEqual(matched(current), ['AAPL', 'MSFT']);
assert.deepEqual(preview(current, draft), {
    key: 'minOperatingMargin', before: 19, after: 18, entered: ['LLY'], exited: [], unknown: ['NVDA'],
});
assert.deepEqual(matched(current), ['AAPL', 'MSFT']);
assert.deepEqual(matched(draft), ['AAPL', 'LLY', 'MSFT']);
assert.deepEqual(preview(draft, current).exited, ['LLY']);
assert.deepEqual(preview(current, { ...current, rules: { ...rules, minOperatingMargin: 20 } }).exited, ['AAPL']);
assert.deepEqual(preview(current, draft, []).entered, []);
assert.deepEqual(preview(current, draft, data.contenders).entered, []);
assert.deepEqual(preview(current, draft, data.emergingCandidates).entered, ['LLY']);
assert.deepEqual(preview(current, { ...current, rules: { ...rules, minOperatingMargin: 17 } }, data.recoveryCandidates).entered, ['IBM']);
for (const change of [{}, { rules: { ...rules, stage: 'emerging' } }, { rules: { minScore: 77, minOperatingMargin: 18, minQuality: 70 } },
    { rules: { ...draft.rules, valuation: 'fair' } }, { rules: { ...draft.rules, coverage: 'full' } },
    { ...draft, sector: 'Technology' }, { ...draft, hideSaved: true }, { ...draft, lowRiskOnly: true }]) {
    assert.equal(preview(current, { ...current, ...change }), null);
}

const scoped = { ...current, sector: 'Technology', hideSaved: true, lowRiskOnly: true };
const tighten = preview(scoped, { ...scoped, rules: { ...rules, minOperatingMargin: 21 } });
assert.deepEqual(tighten.exited, ['MSFT']);
assert.deepEqual(tighten.unknown, []);
const scoreOnly = { ...defaults, rules: { minScore: 80 } };
assert.deepEqual(preview(scoreOnly, current).exited, ['LLY']);
assert.deepEqual(preview(current, scoreOnly).entered, ['LLY']);
assert.deepEqual(preview(current, scoreOnly).unknown, ['NVDA']);
const short = { ...defaults, rules: { min3m: -5, max3m: 20 } };
const flat = [{ ...rows[0], momentum3MonthPercent: 0, momentum3MonthAvailable: true },
    { ...rows[1], momentum3MonthPercent: 0, momentum3MonthAvailable: false }];
const zero = preview(short, { ...defaults, rules: { min3m: -5, max3m: 0 } }, flat);
assert.equal(zero.after, 0);
assert.deepEqual(zero.exited, []);
assert.deepEqual(zero.unknown, ['LLY']);
const custom = trendWeight => ({ ...defaults, rules: { trendWeight, minCustomScore: 88 } });
const weighted = preview(custom(0), custom(100));
assert.deepEqual(weighted.entered, ['AAPL']);
assert.deepEqual(weighted.exited, ['LLY', 'NVDA', 'CAT', 'MSFT']);
const earnings = earningsDays => ({ ...defaults, rules: { earningsDays } });
assert.deepEqual(preview(earnings(0), earnings(4)).entered, ['AAPL', 'MSFT']);
const { retainedAt } = calendarEarnings(scanEarnings(data, generatedAt.slice(0, 10)), {
    generatedAt, rangeDays: 90, warnings: [partial], events: [], macroEvents: [], discoveryEarnings: [],
});
const stale = preview(earnings(4), earnings(0), rows, retainedAt);
assert.deepEqual(stale.exited, []);
assert.deepEqual(stale.unknown, rows.map(row => row.symbol));
assert.deepEqual(preview(earnings(4), defaults, rows, retainedAt).entered, []);
assert.deepEqual(preview(current, draft, rows, retainedAt), preview(current, draft));
assert.deepEqual({ data, current, draft, saved }, original);
console.log('V10.78 single-rule preview, scope, unknowns, retained dates and input preservation passed.');
