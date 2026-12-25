import assert from 'node:assert/strict';

// Mirror the cache inputs so a scan-specific key or argument breaks the test.
const facts = new Map();
export function secCacheFixture(read, keys, options) {
    assert.equal(options.revalidate, 21600);
    return async (...args) => {
        const key = JSON.stringify([read.toString(), keys, args]);
        if (!facts.has(key)) facts.set(key, await read(...args));
        return facts.get(key);
    };
}

export async function checkSecReaders({ createScanSecReader, fetchSecFundamentals, fetchSecCompanyFactsDocument }) {
    const originalFetch = globalThis.fetch;
    const originalAgent = process.env.SEC_USER_AGENT;
    const starts = [];
    const issuers = [];
    let directories = 0;
    const directory = Object.fromEntries(Array.from({ length: 16 }, (_, i) =>
        [i, { ticker: 'TEST' + i, cik_str: 9000000 + i, title: 'Issuer ' + i }]));
    directory.MA = { ticker: 'MA', cik_str: 1141391 };
    let releaseSlow, started;
    const slow = new Promise(resolve => { releaseSlow = resolve; });
    const pending = new Promise(resolve => { started = resolve; });
    try {
        process.env.SEC_USER_AGENT = 'Signal scan fixture fixture@example.invalid';
        globalThis.fetch = async (url, options) => {
            starts.push(performance.now());
            assert.equal(options.redirect, 'error');
            assert.equal(options.headers['User-Agent'], process.env.SEC_USER_AGENT);
            assert.ok(options.signal && !options.signal.aborted);
            if (url === 'https://www.sec.gov/files/company_tickers.json') {
                directories++;
                assert.equal(options.next.revalidate, 86400);
                if (directories === 1) return new Response(null, { status: 503 });
                if (directories === 2) return Response.json({ ...directory, 1: { ticker: 'TEST1', cik_str: -1 } });
                if (directories === 6) { started(); await slow; }
                return Response.json(directory);
            }
            assert.equal(options.cache, 'no-store');
            assert.match(url, /^https:\/\/data\.sec\.gov\/api\/xbrl\/companyfacts\/CIK\d{10}\.json$/);
            issuers.push(Number(url.slice(-15, -5)));
            return Response.json({ facts: { 'us-gaap': {} } });
        };

        const scan = createScanSecReader();
        await assert.rejects(scan('TEST0'), /ticker lookup failed/);
        await scan('TEST0');
        await scan('TEST1');
        assert.equal(directories, 3, 'A malformed shared entry gets an independent lookup.');
        await Promise.all(Array.from({ length: 10 }, (_, i) => scan('TEST' + (i + 2))));
        assert.equal(directories, 3);
        assert.deepEqual(issuers, Array.from({ length: 12 }, (_, i) => 9000000 + i), 'Facts retain the correct CIK and queue order.');

        const secondScan = createScanSecReader();
        await fetchSecFundamentals('TEST1');
        await fetchSecFundamentals('TEST12');
        await secondScan('TEST12');
        assert.equal(issuers.length, 13, 'Both readers reuse normalized facts from the other.');
        await secondScan('TEST13');
        assert.equal(directories, 5, 'A new scan and ordinary research have independent directory lookups.');

        const thirdScan = createScanSecReader();
        const delayed = thirdScan('TEST14');
        await pending;
        await thirdScan('TEST15');
        releaseSlow();
        await delayed;
        assert.deepEqual(issuers.slice(-2), [9000015, 9000014], 'One slow directory read cannot stall the other workers.');

        const recovery = fetchSecCompanyFactsDocument('MA');
        await fetchSecCompanyFactsDocument('TEST0');
        const issuer = await recovery;
        assert.equal(issuer.cik, '0001141391');
        assert.deepEqual(issuers.slice(-2), [9000000, 1141391]);
        assert.ok(starts.at(-1) - starts.at(-3) >= 509, 'Class requests retain their additional pacing.');
        for (let i = 10; i < starts.length; i++) {
            assert.ok(starts[i] - starts[i - 10] >= 999, 'No more than ten SEC request starts per second in this reader.');
        }
    } finally {
        releaseSlow();
        globalThis.fetch = originalFetch;
        if (originalAgent === undefined) delete process.env.SEC_USER_AGENT;
        else process.env.SEC_USER_AGENT = originalAgent;
    }
    console.log('Discovery SEC reuse, shared facts, issuer identity, failure recovery and pacing passed.');
}
