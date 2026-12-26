import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { filingFixture, original, revised, next } from './qa/v1072-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base, 'Set SIGNAL_QA_URL to the loopback production origin.');
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v1072';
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
        let stage;
        await page.route('**/*', route => {
            const target = new URL(route.request().url());
            if (target.origin !== base) {
                errors.push(target.origin);
                return route.abort();
            }
            if (target.pathname === '/api/research/symbol/AAPL')
                return route.fulfill({ json: filingFixture(new Date().toISOString(), stage) });
            return fixture(route);
        });
        const panel = page.locator('#v10-listing-changes');
        const evidence = panel.locator('#v10-revenue-filings');
        async function visit(name, accession) {
            stage = name;
            await page.goto(base + '/v10?view=research&market=US&ticker=AAPL', { waitUntil: 'domcontentloaded' });
            await panel.waitFor();
            await page.waitForFunction(expected => {
                const visits = JSON.parse(sessionStorage.getItem('signal-v10-listing-visits-v1') ?? '[]');
                return visits.some(row => row.market === 'US' && row.symbol === 'AAPL'
                    && (row.annual?.revenueFiling?.accession ?? null) === expected);
            }, accession);
        }
        async function verifyLinks(before, after) {
            await evidence.waitFor();
            const links = evidence.getByRole('link');
            assert.equal(await links.count(), 2);
            for (const [index, accession] of [before, after].entries()) {
                const link = links.nth(index);
                assert.equal(await link.getAttribute('href'), 'https://www.sec.gov/Archives/edgar/data/320193/'
                    + accession.replaceAll('-', '') + '/' + accession + '-index.html');
                assert.ok((await link.innerText()).includes(accession));
            }
            await links.first().focus();
            await page.keyboard.press('Tab');
            assert.ok(await links.last().evaluate(el => document.activeElement === el));
            assert.ok(await evidence.evaluate(el => {
                const [a, b] = Array.from(el.querySelectorAll('a'), link => link.getBoundingClientRect());
                const bounds = el.getBoundingClientRect();
                return a.bottom <= b.top && [a, b].every(rect => rect.left >= bounds.left - 1
                    && rect.right <= bounds.right + 1 && rect.height >= 26)
                    && el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1;
            }), 'Filing link geometry at ' + width + 'px in ' + theme);
            await panel.screenshot({ path: out + '/' + width + '-' + theme + '-' + stage + '.png' });
        }
        await visit('original', original);
        await panel.getByText(/Changes will appear when you revisit/).waitFor();
        assert.equal(await evidence.count(), 0);
        await visit('revision', revised);
        await panel.getByRole('link', { name: 'Revised revenue for the same period' }).waitFor();
        await verifyLinks(original, revised);
        assert.match(await evidence.innerText(), /2024-06-30.*USD 1,000.*2024-06-30.*USD 1,020/s);
        await visit('next', next);
        await panel.getByRole('link', { name: 'New annual reporting period' }).waitFor();
        await verifyLinks(revised, next);
        assert.match(await evidence.innerText(), /2024-06-30.*2025-06-30.*USD 1,100/s);
        await visit('missing', null);
        await panel.getByText(/Current filing unavailable because the SEC accession/).waitFor();
        assert.equal(await evidence.count(), 0);
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.72 guest revenue filing comparisons passed in both themes.');
} finally {
    await browser.close();
}
