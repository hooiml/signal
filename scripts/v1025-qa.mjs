import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { isolatedSnapshot } from './harness/research-improvements-regression.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const { etfSample } = isolatedSnapshot().load('src/lib/portfolio/etf-exposure.ts');
const fetchedAt = '2025-04-02T16:00:00Z';
const symbols = ['DEMOETF', 'DEMOA'];
const holdings = symbols.map(symbol => ({ symbol, market: 'US', accountLabel: 'Fixture account', quantity: 2,
    currency: 'USD', averageCost: 8, importedAt: fetchedAt, provenanceLabel: 'Fixture CSV' }));
const snapshot = { version: 1, updatedAt: fetchedAt, holdings, cashBalances: [] };
const output = '.tmp/v1025';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, serviceWorkers: 'block' });
        const page = await context.newPage();
        page.setDefaultTimeout(12000);
        await page.clock.setFixedTime(new Date(fetchedAt));
        const errors = [];
        const batches = [];
        page.on('pageerror', error => errors.push(error.message));
        await context.addInitScript(data => {
            localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(data));
            localStorage.setItem('signal.guest-research.v1', JSON.stringify({
                version: 1, guestId: '11111111-1111-4111-8111-111111111111',
                records: data.holdings.map(({ symbol, market }) => ({ symbol, market, companyName: symbol, notes: '' })),
            }));
        }, snapshot);
        const platform = v9PlatformReadFixture(origin);
        await context.route('**/*', route => {
            const request = route.request();
            if (/Synthetic example|Fixture account|MY:1234/.test(request.url() + request.postData())) errors.push('Fixture data in request');
            if (request.url() !== origin + '/api/research/quotes') return platform(route);
            const payload = request.postDataJSON();
            batches.push(payload);
            const items = payload.map(({ market, symbol }) => ({ success: true, data: {
                symbol, market, providerSymbol: symbol, fetchedAt, quote: {
                    name: symbol, currency: 'USD', price: symbol === 'DEMOETF' ? 200 : 10, dailyChangePercent: 1,
                    observedAt: fetchedAt, instrumentType: symbol === 'DEMOETF' ? 'ETF' : 'EQUITY',
                },
            } }));
            return route.fulfill({ json: { success: true, data: { fetchedAt, items } } });
        });
        await page.goto(origin + '/v10?view=portfolio&tab=factors', { waitUntil: 'domcontentloaded' });
        const panel = page.getByRole('region', { name: 'ETF look-through' });
        const upload = async text => {
            const pending = page.waitForEvent('filechooser');
            await panel.getByRole('button', { name: /Import ETF CSV|Replace CSV/ }).click();
            await (await pending).setFiles({ name: 'fixture.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
        };
        await upload(etfSample);
        const row = panel.getByRole('article', { name: 'US:DEMOA' });
        await row.getByText('$70.00', { exact: true }).waitFor();
        assert.match(await row.innerText(), /\$20\.00[\s\S]*\$50\.00/);
        await panel.getByText(/92.5% mapped · 5% unmapped · 2.5% missing/).waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.equal(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1), true);
        await panel.screenshot({ path: output + '/' + width + '-' + theme + '.png' });
        await panel.getByRole('searchbox').fill('1234');
        assert.equal(await row.count(), 0);
        await panel.getByRole('searchbox').clear();
        await upload(etfSample + '\n' + etfSample.split('\n')[1]);
        await panel.getByRole('alert').filter({ hasText: 'Duplicate' }).waitFor();
        await row.getByText('$70.00', { exact: true }).waitFor();
        await upload(etfSample.replaceAll('2025-03-31', '2024-01-01'));
        await panel.getByText(/Stale weights/).waitFor();
        assert.doesNotMatch(await row.innerText(), /\$70\.00/);
        await panel.getByRole('button', { name: 'Clear', exact: true }).click();
        await panel.getByRole('button', { name: 'Import ETF CSV' }).waitFor();
        assert.equal(await row.count(), 0);
        assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('signal-portfolio-holdings-v1'))), snapshot);
        assert.ok(batches.length);
        for (const payload of batches) assert.deepEqual(payload, ['DEMOA', 'DEMOETF'].map(symbol => ({ market: 'US', symbol })));
        assert.deepEqual(errors, []);
        console.log('PASS ETF look-through', width, theme);
        await context.close();
    }
} finally {
    await browser.close();
}
