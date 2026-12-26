import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { automaticFixture } from './harness/v1064-fixture.mjs';
import { warningInput } from './harness/v1058-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base, 'Set SIGNAL_QA_URL to the loopback production origin.');
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname) && url.origin === base);
const output = '.tmp/v1064';
await mkdir(output, { recursive: true });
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
        const response = automaticFixture(new Date().toISOString());
        let reads = 0;
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if ((request.url() + request.postData()).includes('Synthetic')) errors.push('Local reference sent');
            if (target.origin !== base) return route.abort();
            if (target.pathname === '/api/research/symbol/AAPL') {
                reads++;
                return route.fulfill({ json: response });
            }
            return fixture(route);
        });
        await page.goto(base + '/v10?view=research&tab=financials&market=US&ticker=AAPL', { waitUntil: 'domcontentloaded' });
        const panel = page.getByRole('region', { name: 'Financial health', exact: true });
        const timeline = panel.getByRole('region', { name: 'Financial warning timeline' });
        const button = name => panel.getByRole('button', { name, exact: true });
        const capture = async state => {
            assert.ok(await timeline.evaluate(el =>
                el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1));
            await timeline.screenshot({ path: `${output}/${width}-${theme}-${state}.png` });
        };
        const show = button('Show financial quality and formulas');
        await show.waitFor();
        await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(el =>
            el.offsetWidth && el.textContent === 'Show financial quality and formulas'
            && Object.keys(el).some(key => key.startsWith('__reactProps$'))));
        const initialReads = reads;
        await show.press('Enter');
        const inventory = timeline.locator('details').filter({ hasText: 'Inventory grew faster than sales' });
        const summary = inventory.locator('summary');
        assert.match(await summary.innerText(), /2 consecutive years · 2024-06-30 to 2025-06-30/);
        await timeline.locator('summary').filter({ hasText: /Receivables grew faster.*One year · 2024-06-30/ }).waitFor();
        await summary.press('Enter');
        await inventory.getByText(/Inventory 50% vs sales 11.11%/).waitFor();
        await inventory.getByText('Inventory 150 · SEC', { exact: true }).waitFor();
        const firstLink = inventory.getByRole('link').first();
        await page.keyboard.press('Tab');
        assert.ok(await firstLink.evaluate(el => el === document.activeElement));
        assert.match(await firstLink.getAttribute('href'), /0000000001-23-000001-index.htm$/);
        assert.equal(await inventory.getByRole('link').last().getAttribute('href'),
            'https://www.sec.gov/Archives/edgar/data/1/000000000125000001/0000000001-25-000001-index.htm');
        await capture('automatic');
        await summary.press('Space');
        const evidence = timeline.locator('details').filter({ hasText: 'Annual sales and closing balances' });
        await evidence.locator('summary').press('Enter');
        await evidence.getByText('Receivables 80 · SEC', { exact: true }).waitFor();
        await button('Add local figures').click();
        const input = panel.getByLabel('Local annual figures');
        const filled = warningInput(await input.inputValue());
        await input.fill(filled.replace('inventory=100', 'inventory=101'));
        await timeline.getByText(/Conflicting balances excluded.*Inventory 2024-06-30/).waitFor();
        await evidence.getByText(/Local figure 101.*Synthetic annual report 1/).waitFor();
        await timeline.getByText(/Inventory 0\/2/).waitFor();
        assert.equal(await inventory.count(), 0);
        await capture('conflict');
        await input.fill(filled.replace('USD', 'MYR'));
        await panel.getByRole('alert').filter({ hasText: /Local figures excluded/ }).waitFor();
        await summary.waitFor();
        await button('Clear local figures').click();
        await summary.waitFor();
        assert.equal(await timeline.getByText(/Conflicting balances excluded/).count(), 0);
        assert.equal(reads, initialReads);
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.64 automatic financial warnings browser checks passed.');
} finally {
    await browser.close();
}
