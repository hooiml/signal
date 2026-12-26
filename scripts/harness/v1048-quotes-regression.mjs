import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
const { createQuoteReader, quoteBody, quoteGaps } = load('src/components/v9/workspace-quotes.ts');
const apple = { symbol: 'AAPL', market: 'US' };
const body = quoteBody([apple]);
assert.equal(quoteBody([{ ...apple, notes: 'private', quantity: 999 }, { ...apple, symbol: ' aapl ' }]), JSON.stringify([apple]));
assert.equal(quoteBody([]), '');
const my = { ...apple, market: 'MY' };
assert.equal(quoteBody([my, apple]), quoteBody([apple, my]));
assert.equal(JSON.parse(quoteBody(Array.from({ length: 51 }, (_, i) => ({ ...apple, symbol: 'A' + i })))).length, 50);

const originalFetch = globalThis.fetch;
const originalNow = Date.now;
let now = Date.parse('2026-09-11T20:00:00Z');
const calls = [];
let respond = value => Response.json(value);
Date.now = () => now;
globalThis.fetch = async (url, options) => {
    assert.equal(url, '/api/research/quotes');
    assert.equal(options.method, 'POST');
    calls.push(options);
    const fetchedAt = new Date(now).toISOString();
    const items = JSON.parse(options.body).map(listing => ({ success: true, data: {
        ...listing, providerSymbol: listing.symbol, fetchedAt,
        quote: { name: listing.symbol, currency: 'USD', price: 100, dailyChangePercent: 1, observedAt: fetchedAt },
    } }));
    return respond({ success: true, data: { fetchedAt, items } });
};

try {
    const visits = async reuse => {
        const reader = createQuoteReader(reuse);
        const start = calls.length;
        for (let i = 0; i < 3; i++) {
            const request = reader.read(body);
            await request.promise;
            request.release();
        }
        return calls.length - start;
    };
    const before = await visits(false);
    const after = await visits(true);
    assert.deepEqual([before, after], [3, 1]);
    const reader = createQuoteReader(true);
    const first = reader.read(body);
    const shared = reader.read(body);
    assert.equal(first.promise, shared.promise);
    first.release();
    await Promise.resolve();
    assert.equal(calls.at(-1).signal.aborted, false);
    const fresh = await shared.promise;
    shared.release();
    assert.deepEqual(quoteGaps(fresh.results), []);
    const original = fresh.results[0].data;
    for (const [field, reason] of [['price', 'No usable price supplied'], ['currency', 'Currency missing'],
        ['observedAt', 'Observation date missing'], ['dailyChangePercent', 'Daily change missing']]) {
        const item = { success: true, data: { ...original, quote: { ...original.quote, [field]: null } } };
        assert.deepEqual(quoteGaps([item]), ['US AAPL · ' + reason]);
        const recovery = createQuoteReader(true);
        respond = value => Response.json({ ...value, data: { ...value.data, items: [item] } });
        assert.equal((await recovery.read(body).promise).results[0].data.quote[field], null);
        respond = value => Response.json(value);
        assert.deepEqual(quoteGaps((await recovery.read(body).promise).results), [], `Recover missing ${field} on next visit`);
    }
    now += 59_999;
    assert.equal(await reader.read(body).promise, fresh);
    now++;
    assert.notEqual(await reader.read(body).promise, fresh);
    assert.equal((await reader.read(quoteBody([my])).promise).results[0].data.market, 'MY');
    reader.clear();
    const count = calls.length;
    await reader.read(body).promise;
    assert.equal(calls.length, count + 1);

    reader.clear();
    let finish;
    respond = value => new Promise(resolve => { finish = () => resolve(Response.json(value)); });
    const abandoned = reader.read(body);
    const signal = calls.at(-1).signal;
    abandoned.release();
    await Promise.resolve();
    assert.equal(signal.aborted, true);
    respond = value => Response.json(value);
    const replacement = await reader.read(body).promise;
    finish();
    await assert.rejects(abandoned.promise, { name: 'AbortError' });
    assert.equal(await reader.read(body).promise, replacement, 'late completion cannot replace recovery');

    reader.clear();
    respond = () => new Response(null, { status: 502 });
    await assert.rejects(reader.read(body).promise, /request failed/);
    respond = value => {
        value.data.items[0].data.market = 'MY';
        return Response.json(value);
    };
    await assert.rejects(reader.read(body).promise, /does not match/);
    respond = value => {
        value.data.items[0] = { ...apple, success: false, error: 'internal text' };
        return Response.json(value);
    };
    const partial = await reader.read(body).promise;
    assert.deepEqual(quoteGaps(partial.results), ['US AAPL · Quote source unavailable']);
    respond = value => Response.json(value);
    assert.equal((await reader.read(body).promise).results[0].success, true);
    reader.clear();
    respond = value => {
        value.data.fetchedAt = new Date(now - 61_000).toISOString();
        return Response.json(value);
    };
    const stale = await reader.read(body).promise;
    assert.ok(stale.expires < now);
    assert.notEqual(await reader.read(body).promise, stale);
    console.log(`V10.48 quotes passed. Three fixture visits: ${before} POSTs without reuse, ${after} with reuse.`);
} finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
}

// Both holdings share a normalized account, currency and ticker. Only the market differs.
const holdings = [apple, my].map((listing, i) => ({
    ...listing, accountLabel: i ? 'core' : 'Core', currency: 'USD', quantity: 1, averageCost: 80,
}));
const records = holdings.map(({ market, symbol }) => ({ market, symbol, factorAssumptions: { assumptions: [{
    factor: 'consumer-demand', direction: 'mixed', materiality: 'high', evidenceNote: market + ' evidence',
}] } }));
const { outputText } = ts.transpileModule(readFileSync('src/components/v9/V9FactorExposureView.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});
let selected = null;
let states;
const compiled = {};
const dependencies = {
    'react/jsx-runtime': runtime,
    react: { useMemo: fn => fn(), useRef: () => ({}), useEffect() {}, useState: () => states.shift() },
    'next/navigation': { useSearchParams: () => new URLSearchParams() },
    './v9-navigation': { useV10: () => true },
    './V9FactorExposureBar': { V9FactorExposureBar: () => null },
    './V10EtfExposure': { V10EtfExposure: () => null },
};
new Function('require', 'exports', outputText)(id => dependencies[id] ?? (id.startsWith('@/')
    ? load('src/' + id.slice(2) + '.ts') : { default: {} }), compiled);
function matrix() {
    states = [['all'], [selected, value => { selected = value; }], [{ status: 'ready', snapshot: { holdings } }]];
    return compiled.V9FactorExposureView({ records, recordsStatus: 'ready' });
}
function buttons(node) {
    if (Array.isArray(node)) return node.flatMap(buttons);
    if (!node?.props) return [];
    return node.type === 'button' ? [node.props] : buttons(node.props.children);
}
for (const market of ['MY', 'US']) {
    const name = market + ' AAPL, Consumer demand';
    buttons(matrix()).find(button => button['aria-label']?.startsWith(name)).onClick({ currentTarget: {} });
    const result = matrix();
    const pressed = buttons(result).filter(button => button['aria-label'] && button['aria-pressed']);
    assert.equal(pressed.length, 1);
    assert.ok(pressed[0]['aria-label'].startsWith(name));
    assert.ok(renderToStaticMarkup(result).includes(market + ' evidence'));
}
console.log('V10.48 factor matrix keeps same-symbol listings separate across markets.');
