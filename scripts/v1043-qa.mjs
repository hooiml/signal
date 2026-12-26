import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { insiderTables } from './harness/v1043-fixture.mjs';

const base = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v1043';
await mkdir(out, { recursive: true });
const files = (ticker, cik = '320193') => insiderTables(ticker).map(({ name, text }) =>
    ({ name, mimeType: 'text/tab-separated-values', buffer: Buffer.from(text.replaceAll('320193', cik)) }));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width < 768, serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        const fixture = v9PlatformReadFixture(base);
        const retryIssuer = width === 1280 && theme === 'light';
        const errors = [], requests = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if (target.origin !== base) return route.abort();
            if (request.postData()?.includes('Alex Cross')) errors.push('Local owner submitted');
            if (!target.pathname.startsWith('/api/research/filings/')) return fixture(route);
            requests.push([request.method(), target.pathname]);
            if (retryIssuer && requests.length === 1) return route.fulfill({ status: 503, json: { success: false } });
            return route.fulfill({ json: { success: true, data: { symbol: 'AAPL', issuer: 'Fixture', cik: '0000320193', filings: [] } } });
        });
        await page.goto(base + '/v10?view=research&ticker=AAPL&market=US&tab=filings', { waitUntil: 'domcontentloaded' });
        const panel = page.getByRole('region', { name: 'Insider activity' });
        const input = panel.getByLabel('SEC insider tables');
        if (retryIssuer) {
            const retry = page.getByTestId('research-filings').getByRole('button', { name: 'Retry' });
            await retry.waitFor();
            await input.setInputFiles(files('AAPL', '888888'));
            await panel.getByText(/Ticker match only/).waitFor();
            await panel.getByRole('status').filter({ hasText: '2 buys · 1 sell' }).waitFor();
            await retry.click();
            await panel.getByRole('alert').filter({ hasText: 'Imported CIK 888888 does not match' }).waitFor();
            assert.doesNotMatch(await panel.innerText(), /Alex Cross|2 buys/);
            await panel.getByRole('button', { name: 'Clear tables' }).click();
        }
        await page.getByText(/No recent annual, quarterly or current reports/).waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        const chooser = page.waitForEvent('filechooser');
        await panel.getByRole('button', { name: 'Choose SEC tables' }).click();
        await (await chooser).setFiles(files().slice(1));
        await panel.getByRole('alert').filter({ hasText: 'four SEC tables' }).waitFor();
        await input.setInputFiles(files('ZZZZ'));
        await panel.getByText(/No exact ticker match for AAPL/).waitFor();
        await input.setInputFiles(files());
        await panel.getByRole('status').filter({ hasText: '2 buys · 1 sell' }).waitFor();
        assert.match(await panel.innerText(), /Issuer CIK matches current SEC filing data/);
        assert.match(await panel.innerText(), /2 distinct insiders/);
        const buy = panel.getByRole('listitem').filter({ hasText: 'Alex Cross' });
        assert.match(await buy.innerText(), /OFFICER · CFO/);
        assert.match(await buy.innerText(), /7 May 2026 · 25 shares acquired · \$12\.50 each · Approx\. \$312\.50/);
        assert.match(await buy.innerText(), /Direct · 125 held after/);
        assert.equal(await buy.getByRole('link', { name: /9 May 2026/ }).getAttribute('href'),
            'https://www.sec.gov/Archives/edgar/data/320193/000012345626000001/0000123456-26-000001-index.htm');
        assert.match(await panel.innerText(), /Indirect · 0 held after/);
        assert.equal(await panel.getByRole('listitem').count(), 3);
        await panel.getByText(/Other activity and amendments/).click();
        for (const label of ['Amendment', 'Derivative', 'Grant / acquisition', 'Exercise / conversion', 'Gift', 'Initial ownership']) {
            assert.ok((await panel.innerText()).includes(label), label);
        }
        await page.evaluate(() => document.fonts.ready);
        assert.ok(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1
            && document.documentElement.scrollWidth <= window.innerWidth + 1), `Overflow at ${width} ${theme}`);
        await panel.screenshot({ path: `${out}/insiders-${width}-${theme}.png` });
        await panel.getByRole('button', { name: 'Clear tables' }).click();
        await panel.getByRole('button', { name: 'Choose SEC tables' }).waitFor();
        assert.doesNotMatch(await panel.innerText(), /Alex Cross/);
        assert.deepEqual(requests, Array(retryIssuer ? 2 : 1).fill(['GET', '/api/research/filings/AAPL']));
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.43 insider activity browser fixtures passed');
} finally {
    await browser.close();
}
