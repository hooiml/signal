import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { tradeOffFixture } from './qa/v1060-fixture.mjs';

const base = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v1060';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width <= 375, serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        const errors = [], reads = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const fixture = v9PlatformReadFixture(base);
        const fetched = new Date(Date.now() - 60_000).toISOString();
        await page.route('**/*', route => {
            const target = new URL(route.request().url());
            if (target.origin !== base) return route.abort();
            if (target.pathname.startsWith('/api/research/symbol/')) {
                const symbol = target.pathname.split('/').at(-1);
                reads.push(symbol);
                return route.fulfill({ json: tradeOffFixture(symbol, fetched) });
            }
            return fixture(route);
        });

        await page.goto(base + '/v10?view=research&tab=financials&market=MY&ticker=1111', { waitUntil: 'domcontentloaded' });
        await page.getByRole('region', { name: 'Financial health', exact: true }).waitFor();
        const button = name => page.getByRole('button', { name, exact: true });
        if (width < 400) await button('More workspace options').click();
        await page.getByRole('link', { name: 'Compare stocks', exact: true }).click();
        const summary = page.getByRole('region', { name: 'Annual trade-offs' });
        const table = page.getByRole('table', { name: 'Stock comparison', exact: true });
        const lookup = page.getByRole('form', { name: 'Security lookup' });
        const input = lookup.getByRole('searchbox');
        async function select(symbol) {
            await input.fill(symbol);
            await lookup.getByRole('button', { name: /Read ticker directly/ }).press('Enter');
        }
        const noOverflow = async () => assert.ok(await summary.evaluate(el =>
            document.documentElement.scrollWidth <= innerWidth + 1 && [el, ...el.querySelectorAll('summary, details, p, div')]
                .every(node => node.scrollWidth <= node.clientWidth + 1)), width + ' ' + theme);

        await button('Choose second stock').press('Enter');
        await select('2222');
        await summary.getByText(/2222 has higher cash conversion but lower operating margin than 1111/).waitFor();
        assert.match(await summary.innerText(), /Year ended 2025-06-30/);
        await summary.locator('summary').press('Enter');
        await summary.getByText(/Free cash flow divided by positive net income/).waitFor();
        await noOverflow();
        await summary.screenshot({ path: out + '/' + width + '-' + theme + '-pair.png' });
        await summary.locator('summary').press('Enter');
        await button('Compare three stocks').press('Enter');
        await input.press('Escape');
        await lookup.waitFor({ state: 'hidden' });
        assert.ok(await button('Compare three stocks').evaluate(el => el === document.activeElement));
        await button('Compare three stocks').press('Enter');
        await select('1111.KL');
        await page.getByText(/already in the summary/).waitFor();
        await select('4444');
        await summary.getByText(/2222 has higher cash conversion but lower operating margin than 4444/).waitFor();
        assert.match(await summary.innerText(), /4444 25% · 2222 75% · 1111 50%/);
        assert.equal(await table.getByRole('columnheader').count(), 3);
        await noOverflow();
        await summary.screenshot({ path: out + '/' + width + '-' + theme + '-three.png' });
        await button('Remove 1111 from summary').click();
        await summary.getByText(/1111 50%/).waitFor({ state: 'hidden' });
        await button('Include 1111 as third stock').click();
        await summary.getByText(/1111 50%/).waitFor();
        assert.deepEqual(reads, ['1111', '2222', '4444']);

        await button('Change first stock').click();
        await select('5555');
        await summary.getByText(/Fiscal year ends differ/).waitFor();
        assert.match(await summary.innerText(), /5555 2025-05-31/);
        assert.doesNotMatch(await summary.innerText(), /has higher/);
        await button('Change first stock').click();
        await select('3333');
        await summary.getByText(/Industries differ/).waitFor();
        await noOverflow();
        await button('Clear second stock').click();
        await summary.waitFor({ state: 'detached' });
        assert.deepEqual(reads, ['1111', '2222', '4444', '5555', '3333']);
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.60 Compare stocks navigation, selection, trade-offs, dates, industries and responsive layout passed.');
} finally {
    await browser.close();
}
