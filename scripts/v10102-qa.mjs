import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { scanFixture } from './harness/v10102-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) && new URL(base).origin === base,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const output = '.tmp/v10102';
await mkdir(output, { recursive: true });

async function check(browser, width, theme) {
    const phone = width === 375;
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        serviceWorkers: 'block', reducedMotion: 'reduce', hasTouch: phone, locale: 'en-US' });
    page.setDefaultTimeout(12000);
    const errors = [], reads = [];
    const { scan, snapshot } = scanFixture();
    await page.clock.setFixedTime(new Date(scan.data.generatedAt));
    await page.addInitScript(value => {
        localStorage.setItem('signal-v8-theme-v1', value);
        localStorage.setItem('signal-v9-daily-brief-day', '2026-12-25');
    }, theme);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    page.on('requestfailed', request => {
        const url = new URL(request.url());
        if (url.pathname === '/v10' && url.searchParams.has('_rsc') && request.failure()?.errorText === 'net::ERR_ABORTED') return;
        errors.push(request.url());
    });
    const platform = v9PlatformReadFixture(base);
    let scenario = 'match';
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== base) return route.abort();
        if (/^\/api\/research\/(symbol|chart|discovery|quotes)\b/.test(url.pathname)) reads.push(url.pathname);
        if (url.pathname === '/api/research/discovery') return route.fulfill({ json: scan });
        if (url.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true,
            data: { generatedAt: scan.data.generatedAt, rangeDays: 30, timezone: 'UTC', events: [], macroEvents: [], warnings: [] } } });
        if (url.pathname !== '/api/research/symbol/AAPL') return platform(route);
        const json = structuredClone(snapshot);
        if (scenario === 'newer') json.data.quote.observedAt = '2026-12-24T21:15:00.000Z';
        if (scenario === 'missing') json.data.chart.points.splice(-64, 1);
        if (scenario === 'interior') {
            json.data.chart.points.splice(-54, 1);
            Object.assign(json.data.chart.points.at(-1), { low: 500.85, close: 500.85 });
        }
        return route.fulfill({ json });
    });

    const start = base + '/v10?view=discover&market=US&discover=trending&sector=Technology&lowRisk=1';
    const activate = control => phone ? control.tap() : control.press('Enter');
    const row = page.locator('[data-scan-row="AAPL"]');
    const chart = page.locator('#research-price-chart');
    const details = chart.getByTestId('scan-dates');
    const slider = chart.getByRole('slider', { name: /Price history over 3M/ });
    const matchButton = details.getByRole('button', { name: 'Match scan dates' });
    const open = async () => {
        await page.goto(start, { waitUntil: 'networkidle' });
        assert.equal(await row.getAttribute('value'), '1');
        if (phone) {
            await activate(row.getByRole('button', { name: 'Preview AAPL' }));
            await activate(page.getByRole('button', { name: /Open full research/ }));
        } else await activate(row.getByRole('button', { name: 'Open AAPL research' }));
        await page.locator('[data-research-scan]').getByText(/Discover scan/).waitFor();
        await slider.waitFor();
        await details.waitFor();
    };
    const capture = async label => {
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.ok(await details.evaluate(el => {
            const parent = el.parentElement.getBoundingClientRect(), rect = el.getBoundingClientRect();
            const button = el.querySelector('button')?.getBoundingClientRect(), text = el.querySelector('span').getBoundingClientRect();
            return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                && rect.left >= parent.left && rect.right <= parent.right && text.right <= rect.right + 1
                && (!button || (button.right <= text.left || button.bottom <= text.top));
        }), 'Scan button and prices must fit without overlap.');
        await chart.screenshot({ path: output + '/' + width + '-' + theme + '-' + label + '.png' });
    };
    await open();
    const researchUrl = page.url();
    assert.doesNotMatch(researchUrl, /33\.7|374\.7|500\.95/);
    assert.match(await chart.innerText(), /\+27\.37%/);
    assert.equal(await slider.getAttribute('aria-valuemax'), '65');
    const before = reads.length;
    await activate(matchButton);
    await details.getByText(/2026-09-25 close/).waitFor();
    assert.match(await details.innerText(), /Latest session provisional/);
    assert.doesNotMatch(await details.innerText(), /Chart price/, 'Identical displayed prices should appear only once');
    assert.match(await details.innerText(), /Scan \+33\.7%.*2026-09-25 close USD 374\.74.*2026-12-24 quote USD 500\.95/s);
    assert.match(await chart.innerText(), /\+33\.68%/);
    assert.equal(await slider.getAttribute('aria-valuemax'), '63');
    await capture('matched');
    await slider.press('Home');
    assert.match(await slider.getAttribute('aria-valuetext'), /2026-09-25, USD 374\.74/);
    await activate(details.getByRole('button', { name: 'Use usual 3M' }));
    await matchButton.waitFor();
    assert.equal(await slider.getAttribute('aria-valuemax'), '65');
    assert.match(await chart.innerText(), /\+27\.37%/);
    await capture('usual');
    assert.equal(reads.length, before, 'Chart date changes must reuse the loaded snapshot.');
    await activate(page.getByRole('link', { name: 'Return to filtered scan' }));
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Preview AAPL');
    assert.equal(await row.getAttribute('value'), '1');
    for (const [key, value] of Object.entries({ sector: 'Technology', lowRisk: '1', scanRow: 'AAPL' })) {
        assert.equal(new URL(page.url()).searchParams.get(key), value);
    }
    if (phone && theme === 'light') {
        scenario = 'interior';
        await open();
        await activate(matchButton);
        assert.match(await details.innerText(), /Scan \+33\.7%.*quote USD 500\.95.*Chart price USD 500\.85/s);
        assert.equal(await slider.getAttribute('aria-valuemax'), '62');
        await slider.press('Home');
        assert.match(await slider.getAttribute('aria-valuetext'), /2026-09-25, USD 374\.74/);
        await capture(scenario);
        for (const [state, reason] of [['newer', /newer price/], ['missing', /2026-09-25 starting close is missing/]]) {
            scenario = state;
            await open();
            assert.match(await details.innerText(), reason);
            assert.equal(await matchButton.count(), 0);
            assert.equal(await slider.getAttribute('aria-valuemax'), '65');
            await capture(state);
        }
        scenario = 'match';
        await page.goto(researchUrl + '&startClose=374.74&momentum3MonthPercent=33.7', { waitUntil: 'networkidle' });
        await slider.waitFor();
        assert.equal(await details.count(), 0);
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log('Passed V10.102', width, theme);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) await check(browser, width, theme);
} finally { await browser.close(); }
