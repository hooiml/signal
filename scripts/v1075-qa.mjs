import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { overlappingIdeas } from './harness/v1075-fixture.mjs';
import { ideaFixture as researchIdea } from './qa/v1051-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin) && new URL(origin).origin === origin,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const output = '.tmp/v1075';
await mkdir(output, { recursive: true });

async function run(browser, width, theme) {
    const phone = width === 375;
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: phone,
        colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    const label = width + '-' + theme;
    const errors = [];
    const fixture = overlappingIdeas();
    const platform = v9PlatformReadFixture(origin);
    let scans = 0;
    try {
        page.setDefaultTimeout(12_000);
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (!request.failure()?.errorText.includes('ERR_ABORTED')) errors.push(request.url());
        });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        await page.clock.setFixedTime(new Date(fixture.data.generatedAt));
        await context.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname === '/api/research/discovery') {
                scans++;
                return route.fulfill({ json: fixture });
            }
            if (url.pathname === '/api/research/symbol/MSFT') {
                const research = researchIdea(fixture.data.generatedAt);
                research.data.symbol = 'MSFT';
                research.data.quote.name = 'Fixture MSFT';
                return route.fulfill({ json: research });
            }
            return platform(route);
        });

        const screen = JSON.stringify({ minQuality: 75 });
        const start = new URL('/v10', origin);
        start.search = new URLSearchParams({ view: 'discover', discover: 'trending', market: 'US',
            sector: 'Technology', screen }).toString();
        await page.goto(start.href, { waitUntil: 'networkidle' });
        const panel = page.getByRole('region', { name: 'Ideas to investigate' });
        const card = panel.locator('[data-idea="emerging"]');
        const toggle = card.locator('summary').filter({ hasText: 'Also qualifies for' });
        const extra = card.locator('[data-additional-idea="quality"]');
        const question = 'Did cash flow keep up with earnings?';
        const link = extra.getByRole('link', { name: 'MSFT research · ' + question, exact: true });
        const activate = control => phone ? control.tap() : control.press('Enter');
        const params = () => new URL(page.url()).searchParams;
        const checkScan = async () => {
            await toggle.waitFor();
            assert.equal(await panel.locator('article').count(), 1);
            assert.match(await card.locator('h4').textContent(), /MSFT\s+#2 · Emerging trend/);
            assert.equal(await page.getByTestId('discover-filter-bar').getByLabel('Filter by sector', { exact: true }).inputValue(), 'Technology');
            assert.deepEqual(JSON.parse(params().get('screen')), { minQuality: 75 });
            assert.equal(await page.locator('[data-scan-group="leaders"]').getAttribute('aria-pressed'), 'true');
            await page.locator('[data-scan-row="MSFT"][value="2"]').waitFor();
        };
        const capture = async state => {
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
            assert.ok(await card.evaluate(root => {
                const box = root.getBoundingClientRect();
                const items = [...root.querySelectorAll('h4, p, summary, a, button, [data-additional-idea] > strong')];
                const rects = items.map(item => item.getBoundingClientRect());
                return document.documentElement.scrollWidth <= innerWidth + 1 && root.scrollWidth <= root.clientWidth + 1
                    && items.every((item, i) => {
                        const r = rects[i];
                        return r.left >= box.left - 1 && r.right <= box.right + 1 && item.scrollWidth <= item.clientWidth + 1
                            && (!item.matches('a, button, summary') || r.height >= 44)
                            && rects.every((other, j) => i === j || other.top >= r.bottom - 1 || other.bottom <= r.top + 1
                                || other.right <= r.left + 1 || other.left >= r.right - 1);
                    });
            }), label + ' ' + state + ' card overflow, overlap or short control');
            await page.screenshot({ path: output + '/' + label + '-' + state + '.png' });
        };

        await checkScan();
        assert.equal(await card.locator('details[open]').count(), 0);
        await card.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await capture('collapsed');
        await activate(toggle);
        await link.waitFor();
        assert.equal(await card.getByRole('link').count(), 2);
        const [reason, concern] = await extra.locator('p').allTextContents();
        assert.match(reason, /positive free cash flow/);
        assert.equal(concern, 'Concern Valuation looks expensive.');
        assert.equal(scans, 1, 'Expanding a question must reuse the completed scan');
        await capture('expanded');
        if (!phone) {
            await page.keyboard.press('Tab');
            assert.ok(await link.evaluate(el => el === document.activeElement));
        }
        await activate(link);
        const heading = page.locator('#v10-idea-question');
        await heading.waitFor();
        assert.equal(await heading.textContent(), question);
        for (const [key, value] of Object.entries({ idea: 'quality', view: 'research', market: 'US', ticker: 'MSFT',
            scanRow: 'MSFT', fromScan: 'trending', scanMarket: 'US', sector: 'Technology', screen })) {
            assert.equal(params().get(key), value, key);
        }
        const explanation = await page.locator('[data-research-scan]').innerText();
        assert.ok(explanation.includes(reason) && explanation.includes(concern), explanation);
        await heading.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await page.screenshot({ path: output + '/' + label + '-research.png' });
        await page.goBack();
        await checkScan();
        await page.waitForFunction(() => document.activeElement?.matches('details[open] [data-additional-idea="quality"] a[data-idea-symbol="MSFT"]'));
        assert.ok(await link.evaluate(el => {
            const box = el.getBoundingClientRect();
            return box.top >= 0 && box.bottom <= innerHeight;
        }));
        await capture('back');
        await activate(toggle);
        await link.waitFor({ state: 'hidden' });
        await card.getByRole('link', { name: 'MSFT research · Is the price trend broadening?' }).waitFor();
        assert.deepEqual(errors, []);
        console.log('V10.75 passed', label);
    } catch (error) {
        await page.screenshot({ path: output + '/' + label + '-failure.png' });
        throw error;
    } finally { await context.close(); }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
} finally { await browser.close(); }
