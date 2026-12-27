import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { comparisonFixture, fetchedAt } from './harness/v1088-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) && new URL(base).origin === base,
    'Set SIGNAL_QA_URL to a bare loopback HTTP production origin.');
const out = '.tmp/v1088';
await mkdir(out, { recursive: true });
const params = new URLSearchParams({ view: 'research', tab: 'compare', market: 'US', ticker: 'AAPL',
    compareFirst: 'US:AAPL', comparePeer: 'US:NVDA', fromScan: 'trending', scanMarket: 'US', scanRow: 'AAPL', sector: 'Technology' });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const phone = width < 400;
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: phone, serviceWorkers: 'block', reducedMotion: 'reduce' });
        page.setDefaultTimeout(12000);
        await page.clock.setFixedTime(new Date(fetchedAt));
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const errors = [], reads = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        const platform = v9PlatformReadFixture(base);
        let state;
        await page.route('**/*', route => {
            const target = new URL(route.request().url());
            if (target.origin !== base) return route.abort();
            if (target.pathname.startsWith('/api/research/')) reads.push(target.pathname);
            if (target.pathname.startsWith('/api/research/symbol/')) {
                const symbol = target.pathname.split('/').at(-1);
                return route.fulfill({ json: comparisonFixture(symbol, symbol === 'AAPL' ? 'full' : state) });
            }
            return platform(route);
        });
        const activate = control => phone ? control.tap() : control.press('Enter');
        const period = page.getByRole('group', { name: 'Comparison period' });
        const button = name => period.getByRole('button', { name, exact: true });
        const annual = page.getByRole('region', { name: 'Annual trade-offs' });
        const panel = page.getByRole('region', { name: 'Latest common quarter' });
        const back = page.getByRole('link', { name: 'Return to filtered scan' });
        for (state of ['rollover', 'gaps', 'apart']) {
            await page.goto(base + '/v10?' + params, { waitUntil: 'networkidle' });
            await annual.getByText(/Test equipment · 2025-07-01 to 2026-06-30/).waitFor();
            const before = await annual.innerText(), url = page.url(), count = reads.length;
            assert.equal(await button('Annual').getAttribute('aria-pressed'), 'true');
            assert.equal(await page.locator('html').getAttribute('data-v8-theme') ?? 'light', theme);
            await activate(button('Quarterly'));
            await panel.waitFor();
            assert.equal(await button('Quarterly').getAttribute('aria-pressed'), 'true');
            if (!phone) assert.ok(await button('Quarterly').evaluate(el => document.activeElement === el));
            const text = await panel.innerText();
            if (state === 'apart') {
                assert.match(text, /No common quarter/);
                assert.equal(await panel.getByRole('table').count(), 0);
            } else {
                if (state === 'rollover') {
                    assert.match(text, /2026-04-01 to 2026-06-30 vs 2025-04-01 to 2025-06-30/);
                    assert.match(text, /AAPL 2026-06-30 · NVDA 2026-09-30/);
                    assert.deepEqual(await panel.locator('td').allTextContents(), ['+22.58%', '+22.58%', '+5 pp', '+5 pp']);
                } else {
                    assert.match(text, /2026-01-01 to 2026-03-31 vs 2025-01-01 to 2025-03-31/);
                    assert.match(text, /NVDA 2026-03-31 \(reports through 2026-06-30\)/);
                    assert.deepEqual(await panel.locator('td').allTextContents(), ['0%', '+10%', '-10 pp', 'Unavailable']);
                }
                await activate(panel.locator('summary'));
                await panel.getByText(/Fiscal labels can differ/).waitFor();
                const links = await panel.getByRole('link').evaluateAll(items => items.map(item => item.href));
                assert.equal(links.length, 2);
                for (const [i, href] of links.entries()) assert.ok(href.startsWith('https://www.sec.gov/Archives/edgar/data/' + (i + 1) + '/'));
            }
            assert.ok(await panel.evaluate(el => document.documentElement.scrollWidth <= innerWidth + 1
                && [el, ...el.querySelectorAll('table, th, td, summary, p')].every(node => node.scrollWidth <= node.clientWidth + 1)));
            await panel.locator('..').screenshot({ path: out + '/' + state + '-' + width + '-' + theme + '.png' });
            await activate(button('Annual'));
            assert.equal(await annual.innerText(), before);
            assert.equal(page.url(), url);
            const target = new URL(await back.getAttribute('href'), base);
            assert.equal(target.searchParams.get('sector'), 'Technology');
            assert.equal(target.searchParams.get('scanRow'), 'AAPL');
            assert.deepEqual(reads.slice(count), []);
        }
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.88 guest annual and common quarter comparisons passed.');
} finally {
    await browser.close();
}
