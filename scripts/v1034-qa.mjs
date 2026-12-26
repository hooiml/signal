import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { researchSnapshotFixture } from './harness/research-read-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(origin);
assert.ok(url.origin === origin && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname));
const output = '.tmp/v1034';
await mkdir(output, { recursive: true });
const snapshot = structuredClone(researchSnapshotFixture);
snapshot.data.chart.points = [100, 105, 110].map((close, index) => ({
    time: ['2026-09-09', '2026-09-10', '2026-09-11'][index],
    open: close, high: close, low: close, close, volume: 1000,
    ma50: null, ma200: null, ema20: null, ema50: null, sma200: null, averageVolume20: null,
    rsi14: null, macd: null, macdSignal: null, macdHistogram: null, atr14: null, atrPercent14: null,
    anchoredVwap: null, adx14: null, plusDi14: null, minusDi14: null, supertrend: null, supertrendDirection: null,
}));

async function checkChart(page, name) {
    await page.goto(origin + '/v10?view=research&ticker=AAPL&market=US', { waitUntil: 'domcontentloaded' });
    const chart = page.locator('#research-price-chart');
    const tools = chart.getByRole('button', { name: 'Chart ranges and downloads' });
    const remember = chart.getByRole('checkbox', { name: 'Remember chart view in this browser' });
    const peers = chart.getByRole('group', { name: 'Overlay peer comparison' });
    const histogram = chart.getByTestId('v9-volume-histogram');
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('signal-v10-chart-view-v1')));
    await histogram.waitFor();
    await tools.click();
    assert.equal(await remember.isChecked(), false);
    await chart.getByRole('button', { name: '1M', exact: true }).click();
    await chart.getByRole('button', { name: /Compare$/ }).click();
    await peers.waitFor();
    assert.equal(await stored(), null);
    await remember.press('Space');
    await chart.getByRole('button', { name: 'Volume bars' }).click();
    assert.deepEqual(await stored(), { range: '1M', volume: false, compare: true });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await chart.getByRole('slider', { name: /Price history over 1M/ }).waitFor();
    await peers.waitFor();
    assert.equal(await histogram.count(), 0);
    assert.equal(await peers.locator('button[aria-pressed=true]').count(), 0);
    await tools.click();
    assert.ok(await remember.isChecked());
    assert.ok(await chart.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await chart.screenshot({ path: output + '/' + name + '-chart.png' });
    await chart.getByRole('button', { name: 'Reset view' }).click();
    await chart.getByRole('slider', { name: /Price history over 3M/ }).waitFor();
    await histogram.waitFor();
    assert.equal(await peers.isVisible(), false);
    assert.equal(await remember.isChecked(), false);
    assert.equal(await stored(), null);
}

async function checkWidgets(page, name) {
    await page.goto(origin + '/v10?market=US&mode=standard&enableSocial=true', { waitUntil: 'domcontentloaded' });
    const events = page.getByRole('region', { name: 'Next big events' });
    const checks = page.getByRole('region', { name: 'Cross-Market Check', exact: true });
    const layout = page.getByRole('region', { name: 'Workspace layout' });
    const open = async () => {
        await page.getByRole('button', { name: 'Settings', exact: true }).click();
        await layout.locator('summary').press('Enter');
    };
    const close = () => page.getByRole('button', { name: 'Close settings' }).click();
    await events.waitFor();
    await checks.waitFor();
    await open();
    await layout.getByRole('checkbox', { name: 'Next big events' }).press('Space');
    await layout.getByRole('checkbox', { name: 'Cross-market checks' }).uncheck();
    assert.ok(await layout.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await layout.getByRole('group', { name: 'Market Pulse widgets' }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: output + '/' + name + '-settings.png' });
    await close();
    assert.equal(await events.count() + await checks.count(), 0);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('region', { name: 'CNN Fear & Greed' }).waitFor();
    assert.equal(await events.count() + await checks.count(), 0);
    await open();
    await layout.getByRole('button', { name: 'Layout 2', exact: true }).click();
    await close();
    await events.waitFor();
    await checks.waitFor();
    await open();
    await layout.getByRole('button', { name: 'Layout 1', exact: true }).click();
    await layout.getByRole('button', { name: 'Show all widgets' }).click();
    await close();
    await events.waitFor();
    await checks.waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('signal-v10-workspace-layouts-v1')), null);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375]) for (const colorScheme of ['light', 'dark']) {
        const name = width + '-' + colorScheme;
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme,
            hasTouch: width === 375, serviceWorkers: 'block' });
        page.setDefaultTimeout(12000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const fixture = v9PlatformReadFixture(origin);
        await page.route('**/*', async route => {
            const target = new URL(route.request().url());
            if (target.origin !== origin) return route.abort();
            if (target.pathname === '/api/research/symbol/AAPL') return route.fulfill({ json: snapshot });
            if (!await fulfillPulseCalendarRead(route)) await fixture(route);
        });
        await checkChart(page, name);
        await checkWidgets(page, name);
        assert.deepEqual(errors, []);
        await page.close();
        console.log('PASS V10 chart view and Market Pulse widgets at ' + name);
    }
} finally {
    await browser.close();
}
