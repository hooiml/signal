import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { questionFixture } from './qa/v1061-fixture.mjs';

const base = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(base);
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname) && url.origin === base);
const out = '.tmp/v1061';
const key = 'signal-v10-research-questions-v1';
const secret = 'SyntheticPrivateQuestion';
const text = `${secret} — Will annual revenue grow? ${'x'.repeat(60)}`;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375, 320]) for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
            hasTouch: width < 400, serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        const fixture = v9PlatformReadFixture(base);
        let stage = 'saved';
        await page.route('**/*', route => {
            const request = route.request();
            const target = new URL(request.url());
            if ([request.url(), request.postData() ?? '', JSON.stringify(request.headers())].some(raw => raw.includes(secret)))
                errors.push('Question left the device');
            if (target.origin !== base) return route.abort();
            if (['/api/research/symbol/AAPL', '/api/research/symbol/1155'].includes(target.pathname)) {
                const market = target.pathname.endsWith('1155') ? 'MY' : 'US';
                if (stage === 'failed') return route.fulfill({ json: { success: false, error: 'Fixture snapshot unavailable' } });
                return route.fulfill({ json: questionFixture(new Date().toISOString(), stage, market) });
            }
            return fixture(route);
        });

        const panel = page.locator('#v10-research-questions');
        const card = panel.getByRole('article');
        const button = name => panel.getByRole('button', { name, exact: true });
        const saved = () => page.evaluate(name => localStorage.getItem(name), key);
        const visit = async (market = 'US') => {
            const ticker = market === 'US' ? 'AAPL' : '1155';
            await page.goto(`${base}/v10?view=research&market=${market}&ticker=${ticker}`, { waitUntil: 'domcontentloaded' });
            await panel.locator('summary').press('Enter');
        };
        const noOverflow = async () => assert.ok(await panel.evaluate(el =>
            el.scrollWidth <= el.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1),
        `Overflow at ${width}px in ${theme}`);
        await visit();
        const input = panel.getByLabel('Question for US AAPL');
        const submit = button('Save question on this device');
        await input.fill(text);
        await panel.getByLabel('Annual figure').selectOption('income');
        await panel.getByLabel('Look for').selectOption('lower');
        await panel.getByText(/Baseline · 2024-06-30 · USD 100 · SEC EDGAR/).waitFor();
        await panel.getByLabel('Annual figure').selectOption('revenue');
        await panel.getByLabel('Look for').selectOption('higher');
        assert.equal(await saved(), null);
        await submit.press('Enter');
        await card.getByText(text, { exact: true }).waitFor();
        const original = await saved();
        assert.equal(JSON.parse(original)[0].text, text);
        await noOverflow();

        stage = 'quote';
        await visit();
        await card.getByText(/Waiting for a newer annual period/).waitFor();
        assert.equal(await saved(), original);
        if (width === 1280) {
            stage = 'revision';
            await visit();
            await card.getByText(/Same period, revised figure/).waitFor();
            stage = 'missing';
            await visit();
            await card.getByText(/Unverified. A comparable annual figure is unavailable/).waitFor();
            stage = 'short';
            await visit();
            await card.getByText(/Unverified. A comparable annual figure is unavailable/).waitFor();
            assert.equal(await saved(), original);
        }
        stage = 'next';
        await visit('MY');
        const revisit = panel.getByRole('link', { name: 'US AAPL' });
        await revisit.waitFor();
        assert.equal(await card.count(), 0);
        await revisit.press('Enter');
        await page.waitForURL(target => target.pathname === '/v10' && target.searchParams.get('ticker') === 'AAPL'
            && target.searchParams.get('market') === 'US' && target.hash === '#v10-research-questions');
        await card.getByText('New period · criterion met').waitFor();
        assert.match(await card.innerText(), /2024-06-30 · USD 1,000[\s\S]*2025-06-30 · USD 1,100[\s\S]*SEC EDGAR/);
        assert.match(await card.getByRole('link', { name: 'Review financials' }).getAttribute('href'), /tab=financials.*#v10-financial-evidence/);
        assert.equal(await saved(), original);
        await noOverflow();
        await panel.screenshot({ path: `${out}/${width}-${theme}.png` });
        if (width === 1280) {
            stage = 'failed';
            await visit();
            await page.getByRole('alert').filter({ hasText: 'Fixture snapshot unavailable' }).waitFor();
            await card.getByText(text, { exact: true }).waitFor();
            assert.equal(await submit.count(), 0);
            assert.equal(await card.getByRole('link', { name: 'Review financials' }).count(), 0);
            assert.doesNotMatch(await card.innerText(), /Current reading|criterion met|criterion not met/);
            assert.equal(await saved(), original);
        }
        await button('Clear question').click();
        assert.equal(await saved(), null);
        if (width === 1280 && theme === 'light') {
            stage = 'next';
            await visit();
            await page.evaluate(name => {
                const write = Storage.prototype.setItem;
                Storage.prototype.setItem = function (key, value) {
                    if (key === name) throw new DOMException('Full', 'QuotaExceededError');
                    return write.call(this, key, value);
                };
            }, key);
            await input.fill(text);
            await submit.click();
            await panel.getByRole('alert').filter({ hasText: 'Question not saved' }).waitFor();
            assert.equal(await input.inputValue(), text);
            assert.equal(await saved(), null);
            await visit();
            await input.fill(text);
            await submit.click();
            await card.waitFor();
            stage = 'failed';
            await visit();
            page.once('dialog', dialog => dialog.accept());
            await button('Clear all annual questions').click();
            assert.equal(await saved(), null);
            stage = 'next';
            await page.goto(base + '/v9?view=research&market=US&ticker=AAPL', { waitUntil: 'domcontentloaded' });
            await page.getByRole('region', { name: 'Security price and key metrics' }).waitFor();
            assert.equal(await panel.count(), 0);
        }
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.61 research question browser checks passed.');
} finally {
    await browser.close();
}
