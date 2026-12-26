import { chromium } from 'playwright';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';
import { mkdir, writeFile } from 'node:fs/promises';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000';
const label = process.env.QA_LABEL || 'candidate';
const url = new URL(base);
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || url.protocol !== 'http:' || url.origin !== base) throw Error('Use a loopback origin');
if (!/^[a-zA-Z0-9_-]+$/.test(label)) throw Error('Invalid QA_LABEL');
const output = `${process.env.QA_OUTPUT_DIR || '.tmp/v102-loading'}/${label}-loading`;
await mkdir(output, { recursive: true });
const report = [];
const browser = await chromium.launch();
for (const width of [1280, 768, 375])
    for (const theme of ['light', 'dark']) {
        const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 }, colorScheme: theme, serviceWorkers: 'block', hasTouch: width === 375 });
        const page = await context.newPage();
        const errors = [];
        const unexpected = [];
        const pageErrors = [];
        const scoreRequests = [];
        let state = 'hold';
        page.on('pageerror', error => pageErrors.push(error.message));
        page.on('console', message => {
            if (message.type() === 'error' && !(state === 'fail' && message.text().includes('500'))) {
                errors.push(message.text());
            }
        });
        page.on('requestfailed', request => {
            if (!request.failure()?.errorText.includes('ERR_ABORTED')) {
                errors.push(`${request.url()} ${request.failure()?.errorText}`);
            }
        });
        let release;
        const held = new Promise(r => release = r);
        page.on('response', response => {
            if (response.status() >= 400 && !(state === 'fail' && new URL(response.url()).pathname === '/api/signals/v2' && response.status() === 500)) {
                unexpected.push(`${response.status()} ${response.url()}`);
            }
        });
        const fixture = v9PlatformReadFixture(base, {
            onScore(_key, json) {
                const current = json.data.metadata.score_history.at(-1);
                json.data.metadata.score_history = ['2026-09-09', '2026-09-10', '2026-09-11']
                    .map((date, i) => ({ ...current, date, score: 30 + i * 2 }))
                    .concat(current);
                return { json };
            },
        });
        await context.route('**/*', async route => {
            const requestUrl = new URL(route.request().url());
            if (requestUrl.origin !== base) return route.abort();
            if (await fulfillPulseCalendarRead(route)) return;
            if (requestUrl.pathname === '/api/signals/v2') {
                scoreRequests.push(requestUrl.search);
                if (state === 'hold') await held;
                if (state === 'fail') {
                    return route.fulfill({ status: 500, json: { success: false, error: 'Synthetic failure' } });
                }
            }
            return fixture(route);
        });
        await page.addInitScript(() => {
            window.qa = { frames: 0, cls: 0, genericLoading: false };
            new PerformanceObserver(list => {
                for (const event of list.getEntries()) {
                    if (!event.hadRecentInput) window.qa.cls += event.value;
                }
            }).observe({ type: 'layout-shift', buffered: true });
            function tick() {
                const qa = window.qa;
                qa.frames++;
                if (document.body?.innerText.includes('Loading Market Pulse…')) qa.genericLoading = true;
                const history = document.getElementById('v10-market-history');
                if (history?.getBoundingClientRect().width && document.querySelector('section[aria-label="Market assessment"]')) {
                    qa.dashboard ??= performance.now();
                }
                if (qa.frames < 500 && !qa.dashboard) requestAnimationFrame(tick);
            }
            requestAnimationFrame(tick);
        });
        const row = { width, theme, stages: {}, geometryFailures: [], errors, pageErrors, unexpected, scoreRequests };
        async function capture(stage) {
            row.stages[stage] = await page.evaluate(() => {
                const selectors = {
                    nav: innerWidth <= 768 ? 'nav[aria-label="Mobile navigation"]' : 'nav[aria-label="Primary navigation"]',
                    stage: '[data-testid="v9-top-stage"], [data-testid="v9-pulse-loading"]',
                    score: '[data-testid="connected-score"]',
                    gauge: '[data-testid="v9-top-stage"] svg, [data-testid="v9-pulse-loading"] svg',
                    history: '#v10-market-history', plot: '#v10-market-history svg',
                    calendar: 'section[aria-label="Next big events"]',
                    indicators: 'section[aria-label="Explore indicators"]',
                };
                const boxes = {};
                for (const [key, selector] of Object.entries(selectors)) {
                    const rect = document.querySelector(selector)?.getBoundingClientRect();
                    boxes[key] = rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null;
                }
                return { time: performance.now(), boxes, scrollWidth: document.documentElement.scrollWidth,
                    viewport: innerWidth, cls: window.qa.cls, text: document.body.innerText.slice(0, 500),
                    fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null };
            });
            await page.screenshot({ path: `${output}/${width}-${theme}-${stage}.png`, fullPage: true });
        }
        try {
            const path = process.env.QA_SOCIAL_OFF === '1' ? '/v10?market=US&mode=standard&enableSocial=false' : '/v10';
            await page.goto(base + path, { waitUntil: 'commit', timeout: 30000 });
            await page.locator('body').waitFor();
            await capture('pending');
            await page.locator('[data-testid="v9-top-stage"][data-saved] [data-testid="connected-score"]').first().waitFor({ timeout: 20000 });
            await capture('saved');
            const dates = page.getByTestId('score-history-dates').locator('span:visible');
            row.savedDateLabels = await dates.allTextContents();
            if (process.env.QA_MODE !== 'baseline' && row.savedDateLabels.length !== 1) {
                throw Error('A single saved observation should show one date on the chart');
            }
            state = 'live';
            release();
            await page.locator('[data-testid="v9-top-stage"]:not([data-saved]) [data-testid="connected-score"]').first().waitFor({ timeout: 20000 });
            // These recorded points lack driver snapshots. Include the late
            // archive warning in the layout check instead of racing its render.
            await page.getByTestId('score-history-turning-points-status').first().waitFor({ timeout: 10000 });
            await capture('fresh');
            const expected = '?market=US&mode=standard&enableSocial=' + (process.env.QA_SOCIAL_OFF !== '1');
            if (scoreRequests.length !== 1 || scoreRequests[0] !== expected) throw Error('Expected one matching initial score request');
            row.currentDateLabels = await dates.allTextContents();
            if (new Set(row.currentDateLabels).size < 2) throw Error('Current chart is missing its range endpoints');
            for (const [from, to] of [['pending', 'saved'], ['saved', 'fresh']]) {
                for (const key of ['nav', 'stage', 'gauge', 'history', 'calendar', 'indicators']) {
                    const before = row.stages[from].boxes[key];
                    const after = row.stages[to].boxes[key];
                    if (!before?.width || !after?.width) {
                        row.geometryFailures.push(`${from} → ${to}: ${key} missing`);
                        continue;
                    }
                    for (const field of ['x', 'y', 'width']) {
                        const delta = after[field] - before[field];
                        if (Math.abs(delta) > 2) row.geometryFailures.push(`${from} → ${to}: ${key}.${field} ${delta.toFixed(1)}px`);
                    }
                }
            }
            for (const [name, stage] of Object.entries(row.stages)) {
                if (stage.scrollWidth > width + 1) throw Error(`Horizontal overflow in ${name}`);
            }
            const plot = page.locator('#v10-market-history [role="slider"]').first();
            if (!await plot.count()) throw Error('The current score chart did not load');
            {
                await plot.focus();
                await page.keyboard.press('Home');
                const before = await plot.getAttribute('aria-valuenow');
                await page.keyboard.press('ArrowRight');
                const after = await plot.getAttribute('aria-valuenow');
                row.keyboard = { before, after, changed: before !== after };
                if (before === after) throw Error('Chart keyboard selection did not move');
                if (width === 375) {
                    await plot.tap({ position: { x: Math.max(1, (await plot.boundingBox()).width - 3), y: 10 } });
                    row.touch = { value: await plot.getAttribute('aria-valuenow') };
                    if (row.touch.value === after) throw Error('The mobile chart did not respond to a tap');
                    // A deliberate tap enters historical replay. Refresh belongs
                    // to the current reading, so return just as a user would.
                    await page.getByRole('button', { name: 'Return to latest', exact: true }).click();
                    await page.getByRole('region', { name: 'Historical snapshot' }).waitFor({ state: 'hidden' });
                }
            }
            const nav = page.getByRole('navigation', { name: width <= 768 ? 'Mobile navigation' : 'Primary navigation' });
            row.navVisible = await nav.isVisible();
            if (!row.navVisible) throw Error('Navigation is not visible');
            row.frameSummary = await page.evaluate(() => ({
                count: window.qa.frames, genericLoading: window.qa.genericLoading,
                dashboard: window.qa.dashboard, fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
            }));
            if (process.env.QA_MODE !== 'baseline' && row.frameSummary.genericLoading) {
                throw Error('Generic Market Pulse loading layout appeared');
            }
            state = 'fail';
            const before = await page.getByTestId('connected-score').first().innerText();
            await page.getByRole('button', { name: 'Reload data', exact: true }).click();
            const alert = page.getByRole('alert').filter({ hasText: 'Refresh failed.' });
            await alert.waitFor({ timeout: 20000 });
            row.retainedScore = await page.getByTestId('connected-score').first().innerText();
            if (row.retainedScore !== before) throw Error('Score changed after failed refresh');
            await capture('error');
            state = 'live';
            await alert.getByRole('button', { name: 'Retry', exact: true }).click();
            await alert.waitFor({ state: 'hidden', timeout: 20000 });
            if (scoreRequests.length !== 3 || scoreRequests.some(query => query !== expected)) {
                throw Error('Expected one request each for startup, failed refresh and retry');
            }
            row.retrySuccess = true;
            row.menuStable = await nav.isVisible();
        } catch (e) {
            row.failure = e.stack;
            release();
            await page.screenshot({ path: `${output}/${width}-${theme}-failure.png`, fullPage: true }).catch(() => { });
        }
        report.push(row);
        await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2));
        await context.close();
        console.log(width, theme, row.failure || row.geometryFailures.length ? 'Differences recorded' : 'Passed');
    }
await browser.close();
if (report.some(row => row.failure || row.unexpected.length || row.errors.length || row.pageErrors.length
    || (process.env.QA_MODE !== 'baseline' && row.geometryFailures.length))) process.exitCode = 1;
