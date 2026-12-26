import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL ?? 'http://127.0.0.1:3000';
const url = new URL(origin);
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname) && url.protocol === 'http:' && url.origin === origin);
const output = '.tmp/v102-pulse';
await mkdir(output, { recursive: true });

// The same recorded series powers the chart, the reconciled move and the annual comparison.
const previousSnapshot = {
    snapshot_date: '2026-09-11', composite_score: 50, tier: 'neutral',
    metadata_snapshot: { scoring_model_version: '2.2.0' },
    components: { vix: {
        display_name: 'VIX Index', raw_value: 22, score: 50, weight: .4, unit: 'VIX points',
        last_updated: '2026-09-10T20:00:00.000Z', timestamp_basis: 'observed',
    } },
};
const historySnapshots = Array.from({ length: 365 }, (_, i) => ({
    snapshot_date: new Date(Date.UTC(2026, 8, 11 - i)).toISOString().slice(0, 10),
    composite_score: 50 + Math.round(Math.sin(i / 8) * 11),
    tier: 'neutral', origin: 'observed', model_version: '2.2.0',
}));
const market = marketRequestFixture({
    previousSnapshot, historySnapshots,
    providerOverrides: { fetchVIX: () => ({ price: 18, change: 0, observedAt: new Date('2026-09-11T20:00:00Z') }) },
});
const query = 'market=US&mode=standard&enableSocial=true';
const reading = await (await market.route.GET(market.request(query))).json();
assert.equal(reading.data.composite_score, 59);
assert.equal(reading.data.metadata.score_history.length, 366);

async function checkChart(page, width, name) {
    const plot = page.locator('#v10-market-history svg[role="slider"]');
    await plot.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const bounds = await plot.boundingBox();
    const x = part => Math.round(bounds.x + bounds.width * part);
    const y = Math.round(bounds.y + bounds.height / 2);
    const tip = page.locator('#v10-market-history [aria-hidden="true"]').filter({ hasText: 'Daily score' }).last();
    async function checkTip() {
        await tip.waitFor();
        const rect = await tip.boundingBox();
        assert.ok(rect.x >= -1 && rect.x + rect.width <= width + 1, 'Tooltip exceeded viewport');
        assert.match(await tip.innerText(), /\/100/);
    }
    if (width > 375) {
        for (const fraction of [.03, .49, .97]) {
            await page.mouse.move(x(fraction), y);
            await checkTip();
        }
        await page.screenshot({ path: output + '/' + name + '-tooltip.png' });
        await page.mouse.move(0, 0);
    } else {
        const session = await page.context().newCDPSession(page);
        const touch = (type, fraction) => session.send('Input.dispatchTouchEvent', {
            type, touchPoints: fraction ? [{ x: x(fraction), y }] : [],
        });
        const before = await plot.getAttribute('aria-valuenow');
        await touch('touchStart', .15);
        await touch('touchMove', .35);
        await touch('touchMove', .68);
        await checkTip();
        await page.screenshot({ path: output + '/' + name + '-scrub.png' });
        await touch('touchEnd');
        await tip.waitFor({ state: 'hidden' });
        const selected = Number(await plot.getAttribute('aria-valuenow'));
        assert.ok(selected > 0 && selected < Number(before), 'Touch drag should preview an earlier date');
        assert.equal(await page.getByText('Return to current', { exact: false }).count(), 0, 'Touch drag entered replay');
        await session.detach();
    }
}

async function checkCardSpacing(page, name) {
    const card = page.locator('button[data-indicator="vix"]').first();
    const readCard = () => card.evaluate(node => ({
        text: node.innerText, width: node.offsetWidth, height: node.offsetHeight,
    }));
    const normal = await readCard();
    const settings = page.getByRole('button', { name: 'Settings', exact: true });
    const toggle = page.getByRole('switch', { name: 'Compact Market cards' });
    const key = 'signal-v10-market-density-v1';
    for (const compact of [true, false]) {
        await settings.click();
        assert.equal(await toggle.isChecked(), !compact);
        await toggle.press('Space');
        assert.equal(await toggle.isChecked(), compact);
        await page.getByRole('button', { name: 'Close settings' }).click();
        assert.equal(await page.evaluate(k => localStorage.getItem(k), key), compact ? 'compact' : null);
        const current = await readCard();
        if (compact) {
            assert.ok(current.height < normal.height);
            assert.equal(current.width, normal.width);
            assert.equal(current.text, normal.text);
            await card.scrollIntoViewIfNeeded();
            await page.screenshot({ path: output + '/' + name + '-compact.png' });
        } else assert.deepEqual(current, normal);
    }
}

async function checkReplayFocus(page) {
    await page.getByRole('button', { name: 'Same-score outcomes', exact: true }).click();
    const compare = page.getByRole('button', { name: 'Compare outcomes', exact: true });
    await compare.waitFor();
    // Hold the first lazy comparison chunk until the destination has focus.
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route('**/*.js', async route => { await gate; await route.fallback(); });
    const target = page.locator('#v10-same-score');
    try {
        await compare.click();
        await target.getByRole('status').filter({ hasText: 'Comparing past readings' }).waitFor();
        await page.waitForFunction(() => document.activeElement?.id === 'v10-same-score');
        assert.ok(await target.evaluate(node => {
            const { top } = node.getBoundingClientRect();
            return top >= 0 && top < innerHeight;
        }), 'Outcomes target missed the viewport');
    } finally { release(); }
    await target.getByRole('heading', { name: 'Same-score outcomes' }).waitFor();
    assert.ok(await target.evaluate(node => node === document.activeElement));
    await page.getByRole('button', { name: 'Return to latest', exact: true }).click();
    await target.waitFor({ state: 'detached' });
}

