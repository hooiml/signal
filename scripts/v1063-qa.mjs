import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { quarterFixture } from './harness/v1063-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base, 'Set SIGNAL_QA_URL to the loopback production origin.');
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v1063';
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
        let state = 'both';
        await page.route('**/*', route => {
            const target = new URL(route.request().url());
            if (target.origin !== base) return route.abort();
            if (target.pathname === '/api/research/symbol/AAPL') {
                return route.fulfill({ json: quarterFixture(new Date().toISOString(), state) });
            }
            return fixture(route);
        });
        const panel = page.getByRole('region', { name: 'Latest reported quarter', exact: true });
        const filings = panel.locator('a[href^="https://www.sec.gov/Archives/"]');
        const summary = panel.getByRole('link', { name: 'Back to summary' });
        const annual = page.getByRole('region', { name: 'Annual financials', exact: true });
        const capture = async () => {
            await annual.waitFor();
            assert.ok(await panel.evaluate(el => {
                const bounds = el.getBoundingClientRect();
                const rows = [...el.querySelectorAll('tr')];
                return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                    && rows.every(row => [...row.cells].every((cell, i) => {
                        const rect = cell.getBoundingClientRect();
                        return cell.scrollWidth <= cell.clientWidth + 1 && rect.left >= bounds.left && rect.right <= bounds.right
                            && (!i || row.cells[i - 1].getBoundingClientRect().right <= rect.left + 1);
                    }));
            }));
            await panel.screenshot({ path: `${out}/${state}-${width}-${theme}.png` });
        };
        await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
        await panel.getByRole('table').waitFor();
        assert.match(await panel.innerText(), /Fiscal Q2.*USD.*2025-10-01 to 2025-12-31/);
        assert.deepEqual(await panel.locator('tbody td').allTextContents(), ['320.00', '250.00', '15%', '10%', '32.00', '−5.00']);
        assert.match(await panel.innerText(), /Year to date.*2025-07-01 to 2025-12-31.*91.00/);
        const current = panel.getByRole('link', { name: '10-Q filed 2026-02-05' });
        const prior = panel.getByRole('link', { name: '10-Q filed 2025-02-04' });
        assert.equal(await current.getAttribute('href'), 'https://www.sec.gov/Archives/edgar/data/1/000000000126000002/0000000001-26-000002-index.html');
        assert.equal(await prior.getAttribute('href'), 'https://www.sec.gov/Archives/edgar/data/1/000000000125000002/0000000001-25-000002-index.html');
        await current.focus();
        await page.keyboard.press('Tab');
        assert.ok(await prior.evaluate(el => el === document.activeElement));
        await capture();
        state = 'q4';
        await page.reload({ waitUntil: 'domcontentloaded' });
        await panel.getByText(/Fiscal Q4/).waitFor();
        assert.deepEqual(await panel.locator('tbody td').allTextContents(), ['380.00', '310.00', '15%', '10%', '38.00', '12.00']);
        assert.match(await panel.innerText(), /Full fiscal year.*2025-07-01 to 2026-06-30.*142.00/);
        assert.equal(await filings.count(), 1);
        assert.equal(await summary.getAttribute('href'), '#v10-research-summary');
        assert.equal(await panel.getByRole('link', { name: '10-K filed 2026-08-14' }).getAttribute('href'),
            'https://www.sec.gov/Archives/edgar/data/1/000000000126000003/0000000001-26-000003-index.html');
        await capture();
        for (state of ['missing', 'annual']) {
            await page.reload({ waitUntil: 'domcontentloaded' });
            await panel.getByText(state === 'missing' ? /Same quarter last year unavailable/ : /No separate quarter available/).waitFor();
            assert.equal(await filings.count(), state === 'missing' ? 1 : 0);
            assert.equal(await summary.count(), state === 'missing' ? 1 : 0);
            assert.equal(await panel.getByRole('table').count(), state === 'missing' ? 1 : 0);
            await capture();
        }
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.63 quarterly comparison browser checks passed.');
} finally {
    await browser.close();
}
