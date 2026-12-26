import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { researchSnapshotFixture } from './harness/research-read-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000';
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const snapshot = structuredClone(researchSnapshotFixture);
snapshot.data.chart.points = [100, 105, 110].map((close, index) => ({
    time: ['2026-09-09', '2026-09-10', '2026-09-11'][index],
    open: close, high: close, low: close, close, volume: 1000,
    ma50: null, ma200: null, ema20: null, ema50: null, sma200: null, averageVolume20: null,
    rsi14: null, macd: null, macdSignal: null, macdHistogram: null, atr14: null, atrPercent14: null,
    anchoredVwap: null, adx14: null, plusDi14: null, minusDi14: null, supertrend: null, supertrendDirection: null,
}));

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, serviceWorkers: 'block',
            colorScheme: width === 768 ? 'dark' : 'light', hasTouch: width === 375 });
        page.setDefaultTimeout(8000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (!request.failure()?.errorText.includes('ERR_ABORTED')) errors.push(request.url());
        });
        let release;
        const delayed = new Promise(resolve => { release = resolve; });
        const fixture = v9PlatformReadFixture(base);
        await page.addInitScript(() => {
            localStorage.setItem('signal.guest-research.v1', JSON.stringify({ version: 1,
                guestId: '11111111-1111-4111-8111-111111111111',
                records: [{ symbol: 'MSFT', market: 'US', companyName: 'Microsoft', notes: '' }],
            }));
        });
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (target.origin === base && target.pathname === '/api/research/quotes' && request.method() === 'POST') {
                const { fetchedAt, quote } = snapshot.data;
                const items = request.postDataJSON().map(({ symbol, market }) => ({ success: true,
                    data: { symbol, market, providerSymbol: symbol, fetchedAt, quote } }));
                return route.fulfill({ json: { success: true, data: { fetchedAt, items } } });
            }
            if (target.origin === base && target.pathname === '/api/research/symbol/AAPL' && request.method() === 'GET') {
                return route.fulfill({ json: snapshot });
            }
            if (target.origin === base && target.pathname === '/api/research/symbol/MSFT' && request.method() === 'GET') {
                return route.fulfill({ json: { success: true, data: { ...snapshot.data, symbol: 'MSFT', providerSymbol: 'MSFT' } } });
            }
            if (target.origin === base && target.pathname === '/api/research/chart/MSFT' && request.method() === 'GET') {
                const chart = { ...snapshot.data.chart, points: snapshot.data.chart.points.slice(1) };
                return route.fulfill({ json: { success: true, data: {
                    symbol: 'MSFT', market: 'US', fetchedAt: snapshot.data.fetchedAt, chart,
                } } });
            }
            if (target.origin === base && target.pathname === '/api/research/chart/AAPL' && request.method() === 'GET') {
                const { points } = snapshot.data.chart;
                const earlier = { ...points[0], time: '2025-09-09' };
                const chart = { ...snapshot.data.chart, points: [earlier, { ...earlier }, ...points] };
                return delayed.then(() => route.fulfill({ json: { success: true, data: {
                    symbol: 'AAPL', market: 'US', fetchedAt: snapshot.data.fetchedAt, chart,
                } } }));
            }
            return fixture(route);
        });
        await page.goto(`${base}/v10?view=research&ticker=AAPL&market=US`, { waitUntil: 'domcontentloaded' });
        const chart = page.locator('#research-price-chart');
        const slider = chart.getByRole('slider');
        const status = chart.getByTestId('v9-chart-measurement');
        const measure = chart.getByRole('button', { name: 'Measure', exact: true });
        await measure.press('Enter');
        assert.ok(await slider.evaluate(node => document.activeElement === node));
        assert.equal(await slider.getAttribute('aria-describedby'), await status.getAttribute('id'));
        assert.match(await status.innerText(), /Enter or Space/);
        assert.match(await slider.getAttribute('aria-valuetext'), /2026-09-11/);
        await page.keyboard.press('Enter');
        await page.keyboard.press('Space');
        assert.match(await status.innerText(), /Start: 2026-09-11/);
        await page.keyboard.press('ArrowLeft');
        assert.match(await slider.getAttribute('aria-valuetext'), /2026-09-10/);
        await page.keyboard.press('Home');
        await page.keyboard.press('Space');
        const result = await status.innerText();
        assert.match(result, /2026-09-09 → 2026-09-11/);
        assert.match(result, /\+10\.00%/);
        assert.match(result, /3 returned observations/);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
        await page.keyboard.press('Escape');
        assert.equal(await status.count(), 0);
        await page.keyboard.press('Shift+ArrowRight');
        assert.match(await status.innerText(), /2026-09-09 → 2026-09-10/);
        await page.keyboard.press('Escape');
        await measure.press('Enter');
        await page.keyboard.press('Space');
        await page.keyboard.press('Escape');
        assert.equal(await status.count(), 0);
        assert.equal(await slider.getAttribute('aria-describedby'), null);
        await chart.getByRole('button', { name: 'Chart ranges and downloads' }).click();
        await chart.getByRole('button', { name: '5Y', exact: true }).click();
        const png = chart.getByRole('button', { name: 'Download PNG' });
        assert.ok(await png.isDisabled(), 'wait for the requested history before exporting');
        await measure.press('Enter');
        await page.keyboard.press('Home');
        await page.keyboard.press('Enter');
        await page.keyboard.press('End');
        await page.keyboard.press('Enter');
        assert.match(await status.innerText(), /2026-09-09 → 2026-09-11/);
        release();
        await chart.locator('svg[role="slider"][aria-valuemax="4"]').waitFor();
        assert.match(await status.innerText(), /2026-09-09 → 2026-09-11/);
        assert.match(await slider.getAttribute('aria-valuetext'), /2026-09-11/);
        await page.keyboard.press('Home');
        await page.keyboard.press('ArrowRight');
        assert.equal(await slider.getAttribute('aria-valuenow'), '1');
        await page.keyboard.press('ArrowRight');
        assert.equal(await slider.getAttribute('aria-valuenow'), '2');
        await page.keyboard.press('Escape');
        await chart.getByRole('button', { name: /Daily prices/ }).press('Enter');
        const current = chart.locator('tbody tr[aria-current="true"]');
        await slider.press('Home');
        assert.equal(await current.count(), 1);
        assert.equal(await current.evaluate(row => row.sectionRowIndex), 4);
        await slider.press('ArrowRight');
        assert.equal(await current.evaluate(row => row.sectionRowIndex), 3);
        await slider.press('ArrowRight');
        assert.match(await current.innerText(), /2026-09-09/);
        await slider.locator('[data-volume-point="2"]').waitFor();
        const newest = chart.locator('tbody tr').first();
        if (width === 375) await newest.tap();
        else await newest.hover();
        assert.equal(await slider.getAttribute('aria-valuenow'), '4');
        await page.mouse.move(0, 0);
        const full = chart.getByRole('button', { name: 'Full screen', exact: true });
        const dialog = page.getByRole('dialog', { name: 'AAPL share price' });
        await full.press('Enter');
        await dialog.waitFor();
        assert.ok(await dialog.evaluate(el => el.matches(':modal') && el.contains(document.activeElement)
            && el.clientWidth >= innerWidth - 24 && el.clientHeight >= innerHeight - 24 && el.scrollWidth <= el.clientWidth + 1));
        await slider.press('End');
        await slider.press('Shift+ArrowLeft');
        assert.match(await status.innerText(), /2026-09-10 → 2026-09-11/);
        await page.keyboard.press('Escape');
        assert.ok(await dialog.isVisible(), 'Escape clears the measurement first');
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
        assert.ok(await full.evaluate(node => document.activeElement === node));
        await full.press('Enter');
        await dialog.getByRole('button', { name: 'Exit full screen' }).click();
        await dialog.waitFor({ state: 'detached' });
        assert.equal(await slider.getAttribute('aria-valuemax'), '4');
        const [download] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), png.click()]);
        assert.equal(download.suggestedFilename(), 'AAPL-price-chart.png');
        const bytes = await readFile(await download.path());
        assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a');
        assert.ok(bytes.readUInt32BE(16) >= 1600 && bytes.readUInt32BE(20) > 0);
        await chart.getByRole('button', { name: 'Volume bars' }).click();
        await chart.getByRole('button', { name: '1M', exact: true }).click();
        const microsoft = width >= 1024 ? page.locator('aside').getByRole('button', { name: /MSFT.*US/ })
            : page.getByRole('group', { name: 'Quick tickers' }).getByRole('button', { name: 'US MSFT' });
        await microsoft.click();
        await page.waitForURL(url => url.searchParams.get('ticker') === 'MSFT');
        await chart.getByRole('slider', { name: /Price history over 1M/ }).waitFor();
        assert.equal(await chart.getByTestId('v9-volume-histogram').count(), 0);
        await chart.getByRole('button', { name: 'Chart ranges and downloads' }).click();
        await chart.getByRole('button', { name: 'Reset view' }).click();
        await chart.getByRole('slider', { name: /Price history over 3M/ }).waitFor();
        await chart.getByTestId('v9-volume-histogram').waitFor();
        await page.goto(`${base}/v10?view=research&ticker=AAPL&market=US&overlay=MSFT`, { waitUntil: 'domcontentloaded' });
        await chart.getByTestId('v9-peer-overlay-line-MSFT').waitFor();
        await slider.press('Home');
        assert.match(await slider.getAttribute('aria-valuetext'), /MSFT unavailable for this date/);
        assert.equal(await slider.locator('[data-peer-point]').count(), 0);
        await slider.press('ArrowRight');
        await slider.locator('[data-peer-point="MSFT"]').waitFor();
        assert.match(await slider.getAttribute('aria-valuetext'), /MSFT \+0\.0%/);
        assert.equal(await measure.count(), 0);
        assert.deepEqual(errors, []);
        await page.close();
        console.log(`PASS V10 Research measurement, synchronized inspection, full screen, PNG and view reuse at ${width}px`);
    }
} finally {
    await browser.close();
}
