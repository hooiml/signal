import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { bursaAnnualFixture } from './qa/v1069-fixture.mjs';
import { bursaHistoryFixture } from './qa/v10100-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin) && new URL(origin).origin === origin,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const output = '.tmp/v10100';
await mkdir(output, { recursive: true });

async function check(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        serviceWorkers: 'block', reducedMotion: 'reduce', hasTouch: width < 600 });
    page.setDefaultTimeout(12000);
    const errors = [], reads = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('requestfailed', request => {
        const url = new URL(request.url());
        const reason = request.failure()?.errorText;
        // Next can cancel speculative route reads when the visible links change.
        if (url.origin === origin && url.pathname === '/v10' && url.searchParams.has('_rsc')
            && reason === 'net::ERR_ABORTED') return;
        errors.push(reason + ' ' + url.href);
    });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    await page.addInitScript(value => {
        localStorage.setItem('signal-v8-theme-v1', value);
        localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format());
    }, theme);
    const platform = v9PlatformReadFixture(origin);
    const now = Date.now();
    let scenario = 'banks';
    await page.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin !== origin) return route.abort();
        if (/^\/api\/research\/(discovery|quotes|search|watchlist)/.test(url.pathname)) errors.push(url.href);
        if (!url.pathname.startsWith('/api/research/symbol/')) return platform(route);
        if (request.method() !== 'GET' || url.search !== '?market=MY&benchmark=defer') errors.push(url.href);
        const code = url.pathname.split('/').at(-1);
        reads.push(code);
        const json = scenario === 'single' ? bursaAnnualFixture(code, now) : bursaHistoryFixture(code, now);
        if (scenario === 'gap' && code === '1295') json.data.fundamentals.history.splice(1);
        return route.fulfill({ json });
    });
    await page.goto(origin + '/v10?view=discover&market=MY&discover=malaysia', { waitUntil: 'networkidle' });
    const region = page.getByRole('region', { name: 'Malaysian listings' });
    const sector = region.getByRole('combobox', { name: 'Browse by sector' });
    const report = region.getByRole('region', { name: 'Annual financials' });
    const year = report.getByRole('combobox', { name: 'Shared year end' });
    const table = report.getByRole('table');
    const compare = region.getByRole('button', { name: 'Compare in MYR' });
    const refresh = region.getByRole('button', { name: 'Refresh comparison' });
    const capture = async name => {
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        assert.ok(await region.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
        assert.ok(await report.evaluate(el => [el, ...el.querySelectorAll('div, select, table, th, td')]
            .every(node => node.scrollWidth <= node.clientWidth + 1)));
        if (await year.count()) {
            const label = await report.locator('label[for="bursa-year"]').boundingBox();
            const select = await year.boundingBox();
            assert.ok(select.height >= 42);
            assert.ok(select.y >= label.y + label.height + 6 || (select.x >= label.x + label.width + 10
                && Math.abs(select.y + select.height / 2 - label.y - label.height / 2) <= 2));
        }
        await page.screenshot({ path: `${output}/${width}-${theme}-${name}.png`, fullPage: true });
    };

    await sector.selectOption({ label: 'Financial Services' });
    await compare.press('Enter');
    await report.getByText(/1155 2025-12-31.*1295 2025-06-30/).waitFor();
    await report.getByText(/Year ended 2024-12-31/).waitFor();
    assert.deepEqual(reads.splice(0).sort(), ['1155', '1295']);
    assert.deepEqual(await year.locator('option').allTextContents(),
        ['2024-12-31 · Latest comparable', '2023-12-31', '2022-12-31']);
    assert.match(await table.innerText(), /MYR 5 million.*MYR -1 million/);
    assert.doesNotMatch(await table.innerText(), /debt|operating margin/i);
    await year.press('ArrowDown');
    await report.getByText(/Year ended 2023-12-31/).waitFor();
    assert.ok(await year.evaluate(el => el === document.activeElement));
    assert.match(await table.innerText(), /MYR 4 million.*MYR 0/);
    await report.getByText(/1 of 2 measures comparable/).waitFor();
    await table.getByRole('row').filter({ hasText: /Revenue growth.*Unavailable/ }).waitFor();
    await capture('older-bank');
    await year.press('Home');
    await report.getByText(/Year ended 2024-12-31/).waitFor();
    await year.selectOption('2022-12-31');
    await table.getByRole('row').filter({ hasText: /Net income.*MYR 3 million.*MYR 1 million/ }).waitFor();
    assert.equal(await sector.inputValue(), 'Financial Services');
    await table.getByRole('row').filter({ hasText: /1155.*1295/ }).waitFor();
    assert.deepEqual(reads, []);
    await refresh.click();
    await report.getByText(/Year ended 2024-12-31/).waitFor();
    assert.deepEqual(reads.splice(0).sort(), ['1155', '1295']);
    scenario = 'gap';
    await refresh.click();
    await report.getByText(/Fiscal year ends differ/).waitFor();
    assert.equal(await table.count(), 0);
    assert.equal(await year.count(), 0);
    assert.deepEqual(reads.splice(0).sort(), ['1155', '1295']);
    await capture('no-overlap');

    scenario = 'telecom';
    await sector.selectOption({ label: 'Telecommunications & Media' });
    await compare.click();
    await report.getByText(/Year ended 2025-12-31/).waitFor();
    assert.deepEqual(reads.splice(0).sort(), ['6012', '6947']);
    await year.selectOption('2024-12-31');
    await table.getByRole('row').filter({ hasText: /Debt \/ cash.*0\.50×.*1\.50×/ }).waitFor();
    await report.locator('summary').press('Enter');
    await report.getByText(/Debt \/ cash divides/).waitFor();
    await capture('telecom');
    assert.deepEqual(reads, []);
    scenario = 'single';
    await sector.selectOption({ label: 'Utilities' });
    await compare.click();
    await report.getByText(/3 of 3 measures comparable.*2024-12-31/).waitFor();
    assert.equal(await year.count(), 0);
    assert.deepEqual(reads.splice(0).sort(), ['5347', '6742']);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS V10.100 ${width} ${theme} · bank and telecom years, keyboard, refresh, gaps and single year`);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) await check(browser, width, theme);
} finally {
    await browser.close();
}
