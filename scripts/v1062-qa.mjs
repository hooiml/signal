import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { ideaFixture } from './harness/v1050-ideas-fixture.mjs';
import { ideaFixture as researchIdea } from './qa/v1051-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const output = '.tmp/v1062';
const generated = Date.parse(ideaFixture.data.generatedAt);
const screen = JSON.stringify({ minScore: 99 });
await mkdir(output, { recursive: true });

async function run(browser, width, theme) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: width === 375, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    const label = width + '-' + theme;
    const errors = [];
    const fixture = structuredClone(ideaFixture);
    Object.assign(fixture.data.candidates[1], { earlyTrendStage: 'emerging', distanceFromMa50Percent: 3 });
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
        await page.clock.install({ time: new Date(generated + 10 * 60_000) });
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
        const params = () => new URL(page.url()).searchParams;
        const summary = page.locator('[data-idea-summary]');
        const panel = page.getByRole('region', { name: 'Ideas to investigate' });
        const bar = page.getByTestId('discover-filter-bar');
        const sector = bar.getByLabel('Filter by sector', { exact: true });
        const clear = summary.getByRole('button', { name: 'Clear scan filters', exact: true });
        const capture = async (state, root = summary) => {
            await root.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
            assert.equal(await root.getByRole('button').count(), state === 'unknown-earnings' ? 0 : 1);
            if (state === 'overlap') {
                await page.getByRole('region', { name: 'US stock scan' }).getByRole('button', { name: 'View rankings' }).waitFor();
                await root.getByRole('button', { name: 'Find a peer outside my filters for MSFT' }).waitFor();
            }
            assert.ok(await root.evaluate(el => {
                const box = el.getBoundingClientRect();
                const children = [...el.querySelectorAll('button, a, article, p[data-idea-summary], :scope > span, :scope > [role=status]')];
                const rects = children.map(child => child.getBoundingClientRect());
                return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                    && children.every((child, i) => {
                        const r = rects[i];
                        return r.left >= box.left - 1 && r.right <= box.right + 1 && child.scrollWidth <= child.clientWidth + 1
                            && (!child.matches('button, a') || r.height >= 44)
                            && children.every((other, j) => child.contains(other) || other.contains(child)
                                || rects[j].top >= r.bottom - 1 || rects[j].bottom <= r.top + 1
                                || rects[j].right <= r.left + 1 || rects[j].left >= r.right - 1);
                    });
            }), label + ' ' + state + ' overflow or overlap');
            await page.screenshot({ path: output + '/' + label + '-' + state + '.png' });
        };
        await page.goto(origin + '/v10?view=discover&discover=trending&market=US&screen=' + encodeURIComponent(screen),
            { waitUntil: 'networkidle' });
        await clear.waitFor();
        assert.match(await summary.innerText(), /Scanned 10 min ago\. 0 of 4 ranked stocks passed the active filters/);
        await bar.getByRole('button', { name: 'Remove Score ≥ 99' }).waitFor();
        assert.equal(await panel.count(), 0);
        await capture('rule');
        await page.clock.fastForward(51 * 60_000);
        const scan = page.locator('[data-discover-scan-status]');
        const refresh = scan.getByRole('button', { name: 'Refresh scan', exact: true });
        await scan.locator('[data-scan-age="stale"]').waitFor();
        assert.match(await scan.innerText(), /4 stocks ranked in the last scan\. Refresh for current ideas\./);
        assert.equal(await summary.count(), 0);
        assert.equal(params().get('screen'), screen);
        assert.equal(scans, 1, 'Expiration must not fetch another scan');
        await capture('expired', scan);
        fixture.data.generatedAt = new Date(generated + 3_600_000).toISOString();
        await refresh.press('Enter');
        await clear.waitFor();
        assert.equal(scans, 2);
        assert.equal(params().get('screen'), screen);
        await clear.press('Enter');
        await panel.waitFor();
        assert.equal(await panel.locator('article').count(), 3);
        assert.equal(await summary.count(), 0);
        assert.equal(params().has('screen'), false);
        await sector.selectOption('Industrials');
        await clear.waitFor();
        assert.match(await summary.innerText(), /1 had incomplete or outdated evidence/);
        await capture('evidence');
        await sector.selectOption('Technology');
        await bar.getByRole('button', { name: /^(More filters|Filters)( |$)/ }).press('Enter');
        const form = bar.getByRole('form', { name: 'Screen criteria' });
        await form.locator('[name="minQuality"]').fill('75');
        await form.getByRole('button', { name: 'Apply filters' }).click();
        await summary.filter({ hasText: '1 stock qualified for multiple ideas' }).waitFor();
        assert.match(await summary.innerText(), /1 of 4 ranked stocks/);
        assert.equal(await panel.locator('article').count(), 1);
        assert.equal(scans, 2, 'Changing filters should reuse the completed scan');
        await capture('overlap', panel);
        const card = panel.locator('[data-idea="emerging"]');
        assert.match(await card.locator('h4').textContent(), /MSFT\s+#2/);
        const [reason, concern] = await card.locator('p').allTextContents();
        const link = card.getByRole('link', { name: /MSFT research · Is the price trend broadening/ });
        if (width === 375) await link.tap();
        else await link.press('Enter');
        const originText = await page.locator('[data-research-scan]').innerText();
        assert.ok(originText.includes(reason) && originText.includes(concern));
        await page.getByRole('link', { name: 'Return to filtered scan' }).click();
        await page.waitForFunction(() => document.activeElement?.getAttribute('data-idea-symbol') === 'MSFT');
        assert.equal(await sector.inputValue(), 'Technology');
        assert.deepEqual(JSON.parse(params().get('screen')), { minQuality: 75 });
        assert.match(await summary.innerText(), /Each stock appears once/);
        await page.waitForLoadState('networkidle');
        const afterReturn = scans;
        await page.clock.fastForward(60 * 60_000);
        await scan.locator('[data-scan-age="stale"]').waitFor();
        assert.equal(await panel.count(), 0, 'A visible idea must expire in place');
        assert.equal(scans, afterReturn);
        if (width === 375 && theme === 'dark') {
            await page.clock.setFixedTime(new Date(Date.parse(fixture.data.generatedAt) + 60_000));
            const earnings = encodeURIComponent(JSON.stringify({ earningsDays: 7 }));
            await page.goto(origin + '/v10?view=discover&discover=trending&market=US&screen=' + earnings,
                { waitUntil: 'networkidle' });
            await summary.filter({ hasText: '4 lacked current data' }).waitFor();
            await refresh.waitFor();
            assert.match(await summary.innerText(), /4 lacked current data for the active filters/);
            assert.equal(await clear.count(), 0);
            await capture('unknown-earnings');
        }
        assert.deepEqual(errors, []);
        console.log('V10.62 passed', label);
    } catch (error) {
        await page.screenshot({ path: output + '/' + label + '-failure.png' });
        throw error;
    } finally { await context.close(); }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) {
        for (const theme of ['light', 'dark']) await run(browser, width, theme);
    }
} finally { await browser.close(); }
