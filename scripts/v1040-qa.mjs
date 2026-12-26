import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { researchReadFixture } from './harness/research-read-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { shockFixture } from './qa/v1040-fixture.mjs';

const base = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const { load } = researchReadFixture();
const { now, snapshot, dividends, records, items } = shockFixture(load);
const output = '.tmp/v1040';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width < 600, serviceWorkers: 'block', locale: 'en-US' });
        page.setDefaultTimeout(10000);
        await page.clock.setFixedTime(new Date(now));
        await page.addInitScript(({ theme, snapshot, dividends }) => {
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-v9-daily-brief-day', '2026-09-14');
            localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(snapshot));
            localStorage.setItem('signal-dividend-cashflow-v1', JSON.stringify(dividends));
        }, { theme, snapshot, dividends });
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const fixture = v9PlatformReadFixture(base, { holdingsSymbols: ['AAPL'], ownerWatchlist: async () =>
            Response.json({ success: true, data: records, archivedSymbols: [] }) });
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (target.origin !== base) return route.abort();
            if (target.pathname.startsWith('/api/')) {
                if (/Fixture core|UNSAVED|amountPerShare/i.test(decodeURIComponent(target.search) + request.postData()))
                    errors.push('Local data in API request');
                if (target.pathname === '/api/research/quotes') {
                    assert.deepEqual(request.postDataJSON(), [{ symbol: '1155', market: 'MY' }, { symbol: 'AAPL', market: 'US' }]);
                    return route.fulfill({ json: { success: true, data: { fetchedAt: now, items } } });
                }
                if (request.method() !== 'GET' || target.pathname === '/api/portfolio/fx') {
                    errors.push(request.method() + ' ' + target.pathname);
                    return route.abort();
                }
            }
            return fixture(route);
        });
        await page.goto(base + '/v10?view=portfolio&tab=what-if&scenario=price', { waitUntil: 'domcontentloaded' });
        const nav = page.getByRole('navigation', { name: 'What-if views' });
        await nav.getByRole('link', { name: 'Combined shocks' }).click();
        const panel = page.getByRole('region', { name: 'Combined shocks' });
        const usd = panel.getByRole('region', { name: 'USD shocks' });
        const combined = panel.getByRole('region', { name: 'Combined MYR' });
        await usd.getByText('1 of 2 priced · 1 with dividends').waitFor();
        await panel.getByRole('button', { name: 'Try a downturn' }).click();
        await usd.getByText('100.00 → 80.00', { exact: true }).first().waitFor();
        await panel.getByLabel('US drop %').fill('10');
        await panel.getByLabel('MY drop %').fill('20');
        await panel.getByLabel('Sector').selectOption('Technology');
        await panel.getByLabel('Extra drop %').fill('20');
        await panel.getByLabel('USD move %').fill('-10');
        await panel.getByText(/FX paused/).waitFor();
        await panel.getByLabel('Base MYR per USD').fill('4');
        const date = panel.getByLabel('Base rate date');
        await date.fill('2026-09-15');
        assert.equal(await combined.count(), 0);
        await date.fill('2026-09-01');
        await combined.getByText(/Stale FX/).waitFor();
        await date.fill('2026-09-14');
        await combined.getByText('500.00 → 339.20').waitFor();
        assert.match(await combined.innerText(), /Loss 160\.80/);
        assert.match(await combined.innerText(), /26\.00 → 18\.30/);
        await usd.locator('summary').click();
        await usd.getByText(/Unpriced · excluded/).waitFor();
        assert.match(await usd.innerText(), /Loss 28\.00/);
        await panel.getByText('Excluded payments · 1').click();
        await panel.getByText(/possible duplicate/).waitFor();
        const fits = () => panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1
            && document.documentElement.scrollWidth <= window.innerWidth + 1);
        assert.ok(await fits(), 'Expanded shocks fit ' + width);
        await panel.screenshot({ path: output + '/shocks-' + width + '-' + theme + '.png' });
        await panel.getByLabel('Dividend cut %').fill('101');
        await panel.getByText(/Enter drops and cuts/).waitFor();
        assert.ok(await fits(), 'Validation fits ' + width);
        await panel.getByRole('button', { name: 'Reset shocks' }).click();
        assert.equal(await date.inputValue(), '');
        assert.equal(await combined.count(), 0);
        assert.deepEqual(await page.evaluate(() => ['signal-portfolio-holdings-v1', 'signal-dividend-cashflow-v1']
            .map(key => JSON.parse(localStorage.getItem(key)))), [snapshot, dividends]);
        await page.evaluate(() => {
            localStorage.setItem('signal-dividend-cashflow-v1', '{}');
            window.dispatchEvent(new Event('signal:dividend-cashflow-change'));
        });
        await panel.getByText(/Income unavailable/).waitFor();
        await usd.getByText('100.00 → 100.00', { exact: true }).first().waitFor();
        await nav.getByRole('link', { name: 'Price scenario' }).click();
        await page.getByTestId('v9-portfolio-stress').waitFor();
        assert.deepEqual(errors, []);
        await page.close();
        console.log('PASS V10.40', width, theme);
    }
} finally {
    await browser.close();
}
