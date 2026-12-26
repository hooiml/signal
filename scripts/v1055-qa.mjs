import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { discoveryFixture, fixtureTime, makeDiscoveryRow } from './harness/discover-rankings-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const output = '.tmp/v1055';
const fixture = structuredClone(discoveryFixture);
const { data } = fixture;
data.candidates.push(makeDiscoveryRow({ symbol: 'IBM', name: 'IBM' }),
    makeDiscoveryRow({ symbol: 'MSFT', momentum6MonthAvailable: false }));
data.recoveryCandidates = [makeDiscoveryRow({ symbol: 'AMD', name: 'AMD' })];
const ranked = [...data.candidates, ...data.contenders];
for (const row of [...ranked, ...data.emergingCandidates, ...data.recoveryCandidates]) {
    row.priceObservedAt = '2026-11-25T21:00:00.000Z';
}
const universe = [...ranked.map(row => row.symbol), 'AMD', 'OLD'];
data.universeSize = data.scannedCount = universe.length;
data.rankingVersion = '4';
data.scanCoverage = { universe, checkedSymbols: universe };
const [apple, , nvidia, cat, , microsoft, cost] = ranked;
const prior = [microsoft, nvidia, cat, cost, { ...apple, symbol: 'OLD' }, apple];
data.dailyChanges = {
    date: '2026-11-25', previousDate: '2026-11-24', warningHistory: [],
    comparison: {
        previousGeneratedAt: '2026-11-24T22:00:00.000Z',
        previousScannedSymbols: universe.filter(symbol => symbol !== 'CAT'), currentScannedSymbols: universe,
        candidates: prior.map(({ symbol, sector, risk }, i) => ({ symbol, sector, risk, rank: i + 1 })),
        earlyCandidates: null, partialCoverage: true,
    },
};

async function run(browser, width, theme) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: width < 600, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const errors = [], requests = [];
    const label = width + '-' + theme;
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    try {
        const platform = v9PlatformReadFixture(origin);
        await context.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname.startsWith('/api/')) requests.push(url.pathname);
            if (url.pathname === '/api/research/discovery') return route.fulfill({ json: fixture });
            if (url.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true, data: {
                generatedAt: data.generatedAt, rangeDays: 90, timezone: 'UTC', events: [], macroEvents: [],
                warnings: [], discoveryEarnings: [],
            } } });
            return platform(route);
        });
        await page.clock.install({ time: fixtureTime });
        await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
        page.on('requestfailed', request => {
            if (new URL(request.url()).origin === origin && !request.failure()?.errorText.includes('ABORTED')) errors.push(request.url());
        });
        await page.goto(origin + '/v10?view=discover&discover=trending&market=US', { waitUntil: 'networkidle' });
        const map = page.locator('details').filter({ has: page.locator('summary', { hasText: 'Sector heatmap' }) });
        const summary = map.locator('summary');
        const tech = map.getByRole('button', { name: /^Technology/ });
        const stocks = map.getByRole('group', { name: 'Preview stocks' });
        const capture = async state => {
            assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
            assert.ok(await map.evaluate(root => {
                const box = root.getBoundingClientRect();
                const buttons = Array.from(root.querySelectorAll('button'));
                const rects = buttons.map(button => button.getBoundingClientRect());
                return document.documentElement.scrollWidth <= innerWidth + 1 && root.scrollWidth <= root.clientWidth + 1
                    && buttons.every((button, i) => {
                        const r = rects[i];
                        return r.left >= box.left && r.right <= box.right && r.height >= 44
                            && button.scrollWidth <= button.clientWidth + 1
                            && [...button.children].every(child => child.getBoundingClientRect().right <= r.right + 1)
                            && rects.slice(i + 1).every(s => s.left >= r.right || s.right <= r.left || s.top >= r.bottom || s.bottom <= r.top);
                    });
            }), label + ' ' + state + ' overflow or overlap');
            await map.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
            await map.screenshot({ path: output + '/' + label + '-' + state + '.png' });
        };
        await summary.waitFor();
        const before = requests.length;
        await summary.press('Enter');
        await map.getByText(/Matched 3 of 6 measured/).waitFor();
        assert.match(await tech.innerText(), /Top 5 · 2\/3 → 2\/3\s*Entered AAPL\s*Left MSFT/);
        assert.equal(await map.getByText(/^Top 5 ·/).count(), 1);
        await capture('leaders');
        await tech.press('Space');
        await map.getByRole('button', { name: 'Show all sectors' }).waitFor();
        assert.equal(await stocks.getByRole('button').count(), 4);
        const six = map.getByRole('button', { name: '6M', exact: true });
        if (width < 600) await six.tap();
        else await six.click();
        await map.getByText(/Matched 2 of 5 measured/).waitFor();
        assert.match(await tech.innerText(), /Top 5 · 1\/2 → 2\/2\s*Entered AAPL/);
        assert.doesNotMatch(await tech.innerText(), /MSFT/);
        await capture('technology');
        const preview = stocks.getByRole('button', { name: /^AAPL/ });
        await preview.press('Enter');
        await page.getByTestId('discover-rank-context').getByText('Why it ranks #1').waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('dialog').waitFor({ state: 'hidden' });
        assert.ok(await preview.evaluate(node => document.activeElement === node));
        await map.getByRole('button', { name: 'Show all sectors' }).click();
        await page.locator('[data-scan-group="contenders"]').click();
        await map.getByText('Left COST').waitFor();
        assert.match(await map.innerText(), /Top 5 · 1\/1 → 0\/1/);
        await page.locator('[data-scan-group="recovery"]').click();
        await map.getByText(/Recovery · 1\/1 measured/).waitFor();
        assert.doesNotMatch(await map.innerText(), /Top 5/);
        assert.deepEqual(requests.slice(before), [], 'Heatmap interactions must reuse scan data');
        assert.deepEqual(errors, []);
    } catch (error) {
        await page.screenshot({ path: output + '/' + label + '-failure.png' });
        throw error;
    } finally {
        await context.close();
    }
}

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.55 heatmap checks passed. Inspect ' + output + ' for visual verification.');
} finally {
    await browser.close();
}
