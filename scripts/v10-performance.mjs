import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright';
import { discoveryFixture } from './harness/discover-rankings-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { researchSnapshotFixture } from './harness/research-read-fixture.mjs';

const paths = {
    discover: '/v10?view=discover&discover=trending',
    market: '/?view=market&market=US&mode=standard&enableSocial=false',
    research: '/v10?view=research&ticker=AAPL&market=US',
};
const primary = { discover: '/api/research/discovery', market: '/api/signals/v2', research: '/api/research/symbol/AAPL' };

// Keep browser caching enabled. Only documents and static resources go to Next.
// All timings here are controlled response profiles, not measurements of provider latency.
export async function preview(base, timeoutMs = 30000) {
    let origin;
    const state = { cold: true };
    const server = createServer(async (req, res) => {
        const url = new URL(req.url, origin);
        if (url.origin !== origin || !req.url.startsWith('/')) return res.writeHead(400).end();
        if (!url.pathname.startsWith('/api/')) {
            const upstream = request(base + req.url, { headers: req.headers, method: req.method }, response => {
                res.writeHead(response.statusCode, response.headers);
                response.pipe(res);
            });
            const deadline = setTimeout(() => upstream.destroy(new Error('Preview request timed out')), timeoutMs);
            res.once('close', () => {
                clearTimeout(deadline);
                if (!res.writableFinished) upstream.destroy();
            });
            upstream.on('error', () => {
                if (res.destroyed) return;
                if (res.headersSent) res.destroy();
                else res.writeHead(502).end();
            });
            req.pipe(upstream);
            return;
        }
        try {
            res.setHeader('cache-control', 'no-store');
            res.setHeader('content-type', 'application/json');
            if (url.pathname === primary.market && state.readScore) {
                const { status, headers, body } = await state.readScore(url);
                return res.writeHead(status, headers).end(JSON.stringify(body));
            }
            const cold = state.cold;
            if (Object.values(primary).includes(url.pathname)) await wait(cold ? 600 : 25);
            if (url.pathname === primary.discover) {
                res.setHeader('content-type', 'application/x-ndjson');
                const { data } = discoveryFixture;
                if (cold) {
                    const ranked = structuredClone(data);
                    for (const row of [...ranked.candidates, ...ranked.contenders, ...ranked.emergingCandidates]) {
                        row.ownership = row.nextEarnings = row.catalyst = null;
                    }
                    res.write(JSON.stringify({ phase: 'ranked', data: ranked }) + '\n');
                    await wait(900);
                }
                return res.end(JSON.stringify({ phase: 'complete', data }) + '\n');
            }
            if (url.pathname === primary.research) {
                const payload = structuredClone(researchSnapshotFixture);
                payload.data.chart.points = ['2026-09-09', '2026-09-10', '2026-09-11'].map((time, i) => ({
                    time, open: 198, high: 201, low: 197, close: 198 + i, volume: 100000,
                    ma50: null, ma200: null, ema20: null, ema50: null, sma200: null, averageVolume20: null, rsi14: null,
                    macd: null, macdSignal: null, macdHistogram: null, atr14: null, atrPercent14: null, anchoredVwap: null,
                    adx14: null, plusDi14: null, minusDi14: null, supertrend: null, supertrendDirection: null,
                }));
                payload.data.quote.observedAt = payload.data.fetchedAt;
                return res.end(JSON.stringify(payload));
            }
            if (url.pathname === '/api/research/calendar') {
                return res.end(JSON.stringify({ success: true, data: { rangeDays: Number(url.searchParams.get('range')),
                    generatedAt: new Date().toISOString(), timezone: 'UTC', events: [], macroEvents: [], warnings: [] } }));
            }
            await fixture({
                request: () => ({ url: () => url.href, method: () => req.method }),
                abort: () => res.writeHead(400).end(),
                fulfill: ({ json }) => res.end(JSON.stringify(json)),
            });
        } catch (error) {
            console.error(error);
            res.writeHead(500).end();
        }
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    origin = 'http://127.0.0.1:' + server.address().port;
    const fixture = v9PlatformReadFixture(origin, { onScore(key, json) {
        assert.equal(key, 'US:standard:false');
        state.score = String(Math.round(json.data.composite_score));
    } });
    return { server, origin, state };
}

function observe(view) {
    const m = window.metrics = { first: null, shift: 0 };
    new PerformanceObserver(list => {
        for (const event of list.getEntries()) if (!event.hadRecentInput) m.shift += event.value;
    }).observe({ type: 'layout-shift', buffered: true });
    const find = selector => document.querySelector(selector);
    function sample() {
        const row = find('[data-scan-row="AAPL"]');
        const header = [...document.querySelectorAll('header')].find(h => h.textContent.includes('AAPL · US'));
        const score = find('[data-testid="v9-top-stage"]:not([data-saved]) [data-testid="connected-score"]');
        const target = view === 'discover' ? row : view === 'market' ? score : header;
        const box = target?.getBoundingClientRect();
        const now = performance.now();
        // Rows below the fold can finish loading without becoming readable.
        if (box?.width && box.height && (view === 'discover' || (box.top < innerHeight && box.bottom > 0))) {
            if (view === 'discover' && row.value === 1 && row.textContent.includes('229.40') && row.textContent.includes('90')
                && row.querySelector('button[aria-label="Preview AAPL"]:enabled')) {
                // Only count a rank when the ticker, price and score clear the fixed mobile navigation.
                const footer = find('[aria-label="Mobile navigation"]')?.getBoundingClientRect();
                const limit = footer?.height ? footer.top : innerHeight;
                const cells = [row.children[1], row.querySelector('button[aria-label="Preview AAPL"]'), row.children[3], row.children[4]];
                m.rendered ??= now;
                if (cells.every(cell => {
                    const bounds = cell.getBoundingClientRect();
                    return bounds.height && bounds.top >= 0 && bounds.bottom <= limit;
                })) m.first ??= now;
                m.top ??= box.top;
                m.lastTop = box.top;
                if (find('[data-discover-scan-status="ready"]')) m.complete ??= now;
                const earnings = find('[data-testid="discovery-earnings"]');
                if (m.complete && earnings && !earnings.textContent.includes('Checking dates')) m.settled ??= now;
            } else if (view === 'market' && score && find('summary time[datetime="2026-09-12"]')) {
                m.score ??= score.textContent;
                m.first ??= now;
                if (find('#v10-market-history svg[role="slider"]')?.getBoundingClientRect().width) m.settled ??= now;
            } else if (view === 'research' && header?.textContent.includes('AAPL · US')
                && header.textContent.includes('200.00USD') && header.textContent.includes('UTC')) {
                m.first ??= now;
                if (find('[data-testid="v9-research-evidence"]') && find('#research-price-chart [role="slider"]')) m.settled ??= now;
            }
        }
        if (!m.settled) requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
}

export async function measureWorkspace({ baseUrl, evidenceDir, runCount, throttle, timeoutMs, routeFilter }) {
    const base = new URL(baseUrl);
    assert.ok(base.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(base.hostname));
    assert.ok(Number.isInteger(runCount) && runCount > 0);
    assert.ok(routeFilter === 'all' || Object.hasOwn(paths, routeFilter));
    await mkdir(evidenceDir, { recursive: true });
    const browser = await chromium.launch();
    const { origin, server, state } = await preview(base.origin, timeoutMs);
    const report = [];
    try {
        for (const phone of throttle ? [false, true] : [false]) {
            for (let run = 1; run <= runCount; run++) for (const [view, path] of Object.entries(paths)) {
                if (routeFilter !== 'all' && view !== routeFilter) continue;
                for (const cold of [true, false]) {
                    const context = await browser.newContext({ serviceWorkers: 'block',
                        viewport: phone ? { width: 375, height: 812 } : { width: 1280, height: 900 } });
                    const page = await context.newPage();
                    const failures = [];
                    page.on('pageerror', error => failures.push(error.message));
                    page.on('response', r => { if (r.status() >= 400) failures.push([r.status(), r.url()]); });
                    page.on('requestfailed', r => { if (!r.failure()?.errorText.includes('ERR_ABORTED')) failures.push(r.url()); });
                    if (phone) {
                        const client = await context.newCDPSession(page);
                        await client.send('Network.enable');
                        await client.send('Network.emulateNetworkConditions', { offline: false, latency: 80,
                            downloadThroughput: 500000, uploadThroughput: 200000, connectionType: 'cellular4g' });
                        await client.send('Emulation.setCPUThrottlingRate', { rate: 4 });
                    }
                    await page.addInitScript(observe, view);
                    for (const visit of cold ? ['cold'] : ['warm', 'repeat']) {
                        state.cold = cold;
                        const label = [phone ? 'phone' : 'desktop', run, view, visit].join('-');
                        try {
                            await page.goto(origin + path, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
                            assert.equal(new URL(page.url()).pathname, '/v10');
                            await page.waitForFunction(() => window.metrics.settled, null, { timeout: timeoutMs });
                            const result = await page.evaluate(() => {
                                const entries = performance.getEntriesByType('resource');
                                const nav = performance.getEntriesByType('navigation')[0];
                                return { ...window.metrics, ttfb: nav.responseStart, redirects: nav.redirectCount,
                                    jsBytes: entries.filter(e => e.name.includes('.js')).reduce((sum, e) => sum + e.transferSize, 0),
                                    requests: entries.length, api: entries.filter(e => e.name.includes('/api/')).map(e => ({
                                        path: new URL(e.name).pathname, start: e.startTime, end: e.responseEnd,
                                    })) };
                            });
                            if (view === 'market') assert.equal(result.score, state.score);
                            assert.equal(result.api.filter(e => e.path === primary[view]).length, 1);
                            assert.deepEqual(failures, []);
                            report.push({ view, phone, visit, run, ...result });
                            console.log(label, result.first === null ? 'not visible' : Math.round(result.first), Math.round(result.settled), result.jsBytes);
                        } catch (error) {
                            const metrics = await page.evaluate(() => window.metrics).catch(() => null);
                            report.push({ view, phone, visit, run, ...metrics, failures, error: error.message });
                            console.error(label, failures, metrics, error.message);
                            await page.screenshot({ path: evidenceDir + '/' + label + '.png' });
                            throw error;
                        }
                    }
                    await context.close();
                }
            }
        }
        assert.ok(report.every(row => row.first !== null), 'First useful result outside the readable area. See null timings in report.json.');
    } finally {
        await browser.close();
        server.close();
        await writeFile(evidenceDir + '/report.json', JSON.stringify(report, null, 2));
    }
}
