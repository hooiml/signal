import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { rankFixture } from './harness/v1065-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const output = '.tmp/v1065';
const fixture = rankFixture();
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 375]) for (const colorScheme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme, hasTouch: width < 600,
            serviceWorkers: 'block', reducedMotion: 'reduce', locale: 'en-US' });
        page.setDefaultTimeout(12000);
        const errors = [];
        let scans = 0;
        page.on('pageerror', error => errors.push(error.message));
        await page.clock.setFixedTime(new Date(Date.parse(fixture.data.generatedAt) + 60000));
        await page.addInitScript(theme => {
            localStorage.setItem('signal-v8-theme-v1', theme);
            localStorage.setItem('signal-v9-daily-brief-day', '2026-11-26');
        }, colorScheme);
        const platform = v9PlatformReadFixture(origin);
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname !== '/api/research/discovery') return platform(route);
            scans++;
            return route.fulfill({ json: fixture });
        });
        await page.goto(origin + '/v10?view=discover&discover=trending&market=US', { waitUntil: 'networkidle' });
        const preview = page.getByRole('button', { name: 'Preview AAPL', exact: true });
        await preview.waitFor();
        const before = scans;
        assert.ok(before > 0);
        const dialog = page.getByRole('dialog');
        const history = dialog.getByRole('region', { name: 'Rank history' });
        const movement = symbol => history.locator(`[data-rank-move="${symbol}"]`);
        const capture = async step => {
            await history.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), colorScheme);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
            for (const element of [dialog, history]) assert.ok(await element.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
            await history.screenshot({ path: `${output}/${width}-${colorScheme}-${step}.png` });
        };
        await preview.press('Enter');
        await history.getByRole('heading', { name: 'Why the rank moved' }).waitFor();
        assert.match(await movement('AAPL').innerText(), /#3 → #1.*Score 91 → 90 \(-1\).*Trend \(65%\) 96 → 91.*Quality \(35%\) 82 → 87.*Passed 2 stocks/s);
        await capture('preview');
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Preview AAPL');
        await page.getByRole('button', { name: 'Compare', exact: true }).press('Space');
        assert.match(await movement('LLY').innerText(), /#1 → #2.*1 stock moved ahead/s);
        await capture('compare');
        await dialog.getByLabel('Second candidate').selectOption('NVDA');
        const legacy = await movement('NVDA').innerText();
        assert.match(legacy, /#2 → #3.*Rank change only/s);
        assert.doesNotMatch(legacy, /Trend|Quality|moved ahead/);
        await capture('legacy');
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        assert.equal(scans, before, 'History must reuse the displayed scan');
        assert.deepEqual(errors, []);
        await page.close();
    }
    console.log('V10.65 rank movement browser checks passed.');
} finally {
    await browser.close();
}
