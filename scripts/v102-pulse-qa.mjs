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

// Same totals, but three inputs dropped out and their weight returned to neutral.
const coverageMarket = marketRequestFixture({
    historySnapshots, previousSnapshot: { ...previousSnapshot, components: {
        ...previousSnapshot.components,
        aaii: { display_name: 'AAII Investor Sentiment', score: 50, weight: .25, raw_value: 0 },
        put_call: { display_name: 'Put/Call Ratio', score: 50, weight: .2, raw_value: 1 },
        social: { display_name: 'Social sentiment', score: 50, weight: .15, raw_value: 0 },
    } },
    providerOverrides: { fetchVIX: () => ({ price: 18, change: 0, observedAt: new Date('2026-09-11T20:00:00Z') }) },
});
const coverageReading = await (await coverageMarket.route.GET(coverageMarket.request(query))).json();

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

async function checkLayout(page, name) {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const section = page.getByRole('region', { name: 'Workspace layout' });
    await section.locator('summary').press('Enter');
    const move = section.getByRole('button', { name: 'Move Portfolio up' });
    await move.press('Enter');
    assert.ok(await move.evaluate(node => node === document.activeElement));
    assert.equal(await move.getAttribute('aria-disabled'), 'true');
    const first = section.getByRole('listitem').first();
    assert.match(await first.innerText(), /Portfolio/);
    await section.screenshot({ path: output + '/' + name + '-layout.png' });
    await section.getByRole('button', { name: 'Layout 2', exact: true }).click();
    assert.match(await first.innerText(), /Market Pulse/);
    await section.getByRole('button', { name: 'Layout 1', exact: true }).click();
    assert.match(await first.innerText(), /Portfolio/);
    await page.getByRole('button', { name: 'Close settings' }).click();
    const nav = page.getByRole('navigation', { name: /^(Primary|Mobile) navigation$/ }).first();
    assert.match(await nav.getByRole('button').first().innerText(), /Portfolio/);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    if (!await move.isVisible()) await section.locator('summary').click();
    await section.getByRole('button', { name: 'Reset layout 1' }).click();
    assert.match(await first.innerText(), /Market Pulse/);
    assert.equal(await page.evaluate(() => localStorage.getItem('signal-v10-workspace-layouts-v1')), null);
    await page.getByRole('button', { name: 'Close settings' }).click();
}

