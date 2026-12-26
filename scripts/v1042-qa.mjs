import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { nportFixture } from './harness/v1042-nport-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
let latest, earlier;
await nportFixture(async files => { ({ latest, earlier } = files); });
const fetchedAt = '2025-06-02T16:00:00Z';
const symbols = ['DEMOETF', 'DEMOA', 'NEXT'];
const holdings = symbols.map(symbol => ({ symbol, market: 'US', accountLabel: 'Fixture account', quantity: 2,
    currency: 'USD', averageCost: 8, importedAt: fetchedAt, provenanceLabel: 'Fixture CSV' }));
const snapshot = { version: 1, updatedAt: fetchedAt, holdings, cashBalances: [] };
const output = '.tmp/v1042';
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
        page.on('console', message => {
            if (message.type() === 'error' && !message.text().includes('net::ERR_ABORTED')) errors.push(message.text());
        });
        page.on('requestfailed', request => {
            if (request.url().startsWith(origin + '/') && request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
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
            if (/S000000001|Fixture account|DEMOB|0000000001-25-/.test(request.url() + request.postData())) errors.push('Fixture data in request');
            if (request.url() !== origin + '/api/research/quotes') return platform(route);
            const payload = request.postDataJSON();
            batches.push(payload);
            const items = payload.map(({ market, symbol }) => ({ success: true, data: {
                symbol, market, providerSymbol: symbol, fetchedAt, quote: {
                    name: symbol, currency: 'USD', price: symbol === 'DEMOETF' ? 200 : symbol === 'NEXT' ? 50 : 10, dailyChangePercent: 1,
                    observedAt: fetchedAt, instrumentType: symbol === 'DEMOA' ? 'EQUITY' : 'ETF',
                },
            } }));
            return route.fulfill({ json: { success: true, data: { fetchedAt, items } } });
        });
        await page.goto(origin + '/v10?view=portfolio&tab=factors', { waitUntil: 'domcontentloaded' });
        const panel = page.getByRole('region', { name: 'ETF look-through' });
        const upload = async (text, prior = false) => {
            const pending = page.waitForEvent('filechooser');
            const name = prior ? /Add earlier CSV|Replace earlier CSV/ : /Import ETF CSV|Replace CSV/;
            await panel.getByRole('button', { name }).click();
            await (await pending).setFiles({ name: 'fixture.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
        };
        await panel.getByText('Prepare SEC N-PORT holdings offline').press('Enter');
        await panel.getByText(/node scripts\/v1042-nport/).waitFor();
        await panel.getByText('Prepare SEC N-PORT holdings offline').click();
        await upload(latest);
        const row = panel.getByRole('article', { name: 'US:DEMOA', exact: true });
        await row.getByText('$80.00', { exact: true }).waitFor();
        assert.match(await row.innerText(), /\$20\.00[\s\S]*\$60\.00/);
        await panel.getByText(/42.5% mapped · 35% unmapped · 22.5% missing/).waitFor();
        const summary = panel.getByText('Compare fund weights and earlier holdings');
        await summary.click();
        await panel.getByText('10% mapped overlap · 1 shared listing', { exact: true }).waitFor();
        await upload(earlier, true);
        const delta = panel.getByText('US:DEMOETF change · +3 pp');
        await delta.waitFor();
        await panel.getByText(/Earlier holdings · 2024-12-31/).waitFor();
        await row.getByText('$80.00', { exact: true }).waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        const geometry = await panel.evaluate(el => {
            const controls = [...el.querySelectorAll('details[open] select, details[open] button, details[open] input:not([hidden])')]
                .map(control => control.getBoundingClientRect());
            const box = el.getBoundingClientRect();
            return {
                fits: el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1,
                visible: controls.length === 5 && controls.every(c => c.width > 0 && c.height > 0 && c.left >= box.left - 1 && c.right <= box.right + 1),
                separated: controls.every((a, i) => controls.slice(i + 1).every(b =>
                    a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)),
            };
        });
        assert.deepEqual(geometry, { fits: true, visible: true, separated: true });
        await panel.screenshot({ path: output + '/' + width + '-' + theme + '.png' });
        const filter = panel.getByLabel('Filter weights');
        await filter.fill('DEMOB');
        assert.equal(await delta.count(), 0);
        await filter.clear();
        await upload(latest, true);
        await panel.getByRole('alert').filter({ hasText: 'Choose an earlier holdings date' }).waitFor();
        await delta.waitFor();
        const fund = panel.getByRole('combobox', { name: 'Fund', exact: true });
        await fund.selectOption('US:NEXT');
        await panel.getByText(/Fund absent from the earlier file/).waitFor();
        await fund.selectOption('US:DEMOETF');
        await delta.waitFor();
        await panel.getByRole('button', { name: 'Remove earlier CSV' }).click();
        assert.equal(await delta.count(), 0);
        await upload(earlier);
        await panel.getByText(/Stale weights/).waitFor();
        assert.doesNotMatch(await row.innerText(), /\$80\.00/);
        await panel.getByRole('button', { name: 'Clear', exact: true }).click();
        await panel.getByRole('button', { name: 'Import ETF CSV' }).waitFor();
        assert.equal(await summary.count(), 0);
        assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('signal-portfolio-holdings-v1'))), snapshot);
        assert.ok(batches.length);
        assert.deepEqual(errors, []);
        console.log('PASS V10.42 N-PORT comparison', width, theme);
        await context.close();
    }
} finally {
    await browser.close();
}
