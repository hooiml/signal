import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { researchReadFixture } from './harness/research-read-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const base = new URL(origin);
assert.ok(base.origin === origin && base.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(base.hostname));
const output = '.tmp/v1039';
await mkdir(output, { recursive: true });
const { load } = researchReadFixture();
const { performanceSample } = load('src/lib/portfolio/dated-performance.ts');
const { createResearchRecord } = load('src/lib/research/records.ts');
const { createPortfolioImportSnapshot } = load('src/lib/portfolio/holdings.ts');
const { createPortfolioTransactionImportSnapshot } = load('src/lib/portfolio/transactions.ts');
const account = 'LocalBook39';
const record = createResearchRecord({ symbol: 'AAPL', market: 'US', companyName: 'Fixture Apple' });
const snapshot = createPortfolioImportSnapshot({ holdings: [
    { accountLabel: account, symbol: 'AAPL', market: 'US', quantity: 1, averageCost: 80, currency: 'USD' },
], cashBalances: [] }, 'Fixture');
const ledger = createPortfolioTransactionImportSnapshot({ transactions: [
    { id: 'LedgerFlow39', accountLabel: account, type: 'deposit', occurredOn: '2023-01-15', currency: 'USD',
        amount: 200, market: null, symbol: null, quantity: null },
] }, 'Fixture');
const stored = { 'signal-portfolio-holdings-v1': JSON.stringify(snapshot), 'signal-portfolio-transactions-v1': JSON.stringify(ledger) };
const local = { ...performanceSample[0], account, benchmark: { ...performanceSample[0].benchmark, source: 'PrivateIndex39' } };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375, 320]) for (const theme of ['dark', 'light']) {
        const page = await browser.newPage({ colorScheme: theme, viewport: { width, height: 900 },
            hasTouch: width < 600, serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(({ stored, theme }) => {
            for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value);
            localStorage.setItem('signal-v8-theme-v1', theme);
        }, { stored, theme });
        const fixture = v9PlatformReadFixture(origin, { holdingsSymbols: ['AAPL'], ownerWatchlist: async () =>
            Response.json({ success: true, data: [record], archivedSymbols: [] }) });
        await page.route('**/*', route => {
            const request = route.request();
            if (/PrivateIndex39|LocalBook39|LedgerFlow39|private39\.json/.test(request.url() + request.postData())) {
                errors.push('Local history in request');
                return route.abort();
            }
            return fixture(route);
        });
        await page.goto(origin + '/v10?view=portfolio', { waitUntil: 'domcontentloaded' });
        const panel = page.getByTestId('dated-performance');
        const button = name => panel.getByRole('button', { name, exact: true });
        const checkWidth = async () => assert.ok(await panel.evaluate(node =>
            node.scrollWidth <= node.clientWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1));
        const open = data => panel.getByLabel('Performance JSON').setInputFiles({
            name: 'private39.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify([data])),
        });
        await panel.getByText('Portfolio performance', { exact: true }).click();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.doesNotMatch(await panel.innerText(), /Time-weighted return/);
        await button('Try synthetic sample').click();
        await panel.getByText('10.00%', { exact: true }).waitFor();
        await panel.getByText('2.00 pp', { exact: true }).waitFor();
        await panel.getByText('Recorded flows (2)').click();
        await panel.getByText(/2023-01-29 · dividend/).waitFor();
        await checkWidth();
        await panel.screenshot({ path: output + '/' + width + '-' + theme + '.png' });
        await panel.getByLabel('Performance period').selectOption('monthly');
        await panel.getByText(/Returns unavailable/).waitFor();
        await panel.getByLabel('Calendar period').selectOption({ label: '2023-01' });
        await panel.getByText('5.00%', { exact: true }).waitFor();
        await panel.getByLabel('Performance period').selectOption('annual');
        await panel.getByText('10.00%', { exact: true }).waitFor();
        await panel.getByLabel('Performance currency').selectOption({ label: 'MYR' });
        await panel.getByText('MYR 450.00', { exact: false }).waitFor();
        assert.doesNotMatch(await panel.innerText(), /Synthetic USD|Synthetic total return index/);
        await open({ ...local, valuations: local.valuations.filter(row => row.date !== '2023-01-15') });
        await panel.getByText(/Missing closing valuation on 2023-01-15/).waitFor();
        await checkWidth();
        await open({ ...local, flows: 'ledger' });
        await panel.getByRole('alert').waitFor();
        assert.match(await panel.getByRole('alert').innerText(), /Enable saved transactions/);
        await panel.getByLabel('Allow files to read matching saved transactions').check();
        await open({ ...local, flows: 'ledger' });
        await panel.getByText(/Saved transactions at import/).waitFor();
        await panel.getByText(/PrivateIndex39/).waitFor();
        await panel.getByText('USD 120.00', { exact: true }).waitFor();
        await open({ ...local, complete: false });
        await panel.getByText(/History is marked incomplete/).waitFor();
        assert.doesNotMatch(await panel.innerText(), /Time-weighted return/);
        await open({ ...local, currency: 'EUR' });
        await panel.getByRole('alert').waitFor();
        assert.doesNotMatch(await panel.innerText(), /LocalBook39/);
        await open(local);
        await panel.getByText('10.00%', { exact: true }).waitFor();
        await button('Clear performance').click();
        assert.doesNotMatch(await panel.innerText(), /PrivateIndex39|LocalBook39/);
        assert.ok(await page.evaluate(stored => Object.entries(stored).every(([key, value]) => localStorage.getItem(key) === value)
            && !/PrivateIndex39/.test(JSON.stringify([localStorage, sessionStorage])), stored));
        assert.deepEqual(errors, []);
        await page.close();
        console.log('PASS V10.39', width, theme);
    }
} finally {
    await browser.close();
}
