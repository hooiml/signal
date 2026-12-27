import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { trendFixture } from './harness/v1077-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base, 'Set SIGNAL_QA_URL to the loopback production origin.');
const origin = new URL(base);
assert.ok(origin.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(origin.hostname) && origin.origin === base);
const out = '.tmp/v1077';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width < 400, serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const fixture = v9PlatformReadFixture(base);
        let state = 'reversal';
        await page.route('**/*', route => {
            const target = new URL(route.request().url());
            if (target.origin !== base) return route.abort();
            if (target.pathname === '/api/research/symbol/AAPL')
                return route.fulfill({ json: trendFixture(new Date().toISOString(), state) });
            return fixture(route);
        });
        const quarter = page.getByRole('region', { name: 'Latest reported quarter', exact: true });
        const panel = page.getByRole('region', { name: 'Quarter versus annual trend', exact: true });
        const annual = page.getByRole('region', { name: 'Annual financials', exact: true });
        const links = panel.getByRole('link');
        const cells = panel.locator('tbody td');
        const capture = async () => {
            await annual.waitFor();
            await panel.scrollIntoViewIfNeeded();
            assert.ok(await panel.evaluate(el => {
                const bounds = el.getBoundingClientRect();
                const inside = [...el.querySelectorAll('table, th, td, strong, a')].every(item => {
                    const box = item.getBoundingClientRect();
                    return box.left >= bounds.left - 1 && box.right <= bounds.right + 1
                        && item.scrollWidth <= item.clientWidth + 1;
                });
                const separated = [...el.querySelectorAll('tr')].every(row => [...row.cells].every((cell, i) =>
                    !i || row.cells[i - 1].getBoundingClientRect().right <= cell.getBoundingClientRect().left + 1));
                return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                    && inside && separated;
            }), `${state} layout at ${width} in ${theme}`);
            await panel.screenshot({ path: `${out}/${state}-${width}-${theme}.png` });
        };
        await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
        await panel.getByRole('table').waitFor();
        assert.equal(await quarter.getByRole('table').count(), 1);
        assert.equal(await quarter.getByRole('link').count(), 2);
        assert.deepEqual(await cells.allTextContents(), ['+28%', '-20%', '+5 pp', '+2 pp']);
        assert.deepEqual(await panel.locator('tbody strong').allTextContents(), ['Reversal', 'Both up']);
        assert.deepEqual(await links.allTextContents(), ['2025-12-31', '2024-12-31', '2025-06-30', '2024-06-30']);
        const accessions = ['0000000001-26-000002', '0000000001-25-000002', '0000000001-25-000001', '0000000001-24-000001'];
        assert.deepEqual(await links.evaluateAll(items => items.map(item => item.href)), accessions.map(id =>
            `https://www.sec.gov/Archives/edgar/data/1/${id.replaceAll('-', '')}/${id}-index.html`));
        await links.first().focus();
        await page.keyboard.press('Tab');
        assert.ok(await links.nth(1).evaluate(el => el === document.activeElement));
        await capture();

        state = 'partial';
        await page.reload({ waitUntil: 'domcontentloaded' });
        await panel.getByText(/comparable figures are unavailable/).waitFor();
        assert.deepEqual(await cells.allTextContents(), ['+28%', '-20%', '—', '+2 pp']);
        assert.equal(await panel.locator('tbody tr').last().locator('strong').count(), 0);
        await capture();

        state = 'conflict';
        await page.reload({ waitUntil: 'domcontentloaded' });
        await panel.getByText(/incomplete or inconsistent/).waitFor();
        assert.equal(await panel.getByRole('table').count(), 0);
        assert.equal(await links.count(), 0);
        assert.doesNotMatch(await panel.innerText(), /Reversal|Both up|Both down/);
        await capture();

        state = 'q4';
        await page.reload({ waitUntil: 'domcontentloaded' });
        await panel.getByText(/Q4 and year ended/).waitFor();
        assert.deepEqual(await cells.allTextContents(), ['+22.58%', '+20%', '+5 pp', '-2 pp']);
        assert.deepEqual(await panel.locator('tbody strong').allTextContents(), ['Both up', 'Reversal']);
        assert.equal(await links.getAttribute('href'),
            'https://www.sec.gov/Archives/edgar/data/1/000000000126000003/0000000001-26-000003-index.html');
        await capture();
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.77 guest trend, filings, incomplete evidence and layout checks passed.');
} finally {
    await browser.close();
}
