import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { questionFixture } from './qa/v1061-fixture.mjs';

const base = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v1074';
const key = 'signal-v10-research-questions-v1';
const secret = 'SyntheticPrivateInbox';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width < 400, serviceWorkers: 'block' });
        page.setDefaultTimeout(12000);
        const errors = [], reads = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (request.url().startsWith(base + '/api/') && !request.failure()?.errorText.includes('ERR_ABORTED'))
                errors.push(request.url());
        });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const fixture = v9PlatformReadFixture(base);
        const stages = { MY: 'saved', US: 'saved' };
        let release;
        const delayed = new Promise(resolve => { release = resolve; });
        await page.route('**/*', async route => {
            const request = route.request();
            const target = new URL(request.url());
            if ([request.url(), request.postData() ?? '', JSON.stringify(request.headers())].some(raw => raw.includes(secret)))
                errors.push('Question text left the browser');
            if (target.origin !== base) return route.abort();
            if (target.pathname.startsWith('/api/research/symbol/')) {
                const market = target.searchParams.get('market');
                reads.push(request.method() + ' ' + target.pathname + target.search);
                if (stages[market] === 'failed') return route.fulfill({ json: { success: false, error: 'Fixture failure' } });
                if (market === 'MY' && stages.MY === 'next') await delayed;
                return route.fulfill({ json: questionFixture(new Date().toISOString(), stages[market], market) });
            }
            return fixture(route);
        });

        const editor = page.locator('#v10-research-questions');
        const inbox = page.locator('#v10-research-inbox');
        const group = name => inbox.getByRole('region', { name, exact: true });
        const unchanged = group('Unchanged evidence');
        const changed = group('New comparable evidence');
        const missing = group('Missing coverage');
        const stored = () => page.evaluate(name => localStorage.getItem(name), key);
        const visit = async market => {
            const ticker = market === 'MY' ? '1155' : 'AAPL';
            await page.goto(`${base}/v10?view=research&market=${market}&ticker=${ticker}`, { waitUntil: 'domcontentloaded' });
            await inbox.locator('summary').press('Enter');
        };
        const save = async metric => {
            const text = `${secret} ${metric} ${'x'.repeat(55)}`;
            await editor.getByLabel('Annual figure').selectOption(metric);
            await editor.getByLabel(/Question for/).fill(text);
            await editor.getByRole('button', { name: 'Save question on this device' }).press('Enter');
            await unchanged.getByText(text, { exact: true }).waitFor();
        };
        await visit('MY');
        await inbox.getByText(/Save a question/).waitFor();
        await editor.locator('summary').press('Enter');
        await save('flow');
        await save('margin');
        await visit('US');
        await editor.locator('summary').press('Enter');
        await save('revenue');
        await save('income');
        const original = await stored();
        stages.US = 'missing';
        await visit('US');
        await missing.getByText(/SyntheticPrivateInbox revenue/).waitFor();
        await unchanged.getByText(/SyntheticPrivateInbox flow/).waitFor();
        assert.equal(await unchanged.getByRole('article').count(), 3);
        const us = 'GET /api/research/symbol/AAPL?market=US&benchmark=defer';
        const my = 'GET /api/research/symbol/1155?market=MY&benchmark=defer';
        assert.deepEqual(reads, [my, us, us]);
        const refresh = inbox.getByRole('button', { name: 'Refresh MY 1155' });
        stages.MY = 'failed';
        await refresh.press('Enter');
        await missing.getByText(/Refresh failed/).first().waitFor();
        assert.equal(await missing.getByRole('article').count(), 3);
        stages.MY = 'next';
        await refresh.press('Enter');
        await inbox.getByRole('status').filter({ hasText: 'Checking MY 1155' }).waitFor();
        assert.ok(await inbox.getByRole('button', { name: 'Refresh US AAPL' }).isDisabled());
        release();
        const flow = changed.getByRole('article').filter({ hasText: /SyntheticPrivateInbox flow/ });
        await flow.getByText(/New period · criterion not met/).waitFor();
        assert.equal(await changed.getByRole('article').count(), 2);
        assert.equal(await unchanged.getByRole('article').count(), 1);
        assert.equal(await missing.getByRole('article').count(), 1);
        assert.deepEqual(reads, [my, us, us, my, my]);
        assert.equal(await stored(), original);
        assert.match(await missing.getByRole('link').getAttribute('href'), /tab=financials.*#v10-reported-revenue$/);
        assert.match(await changed.getByRole('article').filter({ hasText: /SyntheticPrivateInbox margin/ })
            .getByRole('link').getAttribute('href'), /tab=financials.*#v10-annual-margins$/);
        assert.ok(await inbox.evaluate(panel => {
            const controls = [...panel.querySelectorAll('button, a')].map(node => node.getBoundingClientRect());
            return document.documentElement.scrollWidth <= innerWidth + 1
                && [panel, ...panel.querySelectorAll('article, section, div')].every(node => node.scrollWidth <= node.clientWidth + 1)
                && controls.every((rect, i) => rect.height >= 36 && controls.slice(i + 1).every(other =>
                    rect.bottom <= other.top || other.bottom <= rect.top || rect.right <= other.left || other.right <= rect.left));
        }), `Inbox geometry at ${width}px in ${theme}`);
        await inbox.screenshot({ path: `${out}/${width}-${theme}.png` });
        await flow.getByRole('link').press('Enter');
        await page.waitForURL(target => target.pathname === '/v10' && target.searchParams.get('market') === 'MY'
            && target.searchParams.get('ticker') === '1155' && target.searchParams.get('tab') === 'financials'
            && target.hash === '#v9-profit-title');
        await page.locator('#v9-profit-title').waitFor();
        if (width === 1280 && theme === 'light') {
            await page.evaluate(() => sessionStorage.removeItem('signal-v10-listing-visits-v1'));
            stages.US = 'failed';
            await visit('US');
            await page.getByRole('button', { name: 'Retry research data' }).waitFor();
            await editor.getByText('Research questions', { exact: false }).first().waitFor();
            await missing.getByText(/SyntheticPrivateInbox revenue/).waitFor();
            assert.equal(await missing.getByText(/No reading in this tab/).count(), 4);
            stages.US = 'next';
            await inbox.getByRole('button', { name: 'Refresh US AAPL' }).press('Enter');
            await changed.getByText(/SyntheticPrivateInbox revenue/).waitFor();
            assert.equal(await stored(), original);
        } else {
            await visit('US');
        }
        await editor.locator('summary').press('Enter');
        await editor.getByRole('article').filter({ hasText: /SyntheticPrivateInbox revenue/ })
            .getByRole('button', { name: 'Clear question' }).click();
        await inbox.getByText(/SyntheticPrivateInbox revenue/).waitFor({ state: 'detached' });
        assert.equal(JSON.parse(await stored()).length, 3);
        page.once('dialog', dialog => dialog.accept());
        await editor.getByRole('button', { name: 'Clear all annual questions' }).click();
        await inbox.getByText(/Save a question/).waitFor();
        assert.equal(await stored(), null);
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.74 research inbox browser checks passed.');
} finally {
    await browser.close();
}
