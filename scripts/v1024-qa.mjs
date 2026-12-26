import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { chartFixture, today } from './harness/v1024-risk-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base), 'Set SIGNAL_QA_URL to a loopback origin.');
const output = '.tmp/v1024';
await mkdir(output, { recursive: true });
const fetchedAt = today + 'T12:00:00.000Z';
const position = (accountLabel, symbol, quantity) => ({
    accountLabel, symbol, quantity, market: 'US', currency: 'USD', averageCost: 50, importedAt: fetchedAt, provenanceLabel: 'Broker CSV',
});
const holdings = [position('Core', 'AAPL', 3), position('Core', 'MSFT', 1), position('Other', 'AAPL', 1)];
const snapshot = { version: 1, updatedAt: fetchedAt, holdings, cashBalances: [] };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const [width, colorScheme] of [[1280, 'light'], [768, 'dark'], [375, 'light'], [320, 'dark']]) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme, serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        await page.clock.setFixedTime(new Date(fetchedAt));
        const calls = [], errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(data => {
            localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(data));
            localStorage.setItem('signal.guest-research.v1', JSON.stringify({
                version: 1, guestId: '11111111-1111-4111-8111-111111111111',
                records: ['AAPL', 'MSFT'].map(symbol => ({ symbol, market: 'US', companyName: symbol, notes: '' })),
            }));
        }, snapshot);
        const fallback = v9PlatformReadFixture(base, { holdingsSymbols: ['AAPL', 'MSFT'] });
        let mismatch = true;
        await page.route('**/*', route => {
            const request = route.request();
            const url = new URL(request.url());
            if (url.origin !== base) return route.abort();
            if (url.pathname === '/api/research/quotes') {
                const items = request.postDataJSON().map(({ symbol, market }) => ({ success: true, data: {
                    symbol, market, providerSymbol: symbol, fetchedAt,
                    quote: { name: symbol, currency: 'USD', price: 100, dailyChangePercent: 0, observedAt: fetchedAt },
                } }));
                return route.fulfill({ json: { success: true, data: { fetchedAt, items } } });
            }
            if (url.pathname.startsWith('/api/research/chart/')) {
                calls.push(request.method() + ' ' + url.pathname + url.search);
                const symbol = url.pathname.split('/').at(-1);
                const payload = chartFixture(symbol);
                if (mismatch && symbol === 'MSFT') payload.data.chart.provenance.currency = 'MYR';
                return route.fulfill({ json: payload });
            }
            return fallback(route);
        });
        await page.goto(base + '/v10?view=portfolio', { waitUntil: 'domcontentloaded' });
        const panel = page.getByRole('region', { name: 'Historical portfolio risk' });
        const button = panel.getByRole('button', { name: 'Load risk history' });
        await button.waitFor();
        assert.deepEqual(calls, []);
        await button.press('Enter');
        await panel.getByText(/Cannot confirm USD/).waitFor();
        const expected = ['GET /api/research/chart/AAPL?market=US', 'GET /api/research/chart/MSFT?market=US'];
        assert.deepEqual(calls.sort(), expected);
        calls.length = 0;
        mismatch = false;
        await panel.getByRole('button', { name: 'Retry risk history' }).click();
        await panel.getByText(/24 aligned returns/).waitFor();
        assert.deepEqual(calls.sort(), expected);
        const text = await panel.innerText();
        for (const value of ['75.0%', '25.0%', '16.2%', '-1.1%', '1.60', 'AAPL / MSFT', '-1.00']) assert.ok(text.includes(value), text);
        assert.ok(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1
            && document.documentElement.scrollWidth <= innerWidth + 1));
        await panel.screenshot({ path: `${output}/risk-${width}-${colorScheme}.png` });
        await page.getByLabel('Account and currency').selectOption('USD:Other');
        await panel.getByText(/Requires at least two/).waitFor();
        assert.doesNotMatch(await panel.innerText(), /aligned returns/);
        assert.deepEqual(errors, []);
        await page.close();
    }
} finally {
    await browser.close();
}
console.log('V10.24 portfolio risk fixture passed.');
