import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { researchReadFixture } from './harness/research-read-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const base = new URL(process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000');
assert.ok(base.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(base.hostname));
const output = '.tmp/v1032';
await mkdir(output, { recursive: true });
const { load, route: watchlist } = researchReadFixture();
const { createPortfolioImportSnapshot } = load('src/lib/portfolio/holdings.ts');
const main = { accountLabel: 'Fixture core', market: 'US', currency: 'USD', symbol: 'AAPL', quantity: 4, averageCost: 90 };
const snapshot = createPortfolioImportSnapshot({
    holdings: [main, { ...main, accountLabel: 'Fixture other' },
        { ...main, accountLabel: 'Fixture other', symbol: 'UNSAVED' },
        { ...main, market: 'MY', currency: 'MYR', symbol: '1155' }],
    cashBalances: [{ accountLabel: main.accountLabel, currency: main.currency, balance: 200 }],
}, 'Fixture');
const storageKey = 'signal-portfolio-holdings-v1';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width < 600, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(10000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(({ storageKey, snapshot, theme }) => {
            localStorage.setItem(storageKey, JSON.stringify(snapshot));
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
            }).format());
        }, { storageKey, snapshot, theme });
        const fixture = v9PlatformReadFixture(base.origin, { ownerWatchlist: watchlist.GET });
        await page.route('**/*', route => {
            const request = route.request();
            const url = new URL(request.url());
            if (url.pathname.startsWith('/api/')) {
                if (request.method() !== 'GET' && !(request.method() === 'POST' && url.pathname === '/api/research/quotes')) {
                    errors.push(request.method() + ' ' + url.pathname);
                    return route.abort();
                }
                if (/Fixture core|Fixture other|UNSAVED/.test(decodeURIComponent(url.search) + request.postData())) {
                    errors.push('Local holding in API request');
                }
            }
            return fixture(route);
        });
        await page.goto(base.origin + '/v10?view=portfolio&tab=what-if&scenario=price');
        await page.getByRole('navigation', { name: 'What-if views' }).getByRole('link', { name: 'Rebalance' }).click();
        const panel = page.getByRole('region', { name: 'Rebalance preview' });
        await panel.getByText('1 of 1 holdings priced').waitFor();
        const shares = panel.getByLabel('Final shares');
        await panel.getByLabel('Target %').fill('60');
        await panel.getByText('4 → 3', { exact: true }).waitFor();
        await panel.getByText('+20 pp → 0 pp', { exact: true }).waitFor();
        await panel.getByText('400.00 USD', { exact: true }).waitFor();
        await shares.fill('5.5');
        await panel.getByText('Cash shortfall of 100.00 USD.', { exact: false }).waitFor();
        await panel.getByText('+20 pp → +50 pp', { exact: true }).waitFor();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        assert.ok(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
        await panel.screenshot({ path: output + '/rebalance-' + width + '-' + theme + '.png' });
        await shares.fill('-1');
        await panel.getByText(/Preview paused/).waitFor();
        await panel.getByRole('button', { name: 'Reset preview' }).click();
        assert.equal(await shares.inputValue(), '');
        const selector = panel.getByLabel('Account and currency');
        await selector.selectOption({ label: 'Fixture other · USD' });
        await panel.getByText(/Partial coverage/).waitFor();
        assert.ok(await panel.getByRole('region', { name: 'US:UNSAVED' }).getByLabel('Final shares').isDisabled());
        await panel.getByRole('region', { name: 'US:AAPL' }).getByLabel('Final shares').fill('3');
        await panel.locator('[aria-live="polite"]').getByText('200.00 USD', { exact: true }).waitFor();
        await selector.selectOption({ label: 'Fixture core · MYR' });
        await panel.getByText('0 of 1 holdings priced').waitFor();
        assert.ok(await shares.isDisabled());
        assert.equal(await page.evaluate(key => localStorage.getItem(key), storageKey), JSON.stringify(snapshot));
        assert.deepEqual(errors, []);
        await page.close();
        console.log('PASS V10.32', width, theme);
    }
} finally {
    await browser.close();
}
