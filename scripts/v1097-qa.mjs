import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { cashFixture } from './harness/v1083-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) && new URL(base).origin === base,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const out = '.tmp/v1097';
await mkdir(out, { recursive: true });

async function run(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: width <= 375, serviceWorkers: 'block', reducedMotion: 'reduce', locale: 'en-US' });
    page.setDefaultTimeout(12000);
    const errors = [], reads = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('requestfailed', request => {
        if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
    });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
    const platform = v9PlatformReadFixture(base);
    let state = 'loss';
    await page.route('**/*', route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== base) return route.abort();
        if (url.pathname !== '/api/research/symbol/AAPL') return platform(route);
        reads.push(request.method());
        const json = cashFixture(new Date().toISOString(), state);
        const q = json.data.quarterly;
        if (state === 'zero') {
            q.operatingCashYtd.value = 36;
            q.cashComparison.currentNetIncome = 0;
        }
        if (state === 'shorter') q.prior.end = '2024-12-30';
        return route.fulfill({ json });
    });
    const panel = page.getByRole('region', { name: 'Latest reported quarter', exact: true });
    const comparison = panel.getByRole('region', { name: 'Cash flow and earnings' });
    const summary = comparison.locator('summary');
    const gap = comparison.getByText('Gap change · $104 − (-$9) = $113', { exact: true });
    const ratios = comparison.getByRole('row', { name: /Cash flow ÷ net income/ }).getByRole('cell');
    const capture = async label => {
        assert.ok(await comparison.evaluate(el => {
            const outer = el.parentElement.getBoundingClientRect();
            const box = el.getBoundingClientRect();
            // Chromium retains layout rectangles for descendants of closed details.
            const items = [...el.querySelectorAll('p, summary, table')].filter(node => node.checkVisibility());
            return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                && box.left >= outer.left - 1 && box.right <= outer.right + 1
                && items.every((node, i) => {
                    const rect = node.getBoundingClientRect();
                    return node.scrollWidth <= node.clientWidth + 1 && rect.left >= box.left - 1 && rect.right <= box.right + 1
                        && (!i || rect.top >= items[i - 1].getBoundingClientRect().bottom - 1)
                        && (!node.matches('summary') || rect.height >= 43);
                });
        }), `Cash comparison geometry at ${width}px in ${theme} · ${label}`);
        await comparison.screenshot({ path: `${out}/${width}-${theme}-${label}.png` });
    };
    await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
    await comparison.getByText('Opposite directions · Compared with a year ago, operating cash flow rose by $55 while net income fell by $58.', { exact: true }).waitFor();
    assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
    assert.deepEqual(await ratios.allTextContents(), ['Unavailable', '80%']);
    assert.equal(await summary.innerText(), 'Gap rose by $113 · Calculation');
    assert.equal(await gap.isVisible(), false);
    await capture('closed');
    if (width <= 375) await summary.tap();
    else await summary.press('Enter');
    await gap.waitFor();
    await comparison.getByText('Current gap · $91 − (-$13) = $104', { exact: true }).waitFor();
    await comparison.getByText('Net income change · -$13 − $45 = -$58', { exact: true }).waitFor();
    await capture('open');
    await summary.press('Space');
    await gap.waitFor({ state: 'hidden' });
    assert.ok(await summary.evaluate(el => el === document.activeElement));
    assert.deepEqual(reads, ['GET']);

    state = 'zero';
    await page.reload({ waitUntil: 'domcontentloaded' });
    await comparison.getByText('Compared with a year ago, operating cash flow was unchanged and net income fell by $45.', { exact: true }).waitFor();
    assert.deepEqual(await ratios.allTextContents(), ['Unavailable', '80%']);
    assert.equal(await comparison.getByText(/Opposite directions/).count(), 0);
    state = 'shorter';
    await page.reload({ waitUntil: 'domcontentloaded' });
    await comparison.getByText(/periods of equal length/).waitFor();
    assert.equal(await summary.count(), 0);
    assert.ok(await comparison.getByRole('table').isVisible());
    state = 'quarter-only';
    await page.reload({ waitUntil: 'domcontentloaded' });
    await panel.getByText(/could not be matched/).waitFor();
    assert.equal(await comparison.count(), 0);
    assert.deepEqual(reads, ['GET', 'GET', 'GET', 'GET']);
    assert.deepEqual(errors, []);
    await page.close();
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.97 guest cash and net income comparison browser checks passed.');
} finally {
    await browser.close();
}
