import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { fillTemplate, qualityFixture } from './qa/v1044-fixture.mjs';

const base = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v1044';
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
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (target.origin !== base) return route.abort();
            if (target.pathname === '/api/research/symbol/AAPL')
                return route.fulfill({ json: qualityFixture(new Date().toISOString()) });
            if ((request.postData() ?? '').includes('Synthetic annual report')) errors.push('Local input left the panel');
            return fixture(route);
        });
        await page.goto(base + '/v10?view=research&tab=financials&market=US&ticker=AAPL', { waitUntil: 'domcontentloaded' });
        const panel = page.getByRole('region', { name: 'Financial health', exact: true });
        const button = name => panel.getByRole('button', { name, exact: true });
        const incomplete = panel.getByRole('heading', { name: /Piotroski F-score.*Incomplete/ });
        const noOverflow = async () => assert.ok(await panel.evaluate(el =>
            el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1));
        await button('Show financial quality and formulas').press('Enter');
        await incomplete.waitFor();
        await panel.getByText(/Needs aligned FCF and year-end common market value/).waitFor();
        await noOverflow();
        await button('Add local figures').click();
        const input = panel.getByLabel('Local annual figures');
        const template = await input.inputValue();
        const filled = fillTemplate(template);
        await input.fill(filled.replace('USD', 'MYR'));
        await panel.getByRole('alert').filter({ hasText: /Local figures excluded/ }).waitFor();
        await incomplete.waitFor();
        await input.fill(filled);
        await panel.getByRole('heading', { name: /Piotroski F-score.*4 \/ 9/ }).waitFor();
        for (const value of ['3.64', '2.5%', '5×', '38.89 pp', '-31.11 pp']) {
            await panel.getByText(value, { exact: true }).waitFor();
        }
        await noOverflow();
        await panel.screenshot({ path: `${out}/${width}-${theme}.png` });
        await button('2024-06-30').click();
        await incomplete.waitFor();
        await panel.getByText(/Prior opening balances are missing/).waitFor();
        await button('2025-06-30').click();
        await button('Reset template').click();
        assert.equal(await input.inputValue(), template);
        await incomplete.waitFor();
        await button('Clear local figures').click();
        assert.equal(await input.count(), 0);
        await button('Hide financial quality and formulas').click();
        await noOverflow();
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.44 financial quality browser checks passed.');
} finally {
    await browser.close();
}
