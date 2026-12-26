import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

function compile(file) {
    return ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    }).outputText;
}

const code = compile('src/components/v9/v10-market-internals.ts');
const minute = 60_000;
const start = Date.parse('2026-09-12T12:00:00Z');

function data(market = 'US', time = Date.now()) {
    return {
        market, available: true, updatedAt: new Date(time).toISOString(),
        items: [{
            id: market === 'US' ? 'credit' : 'global_credit', name: 'Credit', subtitle: 'Ratio',
            latestLabel: '100', baselineLabel: '99', tone: 'up', description: 'Above average',
            points: [{ date: '2026-09-11', value: 100, baseline: 99 }],
        }],
    };
}

function fixture(t) {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start });
    const state = { calls: [], reply: market => Response.json({ success: true, data: data(market) }) };
    const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    const window = new EventTarget();
    const exports = {};
    const fetch = (url, { signal }) => {
        assert.match(url, /^\/api\/signals\/internals\?market=(US|MY)$/);
        const market = url.slice(-2);
        state.calls.push(market);
        return state.reply(market, signal);
    };
    new Function('exports', 'fetch', 'document', 'window', code)(exports, fetch, document, window);
    return { ...exports.marketInternals, state, document, window };
}

test('unmount and return share the pending read, then reuse a partial result only for that market', async t => {
    const { US, MY, state } = fixture(t);
    const updates = [];
    const leave = US.subscribe(() => updates.push(US.snapshot().status));
    const first = US.load();
    leave();
    assert.equal(US.load(), first);
    await Promise.all([first, MY.load()]);
    assert.deepEqual(updates, ['loading']);
    assert.deepEqual(US.snapshot(), { status: 'ready', data: data() });
    assert.deepEqual(MY.snapshot().data, data('MY'));
    t.mock.timers.tick(15 * minute - 1);
    await US.load();
    await MY.load();
    assert.deepEqual(state.calls, ['US', 'MY']);
    t.mock.timers.tick(1);
    assert.equal(US.snapshot().status, 'stale');
    await Promise.all([US.load(), US.load()]);
    assert.equal(US.snapshot().status, 'ready');
    assert.equal(MY.snapshot().status, 'stale');
    assert.deepEqual(state.calls, ['US', 'MY', 'US']);
});

test('server age limits reuse, failed refresh preserves dates and retry replaces the stale series', async t => {
    const { US, state } = fixture(t);
    const old = data('US', start - 14 * minute);
    state.reply = () => Response.json({ success: true, data: old });
    await US.load();
    t.mock.timers.tick(minute);
    assert.deepEqual(US.snapshot(), { status: 'stale', data: old });
    assert.equal(state.calls.length, 1, 'expiry must not poll');
    state.reply = () => new Response(null, { status: 503 });
    const refresh = US.load();
    assert.deepEqual(US.snapshot(), { status: 'loading', data: old });
    await refresh;
    assert.deepEqual(US.snapshot(), { status: 'failed', data: old });
    state.reply = () => Response.json({ success: true, data: data() });
    await US.load();
    assert.deepEqual(US.snapshot(), { status: 'ready', data: data() });
    assert.equal(state.calls.length, 3);
    t.mock.timers.tick(46 * minute);
    assert.equal(US.snapshot().status, 'stale', 'old eviction timer must not clear replacement');
    t.mock.timers.tick(14 * minute);
    assert.equal(US.snapshot().data, null);
});

test('wrong market, broken charts, invalid clocks and unavailable responses remain retryable', async t => {
    const { US, state } = fixture(t);
    const bad = [
        data('MY'), { ...data(), items: data('MY').items }, { ...data(), updatedAt: null },
        data('US', start + 2 * minute), data('US', start - 60 * minute),
        { ...data(), items: [{ ...data().items[0], points: [null] }] },
        { ...data(), available: false, items: [] },
    ];
    for (const payload of bad) {
        state.reply = () => Response.json({ success: true, data: payload });
        await US.load();
        assert.deepEqual(US.snapshot(), { status: 'failed', data: null });
    }
    state.reply = () => Response.json({ success: true, data: data() });
    await US.load();
    assert.equal(US.snapshot().status, 'ready');
    assert.equal(state.calls.length, bad.length + 1);
});

