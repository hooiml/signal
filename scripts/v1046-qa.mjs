import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000';
const url = new URL(base);
assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname) && url.protocol === 'http:' && url.origin === base);
const output = '.tmp/v1046';
await mkdir(output, { recursive: true });
const marker = 'v1046PrivateFixture';
const scan = { symbol: 'OLDD', generatedAt: '2026-01-01T20:00:00Z', group: 'Leaders',
    reasons: [], price: 100, observedAt: '2026-01-01T19:00:00Z', summary: 'Trending · #1 · Score 72 · 0 warnings',
    warnings: [], gaps: [] };
const review = { format: 'signal-discovery-review', version: 1, market: 'US', currency: 'USD', origin: scan,
    decisions: [{ recordedAt: '2026-01-01T21:00:00Z', scan, review: { assessment: 'Needs review', rationale: marker } }] };
const prices = { format: 'signal-decision-journal', version: 1, market: 'US', currency: 'USD', entries: [],
    prices: [{ symbol: 'OLDD', observedAt: '2026-01-31', price: 110 }, { symbol: 'NEWW', observedAt: '2026-01-31', price: 40 }] };

async function run(browser, width, theme) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme,
        serviceWorkers: 'block', hasTouch: width < 600, reducedMotion: 'reduce' });
    try {
        await context.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const platform = v9PlatformReadFixture(base);
        const errors = [];
        const page = await context.newPage();
        page.setDefaultTimeout(12000);
        page.on('pageerror', error => errors.push(error.message));
        await context.route('**/*', route => {
            const request = route.request();
            if ([request.url(), request.postData(), JSON.stringify(request.headers())].some(value => value?.includes(marker))) {
                errors.push('Journal contents in request');
                return route.abort();
            }
            return platform(route);
        });
        await page.clock.setFixedTime(new Date('2026-10-01T21:00:00Z'));
        await page.goto(base + '/v10?view=discover&discover=trending&market=US', { waitUntil: 'networkidle' });
        const journal = page.getByRole('region', { name: 'Local decision journal' });
        const toggle = page.getByText('Decision journal', { exact: true });
        const button = name => journal.getByRole('button', { name, exact: true });
        const field = name => journal.getByLabel(name, { exact: true });
        async function open(...files) {
            const chooser = page.waitForEvent('filechooser');
            await button('Open JSON files').click();
            await (await chooser).setFiles(files.map((file, i) => ({
                name: 'fixture-' + i + '.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)),
            })));
        }
        async function capture(step) {
            assert.ok(await journal.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
                document.documentElement.scrollWidth <= innerWidth + 1));
            await journal.screenshot({ path: output + '/' + width + '-' + theme + '-' + step + '.png' });
        }
        await toggle.click();
        await journal.getByText('Open a review file or add a decision to begin.').waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        await open(review, { ...prices, currency: 'MYR' });
        await journal.getByText(/No files added/).waitFor();
        await journal.getByText('0 decisions · 0 prices').waitFor();
        await open(review, prices, review);
        await journal.getByText('1 decision · 3 prices').waitFor();
        await journal.getByText('OLDD · Review · Due 2026-01-31').click();
        await journal.getByText(marker, { exact: true }).waitFor();
        await journal.getByText('+10.00%', { exact: true }).waitFor();
        await journal.getByText('New decision', { exact: true }).click();
        await field('US ticker').fill('neww');
        await field('Decision date').fill('2026-01-01');
        await journal.getByRole('combobox', { name: 'Action', exact: true }).selectOption('Avoid');
        await journal.getByRole('combobox', { name: 'Confidence', exact: true }).selectOption('High');
        await field('Strategy').fill('Quality');
        await field('Thesis').fill(marker.repeat(8));
        await field('Risks').fill('Rebound');
        await field('Invalidation').fill('Debt reduction');
        await field('Review date').fill('2026-07-01');
        await field('Decision price (USD)').fill('50');
        await field('Target (USD)').fill('35');
        await capture('entry');
        await button('Add decision').click();
        await journal.getByText('Review queue · 2 due').waitFor();
        await journal.getByText('New decision', { exact: true }).click();
        await journal.getByText('Add a dated price', { exact: true }).click();
        await field('Price ticker').fill('NEWW');
        await field('Price date').fill('2026-04-01');
        await field('Observed USD price').fill('55');
        await button('Add price').click();
        await journal.getByText('NEWW · Avoid · Due 2026-07-01').click();
        await journal.getByText('-20.00%', { exact: true }).waitFor();
        await journal.getByText('+10.00%', { exact: true }).nth(1).waitFor();
        const row = journal.locator('details').filter({ hasText: 'NEWW · Avoid' });
        await row.getByLabel('Mistake tags (comma separated)').fill('Chasing');
        await row.getByLabel('Reviewed', { exact: true }).check();
        await row.getByRole('button', { name: 'Update review' }).click();
        await journal.getByText('NEWW · Avoid · Reviewed 2026-10-01').waitFor();
        await page.clock.setFixedTime(new Date('2026-10-02T00:00:05Z'));
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        await journal.getByText(/As of 2026-10-02/).waitFor();
        assert.equal(await field('Price date').getAttribute('max'), '2026-10-02');
        assert.equal(await field('Decision date').inputValue(), '2026-10-02');
        await journal.getByText('Strategy, confidence and recurring mistakes').click();
        await journal.getByText('Avoid · quality', { exact: true }).waitFor();
        await capture('queue');
        await button('Preview export').click();
        const json = await field('Journal export preview').textContent();
        assert.equal(JSON.parse(json).entries[1].mistakes[0], 'chasing');
        await capture('preview');
        const download = page.waitForEvent('download');
        await button('Confirm download').click();
        const copy = await download;
        assert.equal(await readFile(await copy.path(), 'utf8'), json);
        await copy.delete();
        await page.reload({ waitUntil: 'networkidle' });
        await toggle.click();
        await journal.getByText('0 decisions · 0 prices').waitFor();
        await open(JSON.parse(json));
        await journal.getByText('Review queue · 1 due').waitFor();
        await journal.getByText('NEWW · Avoid · Reviewed 2026-10-01').waitFor();
        assert.ok(!await page.evaluate(value =>
            JSON.stringify([localStorage, sessionStorage, location.href, document.cookie]).includes(value), marker));
        assert.deepEqual(errors, []);
        console.log('V10.46 journal QA passed', width, theme);
    } finally {
        await context.close();
    }
}

const browser = await chromium.launch();
try {
    for (const width of [1280, 375, 320]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
} finally {
    await browser.close();
}
