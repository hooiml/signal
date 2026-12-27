import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { trendFixture } from './harness/v1082-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base, 'Set SIGNAL_QA_URL to the loopback production origin.');
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v1082';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width < 400, serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const fixture = v9PlatformReadFixture(base);
        let state;
        await page.route('**/*', route => {
            const target = new URL(route.request().url());
            if (target.origin !== base) {
                errors.push(target.origin);
                return route.abort();
            }
            if (target.pathname === '/api/research/symbol/AAPL')
                return route.fulfill({ json: trendFixture(new Date().toISOString(), state) });
            return fixture(route);
        });
        const panel = page.getByRole('region', { name: 'Quarterly trend', exact: true });
        const latest = page.getByRole('region', { name: 'Latest reported quarter', exact: true });
        const annual = page.getByRole('region', { name: 'Annual financials', exact: true });
        for (state of ['full', 'gaps', 'rollover', 'legacy']) {
            await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
            await annual.waitFor();
            await panel.waitFor();
            await page.evaluate(() => document.fonts.ready);
            assert.equal(await page.locator('html').getAttribute('data-v8-theme') ?? 'light', theme);
            if (state === 'legacy') {
                assert.match(await panel.innerText(), /Quarterly trend unavailable for this snapshot/);
                assert.equal(await panel.getByRole('table').count(), 0);
            } else {
                const rollover = state === 'rollover';
                assert.match(await latest.innerText(), state === 'gaps' ? /No separate quarter/ : rollover ? /Fiscal Q1/ : /Fiscal Q4/);
                assert.deepEqual(await panel.locator('thead th').allTextContents(), rollover
                    ? ['Q2 FY2026', 'Q3 FY2026', 'Q4 FY2026', 'Q1 FY2027']
                    : ['Q1 FY2026', 'Q2 FY2026', 'Q3 FY2026', 'Q4 FY2026']);
                assert.deepEqual(await panel.locator('tbody td').allTextContents(), state === 'gaps'
                    ? ['-10%', '—', '0%', '—', '—', '—', '-10 pp', '—']
                    : rollover ? ['+28%', '0%', '+22.58%', '+10%', '+5 pp', '-10 pp', '+5 pp', '-20 pp']
                        : ['-10%', '+28%', '0%', '+22.58%', '+5 pp', '+5 pp', '-10 pp', '+5 pp']);
                assert.ok(await panel.evaluate(el => {
                    const columns = [...el.querySelectorAll('thead th')].map(th => th.getBoundingClientRect());
                    return [...el.querySelectorAll('td')].every((cell, i) => {
                        const rect = cell.getBoundingClientRect();
                        const column = columns[i % 4];
                        if (Math.abs(rect.left - column.left) > 1 || Math.abs(rect.right - column.right) > 1
                            || cell.scrollWidth > cell.clientWidth + 1) return false;
                        const bar = cell.querySelector('[data-direction]');
                        if (cell.textContent === '—') return !bar;
                        if (!bar) return false;
                        const track = bar.parentElement.getBoundingClientRect();
                        const bounds = bar.getBoundingClientRect();
                        const zero = track.top + track.height / 2;
                        return bounds.left >= rect.left && bounds.right <= rect.right && bounds.height > 0
                            && bounds.top >= track.top - 1 && bounds.bottom <= track.bottom + 1
                            && (cell.textContent.startsWith('-') ? Math.abs(bounds.top - zero) < 1
                                : cell.textContent.startsWith('+') ? Math.abs(bounds.bottom - zero) < 1
                                    : bounds.top < zero && bounds.bottom > zero);
                    });
                }), `Trend geometry for ${state} at ${width}px in ${theme}`);
            }
            assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1
                && document.documentElement.scrollWidth <= innerWidth + 1));
            await panel.screenshot({ path: `${out}/${state}-${width}-${theme}.png` });
        }
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.82 guest quarterly trend browser checks passed.');
} finally {
    await browser.close();
}
