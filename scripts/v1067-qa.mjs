import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { ideaFixture } from './harness/v1050-ideas-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { peerFixture } from './qa/v1067-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) && new URL(base).origin === base,
    'Set SIGNAL_QA_URL to a bare loopback HTTP production origin.');
const output = '.tmp/v1067';
await mkdir(output, { recursive: true });

async function run(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: width === 375, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const label = width + '-' + theme;
    const errors = [], reads = [];
    const platform = v9PlatformReadFixture(base);
    let scans = 0, compatible = false;
    try {
        page.setDefaultTimeout(12000);
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (!request.failure()?.errorText.includes('ERR_ABORTED')) errors.push(request.url());
        });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        await page.clock.setFixedTime(new Date(ideaFixture.data.generatedAt));
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== base) return route.abort();
            if (url.pathname === '/api/research/discovery') {
                scans++;
                return route.fulfill({ json: ideaFixture });
            }
            if (url.pathname.startsWith('/api/research/symbol/')) {
                const symbol = url.pathname.split('/').at(-1);
                reads.push(symbol);
                const response = peerFixture(symbol, ideaFixture.data.generatedAt);
                if (!compatible && symbol !== 'AAPL') response.data.quote.classification.industry = 'Software';
                return route.fulfill({ json: response });
            }
            if (url.pathname === '/api/research/search') errors.push('Unexpected search');
            return platform(route);
        });

        const market = theme === 'dark' ? 'MY' : 'US';
        await page.goto(base + '/v10?view=discover&discover=trending&lowRisk=1&market=' + market, { waitUntil: 'networkidle' });
        const panel = page.getByRole('region', { name: 'Ideas to investigate' });
        const card = panel.locator('[data-idea="emerging"]');
        const original = card.locator('[data-idea-symbol="AAPL"]');
        const button = name => page.getByRole('button', { name, exact: true });
        const find = button('Find an industry peer for AAPL');
        const compare = card.getByRole('link', { name: 'Compare AAPL with NVDA' });
        const sector = page.getByLabel('Filter by sector', { exact: true });
        await find.waitFor();
        await sector.selectOption('Technology');
        await find.waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.equal(new URL(await original.getAttribute('href'), base).searchParams.get('idea'), 'emerging');
        await original.focus();
        await page.keyboard.press('Tab');
        assert.ok(await find.evaluate(el => el === document.activeElement));
        assert.deepEqual(reads, []);
        await find.press('Enter');
        await card.getByText(/No match confirmed/).waitFor();
        assert.equal(await card.locator('a[href*="comparePeer"]').count(), 0);
        assert.deepEqual(reads, ['AAPL', 'NVDA', 'MSFT']);
        compatible = true;
        const retry = button('Retry peer check for AAPL');
        if (width === 375) await retry.tap();
        else await retry.press('Space');
        await compare.waitFor();
        assert.match(await card.innerText(), /Same industry · Test equipment · 2024-07-01 to 2025-06-30 · SEC EDGAR/);
        assert.deepEqual(reads, ['AAPL', 'NVDA', 'MSFT', 'AAPL', 'NVDA']);
        assert.equal(scans, 1);
        assert.ok(await card.evaluate(el => {
            const box = el.getBoundingClientRect();
            const controls = [...el.querySelectorAll('a, button')];
            return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                && controls.every((control, i) => {
                    const rect = control.getBoundingClientRect();
                    return rect.height >= 44 && rect.left >= box.left - 1 && rect.right <= box.right + 1
                        && control.scrollWidth <= control.clientWidth + 1
                        && (!i || controls[i - 1].getBoundingClientRect().bottom <= rect.top + 1);
                });
        }), label + ' idea controls');
        await panel.screenshot({ path: output + '/' + label + '-idea.png' });
        if (width === 375) await compare.tap();
        else await compare.press('Enter');
        const summary = page.getByRole('region', { name: 'Annual trade-offs' });
        await summary.getByText(/Test equipment · 2024-07-01/).waitFor();
        const query = new URL(page.url()).searchParams;
        for (const [key, value] of Object.entries({ view: 'research', tab: 'compare', market: 'US', ticker: 'AAPL',
            compareFirst: 'US:AAPL', comparePeer: 'US:NVDA', scanRow: 'AAPL', fromScan: 'trending',
            scanMarket: market, lowRisk: '1', sector: 'Technology' })) assert.equal(query.get(key), value, key);
        assert.ok(await summary.evaluate(el => document.documentElement.scrollWidth <= innerWidth + 1
            && el.scrollWidth <= el.clientWidth + 1), label + ' comparison');
        await summary.screenshot({ path: output + '/' + label + '-compare.png' });
        await button('Change second stock').press('Enter');
        await page.getByRole('combobox', { name: 'Saved and suggested stocks' }).selectOption('US:MSFT');
        await page.waitForURL(url => url.searchParams.get('comparePeer') === 'US:MSFT');
        await summary.getByText(/Test equipment · 2024-07-01/).waitFor();
        assert.equal(new URL(page.url()).searchParams.get('compareFirst'), 'US:AAPL');
        assert.equal(reads.at(-1), 'MSFT');
        await page.getByRole('link', { name: 'Return to filtered scan' }).press('Enter');
        await page.waitForFunction(() => document.activeElement?.getAttribute('data-idea-symbol') === 'AAPL');
        assert.equal(await sector.inputValue(), 'Technology');
        assert.equal(new URL(page.url()).searchParams.get('market'), market);
        assert.deepEqual(errors, []);
    } finally {
        await page.close();
    }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.67 guest peer checks, comparison, replacement, return and responsive geometry passed.');
} finally {
    await browser.close();
}
