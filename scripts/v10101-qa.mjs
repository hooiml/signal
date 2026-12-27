import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { bankSnapshot, deviceTime, serverTime } from './qa/v10101-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin) && new URL(origin).origin === origin,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const output = '.tmp/v10101';
await mkdir(output, { recursive: true });

async function check(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        serviceWorkers: 'block', reducedMotion: 'reduce', hasTouch: width < 600 });
    page.setDefaultTimeout(12000);
    const errors = [], reads = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('requestfailed', request => {
        const url = new URL(request.url()), reason = request.failure()?.errorText;
        if (url.origin === origin && url.pathname === '/v10' && url.searchParams.has('_rsc')
            && reason === 'net::ERR_ABORTED') return;
        errors.push(reason + ' ' + url.href);
    });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    await page.clock.install({ time: new Date(deviceTime) });
    await page.addInitScript(value => {
        localStorage.setItem('signal-v8-theme-v1', value);
        localStorage.setItem('signal-v9-daily-brief-day', '2026-12-28');
    }, theme);
    const platform = v9PlatformReadFixture(origin);
    let scenario = 'smoke', fetched;
    await page.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) reads.push(url.pathname);
        if (!url.pathname.startsWith('/api/research/symbol/')) return platform(route);
        if (request.method() !== 'GET' || url.search !== '?market=MY&benchmark=defer') errors.push(url.href);
        const code = url.pathname.split('/').at(-1);
        const json = bankSnapshot(code, fetched);
        if (scenario === 'expiring') {
            const remaining = code === '1155' ? 60_000 : 90_000;
            json.data.quote.observedAt = new Date(fetched - 4 * 86_400_000 + remaining).toISOString();
        }
        return route.fulfill({ json });
    });
    await page.goto(origin + '/v10?view=discover&market=MY&discover=malaysia', { waitUntil: 'networkidle' });
    const region = page.getByRole('region', { name: 'Malaysian listings' });
    const sector = region.getByRole('combobox', { name: 'Browse by sector' });
    const year = region.getByRole('combobox', { name: 'Shared year end' });
    const income = region.getByRole('row').filter({ hasText: 'Net income' });
    const prices = region.getByRole('list', { name: 'Open in Research' }).getByText(/^MYR /);
    const refresh = region.getByRole('button', { name: 'Refresh comparison' });
    const status = region.locator('#bursa-status');
    const pairRead = () => assert.deepEqual(reads.splice(0).sort(), ['/api/research/symbol/1155', '/api/research/symbol/1295']);
    const capture = async name => {
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        assert.ok(await region.evaluate(el => [el, ...el.querySelectorAll('#bursa-status, select, table, th, td')]
            .every(node => node.scrollWidth <= node.clientWidth + 1)));
        const message = await status.boundingBox();
        const listings = await region.getByRole('list', { name: 'Open in Research' }).boundingBox();
        assert.ok(message.y + message.height <= listings.y + 1);
        await page.screenshot({ path: `${output}/${width}-${theme}-${name}.png`, fullPage: true });
    };

    reads.length = 0;
    await sector.selectOption({ label: 'Financial Services' });
    await region.getByRole('button', { name: 'Compare in MYR' }).press('Enter');
    await status.filter({ hasText: /2026-12-24 MYT/ }).waitFor();
    pairRead();
    assert.deepEqual(await prices.allTextContents(), ['MYR 10.10', 'MYR 4.52']);
    assert.deepEqual(await year.locator('option').allTextContents(),
        ['2025-12-31 · Latest comparable', '2024-12-31', '2023-12-31']);
    assert.match(await income.innerText(), /MYR 6 million.*MYR -2 million/);
    await year.press('ArrowDown');
    await income.filter({ hasText: /MYR 5 million.*MYR -1 million/ }).waitFor();
    await capture('skew');
    assert.deepEqual(reads, []);

    scenario = 'expiring';
    fetched = await page.evaluate(() => Date.now()) + (serverTime - deviceTime);
    await refresh.click();
    await region.getByText(/^Observed 00:/).first().waitFor();
    pairRead();
    assert.equal(await prices.count(), 2);
    await year.selectOption('2023-12-31');
    await page.clock.fastForward(61_000);
    await status.filter({ hasText: /Prices have expired/ }).waitFor();
    assert.equal(await prices.count(), 0);
    assert.equal(await year.inputValue(), '2023-12-31');
    assert.match(await income.innerText(), /MYR 4 million.*MYR 0/);
    await year.selectOption('2024-12-31');
    await income.filter({ hasText: /MYR 5 million.*MYR -1 million/ }).waitFor();
    await capture('expired');
    assert.deepEqual(reads, []);

    scenario = 'future';
    fetched = await page.evaluate(() => Date.now()) + 300_000;
    await refresh.click();
    await status.filter({ hasText: /device clock/ }).waitFor();
    pairRead();
    assert.equal(await prices.count(), 0);
    assert.equal(await year.count(), 0);
    await capture('clock');
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS V10.101 ${width} ${theme} · skew, local year changes, expiry and invalid clock`);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) await check(browser, width, theme);
} finally {
    await browser.close();
}
