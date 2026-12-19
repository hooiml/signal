import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3197';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const out = '.tmp/v9-7';
await mkdir(out, { recursive: true });
const report = { checks: [], errors: [], warnings: [], requests: [] };
const observations = Array.from({ length: 80 }, (_, i) => ({
    snapshot_date: new Date(Date.UTC(2026, 8, 11 - i)).toISOString().slice(0, 10),
    composite_score: Math.round(49 + 7 * Math.sin(i / 4.5) + 1.5 * Math.cos(i / 1.5)),
    tier: 'neutral', origin: 'observed', model_version: '2.2.0', my_news_eligibility_version: 1,
}));
const observedAt = new Date('2026-09-11T15:00:00Z');
const seeds = new Map();
for (const market of ['US', 'MY']) {
    const fixture = marketRequestFixture({
        historySnapshots: observations,
        previousSnapshot: observations[0],
        providerReadings: { putCallRatio: { ratio: 1.1, reportDate: '2026-09-11', retrievedAt: observedAt.toISOString() } },
        rawMarketData: {
            fearGauge: { value: 20, isFxProxy: market === 'MY', observedAt },
            sentimentOutput: { score: 50, auraLevel: 'NEUTRAL', components: { vixScore: 66.08, socialScore: 50 } },
            marketIndices: [{ symbol: market === 'MY' ? '^KLSE' : '^GSPC', price: 1510, fiftyTwoWeekLow: 1500, fiftyTwoWeekHigh: 1700, changePercent: -1, observedAt }],
        },
    });
    for (const mode of ['standard', 'contrarian']) {
        const result = await (await fixture.route.GET(fixture.request(`market=${market}&mode=${mode}&enableSocial=true`))).json();
        fixture.parseSignal(result, market, mode);
        seeds.set(`${market}:${mode}`, result);
    }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const market of ['US', 'MY']) for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
        const context = await browser.newContext({ colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block', viewport: { width, height: 900 } });
        const page = await context.newPage();
        page.setDefaultTimeout(12000);
        page.on('console', msg => {
            if (msg.type() === 'warning') report.warnings.push(msg.text());
            if (msg.type() === 'error') report.errors.push(msg.text());
        });
        page.on('pageerror', error => report.errors.push(error.message));
        page.on('requestfailed', req => { if (!req.failure()?.errorText.includes('ERR_ABORTED')) report.errors.push(req.url()); });
        let partial = false;
        let calendarReads = 0;
        await context.route('**/*', async route => {
            const req = route.request();
            const url = new URL(req.url());
            if (url.origin !== new URL(base).origin) return route.abort();
            if (!url.pathname.startsWith('/api/')) return route.continue();
            if (await fulfillPulseCalendarRead(route)) { calendarReads++; return; }
            if (req.method() !== 'GET') report.errors.push(`${req.method()} ${url.pathname}`);
            const send = data => route.fulfill({ json: { success: true, data } });
            if (url.pathname === '/api/signals/v2') {
                const key = `${url.searchParams.get('market')}:${url.searchParams.get('mode')}`;
                report.requests.push(url.search);
                assert.equal(url.searchParams.get('enableSocial'), 'true');
                const response = structuredClone(seeds.get(key));
                if (partial) response.data.metadata.score_history = response.data.metadata.score_history.slice(-3);
                return route.fulfill({ json: response });
            }
            if (url.pathname === '/api/owner/session') return send({ configured: false, unlocked: false });
            if (url.pathname === '/api/research/watchlist') return send([]);
            if (url.pathname === '/api/signals/internals') return send({ market, available: false, updatedAt: null, items: [] });
            if (url.pathname.startsWith('/api/research/chart/')) {
                const points = observations.toReversed().map(({ snapshot_date: time }, i) => {
                    const close = 500 + Math.sin(i / 9) * 4;
                    return { time, open: close, high: close, low: close, close, volume: 1000 };
                });
                return send({ market, symbol: url.pathname.split('/').pop(), fetchedAt: '2026-09-12T00:00:00Z', chart: { interval: '1d', points } });
            }
            return route.fulfill({ json: { success: false, error: 'No archive details in this fixture.' } });
        });
        const name = `${market}-${width}-${theme}`;
        await page.goto(`${base}/v9?view=market&market=${market}&mode=standard&enableSocial=true`, { waitUntil: 'domcontentloaded' });
        const panel = page.getByTestId('pulse-regime');
        const summary = panel.locator('summary');
        await summary.waitFor();
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.match(await summary.innerText(), market === 'US' ? /Score down 4 in 7d/ : /Score down 13 in 7d/);
        assert.match(await summary.innerText(), market === 'US' ? /VIX 20.00 index points/ : /FX volatility · 20.00 model points/);
        assert.match(await summary.innerText(), /0\/2 agree/);
        assert.match(await summary.innerText(), market === 'US' ? /60 \/ 100/ : /13 \/ 100/);
        const geometry = await panel.evaluate(node => {
            const box = node.getBoundingClientRect();
            const rail = node.closest('section').getBoundingClientRect();
            const lines = Array.from(node.querySelectorAll('summary > *'), item => item.getBoundingClientRect());
            return { overflow: document.documentElement.scrollWidth - innerWidth, fits: box.left >= rail.left && box.right <= rail.right &&
                lines.every((line, i) => line.left >= box.left && line.right <= box.right && (!i || line.top >= lines[i-1].bottom - 1)) };
        });
        assert.ok(geometry.overflow <= 1 && geometry.fits, JSON.stringify(geometry));
        await page.screenshot({ path: `${out}/${name}.png` });
        await summary.press('Enter');
        if (market === 'MY') {
            assert.match(await summary.innerText(), /timing unverified/);
            assert.match(await panel.innerText(), /date below applies only to the scored proxy/);
            assert.match(await panel.innerText(), /Model points measure how much the USD\/MYR exchange rate fluctuates/);
        }
        assert.match(await panel.innerText(), /30 of 30 days/);
        assert.match(await panel.innerText(), market === 'US' ? /18 of 30 scores/ : /4 of 30 scores/);
        assert.match(await panel.innerText(), /added .*subtracted .*Momentum reads/);
        await panel.screenshot({ path: `${out}/${name}-detail.png` });
        await summary.press('Space');
        const chart = page.getByRole('region', { name: 'Market score and history' });
        const events = chart.locator('[data-policy-meetings]');
        const tick = chart.locator(`[data-meeting="${market === 'MY' ? '2026-09-03' : '2026-07-29'}"]`);
        assert.equal(await tick.evaluate(node => getComputedStyle(node).display), 'none');
        await events.locator('summary').press('Enter');
        assert.ok(await tick.evaluate(node => {
            const box = node.getBoundingClientRect();
            const svg = node.ownerSVGElement.getBoundingClientRect();
            return getComputedStyle(node).display !== 'none' && box.height > 4 && box.top >= svg.top
                && box.left >= svg.left && box.right <= svg.right && box.bottom < svg.top + svg.height * .1;
        }), 'Meeting tick sits on the upper edge of the plot');
        assert.equal(new URL(await events.locator('a').getAttribute('href')).hostname, market === 'US' ? 'www.federalreserve.gov' : 'www.bnm.gov.my');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        await chart.screenshot({ path: `${out}/${name}-events.png` });
        await events.locator('summary').press('Enter');
        assert.equal(await tick.evaluate(node => getComputedStyle(node).display), 'none');
        const slider = chart.getByRole('slider', { name: 'Market condition score' });
        const upcoming = page.getByRole('region', { name: 'Next big events' });
        await upcoming.getByText(/No upcoming dates/).waitFor();
        await slider.press('Home');
        await slider.press('Enter');
        await page.getByRole('region', { name: 'Historical snapshot' }).waitFor();
        assert.equal(await upcoming.count(), 0, 'no current calendar in replay');
        assert.equal(await panel.count(), 0);
        await page.getByRole('button', { name: 'Return to latest' }).click();
        await summary.waitFor();
        await upcoming.getByText(/No upcoming dates/).waitFor();
        assert.equal(calendarReads, 1, 'returning from replay reuses the Market calendar');
        partial = true;
        await page.getByRole('button', { name: 'Contrarian', exact: true }).click();
        await summary.filter({ hasText: 'Recent change unavailable' }).waitFor();
        assert.match(await summary.innerText(), /percentile · Unavailable/);
        await summary.press('Enter');
        assert.match(await panel.innerText(), /Contrarian reads high scores as crowding risk/);
        assert.match(await panel.innerText(), /at least 15 days/);
        assert.equal(await events.count(), 0);
        report.checks.push({ name, geometry });
        console.log('PASS', name);
        await context.close();
    }
    assert.deepEqual(report.errors, []);
} finally {
    await browser.close();
    await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
}
