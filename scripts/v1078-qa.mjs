import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { name, partial, rules, scan } from './harness/v1078-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to a bare loopback HTTP origin.');
const output = '.tmp/v1078';
const url = origin + '/v10?view=discover&discover=trending&screen=' + encodeURIComponent(JSON.stringify(rules));

async function run(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: width < 600, reducedMotion: 'reduce', serviceWorkers: 'block' });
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
        const fixture = scan(new Date(Date.now() - 86400000).toISOString());
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (request.url().includes(name) || request.postData()?.includes(name)) errors.push('Saved screen name sent');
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
        const margin = form.locator('[name=minOperatingMargin]');
        const rows = () => page.locator('[data-scan-row]').evaluateAll(items => items.map(el => [el.dataset.scanRow, el.value]));
        const stored = () => page.evaluate(() => ['signal-discover-filters-v1', 'signal-discover-visits-v1-trending']
            .map(key => localStorage.getItem(key)));
        await page.locator('[data-scan-row="MSFT"]').waitFor();
        await page.getByTestId('discovery-earnings').getByText(/earlier estimates may be stale/).waitFor({ state: 'attached' });
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        await button('Saved filters').click();
        await bar.getByLabel('Filter name').fill(name);
        await button('Save filters').click();
        await bar.locator('[data-screen-changes]').filter({ hasText: 'No earlier visit' }).waitFor();
        await button('Saved filters').click();
        const saved = await stored();
        assert.deepEqual(JSON.parse(saved[0])[0].rules, rules);
        const before = page.url();
        const initial = await rows();
        assert.deepEqual(initial, [['AAPL', 1], ['MSFT', 5]]);
        const reads = [...requests];
        await opener.press('Enter');
        await margin.fill('18');
        await preview.getByText('Enter (1) LLY', { exact: true }).waitFor();
        assert.match(await preview.innerText(), /19 → 18/);
        assert.match(await preview.innerText(), /Unknown \(1\) NVDA/);
        assert.doesNotMatch(await preview.innerText(), /CAT|COST|IBM/);
        await preview.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        assert.ok(await preview.evaluate(el => {
            const form = el.closest('form');
            const parent = form.getBoundingClientRect();
            const box = el.getBoundingClientRect();
            return document.documentElement.scrollWidth <= innerWidth + 1 && form.scrollWidth <= form.clientWidth + 1
                && box.left >= parent.left - 1 && box.right <= parent.right + 1 && el.scrollWidth <= el.clientWidth + 1
                && form.querySelector('[type=submit]').getBoundingClientRect().top >= box.bottom
                && [...el.children].every((child, i) => {
                    const rect = child.getBoundingClientRect();
                    return rect.height > 0 && rect.left >= box.left && rect.right <= box.right + 1
                        && (!i || rect.top >= child.previousElementSibling.getBoundingClientRect().bottom);
                });
        }));
        await page.screenshot({ path: output + '/' + width + '-' + theme + '.png' });
        const risk = button('No risk warnings');
        if (await risk.isVisible()) {
            await risk.click();
            await preview.getByText('Unknown (0) None', { exact: true }).waitFor();
            await risk.click();
            await preview.getByText('Unknown (1) NVDA', { exact: true }).waitFor();
        } else {
            const toggle = form.getByRole('checkbox', { name: 'No risk warnings' });
            await toggle.check();
            await preview.getByText(/Change one or two numeric fields/).waitFor();
            await toggle.uncheck();
            await preview.getByText('Unknown (1) NVDA', { exact: true }).waitFor();
        }
        await margin.fill('20');
        await preview.getByText('Leave (1) AAPL', { exact: true }).waitFor();
        await margin.fill('101');
        await preview.getByText(/allowed ranges/).waitFor();
        await margin.fill('18');
        await form.locator('[name=minScore]').fill('79');
        await preview.getByText('Which edits mattered?').waitFor();
        await form.locator('[name=minQuality]').fill('70');
        await preview.getByText(/Change one or two numeric fields/).waitFor();
        assert.equal(page.url(), before);
        assert.deepEqual(await rows(), initial);
        assert.deepEqual(await stored(), saved);
        await margin.press('Escape');
        assert.ok(await opener.evaluate(el => document.activeElement === el));
        await opener.press('Enter');
        assert.equal(await margin.inputValue(), '19');
        await form.locator('[name=earningsDays]').fill('0');
        await preview.getByText('Unknown (3) AAPL, NVDA, MSFT', { exact: true }).waitFor();
        assert.match(await preview.innerText(), /Leave \(0\) None/);
        await button('Cancel').click();
        assert.equal(page.url(), before);
        assert.deepEqual(await stored(), saved);
        assert.deepEqual(requests, reads);
        await opener.click();
        await margin.fill('18');
        await button('Apply filters').press('Enter');
        await page.locator('[data-scan-row="LLY"]').waitFor();
        assert.deepEqual(await rows(), [['AAPL', 1], ['LLY', 2], ['MSFT', 5]]);
        assert.deepEqual(JSON.parse(new URL(page.url()).searchParams.get('screen')), { ...rules, minOperatingMargin: 18 });
        assert.deepEqual(await stored(), saved);
        await page.locator('[data-scan-group="recovery"]').click();
        await opener.click();
        await margin.fill('17');
        await preview.getByText('Enter (1) IBM', { exact: true }).waitFor();
        assert.match(await preview.innerText(), /Preview in Recovery/);
        await button('Cancel').click();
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
    console.log('V10.78 guest previews passed. Inspect ' + output + ' for wrapping and focus.');
} finally {
    await browser.close();
}
