import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { fixture, rules } from './harness/v1053-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to a bare loopback HTTP origin.');
const output = '.tmp/v1092';
const url = origin + '/v10?view=discover&discover=trending&screen=' + encodeURIComponent(JSON.stringify(rules));

async function run(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: width < 600, serviceWorkers: 'block', reducedMotion: 'reduce' });
    try {
        page.setDefaultTimeout(12000);
        const errors = [], requests = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        await page.addInitScript(theme => {
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
            }).format());
        }, theme);
        const fallback = v9PlatformReadFixture(origin);
        await page.route('**/*', route => {
            const target = new URL(route.request().url());
            if (target.origin !== origin) return route.abort();
            if (target.pathname.startsWith('/api/')) requests.push(target.href);
            if (target.pathname === '/api/research/discovery') return route.fulfill({ json: fixture });
            if (target.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true, data: {
                generatedAt: new Date().toISOString(), rangeDays: 90, timezone: 'UTC',
                events: [], macroEvents: [], warnings: [], discoveryEarnings: [],
            } } });
            return fallback(route);
        });
        await page.goto(url, { waitUntil: 'networkidle' });
        await page.locator('[data-scan-row="MSFT"]').waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        const bar = page.getByTestId('discover-filter-bar');
        const panel = page.getByTestId('limiting-filters');
        const summary = panel.locator('summary');
        const state = () => page.evaluate(() => ({
            url: location.href,
            saved: localStorage.getItem('signal-discover-filters-v1'),
            rows: [...document.querySelectorAll('[data-scan-row]')].map(row => [row.dataset.scanRow, row.value]),
        }));
        const before = await state();
        const reads = [...requests];
        assert.equal(before.saved, null);
        assert.deepEqual(before.rows, [['MSFT', 5]]);
        assert.match(await summary.innerText(), /2 more without Operating margin ≥ 20%.*1 unknown/);
        assert.equal(await panel.locator('details').evaluate(el => el.open), false);
        if (width < 600) await summary.tap();
        else await summary.press('Enter');
        const margin = panel.locator('[data-limiting-rule="minOperatingMargin"]');
        await margin.waitFor();
        assert.deepEqual(await panel.locator('[data-limiting-rule] > p').allInnerTexts(),
            ['Operating margin ≥ 20% · 2 more', 'Score ≥ 80 · 0 more']);
        assert.deepEqual(await panel.locator('button b').allInnerTexts(), ['AAPL', 'LLY']);
        assert.doesNotMatch(await panel.innerText(), /CAT|NVDA|MSFT|COST|IBM/);
        const preview = margin.getByRole('button', { name: /LLY.*Operating margin 18%.*Preview/ });
        await summary.focus();
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        assert.ok(await preview.evaluate(el => document.activeElement === el));
        await panel.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        assert.ok(await panel.evaluate(el => {
            const box = el.getBoundingClientRect();
            const items = [...el.querySelectorAll('summary, p, button')];
            return document.documentElement.scrollWidth <= innerWidth + 1 && items.every((item, index) => {
                const bounds = item.getBoundingClientRect();
                return item.scrollWidth <= item.clientWidth + 1 && bounds.left >= box.left - 1 && bounds.right <= box.right + 1
                    && (!index || bounds.top >= items[index - 1].getBoundingClientRect().bottom - 1);
            });
        }));
        await page.screenshot({ path: output + '/' + width + '-' + theme + '.png' });
        await page.keyboard.press('Enter');
        const drawer = page.getByTestId('discover-quick-peek-drawer');
        await drawer.getByRole('heading', { name: 'LLY', exact: true }).waitFor();
        await page.keyboard.press('Escape');
        await drawer.waitFor({ state: 'hidden' });
        assert.ok(await preview.evaluate(el => document.activeElement === el));
        assert.deepEqual(await state(), before);
        assert.deepEqual(requests, reads);
        await page.locator('[data-scan-group="contenders"]').click();
        await panel.getByRole('button', { name: /COST.*Score 73/ }).waitFor();
        assert.match(await summary.innerText(), /1 more without Score ≥ 80/);
        assert.deepEqual(await panel.locator('button b').allInnerTexts(), ['COST']);
        await page.locator('[data-scan-group="recovery"]').click();
        await panel.getByRole('button', { name: /IBM.*Operating margin 17%/ }).waitFor();
        await bar.getByRole('button', { name: 'Reset all filters' }).click();
        await panel.waitFor({ state: 'detached' });
        assert.deepEqual(errors, []);
    } finally {
        await page.close();
    }
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.92 limiting filters and guest previews passed. Inspect ' + output + ' for wrapping and focus.');
} finally {
    await browser.close();
}
