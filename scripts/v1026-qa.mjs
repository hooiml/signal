import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { healthFixture } from './qa/v1026-fixture.mjs';

const base = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v1026';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width <= 375, serviceWorkers: 'block' });
        page.setDefaultTimeout(8000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const fixture = v9PlatformReadFixture(base);
        let refreshedAt;
        await page.route('**/*', route => {
            const target = new URL(route.request().url());
            if (target.origin !== base) return route.abort();
            if (target.pathname === '/api/research/symbol/1155') {
                const response = healthFixture(refreshedAt ?? new Date().toISOString());
                if (refreshedAt) response.data.fundamentals.history.pop();
                return route.fulfill({ json: response });
            }
            return fixture(route);
        });
        await page.goto(base + '/v10?view=research&tab=financials&market=MY&ticker=1155', { waitUntil: 'domcontentloaded' });
        const health = page.getByRole('region', { name: 'Financial health', exact: true });
        const table = health.getByRole('table');
        await table.waitFor();
        assert.match(await health.innerText(), /Debt rose while net income fell/);
        assert.match(await health.innerText(), /Dividend coverage unavailable/);
        for (const [name, change] of [['Cash conversion', '-50 pp'], ['Operating margin', '-10 pp'], ['Share count', '+5%']]) {
            const row = table.getByRole('row').filter({ hasText: name });
            assert.equal(await row.locator('td').last().innerText(), change);
        }
        await health.locator('summary').press('Enter');
        await health.getByText(/Growth may indicate dilution/).waitFor();
        assert.ok(await health.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1));
        await health.screenshot({ path: out + '/' + width + '-' + theme + '.png' });
        if (width === 1280) {
            refreshedAt = new Date(Date.now() + 15 * 60_000).toISOString();
            await page.clock.setFixedTime(new Date(refreshedAt));
            await page.locator('summary').filter({ hasText: /^Details$/ }).click();
            await page.getByRole('button', { name: 'Refresh snapshot' }).click();
            await health.getByText(/Comparison unavailable/).waitFor();
            assert.equal(await table.count(), 0);
            await page.locator('#v10-financial-evidence').getByRole('link', { name: /Annual statements/ }).click();
            await page.waitForURL(target => target.hash === '#v9-profit-title');
        }
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.26 financial health browser checks passed.');
} finally {
    await browser.close();
}
