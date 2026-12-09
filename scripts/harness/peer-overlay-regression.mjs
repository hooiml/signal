import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

function load(name) {
    const file = path.resolve('src/lib/research', name);
    const mod = { exports: {} };
    const code = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    new Function('require', 'module', 'exports', code)(() => { throw new Error('unexpected import'); }, mod, mod.exports);
    return mod.exports;
}
const { buildRebasedPeerOverlay } = load('peer-overlay.ts');
const { resolveReviewChartAnchor } = load('review-chart-anchor.ts');

const subject = [
    { time: '2026-08-01', close: 100 },
    { time: '2026-08-02', close: 110 },
    { time: '2026-08-03', close: 120 },
];
const peerA = [
    { time: '2026-08-01', close: 200 },
    { time: '2026-08-02', close: 210 },
    { time: '2026-08-03', close: 220 },
];
const peerB = [
    { time: '2026-07-01', close: 50 }, // no overlap with August range
];

const result = buildRebasedPeerOverlay(subject, [
    { symbol: 'MSFT', points: peerA },
    { symbol: 'NVDA', points: peerB },
]);

assert.ok(result);
assert.equal(result.subject[0].pct, 0);
assert.equal(result.subject[2].pct, 20);
assert.equal(result.peers.length, 2);
assert.equal(result.peers[0].available, true);
assert.equal(result.peers[0].points[0].pct, 0);
assert.equal(result.peers[0].latestPct, 10);
assert.equal(result.peers[1].available, false);
assert.equal(result.peers[1].latestPct, null);
assert.ok(result.minPct <= 0 && result.maxPct >= 20);

// Fewer than 2 valid subject points returns null cleanly.
assert.equal(buildRebasedPeerOverlay([{ time: '2026-08-01', close: 100 }], []), null);

const sessions = [
    { time: '2026-01-02', close: 75 }, { time: '2026-01-05', close: 80 },
    { time: '2026-01-06', close: 90 }, { time: '2026-01-07', close: 99 },
];
const reviews = [{ reviewedAt: '2026-01-03T12:00:00Z' }, { reviewedAt: '2026-01-02T12:00:00Z' }];
const anchor = (choice, dates = reviews, prices = sessions, peers = []) => resolveReviewChartAnchor(choice, dates, prices, peers);
assert.equal(anchor('earliest').baseline, sessions[0]);
assert.equal(anchor('latest').baseline, sessions[1]);
assert.match(anchor('earliest', [{ reviewedAt: '2025-12-25' }]).reason, /predates/);
assert.match(anchor('latest', [{ reviewedAt: '2027-01-01' }]).reason, /No closing date/);
assert.match(anchor('latest', reviews, [sessions[0], { ...sessions[1], close: 0 }, sessions[2]]).reason, /invalid/);
const latePeer = { symbol: 'MSFT', points: sessions.slice(2).map(point => ({ ...point, close: 10 })) };
const common = anchor('latest', reviews, sessions, [latePeer]);
assert.equal(common.reviewClose, sessions[1]);
assert.equal(common.baseline, sessions[2]);
const compared = buildRebasedPeerOverlay(sessions, [latePeer], common.baseline.time);
assert.equal(compared.subject[2].pct, 0);
assert.equal(compared.peers[0].points[0].pct, 0);
assert.equal(compared.subject.at(-1).pct, 10);
assert.equal(buildRebasedPeerOverlay(sessions, [latePeer], sessions[1].time).peers[0].available, false);

console.log('peer-overlay regression: ok');
