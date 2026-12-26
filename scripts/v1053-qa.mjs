import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { isolatedSnapshot } from './harness/research-improvements-regression.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { fixture, rules } from './harness/v1053-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const output = '.tmp/v1053';
const { load } = isolatedSnapshot();
const { createResearchRecord } = load('src/lib/research/records.ts');
const apple = createResearchRecord({ symbol: 'AAPL', market: 'US', companyName: 'Fixture Apple' });
const screen = encodeURIComponent(JSON.stringify(rules));
const name = 'PrivateMarginTest';

async function run(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        serviceWorkers: 'block', reducedMotion: 'reduce', hasTouch: width < 600 });
    try {
        page.setDefaultTimeout(12000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(theme => {
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
            }).format());
        }, theme);
        const fallback = v9PlatformReadFixture(origin, { ownerWatchlist: () =>
            Response.json({ success: true, data: [apple], archivedSymbols: [] }) });
        let scans = 0;
        await page.route('**/*', route => {
            const request = route.request();
            const url = new URL(request.url());
            if (request.url().includes(name) || request.postData()?.includes(name)) errors.push('Private name sent');
            if (url.origin !== origin) return route.abort();
            if (url.pathname === '/api/research/discovery') {
                scans++;
                return route.fulfill({ json: fixture });
            }
            if (url.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true, data: {
                generatedAt: new Date().toISOString(), rangeDays: 90, timezone: 'UTC',
                events: [], macroEvents: [], warnings: [], discoveryEarnings: [],
            } } });
            return fallback(route);
        });
        await page.goto(origin + '/v10?view=discover&discover=trending&hideSaved=1&screen=' + screen, { waitUntil: 'networkidle' });
        const bar = page.getByTestId('discover-filter-bar');
        const button = name => bar.getByRole('button', { name, exact: true });
        const group = id => page.locator(`[data-scan-group="${id}"]`);
        const almost = page.getByTestId('almost-matched');
        const summary = almost.locator('summary');
        const rows = page.locator('[data-scan-row]');
        await page.locator('[data-scan-row="MSFT"]').waitFor();
        assert.equal(await almost.count(), 0, 'An unsaved filter must not enable almost matches');
        const before = scans;
        await button('Saved filters').click();
        await bar.getByLabel('Filter name').fill(name);
        await button('Save filters').click();
        await almost.waitFor();
        await button('Saved filters').click();
        assert.match(await summary.innerText(), /1 in Leaders · 1 unknown/);
        await summary.press('Enter');
        const preview = almost.getByRole('button', { name: /LLY.*Operating margin 18%.*20% minimum.*2 percentage points short/ });
        await preview.waitFor();
        assert.equal(await almost.locator('button').count(), 1);
        assert.doesNotMatch(await almost.innerText(), /AAPL|NVDA|CAT|MSFT|PrivateMarginTest/);
        assert.deepEqual(await rows.evaluateAll(items => items.map(el => [el.dataset.scanRow, el.value])), [['MSFT', 5]]);
        await almost.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        assert.ok(await almost.evaluate(el => [el, ...el.querySelectorAll('summary, button')].every(node =>
            node.scrollWidth <= node.clientWidth + 1) && document.documentElement.scrollWidth <= innerWidth + 1));
        await page.screenshot({ path: `${output}/${width}-${theme}.png` });
        const url = page.url();
        assert.ok(!url.includes(name));
        await page.keyboard.press('Tab');
        assert.ok(await preview.evaluate(el => document.activeElement === el));
        await page.keyboard.press('Enter');
        const drawer = page.getByTestId('discover-quick-peek-drawer');
        await drawer.getByRole('heading', { name: 'LLY', exact: true }).waitFor();
        await page.keyboard.press('Escape');
        await drawer.waitFor({ state: 'hidden' });
        assert.ok(await preview.evaluate(el => document.activeElement === el));
        assert.equal(page.url(), url);
        await group('contenders').click();
        await almost.getByRole('button', { name: /COST.*Score 73.*7 points short/ }).waitFor();
        assert.doesNotMatch(await almost.innerText(), /LLY/);
        await group('recovery').click();
        await almost.getByRole('button', { name: /IBM.*3 percentage points short/ }).waitFor();
        await group('leaders').click();
        await button('Reset all filters').click();
        await almost.waitFor({ state: 'detached' });
        await button('Saved filters').click();
        await button('Apply ' + name).click();
        await almost.waitFor();
        assert.equal(scans, before);
        await page.goto(origin + '/v10?view=discover&discover=early&earlyHideSaved=1&earlyScreen=' + screen);
        await summary.press('Space');
        await almost.getByRole('button', { name: /LLY.*2 percentage points short/ }).waitFor();
        await group('confirmed').click();
        await summary.filter({ hasText: /0 in Uptrend · 1 unknown/ }).waitFor();
        assert.equal(await almost.locator('button').count(), 0);
        await button('Saved filters').click();
        await button('Delete ' + name).click();
        await almost.waitFor({ state: 'detached' });
        assert.deepEqual(errors, []);
    } finally {
        await page.close();
    }
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.53 saved screens, keyboard preview, scope and overflow passed. Inspect ' + output + ' for layout.');
} finally {
    await browser.close();
}
