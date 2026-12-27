import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { emptyEarningsCalendarFixture } from './harness/research-read-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { estimate, timelineSnapshot, timelineSubmissions } from './harness/v1084-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base, 'Set SIGNAL_QA_URL to the loopback production origin.');
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v1084';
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
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const fixture = v9PlatformReadFixture(base);
        const date = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
        let checks = 0;
        let missing = false;
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (target.origin !== base) {
                errors.push(target.origin);
                return route.abort();
            }
            if (target.pathname === '/api/research/symbol/AAPL')
                return route.fulfill({ json: timelineSnapshot(new Date().toISOString(), missing) });
            if (target.pathname === '/api/research/calendar' && target.searchParams.get('ticker') === 'AAPL') {
                const json = emptyEarningsCalendarFixture(request, target);
                if (!missing) json.data.events.push(estimate(date));
                return route.fulfill({ json });
            }
            if (target.pathname.startsWith('/api/research/filings/')) {
                if (request.method() !== 'GET' || target.pathname !== '/api/research/filings/AAPL') errors.push(request.url());
                checks++;
                if (checks === 1) return route.fulfill({ json: { success: false, error: 'Fixture unavailable.' } });
                return route.fulfill({ json: missing ? timelineSubmissions({ items: [] }) : timelineSubmissions() });
            }
            return fixture(route);
        });
        const summary = page.locator('#v10-earnings-history > summary');
        const panel = page.getByRole('region', { name: 'Earnings and filing dates' });
        const check = panel.getByRole('button', { name: 'Check recent SEC filings' });
        async function capture(stage) {
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
            assert.ok(await panel.evaluate(el => {
                const bounds = el.getBoundingClientRect();
                const rows = [...el.children].map(row => row.getBoundingClientRect());
                const button = el.querySelector('button').getBoundingClientRect();
                return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                    && button.left >= bounds.left - 1 && button.right <= bounds.right + 1
                    && (innerWidth > 400 || button.height >= 44)
                    && rows.every((rect, i) => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
                        && (!i || rows[i - 1].bottom <= rect.top + 1));
            }), `Timeline geometry at ${width}px in ${theme}`);
            await panel.screenshot({ path: `${out}/${stage}-${width}-${theme}.png` });
        }
        await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
        await summary.press('Enter');
        await panel.getByText('Estimated date · ' + date).waitFor();
        assert.match(await panel.innerText(), /Unconfirmed/);
        assert.match(await panel.innerText(), /Recent SEC filings not checked/);
        assert.equal(checks, 0);
        await check.press('Enter');
        await panel.getByText(/Fixture unavailable/).waitFor();
        assert.match(await panel.innerText(), /10-Q filed 2026-02-05/);
        await panel.getByRole('button', { name: 'Retry SEC check' }).click();
        await panel.getByText('8-K filed 2026-02-03').waitFor();
        assert.equal(checks, 2);
        const text = await panel.innerText();
        assert.match(text, /8-K filed 2026-02-03 · Item 2\.02/);
        assert.match(text, /8-K\/A amendment filed 2026-02-16/);
        assert.match(text, /Quarter ended 2025-12-31 · 10-Q filed 2026-02-05/);
        assert.match(text, /Year ended 2025-06-30 · 10-K filed 2025-08-15/);
        assert.doesNotMatch(text, /2026-02-02|2026-02-10|2026-02-12|10-K\/A/);
        assert.equal(await panel.getByRole('link', { name: '8-K filed 2026-02-03' }).getAttribute('href'),
            'https://www.sec.gov/Archives/edgar/data/1/000000000126000003/results.htm');
        await capture('verified');

        missing = true;
        await page.reload({ waitUntil: 'domcontentloaded' });
        await summary.click();
        await panel.getByText('No estimated date in the next 30 days.').waitFor();
        assert.equal(checks, 2);
        await check.click();
        await panel.getByText(/No original 8-K/).waitFor();
        assert.equal(checks, 3);
        assert.equal(await panel.getByRole('link').count(), 0);
        assert.match(await panel.innerText(), /Quarterly figures · Filing unavailable/);
        assert.match(await panel.innerText(), /Annual revenue · Filing unavailable/);
        await capture('missing');
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.84 guest filing checks passed in both themes at 1280, 768, 375 and 320 px.');
} finally {
    await browser.close();
}
