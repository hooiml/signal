import assert from 'node:assert/strict';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { ideaFixture } from './v1050-ideas-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseDiscoveryResponseV6 } = load('src/components/v6/research-discovery-response-v6.ts');
const { scanTiming, scanFeedback } = load('src/components/v9/v10103-scan.ts');
const { trendingIdeaSummary } = load('src/components/v9/trending-ideas.ts');
const data = parseDiscoveryResponseV6(ideaFixture);
const start = Date.parse(data.generatedAt);
const hour = 3_600_000;
const ranked = [...data.candidates, ...data.contenders].map((row, i) => ({ ...row, rank: i + 1 }));
const ideas = (scan, time, rows = ranked) => trendingIdeaSummary(scan, rows, scan.candidates.length, time);

assert.equal(scanFeedback('ready', false), '');
assert.equal(scanFeedback('unchanged', false), '', 'An automatic return check is not a user refresh');
assert.equal(scanFeedback('checking', true), 'Checking for a newer scan…');
assert.equal(scanFeedback('checking', false), '', 'The return check must not insert another line above the selected row');
assert.equal(scanFeedback('unchanged', true), 'No newer scan available.');
assert.match(scanFeedback('failed', true), /Refresh failed\. Showing the last completed scan/);
assert.equal(scanFeedback('newer', true), 'Showing a newer scan.');

assert.deepEqual(scanTiming(data, start + hour - 1), { age: 'recent', remaining: 1, priceDate: '2026-11-25' });
assert.deepEqual(scanTiming(data, start + hour), { age: 'stale', remaining: 0, priceDate: '2026-11-25' });
assert.equal(ideas(data, start + hour).status, 'expired');
assert.equal(ideas(data, start + hour).ideas.length, 0);
for (const generatedAt of ['bad', '2026-02-30T02:00:00Z', new Date(start + 1).toISOString()]) {
    assert.deepEqual(scanTiming({ ...data, generatedAt }, start), { age: 'unknown', remaining: 0, priceDate: undefined });
}
for (const dailyChanges of [undefined, { date: '2026-11-25' },
    { date: '2026-11-26', previousDate: '2026-11-25' },
    { date: '2026-11-25', previousDate: '2026-11-25' },
    { date: '2026-11-18', previousDate: '2026-11-17' }]) {
    const scan = { ...data, dailyChanges };
    assert.equal(scanTiming(scan, start).priceDate, undefined, 'Never infer a price date from the UTC scan date');
    assert.equal(ideas(scan, start).status, 'session');
}
const newer = { ...data, generatedAt: new Date(start + hour).toISOString() };
assert.equal(scanTiming(newer, start + hour).age, 'recent');
assert.equal(ideas(newer, start + hour).ideas.length, 3);
const none = ideas(newer, start + hour, []);
assert.equal(none.status, 'ready');
assert.equal(none.counts.filtered, 4);
assert.equal(none.counts.incomplete, 0);
const incomplete = ideas(newer, start + hour, [ranked[2]]);
assert.equal(incomplete.counts.incomplete, 1);
assert.equal(incomplete.ideas.length, 0);
console.log('V10.103 scan timing and refresh feedback passed');
