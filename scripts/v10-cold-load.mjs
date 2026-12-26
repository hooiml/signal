import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { preview } from './v10-performance.mjs';

const query = 'market=US&mode=standard&enableSocial=false';
const profiles = { miss: ['miss'], hit: ['hit'], recovery: ['hit', 'bypass'] };
const devices = { desktop: { width: 1280, height: 900 }, mobile: { width: 375, height: 812 } };
const timings = ['dashboard', 'firstDated', 'current', 'currentChart'];
const historySnapshots = Array.from({ length: 365 }, (_, i) => ({
    snapshot_date: new Date(Date.UTC(2026, 8, 11 - i)).toISOString().slice(0, 10),
    composite_score: i === 2 ? 30 : 45 + Math.round(Math.sin(i / 8) * 5),
    tier: i === 2 ? 'sell' : 'neutral', origin: 'observed', model_version: '2.2.0',
}));

// A new route instance isolates the in-memory cache even between consecutive misses.
async function prepareScore(profile) {
    const fixture = marketRequestFixture({ historySnapshots, providerOverrides: { fetchVIX: () => ({
        price: 30.4, change: 0, observedAt: new Date('2026-09-11T20:00:00Z'),
    }) } });
    const read = search => fixture.route.GET(fixture.request(search));
    if (profile !== 'miss') {
        const response = await read(query);
        const cache = response.headers.get('x-signal-cache');
        assert.ok(response.status === 200 && cache === 'miss',
            `Cache priming failed (HTTP ${response.status}, x-signal-cache ${cache ?? 'absent'})`);
    }
    return async url => {
        const bypass = url.searchParams.get('refresh') === 'true';
        assert.equal(url.search, '?' + query + (bypass ? '&refresh=true' : ''));
        const response = await read(url.search.slice(1));
        const cache = response.headers.get('x-signal-cache');
        const body = await response.json();
        if (body.success) assert.equal(body.data.metadata.score_history.length, 366);
        if (profile === 'recovery' && !bypass && body.success) {
            // A complete cached reading older than the Sep 9 saved record must be rejected.
            const metadata = body.data.metadata;
            metadata.score_delta = null;
            metadata.snapshot_persistence.snapshot_date = '2026-09-08';
            metadata.score_history = [...metadata.score_history.filter(p => p.date < '2026-09-08'),
                { ...metadata.score_history.at(-1), date: '2026-09-08' }];
        }
        await wait(cache === 'hit' ? 25 : 600);
        const headers = cache ? { 'x-signal-cache': cache } : {};
        return { status: response.status, headers, body };
    };
}

