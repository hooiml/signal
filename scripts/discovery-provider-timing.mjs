import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

// Observational provider timing, separate from controlled fixture evidence.
const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3160';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
const samples = [];
for (const label of ['cold', 'warm']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.addInitScript(() => {
        const observed = window.__discoveryTiming = {};
        const nativeFetch = window.fetch;
        window.fetch = async (...args) => {
            const response = await nativeFetch(...args);
            if (new URL(response.url).pathname === '/api/research/discovery') {
                response.clone().text().then(text => {
                    observed.frames = text.trim().split('\n').map(line => {
                        const frame = JSON.parse(line);
                        return { phase: frame.phase, generatedAt: frame.data?.generatedAt };
                    });
                }).catch(error => { observed.streamError = String(error); });
            }
            return response;
        };
        const observe = () => {
            const row = document.querySelector('[data-testid="research-trending"] li button[aria-label^="Read "]');
            const rect = row?.getBoundingClientRect();
            const visible = rect && rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight
                && rect.right > 0 && rect.left < innerWidth;
            if (!observed.first && visible) {
                observed.first = { ms: performance.now(), text: row.closest('[data-scan-row]').innerText, name: row.getAttribute('aria-label') };
            }
            const complete = [...document.querySelectorAll('[role="status"]')]
                .find(node => node.textContent.includes('Scan complete.'));
            if (!observed.complete && complete) {
                observed.complete = { ms: performance.now(), row: row?.closest('[data-scan-row]').innerText, name: row?.getAttribute('aria-label') };
            }
        };
        const frame = () => {
            observe();
            if (!observed.complete) requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
    });
    const page = await context.newPage();
    const errors = [];
    const failures = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', req => failures.push({ url: req.url(), error: req.failure()?.errorText }));
    await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.waitForFunction(() => window.__discoveryTiming?.complete, null, { timeout: 120000 });
    await page.waitForFunction(() => window.__discoveryTiming?.frames || window.__discoveryTiming?.streamError, null, { timeout: 120000 });
    const timing = await page.evaluate(() => window.__discoveryTiming);
    assert.ok(timing.first && timing.complete);
    assert.ok(timing.frames?.length, timing.streamError || 'Discovery stream was empty');
    assert.equal(timing.frames.at(-1).phase, 'complete');
    assert.equal(new Set(timing.frames.map(frame => frame.generatedAt)).size, 1);
    assert.equal(timing.first.name, timing.complete.name);
    assert.deepEqual(errors, []);
    assert.deepEqual(failures.filter(item => new URL(item.url).pathname === '/api/research/discovery'), []);
    const resources = await page.evaluate(() => performance.getEntriesByType('resource')
        .filter(entry => entry.name.includes('/api/research/discovery'))
        .map(entry => ({ startTime: entry.startTime, duration: entry.duration, responseStart: entry.responseStart, responseEnd: entry.responseEnd })));
    samples.push({ label, ...timing, resources, errors, failures });
    await context.close();
}
await mkdir('.tmp/pr38b-evidence', { recursive: true });
const result = { base, samples };
await writeFile('.tmp/pr38b-evidence/provider-timing.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await browser.close();
