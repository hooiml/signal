import { chromium } from 'playwright';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

// Use a cold production server with delayed fixture enrichment. This captures the
// real route's stream before replaying controlled protocol failures in-browser.
const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3158';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const out = '.tmp/pr38b-evidence';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
let events;
if (process.argv.includes('--controlled-only')) {
    events = (await readFile(`${out}/fixture-stream.ndjson`, 'utf8')).trim().split('\n').map(JSON.parse);
} else {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    await page.addInitScript(() => {
        const nativeFetch = window.fetch;
        window.fetch = async (...args) => {
            const response = await nativeFetch(...args);
            if (new URL(response.url).pathname === '/api/research/discovery') {
                response.clone().text().then(text => { window.__qaDiscoveryStream = text; });
            }
            return response;
        };
    });
    const errors = [];
    const failures = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
        if (message.type() === 'error') errors.push(message.text());
    });
    page.on('requestfailed', req => failures.push({ url: req.url(), error: req.failure()?.errorText }));
    const started = Date.now();
    const responsePromise = page.waitForResponse(r => new URL(r.url()).pathname === '/api/research/discovery', { timeout: 120000 });
    await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    const response = await responsePromise;
    const list = page.getByTestId('research-trending');
    await list.waitFor({ timeout: 120000 });
    const firstMs = Date.now() - started;
    const first = await list.innerText();
    assert.ok(await page.getByText('Ranked results are ready. Holder filings and earnings are loading.').isVisible());
    const rows = () => list.locator('li button[aria-label^="Read "]').evaluateAll(nodes => nodes.map(n => ({ name: n.getAttribute('aria-label'), text: n.closest('[data-scan-row]').innerText })));
    const firstRows = await rows();
    await page.screenshot({ path: `${out}/ranked.png`, fullPage: true });
    await page.screenshot({ path: `${out}/ranked-viewport.png` });
    await page.locator('[data-discover-scan-status="ready"]').waitFor({ timeout: 120000 });
    await page.waitForFunction(() => typeof window.__qaDiscoveryStream === 'string', null, { timeout: 120000 });
    const terminal = await Promise.race([
        response.finished().then(error => error ? `error: ${error.message}` : 'finished'),
        new Promise(resolve => setTimeout(() => resolve('timed out'), 10000)),
    ]);
    assert.equal(terminal, 'finished', 'discovery request must finish normally');
    const resources = await page.evaluate(() => performance.getEntriesByType('resource')
        .filter(entry => entry.name.includes('/api/research/discovery'))
        .map(entry => ({ duration: entry.duration, responseEnd: entry.responseEnd })));
    assert.ok(resources.some(entry => entry.responseEnd > 0));
    const finishedMs = Date.now() - started;
    const stream = await page.evaluate(() => window.__qaDiscoveryStream);
    await writeFile(`${out}/fixture-stream.ndjson`, stream);
    events = stream.trim().split('\n').map(JSON.parse);
    assert.deepEqual(events.map(e => e.phase), ['ranked', 'complete']);
    for (const key of ['candidates', 'contenders', 'emergingCandidates']) {
        const identity = event => event.data[key].map(row => [row.symbol, row.discoveryScore, row.trendScore, row.qualityScore]);
        assert.deepEqual(identity(events[0]), identity(events[1]), `${key} order and scores`);
    }
    assert.equal(events[0].data.generatedAt, events[1].data.generatedAt);
    const final = await list.innerText();
    const finalRows = await rows();
    await page.screenshot({ path: `${out}/complete.png`, fullPage: true });
    await page.screenshot({ path: `${out}/complete-viewport.png` });
    assert.ok(firstRows.length > 0);
    assert.deepEqual(firstRows.map(r => r.name), finalRows.map(r => r.name));
    assert.doesNotMatch(first, /Earnings loading…|Holder filings loading…|Holder filings unavailable|Earnings coverage incomplete/);
    assert.match(finalRows[0].text, /Earnings \d{4}-\d{2}-\d{2}/);
    assert.match(finalRows[0].text, /Holder filings: increases led · 65% institutional/);
    assert.deepEqual(errors, []);
    assert.deepEqual(failures.filter(item => new URL(item.url).pathname === '/api/research/discovery'), []);
    const report = {
        url: page.url(), status: response.status(), contentType: response.headers()['content-type'],
        accept: response.request().headers()['accept'], firstMs, finishedMs, first, final, firstRows, finalRows,
        phases: events.map(e => e.phase), terminal, resources, errors, failures,
    };
    await writeFile(`${out}/capture.json`, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
    await page.close();
}
// Each case uses a new document so no completed scan can hide rejection.
for (const [name, complete] of [
    ['truncated', null],
    ['mismatched', { ...events[1], data: { ...events[1].data, generatedAt: '2000-01-01T00:00:00.000Z' } }],
]) {
    const context = await browser.newContext();
    await context.addInitScript(({ ranked, complete }) => {
        const nativeFetch = window.fetch;
        window.fetch = async (input, init) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            if (new URL(url, location.href).pathname !== '/api/research/discovery') return nativeFetch(input, init);
            const encoder = new TextEncoder();
            return new Response(new ReadableStream({ start(controller) {
                controller.enqueue(encoder.encode(`${JSON.stringify(ranked)}\n`));
                setTimeout(() => {
                    if (complete) controller.enqueue(encoder.encode(`${JSON.stringify(complete)}\n`));
                    controller.close();
                }, 700);
            } }), { headers: { 'content-type': 'application/x-ndjson' } });
        };
    }, { ranked: events[0], complete });
    const failurePage = await context.newPage();
    const pageErrors = [];
    failurePage.on('pageerror', error => pageErrors.push(error.message));
    await failurePage.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'domcontentloaded' });
    await failurePage.getByText('Ranked results are ready. Holder filings and earnings are loading.').waitFor();
    const message = name === 'truncated' ? 'The trend scan ended before completion.' : 'The completed result did not match the ranked scan.';
    await failurePage.getByText(message, { exact: false }).waitFor();
    assert.equal(await failurePage.getByTestId('research-trending').count(), 0, `${name}: incomplete scan must not remain displayed as completed`);
    assert.deepEqual(pageErrors, []);
    console.log(`PASS ${name} stream rejected after visible ranking`);
    await context.close();
}
// Picker can display ranked choices while deferring basket creation.
{
    const context = await browser.newContext();
    await context.addInitScript(({ ranked, complete }) => {
        const nativeFetch = window.fetch;
        window.fetch = async (input, init) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            if (new URL(url, location.href).pathname !== '/api/research/discovery') return nativeFetch(input, init);
            const encoder = new TextEncoder();
            return new Response(new ReadableStream({ start(controller) {
                controller.enqueue(encoder.encode(`${JSON.stringify(ranked)}\n`));
                setTimeout(() => {
                    controller.enqueue(encoder.encode(`${JSON.stringify(complete)}\n`));
                    controller.close();
                }, 1500);
            } }), { headers: { 'content-type': 'application/x-ndjson' } });
        };
    }, { ranked: events[0], complete: events[1] });
    const picker = await context.newPage();
    await picker.goto(`${base}/v9?view=discover&discover=picker`, { waitUntil: 'domcontentloaded' });
    await picker.getByText('Ranked picks are ready. Start a paper basket once the scan completes.').waitFor();
    assert.ok(await picker.getByRole('button', { name: 'Start paper basket' }).isDisabled());
    await picker.locator('[data-discover-scan-status="ready"]').waitFor();
    console.log('PASS Picker displays ranked picks and defers basket creation');
    await context.close();
}
// A failed newer preview must leave the last completed result intact. The
// completed fixture also distinguishes an earnings outage from an empty date.
{
    const context = await browser.newContext();
    const completed = structuredClone(events[1]);
    completed.data.warnings.push('Upcoming earnings coverage is temporarily unavailable.');
    for (const row of [...completed.data.candidates, ...completed.data.contenders, ...completed.data.emergingCandidates]) {
        row.catalyst = row.nextEarnings = null;
    }
    await context.route('**/api/research/calendar?*discoverySymbols=*', route => route.fulfill({ json: { success: false } }));
    const ranked = structuredClone(events[0]);
    ranked.data.generatedAt = new Date(Date.parse(completed.data.generatedAt) + 60000).toISOString();
    ranked.data.candidates[0].name = 'Newer preview fixture';
    await context.addInitScript(({ completed, ranked }) => {
        const nativeFetch = window.fetch;
        let calls = 0;
        window.fetch = async (input, init) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            if (new URL(url, location.href).pathname !== '/api/research/discovery') return nativeFetch(input, init);
            const encoder = new TextEncoder();
            return new Response(new ReadableStream({ start(controller) {
                const frame = ++calls === 1 ? completed : ranked;
                controller.enqueue(encoder.encode(`${JSON.stringify(frame)}\n`));
                if (calls === 1) controller.close();
                else setTimeout(() => {
                    controller.enqueue(encoder.encode(`${JSON.stringify({ phase: 'error', error: 'Fixture refresh failed' })}\n`));
                    controller.close();
                }, 1500);
            } }), { headers: { 'content-type': 'application/x-ndjson' } });
        };
    }, { completed, ranked });
    const refreshPage = await context.newPage();
    const pageErrors = [];
    refreshPage.on('pageerror', error => pageErrors.push(error.message));
    await refreshPage.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'domcontentloaded' });
    await refreshPage.locator('[data-discover-scan-status="ready"]').waitFor();
    await refreshPage.getByRole('button', { name: 'Retry Discovery earnings' }).waitFor();
    const list = refreshPage.getByTestId('research-trending');
    const before = await list.innerText();
    const coverage = refreshPage.getByRole('note', { name: 'Visible list coverage' });
    assert.match(await coverage.innerText(), /Earnings coverage incomplete/);
    assert.doesNotMatch(before, /Earnings coverage incomplete/);
    await refreshPage.getByRole('button', { name: 'Check for a newer scan' }).click();
    const preview = refreshPage.getByTestId('discover-newer-rankings');
    await preview.waitFor();
    assert.match(await preview.innerText(), /Newer preview fixture/);
    assert.equal(await list.innerText(), before);
    await refreshPage.getByText('Fixture refresh failed', { exact: false }).waitFor();
    assert.equal(await list.innerText(), before);
    assert.match(await coverage.innerText(), /Earnings coverage incomplete/);
    assert.equal(await preview.count(), 0);
    assert.deepEqual(pageErrors, []);
    console.log('PASS newer preview retains completed scan on failure and labels earnings outage');
    await context.close();
}
// A successful newer stream replaces the main scan but must not mutate an
// already open comparison, which represents the scan on which it was opened.
{
    const context = await browser.newContext();
    const ranked = structuredClone(events[0]);
    const complete = structuredClone(events[1]);
    const newerDate = new Date(Date.parse(complete.data.generatedAt) + 60000).toISOString();
    ranked.data.generatedAt = newerDate;
    complete.data.generatedAt = newerDate;
    await context.addInitScript(({ initial, ranked, complete }) => {
        const nativeFetch = window.fetch;
        let calls = 0;
        window.fetch = async (input, init) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            if (new URL(url, location.href).pathname !== '/api/research/discovery') return nativeFetch(input, init);
            const encoder = new TextEncoder();
            return new Response(new ReadableStream({ start(controller) {
                controller.enqueue(encoder.encode(`${JSON.stringify(++calls === 1 ? initial : ranked)}\n`));
                if (calls === 1) controller.close();
                else setTimeout(() => {
                    controller.enqueue(encoder.encode(`${JSON.stringify(complete)}\n`));
                    controller.close();
                }, 2500);
            } }), { headers: { 'content-type': 'application/x-ndjson' } });
        };
    }, { initial: events[1], ranked, complete });
    const refreshPage = await context.newPage();
    await refreshPage.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'domcontentloaded' });
    await refreshPage.locator('[data-discover-scan-status="ready"]').waitFor();
    await refreshPage.getByRole('button', { name: 'Check for a newer scan' }).click();
    await refreshPage.getByTestId('discover-newer-rankings').waitFor();
    await refreshPage.getByRole('button', { name: 'Compare candidates' }).click();
    const dialog = refreshPage.getByRole('dialog', { name: 'Compare candidates' });
    const priorDate = await dialog.locator('header time').getAttribute('datetime');
    await refreshPage.getByText('Showing a newer scan.').waitFor();
    assert.equal(await dialog.locator('header time').getAttribute('datetime'), priorDate);
    await dialog.getByRole('button', { name: 'Return to scan' }).click();
    await refreshPage.getByRole('button', { name: 'Compare candidates' }).click();
    assert.equal(await dialog.locator('header time').getAttribute('datetime'), newerDate);
    console.log('PASS successful refresh pins open comparison until reopened');
    await context.close();
}
// The replay server uses the captured frames and a deliberate delay on every reload.
if (process.env.SIGNAL_DEMO_URL) {
    const demo = new URL(process.env.SIGNAL_DEMO_URL);
    assert.ok(['localhost', '127.0.0.1'].includes(demo.hostname));
    const demoPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    for (const pass of [1, 2]) {
        await demoPage.goto(`${demo.origin}/v9?view=discover&discover=trending`, { waitUntil: 'domcontentloaded' });
        await demoPage.getByText('Ranked results are ready. Holder filings and earnings are loading.').waitFor();
        await demoPage.getByTestId('discover-peek-AAPL').click();
        const dialog = demoPage.getByRole('dialog');
        await dialog.getByText('Earnings loading…').waitFor();
        await dialog.getByText(/Earnings · \d{4}-\d{2}-\d{2}/).waitFor();
        assert.ok(await dialog.getByRole('heading', { name: 'AAPL' }).isVisible());
        assert.match(await dialog.innerText(), /65% institutional/i);
        console.log(`PASS replay ${pass}: AAPL Peek remains open and settles`);
    }
    await demoPage.close();
}
await browser.close();