function observe() {
    const m = window.coldLoad = { dashboard: null, firstDated: null, saved: null, current: null,
        chart: null, currentChart: null, shift: 0, overflow: false };
    new PerformanceObserver(list => {
        for (const entry of list.getEntries()) if (!entry.hadRecentInput) m.shift += entry.value;
    }).observe({ type: 'layout-shift', buffered: true });
    function visible(element) {
        const box = element.getBoundingClientRect();
        return box.width && box.height && box.top < innerHeight && box.bottom > 0
            && box.left < innerWidth && box.right > 0 && getComputedStyle(element).visibility === 'visible';
    }
    let panel;
    function sample() {
        const now = performance.now();
        const stage = [...document.querySelectorAll('[data-testid="v9-top-stage"], [data-testid="v9-pulse-loading"]')].find(visible);
        if (stage) {
            if ([...stage.querySelectorAll('h2')].some(h => visible(h) && h.textContent.includes('Market sentiment'))) panel ??= now;
            const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime;
            if (panel && fcp) m.dashboard ??= Math.max(panel, fcp);
            m.overflow ||= document.documentElement.scrollWidth > innerWidth + 1;
            const saved = stage.hasAttribute('data-saved');
            const score = stage.querySelector('[data-testid="connected-score"]');
            const date = [...document.querySelectorAll('summary time[datetime]')].find(el =>
                visible(el) && /Saved|Snapshot/.test(el.parentElement.textContent))?.dateTime;
            const chart = stage.querySelector('#v10-market-history svg[role="slider"]');
            const plotted = chart?.getBoundingClientRect().width && chart.getBoundingClientRect().height;
            if (plotted) m.chart ??= now;
            if (score && visible(score) && /^\d+$/.test(score.textContent) && date) {
                if (date !== (saved ? '2026-09-09' : '2026-09-12') || (saved && score.textContent !== '30')) {
                    m.mismatch = true;
                } else {
                    m.firstDated ??= now;
                    if (saved) m.saved ??= now;
                    else {
                        m.current ??= now;
                        m.score ??= Number(score.textContent);
                        const latest = chart?.getAttribute('aria-valuetext')?.match(/^12 Sept? 2026, score (\d+)\./);
                        if (plotted && latest && Number(latest[1]) === m.score) {
                            m.currentChart ??= now;
                        }
                    }
                }
            }
        }
        if (performance.getEntriesByName('signal:score:failure').length) m.refreshFailed = true;
        if (!m.currentChart && !m.refreshFailed && !m.mismatch) requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
}

async function visit(browser, origin, state, row, timeoutMs) {
    const { device, profile, failures, responses } = row;
    const mobile = device === 'mobile';
    const context = await browser.newContext({ viewport: devices[device], isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
    try {
        let readScore;
        try { readScore = await prepareScore(profile); }
        catch (error) {
            failures.push('priming');
            row.error = error.message;
            return;
        }
        state.readScore = async url => {
            const result = await readScore(url);
            row.expectedScore = Math.round(result.body.data?.composite_score);
            return result;
        };
        const page = await context.newPage();
        page.on('pageerror', error => failures.push('page: ' + error.message));
        page.on('console', message => { if (message.type() === 'error') failures.push('console: ' + message.text()); });
        page.on('requestfailed', request => {
            const reason = request.failure()?.errorText;
            if (!reason?.includes('ERR_ABORTED')) failures.push('network: ' + new URL(request.url()).pathname + ' ' + reason);
        });
        page.on('response', response => {
            const url = new URL(response.url());
            if (url.pathname === '/api/signals/v2') {
                responses.push({ cache: response.headers()['x-signal-cache'] ?? null, status: response.status(),
                    refresh: url.searchParams.get('refresh') === 'true' });
            }
            if (response.status() >= 400) failures.push('http-' + response.status() + ' ' + url.pathname);
        });
        await page.addInitScript(observe);
        const deadline = Date.now() + timeoutMs;
        try {
            const response = await page.goto(origin + '/v10?' + query, { waitUntil: 'commit', timeout: timeoutMs });
            row.status = response?.status();
            await page.waitForFunction(() => {
                const m = window.coldLoad;
                return m && (m.currentChart || m.refreshFailed || m.mismatch);
            }, null, { timeout: Math.max(1, deadline - Date.now()) });
            await wait(500); // Include late layout shifts and observer delivery after the chart appears.
        } catch (error) {
            failures.push(error.name === 'TimeoutError' ? 'timeout' : 'navigation');
            row.error = error.message;
        }
        const metrics = await page.evaluate(() => ({ ...window.coldLoad,
            recovered: performance.getEntriesByName('signal:score:recovered').length,
            success: performance.getEntriesByName('signal:score:success').length,
        })).catch(() => ({}));
        Object.assign(row, metrics);
        if (row.status !== 200 || new URL(page.url()).pathname !== '/v10') failures.push('document');
        for (const key of timings) if (!Number.isFinite(row[key])) failures.push('missing-' + key);
        if (profile === 'miss' && !row.saved) failures.push('missing-saved');
        if (row.mismatch || row.score !== row.expectedScore) failures.push('score-or-date');
        if (row.refreshFailed) failures.push('refresh');
        if (row.overflow || !Number.isFinite(row.shift) || row.shift > 0.1) failures.push('layout');
        const expected = profiles[profile];
        if (responses.length !== expected.length || responses.some(({ cache, status, refresh }, i) =>
            cache !== expected[i] || status !== 200 || refresh !== (i === 1))) failures.push('cache-sequence');
        if (row.recovered !== Number(profile === 'recovery') || row.success !== Number(profile !== 'recovery')) {
            failures.push('score-outcome');
        }
    } finally {
        await context.close();
    }
}

export async function measureColdLoads({ baseUrl, evidenceDir, runCount, timeoutMs, median, compare, toleranceMs }) {
    const base = new URL(baseUrl);
    assert.ok(base.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(base.hostname) && base.origin === baseUrl,
        'Use an HTTP loopback origin');
    assert.ok(Number.isInteger(runCount) && runCount > 0 && Number.isInteger(timeoutMs) && timeoutMs > 0);
    const baseline = compare ? JSON.parse(await readFile(compare, 'utf8')) : null;
    if (compare) assert.ok(Number.isFinite(toleranceMs) && toleranceMs >= 0, 'Supply --tolerance-ms with --compare');
    await mkdir(evidenceDir, { recursive: true });
    const browser = await chromium.launch();
    const report = { fixture: 'v10-saved-cold-1', browser: browser.version(), runCount, timeoutMs, visits: [], summary: {}, regressions: [] };
    const { origin, server, state } = await preview(base.origin, timeoutMs);
    try {
        if (compare) {
            for (const key of ['fixture', 'browser', 'runCount', 'timeoutMs']) assert.equal(baseline[key], report[key], key);
            assert.equal(baseline.visits.length, runCount * Object.keys(devices).length * Object.keys(profiles).length);
            assert.ok(baseline.visits.every(v => !v.failures.length), 'Baseline contains failures');
            report.toleranceMs = toleranceMs;
        }
        for (let run = 1; run <= runCount; run++) for (const profile of Object.keys(profiles)) for (const device of Object.keys(devices)) {
            const row = { run, device, profile, responses: [], failures: [] };
            try { await visit(browser, origin, state, row, timeoutMs); }
            catch (error) {
                row.failures.push('visit');
                row.error ??= error.message;
            }
            report.visits.push(row);
            console.log(run, device, profile, ...timings.map(key => row[key] == null ? '-' : Math.round(row[key])), row.failures);
        }
        for (const profile of Object.keys(profiles)) for (const device of Object.keys(devices)) {
            const group = device + '-' + profile;
            const visits = report.visits.filter(v => v.profile === profile && v.device === device);
            const passed = visits.filter(v => !v.failures.length);
            const summary = report.summary[group] = { passed: passed.length, failed: visits.length - passed.length };
            for (const key of [...timings, 'chart', 'shift']) {
                const values = passed.map(v => v[key]).filter(Number.isFinite);
                summary[key] = values.length ? { median: median(values), min: Math.min(...values), max: Math.max(...values) } : null;
                if (baseline && key !== 'shift' && values.length) {
                    const before = baseline.summary[group][key].median;
                    assert.ok(Number.isFinite(before));
                    const deltaMs = summary[key].median - before;
                    if (deltaMs > toleranceMs) report.regressions.push({ group, key, deltaMs });
                }
            }
        }
        await writeFile(evidenceDir + '/report.json', JSON.stringify(report, null, 2));
        console.log(evidenceDir + '/report.json');
        assert.ok(!report.visits.some(v => v.failures.length), 'Cold load failures recorded');
        assert.deepEqual(report.regressions, [], 'Cold load median regression');
    } finally {
        server.close();
        await browser.close();
    }
}
