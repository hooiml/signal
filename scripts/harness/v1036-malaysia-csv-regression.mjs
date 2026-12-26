import assert from 'node:assert/strict';
import { researchReadFixture } from './research-read-fixture.mjs';

const { load } = researchReadFixture();
const { malaysiaCsv } = load('src/lib/malaysia-csv.ts');
const url = 'https://data.bnm.gov.my/dataset/opr_decisions.csv';
const originalFetch = globalThis.fetch;
let calls = 0;
let reply = () => new Response('data');
try {
    globalThis.fetch = async (input, options) => {
        assert.equal(input, url);
        assert.equal(options.redirect, 'error');
        assert.equal(options.cache, 'no-store');
        calls++;
        return reply();
    };
    const first = malaysiaCsv(url, 4);
    const second = malaysiaCsv(url, 4);
    const smaller = malaysiaCsv(url, 3);
    await assert.rejects(smaller, /Oversized/);
    assert.deepEqual(await Promise.all([first, second]), ['data', 'data']);
    assert.equal(calls, 2);

    reply = () => new Response('fail', { status: 503 });
    const failure = malaysiaCsv(url, 4);
    assert.equal(failure, malaysiaCsv(url, 4));
    await assert.rejects(failure, /unavailable/);
    assert.equal(calls, 3);
    reply = () => new Response('ok');
    assert.equal(await malaysiaCsv(url, 4), 'ok');
    assert.equal(calls, 4);
} finally {
    globalThis.fetch = originalFetch;
}
console.log('Shared Malaysia downloads passed simultaneous reads, byte limits and failure recovery.');
