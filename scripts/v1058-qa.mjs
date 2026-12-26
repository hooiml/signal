import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { warningFixture, warningInput } from './harness/v1058-fixture.mjs';

const base = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v1058';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width < 400, serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const fixture = v9PlatformReadFixture(base);
        let reads = 0;
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if ((request.url() + request.postData()).includes('Synthetic')) errors.push('Local reference sent');
            if (target.origin !== base) return route.abort();
            if (target.pathname === '/api/research/symbol/AAPL') {
                reads++;
                return route.fulfill({ json: warningFixture(new Date().toISOString()) });
            }
            return fixture(route);
        });
        const path = '?view=research&tab=financials&market=US&ticker=AAPL';
        await page.goto(base + '/v10' + path, { waitUntil: 'domcontentloaded' });
        const panel = page.getByRole('region', { name: 'Financial health', exact: true });
        const timeline = panel.getByRole('region', { name: 'Financial warning timeline' });
        const button = name => panel.getByRole('button', { name, exact: true });
        const overflowCheck = async () => assert.ok(await timeline.evaluate(el =>
            el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1));
        await button('Show financial quality and formulas').press('Enter');
        const profit = timeline.locator('summary').filter({ hasText: /Net income rose.*2 consecutive years/ });
        await profit.waitFor();
        const initialReads = reads;
        await profit.press('Enter');
        await timeline.getByText(/Net income 120.*Free cash flow 40/).last().waitFor();
        await overflowCheck();
        await profit.press('Space');
        await button('Add local figures').click();
        const input = panel.getByLabel('Local annual figures');
        const filled = warningInput(await input.inputValue());
        await input.fill(filled);
        const inventory = timeline.locator('details').filter({ hasText: /Inventory grew faster/ });
        const summary = inventory.locator('summary');
        await summary.waitFor();
        assert.match(await summary.innerText(), /2 consecutive years · 2024-06-30 to 2025-06-30/);
        await timeline.locator('summary').filter({ hasText: /Receivables grew faster.*One year · 2024-06-30/ }).waitFor();
        await summary.press('Enter');
        await inventory.getByText(/Synthetic annual report 2/).waitFor();
        await inventory.getByText(/Inventory 50% vs sales 11.11%/).waitFor();
        const link = inventory.getByRole('link', { name: '2023-06-30 · SEC EDGAR source' });
        assert.equal(await link.getAttribute('href'), 'https://data.sec.gov/api/xbrl/companyfacts/CIK0000000001.json');
        await page.keyboard.press('Tab');
        assert.ok(await link.evaluate(el => el === document.activeElement));
        await overflowCheck();
        await timeline.screenshot({ path: `${out}/${width}-${theme}.png` });
        await button('2024-06-30').click();
        await inventory.getByText(/Synthetic annual report 2/).waitFor();
        await input.fill(filled.replace('USD', 'MYR'));
        await panel.getByRole('alert').filter({ hasText: /Local figures excluded/ }).waitFor();
        assert.equal(await inventory.count(), 0);
        await profit.waitFor();
        await input.fill(filled);
        await summary.waitFor();
        await button('Clear local figures').click();
        await timeline.getByText(/Inventory 0\/2/).waitFor();
        assert.equal(await inventory.count(), 0);
        assert.equal(reads, initialReads);
        await button('Hide financial quality and formulas').click();
        assert.equal(await timeline.count(), 0);
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.58 financial warning timeline browser checks passed.');
} finally {
    await browser.close();
}
