import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { researchReadFixture } from './harness/research-read-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { incomeFixture } from './harness/v1041-income-fixture.mjs';

const base = new URL(process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000');
assert.ok(base.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(base.hostname));
const output = '.tmp/v1041';
await mkdir(output, { recursive: true });
const { load, route: watchlist } = researchReadFixture();
const year = new Date().getUTCFullYear();
const { holdings, ledger, plans } = incomeFixture(load, year);
const records = {
    'signal-portfolio-holdings-v1': holdings,
    'signal-portfolio-transactions-v1': ledger,
    'signal-dividend-cashflow-v1': plans,
};
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width < 600, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(15000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        await page.addInitScript(({ records, theme }) => {
            for (const [key, value] of Object.entries(records)) localStorage.setItem(key, JSON.stringify(value));
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
            }).format());
        }, { records, theme });
        const fixture = v9PlatformReadFixture(base.origin, { ownerWatchlist: watchlist.GET });
        await page.route('**/*', route => {
            const request = route.request();
            const url = new URL(request.url());
            if (url.pathname.startsWith('/api/')) {
                if (request.method() !== 'GET' && !(request.method() === 'POST' && url.pathname === '/api/research/quotes')) {
                    errors.push(request.method() + ' ' + url.pathname);
                    return route.abort();
                }
                if (/fixture core|fixture other|ACME|SOLD/i.test(decodeURIComponent(url.search) + request.postData())) {
                    errors.push('Local dividend data in request');
                }
            }
            return fixture(route);
        });
        await page.goto(base.origin + '/v10?view=portfolio&tab=manage&planning=dividends');
        const panel = page.getByRole('region', { name: 'Dividend income', exact: true });
        const totals = panel.locator('tfoot td');
        await panel.locator('tfoot').getByText('30.00', { exact: true }).waitFor();
        assert.deepEqual(await totals.allTextContents(), ['30.00', '9.00']);
        await panel.getByText('USD 24.00 · 80.0%').waitFor();
        await panel.getByText(/USD 2 → USD 1.5 per share/).waitFor();
        const target = panel.getByLabel('Annual target');
        const price = panel.getByLabel('Assumed share price');
        await target.fill('40');
        await price.fill('12');
        await panel.getByText('75.0% reached · USD 10.00 remaining').waitFor();
        await panel.getByText(/About 2.5000 shares/).waitFor();
        await panel.getByText(/Expected payments ·/).click();
        await panel.getByText(/12 shares × USD 0.75 = USD 9.00/).waitFor();
        await panel.getByText(/Excluded records ·/).click();
        await panel.getByText(/missing payment date/).waitFor();
        const geometry = await panel.evaluate(node => {
            const rects = [...node.querySelectorAll('select, input')].map(item => item.getBoundingClientRect());
            return {
                overflow: [document.documentElement, node, ...node.querySelectorAll('table, label, details')]
                    .some(item => item.scrollWidth > item.clientWidth + 1),
                sizes: rects.map(rect => rect.height),
                overlap: rects.some((rect, index) => rects.slice(index + 1).some(other =>
                    rect.left < other.right && other.left < rect.right && rect.top < other.bottom && other.top < rect.bottom)),
                topDifference: Math.abs(rects[0].top - rects[1].top),
            };
        });
        assert.equal(geometry.overflow, false);
        assert.equal(geometry.overlap, false);
        assert.equal(geometry.sizes.length, 4);
        assert.ok(geometry.sizes.every(height => height >= 44));
        if (width >= 768) assert.ok(geometry.topDifference <= 1);
        await panel.screenshot({ path: output + '/income-' + width + '-' + theme + '.png' });
        await price.fill('-1');
        await panel.getByText(/Use a positive amount/).waitFor();
        const years = panel.getByLabel('Calendar year');
        await years.selectOption(String(year - 1));
        assert.deepEqual(await totals.allTextContents(), ['70.00', '—']);
        assert.equal(await target.inputValue(), '');
        await years.selectOption(String(year + 1));
        assert.deepEqual(await totals.allTextContents(), ['—', '6.00']);
        assert.equal(await target.count(), 0);
        const account = panel.getByLabel('Income account and currency');
        await account.selectOption('fixture core:MYR');
        assert.deepEqual(await totals.allTextContents(), ['11.00', '—']);
        await account.selectOption('fixture other:USD');
        assert.deepEqual(await totals.allTextContents(), ['90.00', '—']);
        const saved = await page.evaluate(keys => keys.map(key => JSON.parse(localStorage.getItem(key))), Object.keys(records));
        assert.deepEqual(saved, Object.values(records));
        await page.evaluate(() => {
            localStorage.setItem('signal-portfolio-transactions-v1', '{');
            window.dispatchEvent(new Event('signal:portfolio-transactions-change'));
        });
        await panel.getByText(/Saved transaction data is invalid/).waitFor();
        assert.deepEqual(await totals.allTextContents(), ['—', '9.00']);
        assert.deepEqual(errors, []);
        await page.close();
        console.log('PASS V10.41', width, theme);
    }
} finally {
    await browser.close();
}