const browser = await chromium.launch();
try {
    // An unqualified cold visit must not start a US read ahead of the user's
    // saved settings. A complete URL can override those settings.
    for (const [path, expected] of [['/v10', 'MY:contrarian:false'], ['/v10?' + query, 'US:standard:true']]) {
        const page = await browser.newPage({ serviceWorkers: 'block' });
        const requests = [];
        const market = expected.split(':')[0];
        const benchmarks = [];
        const internals = [];
        page.on('request', request => {
            const { pathname, searchParams } = new URL(request.url());
            if (pathname.startsWith('/api/research/chart/')) benchmarks.push([pathname.split('/').at(-1), searchParams.get('market')]);
            if (pathname === '/api/signals/internals') internals.push(searchParams.get('market'));
        });
        const fixture = v9PlatformReadFixture(origin, { onScore(key) { requests.push(key); } });
        await page.addInitScript(() => localStorage.setItem('signal-dashboard-config',
            JSON.stringify({ market: 'MY', mode: 'contrarian', enableSocial: false })));
        await page.route('**/*', async route => {
            if (new URL(route.request().url()).origin !== origin) return route.abort();
            if (!await fulfillPulseCalendarRead(route)) await fixture(route);
        });
        await page.goto(origin + path, { waitUntil: 'domcontentloaded' });
        await page.getByTestId('connected-score').first().waitFor({ timeout: 12000 });
        assert.deepEqual(requests, [expected], 'Expected exactly one score matching the effective configuration');
        assert.deepEqual(benchmarks, [[market === 'MY' ? 'KLCI' : 'VOO', market]]);
        assert.deepEqual(internals, [market]);
        await page.close();
    }
    for (const width of [1280, 768, 375]) for (const colorScheme of ['light', 'dark']) {
        const name = width + '-' + colorScheme;
        const context = await browser.newContext({
            viewport: { width, height: width === 375 ? 812 : 900 }, colorScheme, hasTouch: width === 375, serviceWorkers: 'block',
        });
        const page = await context.newPage();
        page.setDefaultTimeout(8000);
        const errors = [];
        const requests = [];
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        const fixture = v9PlatformReadFixture(origin, { onScore(key) {
            requests.push(key);
            return { json: reading };
        } });
        await context.route('**/*', async route => {
            const url = new URL(route.request().url());
            if (url.origin !== origin) return route.abort();
            if (url.pathname === '/api/signals/replay') {
                const summary = { date: previousSnapshot.snapshot_date, score: previousSnapshot.composite_score,
                    tier: 'neutral', origin: 'observed', coverageNote: null, hasFullEvidence: true, updatedAt: '2026-09-11T20:00:00Z' };
                const data = url.searchParams.has('date') ? {
                    summary, confidenceLevel: 'normal', agreementPercent: 60, majoritySignal: 'NEUTRAL',
                    components: [{ key: 'vix', displayName: 'VIX Index', rawValue: 22, score: 50, weight: .4,
                        signal: 'neutral', lastUpdated: previousSnapshot.components.vix.last_updated, timestampBasis: 'observed' }],
                    scoreDrivers: [], indexTrend: [], signalQuality: {}, interpretationContext: {}, metadata: previousSnapshot.metadata_snapshot,
                } : { market: 'US', mode: 'standard', enableSocial: true, summaries: [summary] };
                return route.fulfill({ json: { success: true, data } });
            }
            if (!await fulfillPulseCalendarRead(route)) await fixture(route);
        });
        try {
            await page.goto(origin + '/v10?' + query, { waitUntil: 'domcontentloaded' });
            const regime = page.getByTestId('pulse-regime');
            await regime.getByText(/Past year · percentile/).waitFor();
            await regime.locator('summary').click();
            assert.match(await page.getByTestId('pulse-year-context').innerText(), /of 365 comparable daily scores/);
            assert.match(await regime.innerText(), /Missing inputs use 50\/100/);
            await regime.locator('summary').click();
            const movers = page.locator('details').filter({ has: page.getByRole('heading', { name: 'What moved the score?', includeHidden: true }) });
            await page.locator('summary').filter({ hasText: 'Largest move' }).click();
            assert.match(await movers.innerText(), /VIX Index.*\+9\.24 pts/);
            assert.match(await movers.innerText(), /since 11 Sept? 2026/);
            assert.equal(await movers.locator('li').count(), 1);
            await movers.scrollIntoViewIfNeeded();
            await page.screenshot({ path: output + '/' + name + '-movers.png' });
            await movers.locator('summary').click();
            await page.getByText(/Next expected: Cboe trading session/).first().waitFor();
            await checkChart(page, width, name);
            await checkCardSpacing(page, name);
            await checkReplayFocus(page);
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
            assert.deepEqual(requests, ['US:standard:true']);
            assert.deepEqual(errors, []);
            console.log(name, 'annual rank, dated move, schedule, chart, replay focus and request checks passed');
        } catch (error) {
            await page.screenshot({ path: output + '/' + name + '-failure.png', fullPage: true });
            console.error(name, errors, requests);
            throw error;
        } finally {
            await context.close();
        }
    }
} finally {
    await browser.close();
}
