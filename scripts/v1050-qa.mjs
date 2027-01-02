import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { ideaFixture } from './harness/v1050-ideas-fixture.mjs';
import { ideaFixture as researchIdea } from './qa/v1051-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const output = '.tmp/v1050';
await mkdir(output, { recursive: true });
const cases = [
    ['emerging', 'AAPL', 'Is the price trend broadening?'],
    ['quality', 'MSFT', 'Did cash flow keep up with earnings?'],
    ['improving', 'NVDA', 'Did business results improve too?'],
];

async function run(browser, width, theme, index) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: width === 375, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    const label = width + '-' + theme;
    const errors = [];
    const platform = v9PlatformReadFixture(base);
    const market = theme === 'light' ? 'US' : 'MY';
    const start = base + '/v10?view=discover&discover=trending&market=' + market + '&lowRisk=1';
    let scans = 0, stale = false;
    try {
        page.setDefaultTimeout(12_000);
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (!request.failure()?.errorText.includes('ERR_ABORTED')) errors.push(request.url());
        });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        await page.clock.setFixedTime(new Date(ideaFixture.data.generatedAt));
        await context.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== base) return route.abort();
            if (url.pathname === '/api/research/discovery') {
                scans++;
                const fixture = structuredClone(ideaFixture);
                if (stale) fixture.data.generatedAt = '2026-11-26T01:00:00Z';
                fixture.data.warnings.push('Could not confirm that this scan was saved to Discovery history.');
                return route.fulfill({ json: fixture });
            }
            if (url.pathname.startsWith('/api/research/symbol/')) {
                const fixture = researchIdea(ideaFixture.data.generatedAt);
                fixture.data.symbol = url.pathname.split('/').at(-1);
                fixture.data.quote.name = 'Fixture ' + fixture.data.symbol;
                return route.fulfill({ json: fixture });
            }
            return platform(route);
        });
        await page.goto(start, { waitUntil: 'networkidle' });
        const panel = page.getByRole('region', { name: 'Ideas to investigate' });
        const journal = page.locator('summary').filter({ hasText: /^Decision journal$/ });
        const sector = page.getByLabel('Filter by sector', { exact: true });
        const table = page.getByTestId('research-trending');
        const scan = page.getByRole('region', { name: 'US stock scan' });
        const rankings = scan.getByRole('button', { name: 'View rankings' });
        const showMore = panel.getByRole('button', { name: 'Show 2 more ideas' });
        const link = id => panel.locator('[data-idea="' + id + '"] a');
        await panel.waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.equal(scans, 1);
        assert.equal(await table.locator('[data-scan-row]').count(), 3);
        assert.equal(await scan.getByText('History save unconfirmed', { exact: true }).count(), 1);
        assert.equal(await page.getByText('Could not confirm that this scan was saved to Discovery history.', { exact: true }).count(), 0);
        assert.equal(await journal.evaluate(el => el.parentElement.open), false);
        await page.screenshot({ path: output + '/' + label + '-summary.png' });
        const journalBox = await journal.boundingBox(), tableBox = await table.boundingBox();
        assert.ok(width === 375 ? journalBox.y > tableBox.y + tableBox.height : journalBox.y < tableBox.y);
        const compact = await showMore.isVisible();
        if (width === 375) assert.equal(compact, true);
        if (compact) {
            assert.equal(await showMore.getAttribute('aria-expanded'), 'false');
            assert.equal(await link('emerging').isVisible(), true);
            assert.equal(await link('quality').isVisible(), false);
            assert.equal(await link('improving').isVisible(), false);
        }
        const filters = page.getByTestId('discover-filter-bar');
        if (width === 768) {
            await filters.getByRole('button', { name: /^(More filters|Filters)/ }).click();
            await page.getByRole('spinbutton', { name: 'Minimum score' }).fill('80');
            await page.getByRole('button', { name: 'Apply filters', exact: true }).click();
            await table.locator('[data-scan-row="CAT"]').waitFor({ state: 'hidden' });
            assert.equal(await table.locator('[data-scan-row]').count(), 2);
        }
        await scan.getByRole('button', { name: /^Stocks ranked/ }).press('Enter');
        await page.getByRole('dialog', { name: 'How ranking works' }).getByText('Original ranks stay visible after filtering.').waitFor();
        await page.keyboard.press('Escape');
        const heatmap = page.locator('summary', { hasText: 'Sector heatmap' });
        await heatmap.press('Enter');
        await rankings.press('Enter');
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-scan-group')), 'leaders');
        await page.waitForFunction(() => {
            const group = document.activeElement?.getBoundingClientRect();
            const row = document.querySelector('[data-scan-row]')?.getBoundingClientRect();
            const navigation = document.querySelector('nav[aria-label="Mobile navigation"]')?.getBoundingClientRect();
            const viewportBottom = navigation?.height ? navigation.top : innerHeight;
            return group && row && group.top >= 0 && row.top >= group.bottom - 1 && row.bottom <= viewportBottom;
        });
        await page.screenshot({ path: output + '/' + label + '-rankings.png' });
        await heatmap.press('Enter');
        if (width === 768) await filters.getByRole('button', { name: 'Remove Score ≥ 80', exact: true }).click();
        if (compact) await showMore.press('Enter');
        assert.ok(await panel.evaluate(root => {
            const box = root.getBoundingClientRect();
            const cards = [...root.querySelectorAll('article')].map(el => el.getBoundingClientRect());
            return document.documentElement.scrollWidth <= innerWidth + 1 && root.scrollWidth <= root.clientWidth + 1
                && cards.length === 3 && cards.every((card, i) => card.left >= box.left && card.right <= box.right + 1
                    && cards.slice(i + 1).every(other => card.right <= other.left + 1 || card.bottom <= other.top + 1))
                && [...root.querySelectorAll('a')].every(el => el.getBoundingClientRect().height >= 44 && el.scrollWidth <= el.clientWidth + 1);
        }), label + ' card geometry');
        await panel.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await page.screenshot({ path: output + '/' + label + '.png' });
        if (compact) await panel.getByRole('button', { name: 'Show fewer ideas' }).press('Enter');
        await journal.press('Enter');
        await page.getByRole('region', { name: 'Local decision journal' }).waitFor();
        await journal.press('Enter');
        await sector.selectOption('Industrials');
        await page.getByRole('button', { name: 'Clear scan filters', exact: true }).waitFor();
        assert.equal(await panel.count(), 0);
        await table.locator('[data-scan-row="CAT"][value="3"]').waitFor();
        await sector.selectOption('Technology');
        await panel.waitFor();
        assert.equal(await table.locator('[data-scan-row]').count(), 2);
        if (compact) await showMore.press('Enter');
        for (const [id, symbol, question] of cases) {
            assert.ok((await link(id).innerText()).includes(question));
            const query = new URL(await link(id).getAttribute('href'), base).searchParams;
            for (const [key, value] of Object.entries({ idea: id, ticker: symbol, view: 'research', market: 'US',
                scanRow: symbol, fromScan: 'trending', scanMarket: market, sector: 'Technology', lowRisk: '1' })) {
                assert.equal(query.get(key), value, key);
            }
        }
        assert.equal(scans, 1, 'Idea rendering and filtering must reuse the scan');
        const [id, symbol] = cases[index];
        const card = panel.locator('[data-idea="' + id + '"]');
        const [reason, concern] = await card.locator('p').allTextContents();
        if (width === 375) await link(id).tap();
        else await link(id).press('Enter');
        await page.waitForURL(url => url.searchParams.get('idea') === id && url.searchParams.get('ticker') === symbol);
        const explanation = page.locator('[data-research-scan]');
        const question = page.locator('section[aria-labelledby="v10-idea-question"]');
        await question.getByRole('heading', { name: cases[index][2] }).waitFor();
        const text = await explanation.innerText();
        assert.ok(text.includes(reason) && text.includes(concern), text);
        await question.getByRole('link', { name: ['Chart & technicals', 'Profit and free cash flow', 'Reported financial history'][index] }).click();
        await page.locator('[data-research-panel="' + (index ? 'financials' : 'technicals') + '"]').waitFor();
        assert.equal(new URL(page.url()).searchParams.get('idea'), id);
        await page.goBack();
        await question.waitFor();
        assert.equal(await explanation.innerText(), text);
        await page.getByRole('link', { name: 'Return to filtered scan' }).click();
        await page.waitForFunction(value => document.activeElement?.getAttribute('data-idea-symbol') === value, symbol);
        if (compact) assert.equal(await panel.getByRole('button', { name: 'Show fewer ideas' }).getAttribute('aria-expanded'), 'true');
        assert.equal(await sector.inputValue(), 'Technology');
        assert.equal(new URL(page.url()).searchParams.get('market'), market);
        assert.equal(new URL(page.url()).searchParams.get('lowRisk'), '1');
        assert.equal(await page.locator('[data-scan-group="leaders"]').getAttribute('aria-pressed'), 'true');
        if (width === 1280 && theme === 'light') {
            await page.goBack();
            await question.waitFor();
            assert.equal(await explanation.innerText(), text);
            await page.goForward();
            await panel.waitFor();
            await page.goBack();
            await question.waitFor();
            await page.reload({ waitUntil: 'domcontentloaded' });
            await question.waitFor();
            assert.equal(await explanation.innerText(), text);
            await question.getByRole('link', { name: 'Sources & coverage' }).click();
            await page.locator('[data-research-panel="sources"]').waitFor();
            assert.equal(await explanation.innerText(), text);
            await page.getByRole('link', { name: 'Return to filtered scan' }).click();
            await panel.waitFor();
        }
        await page.locator('[data-scan-group="contenders"]').click();
        await table.locator('[data-scan-row="NVDA"][value="4"]').getByText('73', { exact: false }).waitFor();
        await page.locator('[data-scan-group="recovery"]').click();
        assert.equal(await panel.count(), 0);
        stale = true;
        await page.goto(start, { waitUntil: 'networkidle' });
        const refresh = page.getByRole('button', { name: 'Refresh scan', exact: true });
        await refresh.waitFor();
        assert.equal(await panel.count(), 0);
        assert.equal(await table.locator('[data-scan-row]').count(), 3);
        stale = false;
        await refresh.click();
        await panel.waitFor();
        assert.deepEqual(errors, []);
        console.log('V10.50 passed', label, id);
    } catch (error) {
        await page.screenshot({ path: output + '/' + label + '-failure.png' });
        throw error;
    } finally { await context.close(); }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const [index, width] of [1280, 768, 375].entries()) {
        for (const theme of ['light', 'dark']) await run(browser, width, theme, index);
    }
} finally { await browser.close(); }
