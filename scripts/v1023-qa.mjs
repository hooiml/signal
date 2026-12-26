import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { researchReadFixture } from './harness/research-read-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const base = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const { load } = researchReadFixture();
const { createResearchRecord } = load('src/lib/research/records.ts');
const { createPortfolioImportSnapshot } = load('src/lib/portfolio/holdings.ts');
const now = '2026-09-14T14:00:00.000Z';
const snapshot = createPortfolioImportSnapshot({ holdings: [
    { accountLabel: 'Private Core', symbol: 'AAPL', quantity: 2, averageCost: 40, currency: 'USD', market: 'US' },
    { accountLabel: 'Private Core', symbol: 'GAP', quantity: 1, averageCost: 101, currency: 'USD', market: 'US' },
], cashBalances: [
    { accountLabel: 'Private Core', currency: 'USD', balance: 25 },
    { accountLabel: 'Cash only', currency: 'MYR', balance: 100 },
] }, 'Fixture', now);
const record = createResearchRecord({ symbol: 'AAPL', market: 'US', companyName: 'Fixture Apple' });
const output = '.tmp/v1023';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width < 768, serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        await page.clock.setFixedTime(new Date(now));
        await page.addInitScript(({ theme, snapshot }) => {
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(snapshot));
        }, { theme, snapshot });
        const errors = [], reads = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        const fixture = v9PlatformReadFixture(base, { holdingsSymbols: ['AAPL'], ownerWatchlist: async () =>
            Response.json({ success: true, data: [record], archivedSymbols: [] }) });
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (target.origin !== base) return route.abort();
            if (target.pathname === '/api/research/quotes') {
                assert.deepEqual(request.postDataJSON(), [{ symbol: 'AAPL', market: 'US' }]);
                const quote = { name: 'Fixture Apple', currency: 'USD', price: 50, dailyChangePercent: 0, observedAt: now };
                const data = { symbol: 'AAPL', market: 'US', providerSymbol: 'AAPL', fetchedAt: now, quote };
                return route.fulfill({ json: { success: true, data: { fetchedAt: now, items: [{ success: true, data }] } } });
            }
            if (target.pathname === '/api/portfolio/fx') {
                reads.push([request.method(), target.search, request.postData(), request.headers().referer]);
                return route.fulfill({ json: reads.length === 1
                    ? { success: true, data: { date: '2026-09-14', myrPerUsd: 4 } } : { success: false } });
            }
            return fixture(route);
        });
        await page.goto(base + '/v10?view=portfolio', { waitUntil: 'domcontentloaded' });
        const panel = page.getByTestId('account-valuation');
        const native = page.getByTestId('holdings-currency-USD');
        await native.getByText('1 of 2 priced').waitFor();
        const before = await native.innerText();
        await panel.getByText('Combined account value').click();
        await panel.getByText('Choose a dated rate', { exact: false }).waitFor();
        assert.equal(reads.length, 0);
        await panel.getByRole('button', { name: 'Get BNM rate' }).click();
        await panel.getByText('MYR 600.00', { exact: true }).waitFor();
        assert.match(await panel.innerText(), /1 priced · 1 unpriced excluded/);
        assert.match(await panel.innerText(), /USD 125\.00 · 83\.3%/);
        await panel.getByText('Separate price and FX changes').click();
        await panel.getByRole('combobox', { name: 'Position', exact: true }).selectOption({ index: 1 });
        await panel.getByLabel('Entry MYR per USD').fill('3.5');
        await panel.getByLabel('Entry date').fill('2026-02-02');
        await panel.getByText('MYR 120.00', { exact: true }).waitFor();
        assert.match(await panel.innerText(), /FX on cost MYR 40\.00/);
        await panel.screenshot({ path: output + '/' + width + '-' + theme + '.png' });
        const fits = () => panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1
            && document.documentElement.scrollWidth <= window.innerWidth + 1);
        assert.ok(await fits(), 'BNM panel fits ' + width);
        await panel.getByLabel('View in').selectOption('USD');
        await panel.getByText('USD 150.00', { exact: true }).waitFor();
        await panel.getByRole('button', { name: 'Refresh rate' }).click();
        await panel.getByText(/Refresh failed/).waitFor();
        await panel.getByLabel('Exchange rate').selectOption('manual');
        await panel.getByLabel('Current MYR per USD').fill('5');
        await panel.getByLabel('Current date').fill('2026-09-01');
        await panel.getByText(/Stale FX/).waitFor();
        await panel.getByText('USD 145.00', { exact: true }).waitFor();
        assert.ok(await fits(), 'Manual panel fits ' + width);
        await panel.getByRole('combobox', { name: 'Account', exact: true }).selectOption('cash only');
        await panel.getByText('USD 20.00', { exact: true }).first().waitFor();
        assert.equal(await native.innerText(), before);
        assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('signal-portfolio-holdings-v1'))), snapshot);
        assert.deepEqual(reads, Array.from({ length: 2 }, () => ['GET', '', null, undefined]));
        assert.deepEqual(errors, []);
        await page.close();
        console.log('PASS V10.23', width, theme);
    }
} finally {
    await browser.close();
}
