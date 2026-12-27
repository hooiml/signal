import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { cashFixture } from './harness/v1083-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base, 'Set SIGNAL_QA_URL to the loopback production origin.');
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && url.origin === base);
const output = '.tmp/v1083';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 1000 }, colorScheme: theme,
            hasTouch: width <= 375, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const errors = [], reads = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const platform = v9PlatformReadFixture(base);
        let state = 'matched';
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (target.origin !== base) return route.abort();
            if (target.pathname === '/api/research/symbol/AAPL') {
                reads.push(request.method());
                return route.fulfill({ json: cashFixture(new Date().toISOString(), state) });
            }
            return platform(route);
        });
        const panel = page.getByRole('region', { name: 'Latest reported quarter', exact: true });
        const comparison = panel.getByRole('region', { name: 'Cash flow and earnings' });
        const cells = comparison.locator('tbody td');
        const capture = async () => {
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
            assert.ok(await panel.evaluate(el => {
                const box = el.getBoundingClientRect();
                return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                    && [...el.querySelectorAll('tr')].every(row => [...row.cells].every((cell, i) => {
                        const rect = cell.getBoundingClientRect();
                        return cell.scrollWidth <= cell.clientWidth + 1 && rect.left >= box.left - 1 && rect.right <= box.right + 1
                            && (!i || row.cells[i - 1].getBoundingClientRect().right <= rect.left + 1);
                    }));
            }), `Quarter table overflow at ${width} ${theme} ${state}`);
            await panel.screenshot({ path: `${output}/${state}-${width}-${theme}.png` });
        };
        await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
        await comparison.getByText(/Year to date/).waitFor();
        assert.deepEqual(await cells.allTextContents(), ['2025-07-01', '2024-07-01', '2025-12-31', '2024-12-31',
            '91.00', '36.00', '70.00', '45.00', '130%', '80%']);
        const current = panel.getByRole('link', { name: '10-Q filed 2026-02-05', exact: true });
        const prior = panel.getByRole('link', { name: '10-Q filed 2025-02-04', exact: true });
        assert.equal(await current.getAttribute('href'), 'https://www.sec.gov/Archives/edgar/data/1/000000000126000002/0000000001-26-000002-index.html');
        assert.equal(await prior.getAttribute('href'), 'https://www.sec.gov/Archives/edgar/data/1/000000000125000002/0000000001-25-000002-index.html');
        await current.focus();
        await page.keyboard.press('Tab');
        assert.ok(await prior.evaluate(el => el === document.activeElement));
        await capture();
        state = 'loss';
        await page.reload({ waitUntil: 'domcontentloaded' });
        await comparison.getByText(/requires positive net income/).waitFor();
        assert.deepEqual((await cells.allTextContents()).slice(-4), ['−13.00', '45.00', 'Unavailable', '80%']);
        await capture();
        state = 'annual';
        await page.reload({ waitUntil: 'domcontentloaded' });
        await comparison.getByText(/Full fiscal year/).waitFor();
        assert.deepEqual(await cells.allTextContents(), ['2025-07-01', '2024-07-01', '2026-06-30', '2025-06-30',
            '142.00', '90.00', '100.00', '80.00', '142%', '112.5%']);
        assert.equal(await panel.getByRole('link', { name: '10-K filed 2026-08-14', exact: true }).getAttribute('href'),
            'https://www.sec.gov/Archives/edgar/data/1/000000000126000003/0000000001-26-000003-index.html');
        await capture();
        state = 'quarter-only';
        await page.reload({ waitUntil: 'domcontentloaded' });
        await panel.getByText(/could not be matched/).waitFor();
        assert.equal(await comparison.count(), 0);
        assert.match(await panel.innerText(), /Year to date.*2025-07-01 to 2025-12-31.*91.00/);
        await capture();
        assert.deepEqual(reads, ['GET', 'GET', 'GET', 'GET']);
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.83 guest cash and earnings browser checks passed.');
} finally {
    await browser.close();
}
