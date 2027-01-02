import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { trendFixture } from './harness/v1082-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) && new URL(base).origin === base,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const out = '.tmp/v10106';
await mkdir(out, { recursive: true });
const focused = locator => locator.evaluate(el => el === document.activeElement);

async function run(browser, width, theme) {
    const touch = width === 375;
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: touch, serviceWorkers: 'block', reducedMotion: 'reduce' });
    page.setDefaultTimeout(12000);
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
    page.on('requestfailed', request => {
        if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
    });
    await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
    const platform = v9PlatformReadFixture(base);
    let state;
    await page.route('**/*', route => {
        const target = new URL(route.request().url());
        if (target.origin !== base) {
            errors.push(target.origin);
            return route.abort();
        }
        if (target.pathname.startsWith('/api/')) requests.push(target.pathname);
        if (target.pathname !== '/api/research/symbol/AAPL') return platform(route);
        return route.fulfill({ json: trendFixture(new Date().toISOString(), state) });
    });
    const summary = page.getByTestId('v9-research-evidence');
    const group = summary.getByRole('group', { name: 'Quarterly changes' });
    const shortcut = summary.getByRole('button', { name: 'View quarterly trend' });
    const activate = locator => touch ? locator.tap() : locator.press('Enter');
    const dialog = page.locator('dialog[aria-labelledby="quarter-evidence-title"]');
    for (state of ['rollover', 'gaps']) {
        await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
        await group.waitFor();
        await page.waitForLoadState('networkidle');
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator('html').getAttribute('data-v8-theme') ?? 'light', theme);
        const gap = state === 'gaps';
        const quarter = gap ? 'Q4 FY2026' : 'Q1 FY2027';
        assert.equal(await group.locator(':scope > span').innerText(), quarter + ' · Year over year');
        assert.deepEqual(await group.locator('strong').allTextContents(), gap ? ['No Q4 comparison', 'No Q4 comparison'] : ['+10%', '-20 pp']);
        assert.ok(await group.evaluate(el => {
            const bounds = el.getBoundingClientRect();
            const outer = el.parentElement.getBoundingClientRect();
            const buttons = [...el.querySelectorAll('button')];
            const [left, right] = buttons.map(button => button.getBoundingClientRect());
            return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                && bounds.left >= outer.left && bounds.right <= outer.right
                && bounds.bottom <= el.nextElementSibling.getBoundingClientRect().top
                && left.right < right.left && left.height >= 44 && right.height >= 44
                && buttons.every(button => button.scrollWidth <= button.clientWidth + 1)
                && ['span', 'strong'].every(selector => {
                    const [a, b] = buttons.map(button => button.querySelector(selector).getBoundingClientRect());
                    return Math.abs(a.top - b.top) <= 1 && Math.abs(a.height - b.height) <= 1;
                });
        }), 'Quarterly figures must align and clear the trend shortcut at ' + width + 'px in ' + theme);
        await group.evaluate(el => el.scrollIntoView({ block: 'center' }));
        await page.screenshot({ path: out + '/' + state + '-' + width + '-' + theme + '.png' });
        const before = requests.slice(), location = page.url();
        for (const [name, formula] of [
            ['Sales growth', /\(198 − 180\) ÷ 180 × 100 = \+10%/],
            ['Operating margin change', /\(0 ÷ 198 − 36 ÷ 180\) × 100 = -20 pp/],
        ]) {
            const trigger = group.getByRole('button', { name: new RegExp('^' + name) });
            await activate(trigger);
            await dialog.waitFor();
            const close = dialog.getByRole('button', { name: 'Close' });
            assert.ok(await focused(close));
            const heading = await dialog.getByRole('heading').innerText();
            assert.ok(heading.includes('AAPL · ' + quarter) && heading.includes(name));
            assert.match(await dialog.innerText(), gap ? /snapshot lacks comparable evidence/ : formula);
            assert.deepEqual(await dialog.getByRole('link').evaluateAll(links => links.map(a => a.href)), gap ? [] : [
                'https://www.sec.gov/Archives/edgar/data/1/000000000126000007/0000000001-26-000007-index.html',
                'https://www.sec.gov/Archives/edgar/data/1/000000000125000007/0000000001-25-000007-index.html',
            ]);
            assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
            if (touch) await close.tap();
            else await page.keyboard.press('Escape');
            await dialog.waitFor({ state: 'detached' });
            assert.ok(await focused(trigger), 'Return focus to ' + name);
        }
        await activate(shortcut);
        assert.ok(await focused(page.locator('#v10-quarterly-trend')));
        assert.equal(page.url(), location);
        assert.deepEqual(requests, before, 'Summary evidence and trend navigation must reuse the snapshot');
    }
    if (touch && theme === 'light') {
        state = 'legacy';
        await page.reload({ waitUntil: 'networkidle' });
        await group.waitFor();
        assert.deepEqual(await group.locator('strong').allTextContents(), ['+22.58%', '+5 pp']);
        await activate(group.getByRole('button', { name: /Sales growth/ }));
        await dialog.waitFor();
        assert.match(await dialog.innerText(), /Q4 ended 2026-06-30/);
        assert.match(await dialog.getByRole('link').first().getAttribute('href'), /^https:\/\/www\.sec\.gov\/Archives\/edgar\//);
        await dialog.getByRole('button', { name: 'Close' }).tap();
        await dialog.waitFor({ state: 'detached' });
        const results = summary.getByRole('button', { name: 'View quarterly results' });
        await activate(results);
        assert.ok(await focused(page.locator('#' + await results.getAttribute('aria-controls'))));
    }
    assert.deepEqual(errors, []);
    await page.close();
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.106 guest quarterly summary, dialogs, focus, geometry and request checks passed in both themes.');
} finally {
    await browser.close();
}
