import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { growthFixture } from './qa/v1071-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const out = '.tmp/v1071';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width <= 375, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const errors = [], reads = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (new URL(request.url()).origin === origin && request.failure()?.errorText !== 'net::ERR_ABORTED')
                errors.push(request.url() + ' ' + request.failure()?.errorText);
        });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const platform = v9PlatformReadFixture(origin);
        const fetched = new Date(Date.now() - 60_000).toISOString();
        let fixture = growthFixture(fetched);
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (target.origin !== origin) return route.abort();
            if (target.pathname.includes('/valuation-plan/')) errors.push('Guest plan request');
            if (target.pathname === '/api/research/symbol/AAPL') {
                reads.push(request.method());
                return route.fulfill({ json: fixture });
            }
            return platform(route);
        });
        await page.goto(origin + '/v10?view=research&tab=valuation&market=US&ticker=AAPL', { waitUntil: 'domcontentloaded' });
        const panel = page.getByRole('region', { name: 'What does this price imply?' });
        const history = panel.getByRole('group', { name: 'Historical net income growth' });
        const three = '3 years · +25.99% per year (2022-06-30 to 2025-06-30)';
        const five = '5 years · +31.95% per year (2020-06-30 to 2025-06-30)';
        await history.getByText(three, { exact: true }).waitFor();
        await history.getByText(five, { exact: true }).waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        const initial = await history.innerText();
        const multiple = panel.getByLabel('Terminal P/E (×)');
        const years = panel.getByLabel('Horizon (years)');
        await multiple.fill('10');
        await multiple.press('Tab');
        assert.ok(await years.evaluate(el => el === document.activeElement));
        await years.fill('2');
        await panel.getByRole('status').getByText('+11.8% per year').waitFor();
        assert.equal(await history.innerText(), initial);
        assert.ok(await panel.evaluate(el => {
            const group = el.querySelector('[role=group]');
            const lines = [...group.children].map(child => child.getBoundingClientRect());
            return document.documentElement.scrollWidth <= innerWidth + 1
                && [el, group, ...group.children].every(node => node.scrollWidth <= node.clientWidth + 1)
                && lines.every((line, i) => line.height > 0 && (!i || line.top >= lines[i - 1].bottom))
                && group.getBoundingClientRect().top >= el.querySelector('[role=status]').getBoundingClientRect().bottom;
        }), 'Historical comparison overflow or overlap at ' + width + ' ' + theme);
        await panel.screenshot({ path: `${out}/${width}-${theme}.png` });
        await years.fill('0');
        await panel.getByText(/whole number/).waitFor();
        assert.equal(await history.count(), 0);
        assert.deepEqual(reads, ['GET']);
        fixture = growthFixture(fetched, 5);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await history.getByText(three, { exact: true }).waitFor();
        assert.doesNotMatch(await history.innerText(), /5 years/);
        assert.deepEqual(reads, ['GET', 'GET']);
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.71 guest growth comparisons, keyboard edits, request counts and five-row fallback passed.');
} finally {
    await browser.close();
}