test('timeout releases a stalled request and stale fallback expires even after failure', async t => {
    const { US, state } = fixture(t);
    const previous = data('US', start - 59 * minute);
    state.reply = () => Response.json({ success: true, data: previous });
    await US.load();
    assert.equal(US.snapshot().status, 'stale');
    state.reply = (_, signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    const pending = US.load();
    await Promise.resolve();
    t.mock.timers.tick(20_000);
    await pending;
    assert.deepEqual(US.snapshot(), { status: 'failed', data: previous });
    t.mock.timers.tick(40_000);
    assert.deepEqual(US.snapshot(), { status: 'failed', data: null });
    state.reply = () => Response.json({ success: true, data: data() });
    await US.load();
    assert.equal(US.snapshot().status, 'ready');
    assert.equal(state.calls.length, 3);
});

test('visibility and pageshow age a mounted reading with suspended timers and never poll', async t => {
    const { US, state, document, window } = fixture(t);
    const updates = [];
    const leave = US.subscribe(() => updates.push(US.snapshot().status));
    await US.load();
    t.mock.timers.setTime(start + 15 * minute);
    assert.equal(US.snapshot().status, 'ready', 'the timer has not run');
    document.visibilityState = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(US.snapshot().status, 'ready');
    document.visibilityState = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(US.snapshot().status, 'stale');

    t.mock.timers.setTime(start + 61 * minute);
    assert.ok(US.snapshot().data);
    window.dispatchEvent(new Event('pageshow'));
    assert.deepEqual(US.snapshot(), { status: 'failed', data: null });
    assert.deepEqual(updates, ['loading', 'ready', 'stale', 'failed']);
    assert.deepEqual(state.calls, ['US']);

    await US.load();
    leave();
    t.mock.timers.setTime(start + 76 * minute);
    window.dispatchEvent(new Event('pageshow'));
    assert.equal(US.snapshot().status, 'ready', 'unmounted readers stop listening for resume');
});

test('a resumed pending refresh drops expired fallback and replaces it only with valid data', async t => {
    const { US, state, window } = fixture(t);
    const leave = US.subscribe(() => {});
    const previous = data('US', start - 59 * minute);
    state.reply = () => Response.json({ success: true, data: previous });
    await US.load();

    let settle;
    state.reply = () => new Promise(resolve => { settle = resolve; });
    const refresh = US.load();
    await Promise.resolve();
    t.mock.timers.setTime(start + minute);
    window.dispatchEvent(new Event('pageshow'));
    assert.deepEqual(US.snapshot(), { status: 'loading', data: null });
    assert.equal(US.load(), refresh, 'resuming retains the same in-flight request');
    settle(Response.json({ success: true, data: previous }));
    await refresh;
    assert.deepEqual(US.snapshot(), { status: 'failed', data: null });
    state.reply = () => Response.json({ success: true, data: data() });
    await US.load();
    assert.deepEqual(US.snapshot(), { status: 'ready', data: data() });
    leave();
});

test('a refresh failure can settle before lifecycle events without publishing expired fallback', async t => {
    const { US, state } = fixture(t);
    const previous = data('US', start - 59 * minute);
    state.reply = () => Response.json({ success: true, data: previous });
    await US.load();

    let settle;
    state.reply = () => new Promise(resolve => { settle = resolve; });
    const refresh = US.load();
    await Promise.resolve();
    t.mock.timers.setTime(start + minute);
    assert.ok(US.snapshot().data);
    settle(new Response(null, { status: 503 }));
    await refresh;
    assert.deepEqual(US.snapshot(), { status: 'failed', data: null });
});

test('the same copy button omits cross-market checks after freshness expires before a resume event', async t => {
    const { US } = fixture(t);
    await US.load();
    const clock = {};
    new Function('exports', compile('src/lib/market-observation-date.ts'))(clock);
    const markdown = {};
    new Function('exports', 'require', compile('src/lib/market-brief-markdown.ts'))(markdown, () => clock);
    const jsx = (type, props) => ({ type, props });
    const dependencies = {
        'react/jsx-runtime': { jsx, jsxs: jsx },
        '@/components/ActionIconButton': { ActionIconButton: 'button' },
        'react': { useState: () => ['', () => {}] },
        '@/lib/market-brief-markdown': markdown,
        './v9-workspace.module.css': { default: {} },
    };
    const copied = [];
    const navigator = { clipboard: { writeText: value => { copied.push(value); } } };
    const exports = {};
    new Function('exports', 'require', 'navigator', compile('src/components/v9/V9CopyMarketBrief.tsx'))(
        exports, name => dependencies[name], navigator,
    );
    const component = exports.V9CopyMarketBrief({
        config: { market: 'US', mode: 'standard', enableSocial: false },
        snapshot: { kind: 'live', date: '2026-09-12', score: 56, brief: { status: 'available' }, coverage: {}, signal: { metadata: {} } },
        getInternals: US.freshData,
    });
    const copy = component.props.children[0].props.onClick;
    await copy();
    assert.match(copied[0], /Cross-Market Internals/);
    for (const elapsed of [15, 61]) {
        t.mock.timers.setTime(start + elapsed * minute);
        assert.equal(US.snapshot().status, 'ready', 'the mounted UI has not reconciled yet');
        await copy();
        assert.match(copied.at(-1), /# Market Brief/);
        assert.doesNotMatch(copied.at(-1), /Cross-Market Internals/);
    }
});
