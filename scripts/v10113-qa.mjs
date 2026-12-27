import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { bursaHistoryFixture } from './qa/v10100-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin) && new URL(origin).origin === origin,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const output = '.tmp/v10113';
await mkdir(output, { recursive: true });

function fixture(code, scenario) {
    const response = bursaHistoryFixture(code, Date.now());
    const f = response.data.fundamentals;
    if (scenario === 'full') {
        f.history[0].reportingPeriod = f.reportingPeriod = '2025-12-31';
        f.history[0].annualNetIncome = f.annualNetIncome = code === '1155' ? 2_360_000 : 2_120_000;
    } else if (scenario === 'gap' && code === '1295') {
        f.history[2].annualNetIncome = null;
    } else if (scenario === 'no-base' && code === '1295') {
        for (const row of f.history.slice(1)) row.annualNetIncome = -100;
    }
    return response;
}

async function check(browser, width, theme) {
    const phone = width === 375;
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        serviceWorkers: 'block', reducedMotion: 'reduce', hasTouch: phone });
    page.setDefaultTimeout(12000);
    const errors = [], reads = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    page.on('requestfailed', request => {
        const url = new URL(request.url());
        if (url.origin === origin && url.pathname === '/v10' && url.searchParams.has('_rsc')
            && request.failure()?.errorText === 'net::ERR_ABORTED') return;
        errors.push(request.url());
    });
    await page.addInitScript(value => {
        localStorage.setItem('signal-v8-theme-v1', value);
        localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format());
    }, theme);
    const platform = v9PlatformReadFixture(origin);
    let scenario = 'full';
    await page.route('**/*', route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/research/symbol/')) return platform(route);
        const code = url.pathname.split('/').at(-1);
        if (request.method() !== 'GET' || url.search !== '?market=MY&benchmark=defer') errors.push(url.href);
        reads.push(code);
        return route.fulfill({ json: fixture(code, scenario) });
    });
    await page.goto(origin + '/v10?view=discover&market=MY&discover=malaysia', { waitUntil: 'networkidle' });
    const region = page.getByRole('region', { name: 'Malaysian listings' });
    const sector = region.getByRole('combobox', { name: 'Browse by sector' });
    const year = region.getByRole('combobox', { name: 'Shared year end' });
    const chart = region.getByRole('region', { name: 'Net income growth' });
    const buttons = chart.getByRole('button');
    const figures = chart.locator('[aria-live="polite"]');
    const refresh = region.getByRole('button', { name: 'Refresh comparison' });
    const capture = async () => {
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.ok(await chart.evaluate(el => {
            if (document.documentElement.scrollWidth > innerWidth + 1 ||
                [el, ...el.querySelectorAll('div, p, button, strong')].some(node => node.scrollWidth > node.clientWidth + 1)) return false;
            const plot = el.querySelector('svg')?.getBoundingClientRect();
            if (!plot) return true;
            const figures = el.querySelector('[aria-live]').getBoundingClientRect();
            return [...el.querySelectorAll('button')].every(button => {
                const box = button.getBoundingClientRect();
                const label = button.lastElementChild.getBoundingClientRect();
                return box.width >= 40 && box.height >= 44 && Math.abs(box.top - plot.top) <= 1
                    && Math.abs(box.bottom - plot.bottom) <= 1 && label.left >= box.left && label.right <= box.right
                    && label.top > box.bottom && label.bottom < figures.top;
            });
        }), 'Chart overflows or year labels overlap');
        await chart.screenshot({ path: `${output}/${width}-${theme}-${scenario}.png` });
    };

    await sector.selectOption({ label: 'Financial Services' });
    await region.getByRole('button', { name: 'Compare in MYR' }).press('Enter');
    await figures.getByText(/Index 118 · MYR 2,360,000/).waitFor();
    assert.match(await figures.innerText(), /Index 106 · MYR 2,120,000/);
    assert.equal(await buttons.count(), 5);
    assert.equal(await chart.locator('line').count(), 8);
    assert.deepEqual(reads.splice(0).sort(), ['1155', '1295']);
    await capture();
    const point = chart.getByRole('button', { name: /2023-12-31.*1155 MYR 4,000,000.*1295 MYR 0/ });
    if (phone) await point.locator('span').first().tap();
    else await point.press('Enter');
    await figures.getByText(/Index 0 · MYR 0/).waitFor();
    assert.equal(await point.getAttribute('aria-pressed'), 'true');
    if (!phone) assert.ok(await point.evaluate(el => el === document.activeElement));
    assert.equal(await year.inputValue(), '2025-12-31');
    await year.selectOption('2024-12-31');
    assert.equal(await point.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(reads, []);

    scenario = 'gap';
    await refresh.click();
    await chart.getByText(/Gaps mark/).waitFor();
    assert.match(await figures.innerText(), /Index -50 · MYR -1,000,000 \(loss\)/);
    assert.deepEqual(await buttons.allTextContents(), ['2021', '2022', '2024']);
    assert.equal(await chart.locator('line').count(), 2);
    assert.deepEqual(reads.splice(0).sort(), ['1155', '1295']);
    await capture();

    scenario = 'no-base';
    await refresh.click();
    await chart.getByText(/Growth needs a shared year/).waitFor();
    assert.equal(await buttons.count(), 0);
    await chart.locator('summary').press('Enter');
    await chart.getByText(/2021-12-31.*1295 MYR -100 \(loss\)/).waitFor();
    assert.deepEqual(reads.splice(0).sort(), ['1155', '1295']);
    await capture();
    await sector.selectOption({ label: 'Utilities' });
    assert.equal(await chart.count(), 0);
    assert.deepEqual(reads, []);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS V10.113 ${width} ${theme} · bank growth, MYR figures, loss, missing year and base`);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) await check(browser, width, theme);
} finally {
    await browser.close();
}
