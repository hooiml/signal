import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { setImmediate as nextTurn } from 'node:timers/promises';
import ts from 'typescript';
import { discoveryFixture } from './discover-rankings-fixture.mjs';

const location = new URL('https://signal.invalid/v10');
const storage = new Map();
const calls = [];
let expire;
const browser = Object.assign(new EventTarget(), {
    localStorage: { getItem: key => storage.get(key) ?? null },
    setTimeout: callback => { expire = callback; },
    clearTimeout: () => { expire = undefined; },
});
const navigator = { onLine: true };
const document = { prerendering: false };
const fetch = async (url, options) => {
    calls.push({ url, ...options });
    return Response.json({ url });
};

// Run the same route, storage, fetch and validation helpers used by the browser.
const modules = new Map();
function load(file) {
    if (modules.has(file)) return modules.get(file);
    const exports = {};
    modules.set(file, exports);
    const require = id => {
        assert.ok(id.startsWith('@/') || id.startsWith('.'), 'Unexpected client dependency ' + id);
        return load(path.resolve(path.dirname(file), id.startsWith('@/') ? path.resolve('src', id.slice(2)) : id));
    };
    const code = ts.transpileModule(readFileSync(file + '.ts', 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    new Function('require', 'exports', 'window', 'location', 'navigator', 'document', 'fetch', code)(
        require, exports, browser, location, navigator, document, fetch);
    return exports;
}

const shared = name => load(path.resolve('src/components/shared', name));
const { beginWorkspaceRead, readWorkspaceData, readRankingStream, snapshotUrl } = shared('workspace-read');
const { readPolicies } = shared('read-data');
const signal = () => new AbortController().signal;
function open(route) {
    location.href = new URL(route, location.origin).href;
    beginWorkspaceRead();
}

for (const url of ['/v9', '/v10?view=portfolio', '/v10?view=learn', '/v10?view=research&tab=watchlist',
    '/v10?view=discover&discover=alerts', '/v10?view=discover&discover=calendar&calendarDate=2026-11-26',
    '/v10?ticker=..']) open(url);
navigator.onLine = false;
open('/v10');
navigator.onLine = true;
document.prerendering = true;
open('/v10');
document.prerendering = false;
assert.equal(calls.length, 0);

storage.set('signal-dashboard-config', JSON.stringify({ market: 'MY', mode: 'contrarian', enableSocial: true }));
storage.set('signal-v10-my-news', 'false');
open('/v10');
const myScore = '/api/signals/v2?market=MY&mode=contrarian&enableSocial=false';
assert.deepEqual(await readWorkspaceData(myScore, signal(), readPolicies.score), { url: myScore });
assert.equal(calls.length, 1);
assert.equal(expire, undefined);
open('/v10?view=market&market=US&mode=standard&enableSocial=false');
assert.equal(calls.at(-1).url, '/api/signals/v2?market=US&mode=standard&enableSocial=false');
browser.dispatchEvent(new Event('pagehide'));

calls.length = 0;
open('/v10?ticker=aapl&market=US');
beginWorkspaceRead();
const primary = snapshotUrl('AAPL', 'US');
const peer = snapshotUrl('MSFT', 'US');
for (const url of [peer, primary, primary]) {
    assert.deepEqual(await readWorkspaceData(url, signal(), readPolicies.provider), { url });
}
assert.deepEqual(calls.map(call => call.url), [primary, peer, primary], 'A peer leaves the primary read intact. Refresh fetches again.');

open('/v10?view=research');
assert.equal(calls.at(-1).url, snapshotUrl('1155', 'MY'));
open('/v10?view=discover');
assert.equal(calls.at(-1).headers.Accept, 'application/x-ndjson');
const controller = new AbortController();
const count = calls.length;
await readRankingStream(controller.signal);
assert.equal(calls.length, count);
controller.abort();
assert.ok(calls.at(-1).signal.aborted);
for (const discard of [() => expire(), () => browser.dispatchEvent(new Event('popstate')), () => open('/v10?view=portfolio')]) {
    open('/v10?view=discover&discover=early');
    const read = calls.at(-1);
    discard();
    assert.ok(read.signal.aborted);
    assert.equal(expire, undefined);
}

const { readDiscoveryScan } = shared('discovery-scan-response');
const data = discoveryFixture.data;
let cancelled = false;
const stream = new ReadableStream({
    start(writer) {
        writer.enqueue(new TextEncoder().encode(JSON.stringify({ phase: 'complete', data }) + '\n'));
        // Intentionally leave the transport open after the valid final frame.
    },
    cancel() { cancelled = true; },
});
const response = new Response(stream, { headers: { 'content-type': 'application/x-ndjson' } });
const result = await readDiscoveryScan(response, signal(), () => assert.fail('Unexpected partial result'));
assert.equal(result.candidates[0].symbol, data.candidates[0].symbol);
assert.equal(cancelled, false);
await new Promise(resolve => setTimeout(resolve, 1100));
await nextTurn();
assert.equal(cancelled, true);
assert.equal(stream.locked, false);
console.log('Workspace read routing, one-time handoff, cancellation and stream completion passed.');
