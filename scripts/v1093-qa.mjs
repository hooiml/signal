import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { partial, rules, scan } from './harness/v1078-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to a bare loopback HTTP origin.');
const output = '.tmp/v1093';
const url = origin + '/v10?view=discover&discover=trending&screen=' + encodeURIComponent(JSON.stringify(rules));

async function run(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: width < 600,
        colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' });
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
        const fixture = scan(new Date(Date.now() - 86400000).toISOString());
        const fallback = v9PlatformReadFixture(origin);
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (target.origin !== origin) return route.abort();
            if (target.pathname.startsWith('/api/') || ['fetch', 'xhr'].includes(request.resourceType())) requests.push(request.url());
            if (target.pathname === '/api/research/discovery') return route.fulfill({ json: fixture });
            if (target.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true, data: {
                generatedAt: new Date().toISOString(), rangeDays: 90, timezone: 'UTC',
                events: [], macroEvents: [], warnings: [partial], discoveryEarnings: [],
            } } });
            return fallback(route);
        });
        await page.goto(url, { waitUntil: 'networkidle' });
        const bar = page.getByTestId('discover-filter-bar');
        const button = name => bar.getByRole('button', { name, exact: true });
        const opener = bar.getByRole('button', { name: /^(More filters|Filters)\b/ });
        const form = bar.getByRole('form', { name: 'Screen criteria' });
        const preview = form.getByRole('status', { name: 'Rule change preview' });
        const summary = preview.locator('summary');
        const margin = form.locator('[name=minOperatingMargin]');
        const score = form.locator('[name=minScore]');
        const name = bar.getByLabel('Filter name', { exact: true });
        const ranks = () => page.locator('[data-scan-row]').evaluateAll(items => items.map(el => [el.dataset.scanRow, el.value]));
        const stored = () => page.evaluate(() => ['signal-discover-filters-v1', 'signal-discover-visits-v1-trending']
            .map(key => localStorage.getItem(key)));
        await page.locator('[data-scan-row="MSFT"]').waitFor();
        await button('Saved filters').click();
        await name.fill('LocalPair93');
        await button('Save filters').click();
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('signal-discover-visits-v1-trending'))?.current?.screens.length);
        await name.fill('Unfinished filter');
        const saved = await stored();
        const before = page.url();
        const initial = await ranks();
        assert.deepEqual(initial, [['AAPL', 1], ['MSFT', 5]]);
        const reads = [...requests];
        const unchanged = async () => {
            assert.equal(page.url(), before);
            assert.deepEqual(await ranks(), initial);
            assert.deepEqual(await stored(), saved);
            assert.equal(await name.inputValue(), 'Unfinished filter');
            assert.equal(await button('Update LocalPair93 with applied filters').count(), 0);
            assert.deepEqual(requests, reads);
        };
        await opener.press('Enter');
        await margin.fill('15');
        await preview.getByText('Enter (1) LLY', { exact: true }).waitFor();
        await score.fill('76');
        await preview.getByText('Enter (2) · Leave (0) · Unknown (1)', { exact: true }).waitFor();
        assert.match(await preview.innerText(), /Verified net change \+2/);
        assert.equal(await summary.innerText(), 'Which edits mattered?');
        const both = preview.getByText('Needs both edits (1) CAT', { exact: true });
        assert.equal(await both.isVisible(), false);
        if (width < 600) await summary.tap();
        else await summary.press('Enter');
        await both.waitFor();
        const text = await preview.innerText();
        assert.match(text, /Minimum score · 80 → 76\s+This edit alone \(0\) None/);
        assert.match(text, /Operating margin min \(%\) · 19 → 15\s+This edit alone \(1\) LLY/);
        assert.match(text, /Unknown \(1\) NVDA/);
        assert.doesNotMatch(text, /COST|IBM/);
        await preview.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.ok(await preview.evaluate(el => {
            const form = el.closest('form');
            const box = el.getBoundingClientRect();
            return document.documentElement.scrollWidth <= innerWidth + 1 && form.scrollWidth <= form.clientWidth + 1
                && el.scrollWidth <= el.clientWidth + 1 && form.querySelector('[type=submit]').getBoundingClientRect().top >= box.bottom
                && [...el.querySelectorAll('summary, p')].every(child => {
                    const rect = child.getBoundingClientRect();
                    return rect.height > 0 && rect.left >= box.left - 1 && rect.right <= box.right + 1;
                });
        }), 'Preview does not fit at ' + width + ' ' + theme);
        await page.screenshot({ path: output + '/' + width + '-' + theme + '.png' });
        await unchanged();
        await button('Cancel').click();
        assert.ok(await opener.evaluate(el => document.activeElement === el));
        await unchanged();
        await opener.press('Enter');
        assert.equal(await margin.inputValue(), '19');
        assert.equal(await score.inputValue(), '80');
        await score.fill('88');
        await margin.fill('18');
        await preview.getByText('Enter (0) · Leave (1) · Unknown (1)', { exact: true }).waitFor();
        await summary.press('Enter');
        await preview.getByText('Leave (1) MSFT', { exact: true }).waitFor();
        await summary.press('Escape');
        assert.ok(await opener.evaluate(el => document.activeElement === el));
        await unchanged();
        await opener.click();
        await score.fill('76');
        await margin.fill('15');
        await button('Apply filters').press('Enter');
        await page.locator('[data-scan-row="CAT"]').waitFor();
        assert.deepEqual(await ranks(), [['AAPL', 1], ['LLY', 2], ['CAT', 4], ['MSFT', 5]]);
        assert.deepEqual(JSON.parse(new URL(page.url()).searchParams.get('screen')), { minScore: 76, minOperatingMargin: 15 });
        assert.deepEqual(await stored(), saved);
        assert.deepEqual(requests, reads);
        assert.deepEqual(errors, []);
    } finally {
        await page.close();
    }
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.93 guest previews passed. Inspect ' + output + ' for wrapping and focus.');
} finally {
    await browser.close();
}
