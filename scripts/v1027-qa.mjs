import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { researchSnapshotFixture } from './harness/research-read-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base, 'Set SIGNAL_QA_URL to the loopback production origin.');
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const snapshot = structuredClone(researchSnapshotFixture);
const fetchedAt = new Date().toISOString();
Object.assign(snapshot.data, { fetchedAt, providerSymbol: 'AAPL' });
Object.assign(snapshot.data.quote, { instrumentType: 'EQUITY', classification: {
    source: 'Yahoo Finance', instrumentType: 'EQUITY', sector: 'Technology', industry: 'Hardware', retrievedAt: fetchedAt,
} });
const output = '.tmp/v1027';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            serviceWorkers: 'block', hasTouch: width === 375 });
        page.setDefaultTimeout(10000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const fixture = v9PlatformReadFixture(base);
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if ((request.url() + request.postData()).includes('private-survey-1027')) errors.push('Imported source left browser.');
            if (target.origin === base && target.pathname === '/api/research/symbol/AAPL') return route.fulfill({ json: snapshot });
            return fixture(route);
        });
        await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
        const panel = page.locator('#v10-earnings-history');
        await panel.locator('summary').first().click();
        const draft = panel.getByRole('textbox', { name: 'Earnings JSON' });
        const button = name => panel.getByRole('button', { name, exact: true });
        await button('Load example').click();
        await panel.getByText(/Synthetic example/).waitFor();
        const example = await draft.inputValue();
        const quarter = panel.locator('article').first();
        assert.match(await quarter.innerText(), /Revision\s*\+0\.10/);
        assert.match(await quarter.innerText(), /Price reaction\s*-3\.00%/);
        assert.match(await panel.innerText(), /no comparable pre-release estimate/);
        await draft.fill(example.replaceAll('US:EXAMPLE', 'US:OTHER'));
        await button('Review JSON').click();
        await panel.getByRole('alert').waitFor();
        assert.match(await panel.getByRole('alert').innerText(), /US:AAPL/);
        assert.equal(await panel.locator('article').count(), 0);
        const local = example.replaceAll('US:EXAMPLE', 'US:AAPL').replaceAll('Example survey', 'private-survey-1027');
        await panel.locator('input[type=file]').setInputFiles({ name: 'earnings.json', mimeType: 'application/json',
            buffer: Buffer.from(local) });
        await panel.getByText(/Local import · US:AAPL/).waitFor();
        await quarter.locator('summary').click();
        await quarter.getByText(/Before 2026-03-06T21:00:00Z/).waitFor();
        assert.equal(await panel.evaluate(node => node.scrollWidth > node.clientWidth + 1), false);
        await panel.screenshot({ path: `${output}/${width}-${theme}.png` });
        const partial = JSON.parse(local);
        delete partial.calendar;
        await draft.fill(JSON.stringify(partial));
        await button('Review JSON').click();
        await quarter.getByText(/unknown calendar/).waitFor();
        assert.match(await quarter.innerText(), /beat/);
        await button('Clear').click();
        assert.equal(await draft.inputValue(), '');
        assert.equal(await panel.locator('article').count(), 0);
        assert.deepEqual(errors, []);
        await page.close();
    }
} finally {
    await browser.close();
}
console.log('V10.27 earnings UI passed at 1280, 768 and 375 px in both themes.');
