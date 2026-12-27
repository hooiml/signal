import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { chartFixture } from './harness/v1024-risk-fixture.mjs';
import { bursaFixture } from './qa/v1056-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin) && new URL(origin).origin === origin,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const output = '.tmp/v10117';
await mkdir(output, { recursive: true });

async function check(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        serviceWorkers: 'block', reducedMotion: 'reduce', hasTouch: width < 600 });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    page.on('requestfailed', request => {
        const url = new URL(request.url());
        if (url.origin === origin && ['/v10', '/v9'].includes(url.pathname) && url.searchParams.has('_rsc')
            && request.failure()?.errorText === 'net::ERR_ABORTED') return;
        errors.push(request.url());
    });
    await page.addInitScript(value => {
        localStorage.setItem('signal-v8-theme-v1', value);
        localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format());
    }, theme);
    const fixture = v9PlatformReadFixture(origin);
    const listing = bursaFixture('1155', Date.now());
    const points = chartFixture('1155').data.chart.points;
    listing.data.chart.points = points;
    const rows = points.map(({ time, close }) => ({ date: time, values: [close / 25] }));
    rows[3].values = [null];
    let reads = 0;
    let release;
    const pending = new Promise(resolve => { release = resolve; });
    await page.route('**/*', async route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin !== origin) {
            errors.push(url.origin);
            return route.abort();
        }
        if (url.pathname === '/api/research/symbol/1155') return route.fulfill({ json: listing });
        if (url.pathname !== '/api/signals/malaysia-trends') return fixture(route);
        if (request.method() !== 'GET' || url.search !== '?source=fx') errors.push(url.href);
        if (++reads === 1) {
            await pending;
            return route.fulfill({ json: { source: 'opr', rows } });
        }
        return route.fulfill({ json: { source: 'fx', rows: reads === 2 ? rows : rows.slice(0, 2) } });
    });
    const query = '?view=research&market=MY&ticker=1155&tab=overview';
    const chart = page.getByRole('region', { name: 'Security price and key metrics' });
    const toggle = chart.locator('summary').filter({ hasText: 'Compare with USD/MYR' });
    const panel = toggle.locator('..');
    await page.goto(origin + '/v10' + query, { waitUntil: 'networkidle' });
    await toggle.waitFor();
    assert.equal(await panel.evaluate(el => el.open), false);
    assert.equal(reads, 0);
    await toggle.press('Enter');
    await panel.getByText('Loading USD/MYR…').waitFor();
    release();
    await panel.getByRole('button', { name: 'Try again' }).press('Enter');
    await panel.getByText(/22 matched changes.*2026-08-03 to 2026-09-04/).waitFor();
    await panel.getByText('Pearson correlation · 1.00').waitFor();
    assert.equal(await panel.getByRole('img').locator('rect').count(), 44);
    await panel.locator('summary').filter({ hasText: 'Matched changes' }).press('Space');
    const table = panel.getByRole('table');
    await table.waitFor();
    assert.equal(await table.locator('tbody tr').count(), 22);
    assert.deepEqual(await table.locator('tbody tr').first().locator('td').allTextContents(), ['+2%', '+2%']);
    assert.doesNotMatch(await table.textContent(), /2026-08-06/);
    await panel.locator('summary').filter({ hasText: '2 intervals skipped' }).press('Enter');
    await panel.getByText(/2026-08-06.*USD\/MYR/).waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('html').getAttribute('data-v8-theme') ?? 'light', theme);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert.ok(await panel.evaluate(el => [el, ...el.querySelectorAll('figure, summary, div, table, th, td')]
        .every(node => node.scrollWidth <= node.clientWidth + 1)));
    const plot = await panel.locator('figure').boundingBox();
    const control = await panel.locator('summary').nth(1).boundingBox();
    assert.ok(control.height >= 42 && control.y >= plot.y + plot.height - 1);
    await panel.screenshot({ path: `${output}/${width}-${theme}.png` });
    await toggle.press('Enter');
    await toggle.press('Space');
    await table.waitFor();
    assert.equal(reads, 2);
    if (width === 375 && theme === 'light') {
        await page.reload({ waitUntil: 'networkidle' });
        await toggle.click();
        await panel.getByText(/At least 20 matched changes/).waitFor();
        assert.equal(reads, 3);
        for (const path of ['/v9' + query, '/v10?view=research&market=US&ticker=AAPL&tab=overview']) {
            await page.goto(origin + path, { waitUntil: 'networkidle' });
            await chart.waitFor();
            assert.equal(await toggle.count(), 0);
            assert.equal(reads, 3);
        }
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS V10.117 ${width} ${theme} · on-demand FX, retry, gaps, chart, table and keyboard`);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) await check(browser, width, theme);
} finally {
    await browser.close();
}