async function checkSimulator(page, name) {
    const tabs = page.getByRole('group', { name: 'Market score view' });
    await tabs.getByRole('button', { name: 'Breakdown' }).click();
    const panel = page.locator('details').filter({ has: page.getByText('Hypothetical score simulator', { exact: true }) }).last();
    await panel.locator('summary').click();
    const vix = panel.getByRole('spinbutton', { name: /VIX/ });
    assert.equal(await vix.inputValue(), '18');
    const score = panel.getByRole('status');
    assert.match(await score.innerText(), /Hypothetical score 59\/100/);
    await vix.fill('1');
    assert.equal(await vix.getAttribute('aria-invalid'), 'true');
    assert.doesNotMatch(await score.innerText(), /Hypothetical score/);
    await vix.fill('40');
    assert.match(await panel.innerText(), /Current score 59\/100/);
    assert.match(await score.innerText(), /Hypothetical score \d+\/100/);
    assert.doesNotMatch(await score.innerText(), /59\/100/);
    assert.ok(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
    await panel.screenshot({ path: output + '/' + name + '-simulation.png' });
    await panel.getByRole('button', { name: 'Reset to current inputs' }).click();
    assert.equal(await vix.inputValue(), '18');
    assert.match(await score.innerText(), /Hypothetical score 59\/100/);
    await tabs.getByRole('button').first().click();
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
        let responseReading = reading;
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => {
            if (message.type() === 'warning' && message.text() === 'Service Worker registration blocked by Playwright') return;
            if (['error', 'warning'].includes(message.type())) errors.push(message.text());
        });
        page.on('response', response => { if (response.status() >= 400) errors.push(response.url()); });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        const fixture = v9PlatformReadFixture(origin, { onScore(key) {
            requests.push(key);
            return { json: responseReading };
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
            const assessment = page.getByRole('region', { name: 'Market assessment', exact: true });
            const evidence = assessment.getByRole('button', { name: /^Review indicator evidence/ });
            assert.match(await evidence.innerText(), /Limited evidence\s+40% of score weight/);
            assert.match(await assessment.innerText(), /1 of 4 inputs used · 60% fallback/);
            const gaugeBox = await assessment.getByRole('img', { name: /out of 100/ }).boundingBox();
            const evidenceBox = await evidence.boundingBox();
            assert.ok(evidenceBox.y >= gaugeBox.y + gaugeBox.height - 1
                && evidenceBox.y < gaugeBox.y + gaugeBox.height + 24, 'Coverage belongs immediately below the gauge');
            await regime.locator('summary').click();
            assert.match(await page.getByTestId('pulse-year-context').innerText(), /of 365 comparable daily scores/);
            assert.match(await regime.innerText(), /Missing inputs use 50\/100/);
            await regime.locator('summary').click();
            const movers = page.locator('details').filter({ has: page.getByRole('heading', { name: 'What moved the score?', includeHidden: true }) });
            const plot = page.locator('#v10-market-history svg[role="slider"]');
            const height = (await plot.boundingBox()).height;
            await page.locator('summary').filter({ hasText: 'Largest move' }).press('Enter');
            assert.match(await movers.innerText(), /VIX Index.*\+9\.24 pts/);
            assert.match(await movers.innerText(), /since 11 Sept? 2026 · 2 observed snapshots/);
            const table = movers.getByRole('table', { name: 'Score contribution waterfall' });
            assert.deepEqual(await table.locator('tbody tr').evaluateAll(rows =>
                rows.map(row => [...row.cells].map(cell => cell.textContent.replace('Sept ', 'Sep ')).filter(Boolean))), [
                ['11 Sep 2026', '50'], ['VIX Index', '+9.24 pts', '59.24'], ['Neutral fallback', '0.00 pts', '59.24'],
                ['Rounding', '−0.24 pts', '59.00'], ['12 Sep 2026', '59'],
            ]);
            assert.ok(await table.evaluate(node => {
                const bounds = node.closest('details').getBoundingClientRect();
                const rows = [...node.tBodies[0].rows];
                const markers = rows.map(row => row.querySelector('td span').getBoundingClientRect().x);
                return bounds.left >= 0 && bounds.right <= innerWidth && node.getBoundingClientRect().right <= bounds.right + 1
                    && rows.every(row => [...row.cells].every(cell => cell.scrollWidth <= cell.clientWidth + 1))
                    && markers[1] > markers[0] && markers[1] === markers[2] && markers[3] < markers[2]
                    && Math.abs(markers[3] - markers[4]) < 1;
            }), 'Waterfall cells must fit and markers must track each running total');
            assert.equal((await plot.boundingBox()).height, height);
            await movers.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
            await page.screenshot({ path: output + '/' + name + '-movers.png' });
            await movers.locator('summary').click();
            await page.getByText(/Next expected: Cboe trading session/).first().waitFor();
            await checkChart(page, width, name);
            const history = page.locator('summary').filter({ hasText: /^History table$/ });
            await history.click();
            const periods = page.getByRole('region', { name: 'Score regime history' });
            await periods.waitFor();
            assert.match(await periods.innerText(), /Momentum score bands/);
            assert.match(await periods.getByRole('listitem').first().innerText(), /59\/100/);
            const bands = await periods.getByRole('listitem').count();
            assert.ok(bands >= 1 && bands <= 4);
            assert.ok(await periods.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
            await periods.screenshot({ path: output + '/' + name + '-regimes.png' });
            await history.click();
            await checkSimulator(page, name);
            await checkLayout(page, name);
            await checkCardSpacing(page, name);
            await checkReplayFocus(page);
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
            assert.deepEqual(requests, ['US:standard:true']);
            responseReading = coverageReading;
            await page.reload({ waitUntil: 'domcontentloaded' });
            await page.locator('summary').filter({ hasText: 'Score change · +9 pts' }).click();
            assert.match(await movers.innerText(), /evidence coverage changed/);
            assert.deepEqual(await table.locator('tbody td:last-child').allTextContents(),
                ['50', '37.50', '27.50', '36.74', '29.24', '59.24', '59.00', '59']);
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
            await movers.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
            await page.screenshot({ path: output + '/' + name + '-coverage.png' });
            responseReading = structuredClone(reading);
            responseReading.data.metadata.score_history.at(-2).origin = 'reconstructed';
            await page.reload({ waitUntil: 'domcontentloaded' });
            await page.locator('summary').filter({ hasText: 'Score change · Incomplete' }).click();
            assert.match(await movers.innerText(), /reconstructed score/);
            assert.equal(await movers.locator('table').count(), 0);
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
            assert.deepEqual(requests, ['US:standard:true', 'US:standard:true', 'US:standard:true']);
            assert.deepEqual(errors, []);
            console.log(name, 'annual rank, waterfall, incomplete comparison, schedule, chart, replay focus and request checks passed');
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
