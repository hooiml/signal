import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const base = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v1031';
await mkdir(out, { recursive: true });

const cik = '0000320193';
const filings = ['8-K/A', '10-Q/A', '8-K', '10-Q'].map((form, index) => ({
    accessionNumber: `${cik}-26-00000${index}`, form, title: `Fixture ${form}`,
    filingDate: '2026-05-0' + (9 - index), reportingPeriod: index === 2 ? null : '2026-03-31',
    items: index === 0 ? ['2.02', '4.02'] : null,
    sourceUrl: `https://www.sec.gov/Archives/edgar/data/320193/${cik}2600000${index}/filing.htm`,
}));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width < 768, serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        const fixture = v9PlatformReadFixture(base);
        const errors = [];
        const requests = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (target.origin !== base) return route.abort();
            if (!target.pathname.startsWith('/api/research/filings/')) return fixture(route);
            requests.push([request.method(), target.pathname]);
            return route.fulfill({ json: { success: true, data: { symbol: 'AAPL', issuer: 'Fixture', cik, filings } } });
        });
        await page.goto(base + '/v10?view=research&ticker=AAPL&market=US&tab=filings', { waitUntil: 'domcontentloaded' });
        const panel = page.getByTestId('research-filings');
        const notice = panel.getByRole('listitem').filter({ hasText: 'Non-reliance notice · Item 4.02' });
        await notice.getByText('Earnings results · Item 2.02').waitFor();
        await notice.getByText('Amendment', { exact: true }).waitFor();
        assert.equal(await notice.getByRole('link', { name: /Fixture 8-K\/A/ }).getAttribute('href'), filings[0].sourceUrl);
        assert.ok((await notice.getByRole('link', { name: 'Unlock to cite' }).getAttribute('href')).includes(filings[0].accessionNumber));
        const compare = panel.getByRole('link', { name: /Compare 10-Q for the same period, filed 6 May 2026/ });
        assert.equal(await compare.getAttribute('href'), filings[3].sourceUrl);
        assert.equal(await compare.getAttribute('target'), '_blank');
        await panel.getByText('8-K item codes unavailable').waitFor();
        assert.match(await panel.innerText(), /Announcement times are unavailable/);
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        await page.evaluate(() => document.fonts.ready);
        assert.ok(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1
            && document.documentElement.scrollWidth <= window.innerWidth + 1));
        await panel.screenshot({ path: `${out}/filings-${width}-${theme}.png` });
        assert.deepEqual(requests, [['GET', '/api/research/filings/AAPL']]);
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.31 filing fixtures passed');
} finally {
    await browser.close();
}
