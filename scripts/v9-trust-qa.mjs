import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';
import { researchReadFixture, researchSnapshotFixture, emptyEarningsCalendarFixture } from './harness/research-read-fixture.mjs';
import { isolatedSnapshot } from './harness/research-improvements-regression.mjs';

// Isolated browser fixtures only. Never use this script against a remote service.
const base = 'http://127.0.0.1:3191';
const output = '.tmp/v91-qa';
// Optional focused rerun: node scripts/v9-trust-qa.mjs owner 1280 light
const [only = 'all', widthArg, themeArg] = process.argv.slice(2);
await mkdir(output, { recursive: true });
const report = { checks: [], failures: [], errors: [], requests: [] };
const research = researchReadFixture();
const [template] = research.parseWatchlist(await (await research.route.GET()).json());
const { appendResearchReview } = isolatedSnapshot().load('src/lib/research/records.ts');
const market = marketRequestFixture();
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
const diagnostics = page => {
    page.on('pageerror', error => report.errors.push(error.message));
    page.on('console', message => {
        if (message.type() !== 'error') return;
        const url = message.location().url;
        if (url.includes('/api/research/watchlist/') && message.text().includes('503')) return;
        if (url.includes('/api/signals/v2') && message.text().includes('500')) return;
        report.errors.push(`${message.text()} ${url}`);
    });
    page.on('requestfailed', request => { if (!request.failure()?.errorText.includes('ERR_ABORTED')) report.errors.push(`${request.url()} ${request.failure()?.errorText}`); });
};
async function geometry(page, locator) {
    const result = await locator.evaluate(element => {
        const box = element.getBoundingClientRect(); let parent = element.parentElement; const clipping = [];
        while (parent && parent !== document.body) {
            const style = getComputedStyle(parent), bounds = parent.getBoundingClientRect();
            if (/(hidden|clip|auto|scroll)/.test(style.overflowX) && (box.left < bounds.left - 1 || box.right > bounds.right + 1)) clipping.push(parent.tagName);
            parent = parent.parentElement;
        }
        return { left: box.left, right: box.right, width: box.width, clipping, document: document.documentElement.scrollWidth, viewport: innerWidth };
    });
    assert.ok(result.width > 0 && result.left >= -1 && result.right <= result.viewport + 1 && result.document <= result.viewport + 1 && !result.clipping.length, JSON.stringify(result));
}
async function noOverlap(first, second) {
    const a = await first.boundingBox(), b = await second.boundingBox();
    assert.ok(a && b && (a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1), 'Visible controls must not overlap');
}

async function run(width, theme) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, serviceWorkers: 'block' });
    const page = await context.newPage(); page.setDefaultTimeout(12000);
    const records = ['AAPL', 'NVDA'].map(symbol => ({ ...structuredClone(template), symbol, market: 'US', companyName: `Fixture ${symbol}` }));
    let failSave = false; const writes = [];
    diagnostics(page);
    await context.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url()), path = url.pathname;
        if (url.origin !== base) return route.abort();
        if (!path.startsWith('/api/')) return route.continue();
        report.requests.push(`${req.method()} ${path}`);
        const ok = data => route.fulfill({ json: { success: true, data } });
        if (path === '/api/owner/session') return ok({ configured: true, unlocked: true });
        if (path === '/api/research/watchlist' && req.method() === 'GET') return ok(records);
        if (path.startsWith('/api/research/watchlist/') && req.method() === 'PATCH') {
            const draft = req.postDataJSON(); writes.push(draft);
            if (failSave) return route.fulfill({ status: 503, json: { success: false, error: 'Synthetic save failure' } });
            const saved = appendResearchReview({ ...draft, revision: draft.revision + 1 }, '2026-10-21T10:15:00.000Z');
            const index = records.findIndex(item => item.symbol === saved.symbol && item.market === saved.market);
            assert.notEqual(index, -1); records[index] = saved; return ok(saved);
        }
        if (path === '/api/signals/v2') return route.fulfill({ json: await (await market.route.GET(market.request(url.search.slice(1)))).json() });
        if (path === '/api/signals/replay') return ok({ market: url.searchParams.get('market'), mode: url.searchParams.get('mode'), enableSocial: url.searchParams.get('enableSocial') === 'true', summaries: [] });
        if (path === '/api/signals/internals') return ok({ market: url.searchParams.get('market'), available: false, updatedAt: null, items: [] });
        if (path === '/api/signals/fear-greed') return ok({ available: false, score: null, rating: null, updatedAt: null });
        if (path === '/api/signals/intraday') return ok({ market: url.searchParams.get('market'), mode: url.searchParams.get('mode'), enableSocial: url.searchParams.get('enableSocial') === 'true', day: new Date().toISOString().slice(0, 10), entries: [], hasEarlierCaptures: false });
        const symbol = decodeURIComponent(path.split('/').at(-1)), listingMarket = url.searchParams.get('market') || 'US';
        if (path.startsWith('/api/research/symbol/')) {
            const data = structuredClone(researchSnapshotFixture.data);
            Object.assign(data, { symbol, market: listingMarket }); Object.assign(data.quote, { name: `Fixture ${symbol}`, price: 100, currency: 'USD' }); return ok(data);
        }
        if (path.startsWith('/api/research/chart/')) return ok({ symbol, market: listingMarket, fetchedAt: template.updatedAt, chart: { interval: '1d', points: [] } });
        if (path === '/api/research/search') return ok([]);
        if (path.startsWith('/api/research/benchmark/')) return ok(researchSnapshotFixture.data.benchmark);
        if (path.startsWith('/api/research/valuation-plan/')) return route.fulfill({ status: 409, json: { success: false, code: 'VALUATION_ASSIGNMENT_REQUIRED' } });
        if (path === '/api/research/quotes') return ok({ fetchedAt: template.updatedAt, items: [] });
        if (path === '/api/research/calendar') return route.fulfill({ json: emptyEarningsCalendarFixture(req, url) });
        if (path.startsWith('/api/research/filings/')) return ok({ symbol, cik: '0000320193', issuer: 'Fixture', filings: [] });
        if (path === '/api/analytics/events') return ok({});
        report.errors.push(`Unexpected fixture request ${req.method()} ${path}`);
        return route.fulfill({ status: 404, json: { success: false, error: 'Outside synthetic fixture' } });
    });
    try {
        await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=review`);
        const journal = page.getByTestId('research-decision-journal'); await journal.waitFor();
        let cleanPrompt = false; const cleanDialog = async dialog => { cleanPrompt = true; await dialog.dismiss(); }; page.on('dialog', cleanDialog);
        await page.getByRole('link', { name: 'Overview', exact: true }).click();
        await page.getByRole('link', { name: 'Review', exact: true }).click();
        await page.waitForURL(url => url.searchParams.get('tab') === 'review'); await journal.waitFor();
        assert.equal(cleanPrompt, false, 'Opening an unchanged editor must not prompt');
        page.off('dialog', cleanDialog);
        if (await journal.getByTestId('submit-research-review').isVisible()) await journal.getByTestId('submit-research-review').click();
        let pristineWarning = false; const pristineDialog = async dialog => { pristineWarning = true; await dialog.dismiss(); }; page.on('dialog', pristineDialog);
        await page.reload(); page.off('dialog', pristineDialog); assert.equal(pristineWarning, false, 'Pristine editor must not warn on reload');
        const thesis = journal.locator('[data-review-step="thesis"] textarea:visible').first();
        await thesis.fill('Synthetic unsaved thesis');
        await journal.getByText('More thesis details', { exact: false }).click();
        const notes = journal.getByLabel(/^Review notes/);
        await notes.fill('Synthetic unsaved notes');
        await page.getByRole('link', { name: 'Review', exact: true }).click();
        const verifyDraft = async () => {
            assert.equal(await thesis.inputValue(), 'Synthetic unsaved thesis');
            if (!await notes.isVisible()) await journal.getByText('More thesis details', { exact: false }).click();
            assert.equal(await notes.inputValue(), 'Synthetic unsaved notes');
        };
        await verifyDraft();
        await page.getByRole('link', { name: 'Overview', exact: true }).click();
        const resume = page.getByRole('link', { name: 'Resume US AAPL', exact: true }); await resume.waitFor();
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: `${output}/resume-${theme}-${width}.png` });
        let hiddenWarned = false; page.once('dialog', async dialog => { hiddenWarned = dialog.type() === 'beforeunload'; await dialog.dismiss(); });
        await page.reload().catch(() => {}); assert.equal(hiddenWarned, true, 'Hidden draft must warn before reload');
        await resume.click(); await verifyDraft();
        await page.goBack(); await page.goForward(); await verifyDraft();
        await page.getByRole('link', { name: 'Full watchlist' }).click();
        await page.locator('[data-testid="watchlist-row"][data-symbol="NVDA"][data-market="US"] > button').click();
        await page.waitForURL(url => url.searchParams.get('ticker') === 'NVDA');
        await page.getByRole('link', { name: 'Full watchlist' }).click();
        await page.locator('[data-testid="watchlist-row"][data-symbol="AAPL"][data-market="US"] > button').click();
        await page.getByRole('link', { name: 'Review', exact: true }).click(); await verifyDraft();
        const navigation = page.getByRole('navigation', { name: width <= 768 ? 'Mobile navigation' : 'Primary navigation' });
        await navigation.getByRole('button', { name: /Market/i }).click();
        await navigation.getByRole('button', { name: /Research/i }).click();
        await page.getByRole('link', { name: 'Review', exact: true }).click(); await verifyDraft();
        let warned = false;
        page.once('dialog', async dialog => { warned = dialog.type() === 'beforeunload'; await dialog.dismiss(); });
        await page.reload().catch(() => {}); assert.equal(warned, true, 'Dirty reload must request confirmation'); await verifyDraft();
        assert.equal(writes.length, 0);
        const stored = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }));
        assert.doesNotMatch(stored, /Synthetic unsaved thesis|Synthetic unsaved notes/, 'Navigation must not persist owner draft');
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        assert.equal(overflow, false, 'Document must fit viewport');
        await geometry(page, journal); await geometry(page, thesis); await geometry(page, notes); await noOverlap(thesis, notes);
        await journal.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${output}/review-${theme}-${width}.png` });
        report.checks.push(`review navigation, history and canceled reload ${theme} ${width}`);
        failSave = true;
        await journal.getByRole('navigation', { name: 'Review steps' }).getByRole('button', { name: 'Decision', exact: true }).click();
        await journal.getByRole('button', { name: 'Save review', exact: true }).click(); await journal.getByRole('alert').waitFor();
        await journal.getByRole('navigation', { name: 'Review steps' }).getByRole('button', { name: 'Thesis', exact: true }).click();
        assert.equal(await thesis.inputValue(), 'Synthetic unsaved thesis');
        report.checks.push(`failed save preserves draft ${theme} ${width}`);
        await journal.getByRole('button', { name: 'Cancel', exact: true }).click();
        await journal.getByTestId('submit-research-review').click();
        assert.notEqual(await thesis.inputValue(), 'Synthetic unsaved thesis', 'Cancel discards draft');
        await thesis.fill('Explicitly saved synthetic thesis');
        await journal.getByRole('navigation', { name: 'Review steps' }).getByRole('button', { name: 'Decision', exact: true }).click();
        failSave = false; await journal.getByRole('button', { name: 'Save review', exact: true }).click();
        await page.getByRole('status').filter({ hasText: /Review saved/i }).waitFor();
        await journal.getByTestId('submit-research-review').click();
        assert.equal(await thesis.inputValue(), 'Explicitly saved synthetic thesis');
        assert.equal(writes.length, 2, 'Only explicit save attempts mutate');
        await journal.getByRole('button', { name: 'Cancel', exact: true }).click();
        let savedWarning = false; const savedDialog = async dialog => { savedWarning = true; await dialog.dismiss(); }; page.on('dialog', savedDialog);
        await page.reload(); page.off('dialog', savedDialog); assert.equal(savedWarning, false, 'Saved editor must not warn on reload');
        report.checks.push(`cancel and explicit save ${theme} ${width}`);
        if (await journal.getByTestId('submit-research-review').isVisible()) await journal.getByTestId('submit-research-review').click();
        await journal.getByRole('navigation', { name: 'Review steps' }).getByRole('button', { name: 'Decision', exact: true }).click();
        await journal.getByText('Optional position plan', { exact: false }).click();
        await journal.getByLabel('Planned allocation %', { exact: true }).fill('10');
        await journal.getByLabel('Invalidation price', { exact: true }).fill('90');
        await journal.getByLabel('Price currency', { exact: true }).fill('MYR');
        assert.equal(await journal.getByText(/1\.00% of portfolio at risk/).count(), 0, 'MYR invalidation cannot use USD quote');
        await journal.getByLabel('Price currency', { exact: true }).fill('USD');
        await journal.getByText(/1\.00% of portfolio at risk/).waitFor();
        await journal.getByLabel('Price currency', { exact: true }).fill('');
        assert.equal(await journal.getByText(/1\.00% of portfolio at risk/).count(), 0, 'Missing units cannot use quote');
        await journal.getByRole('button', { name: 'Cancel', exact: true }).click();
        report.checks.push(`currency safety ${theme} ${width}`);
    } catch (error) { await page.screenshot({ path: `${output}/owner-failure-${theme}-${width}.png`, fullPage: true }); report.failures.push({ width, theme, url: page.url(), body: (await page.locator('body').innerText()).slice(0, 5000), error: error.stack }); }
    finally { await context.close(); }
}
async function guest(width, theme) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, serviceWorkers: 'block' });
    const page = await context.newPage(); page.setDefaultTimeout(12000); const writes = [];
    await page.addInitScript(() => localStorage.setItem('signal.guest-research.v1', JSON.stringify({ version: 1, guestId: '11111111-1111-4111-8111-111111111111', records: [{ symbol: 'AAPL', market: 'US', companyName: 'Guest fixture', notes: 'Saved guest note' }] })));
    diagnostics(page);
    await context.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url()), path = url.pathname;
        if (url.origin !== base) return route.abort(); if (!path.startsWith('/api/')) return route.continue();
        if (req.method() !== 'GET') writes.push(`${req.method()} ${path}`);
        const ok = data => route.fulfill({ json: { success: true, data } });
        if (path === '/api/owner/session') return ok({ configured: true, unlocked: false });
        if (path === '/api/signals/v2') return route.fulfill({ json: await (await market.route.GET(market.request(url.search.slice(1)))).json() });
        if (path === '/api/signals/replay') return ok({ market: url.searchParams.get('market'), mode: url.searchParams.get('mode'), enableSocial: url.searchParams.get('enableSocial') === 'true', summaries: [] });
        if (path === '/api/signals/internals') return ok({ market: url.searchParams.get('market'), available: false, updatedAt: null, items: [] });
        if (path === '/api/signals/fear-greed') return ok({ available: false, score: null, rating: null, updatedAt: null });
        if (path.startsWith('/api/research/symbol/')) return ok(researchSnapshotFixture.data);
        if (path.startsWith('/api/research/chart/')) return ok({ symbol: 'AAPL', market: 'US', fetchedAt: template.updatedAt, chart: { interval: '1d', points: [] } });
        if (path === '/api/research/quotes') return ok({ fetchedAt: template.updatedAt, items: [] });
        if (path === '/api/research/calendar') return route.fulfill({ json: emptyEarningsCalendarFixture(req, url) });
        report.errors.push(`Unexpected guest fixture request ${req.method()} ${path}`);
        return route.fulfill({ status: 404, json: { success: false, error: 'Outside synthetic fixture' } });
    });
    try {
        await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US`);
        const note = page.getByRole('textbox', { name: 'Research note' }); await note.fill('Unsaved guest note');
        const before = await page.evaluate(() => localStorage.getItem('signal.guest-research.v1'));
        await page.getByRole('navigation', { name: /research$/i }).getByRole('link', { name: 'Technicals', exact: true }).click();
        await page.waitForURL(url => url.searchParams.get('tab') === 'technicals');
        await page.goBack(); await page.waitForURL(url => !url.searchParams.has('tab'));
        await page.goForward(); await page.waitForURL(url => url.searchParams.get('tab') === 'technicals');
        await page.goBack(); await page.waitForURL(url => !url.searchParams.has('tab'));
        assert.equal(await note.inputValue(), 'Unsaved guest note');
        assert.equal(await page.evaluate(() => localStorage.getItem('signal.guest-research.v1')), before);
        assert.equal(await page.getByTestId('research-decision-journal').count(), 0, 'Guests must not receive owner editor');
        assert.equal(writes.filter(item => /watchlist/.test(item)).length, 0);
        report.checks.push(`guest isolation and note navigation ${theme} ${width}`);
    } catch (error) { report.failures.push({ scenario: 'guest', width, theme, error: error.stack }); }
    finally { await context.close(); }
}

async function pulse(width, theme, noArchive = false, clientArchive = false) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, serviceWorkers: 'block' });
    const page = await context.newPage(); page.setDefaultTimeout(12000);
    let state = 'timeout'; let releaseHeld; const held = new Promise(resolve => { releaseHeld = resolve; });
    const seed = await (await market.route.GET(market.request('market=US&mode=standard&enableSocial=false'))).json();
    seed.data.composite_score = 45;
    seed.data.metadata.score_history = [{ date: '2026-09-09', score: 30, tier: 'sell', origin: 'observed', model_version: '2.2.0' }, { date: '2026-09-12', score: 45, tier: 'neutral', origin: 'observed', model_version: '2.2.0' }];
    seed.data.metadata.score_delta = { snapshot_date: '2026-09-12', previous_date: '2026-09-09', previous_score: 30, delta: 15, label: 'Previous reading' };
    diagnostics(page);
    await context.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url()), path = url.pathname;
        if (url.origin !== base) return route.abort(); if (!path.startsWith('/api/')) return route.continue();
        report.requests.push(`${req.method()} ${path} ${url.search}`);
        const ok = data => route.fulfill({ json: { success: true, data } });
        if (path === '/api/signals/v2') {
            if (state === 'timeout') { await held; return route.abort().catch(() => {}); }
            if (state === 'fail') return route.fulfill({ status: 500, json: { success: false, error: 'Synthetic refresh failure' } });
            if (state === 'source') return route.fulfill({ json: { ...seed, data: { ...seed.data, metadata: { ...seed.data.metadata, source_included: true } } } });
            if (state === 'chart') return route.fulfill({ json: { ...seed, data: { ...seed.data, metadata: { ...seed.data.metadata, score_history: [] } } } });
            return route.fulfill({ json: seed });
        }
        if (await fulfillPulseCalendarRead(route)) return;
        if (path === '/api/signals/replay') {
            const summary = { date: '2026-09-09', score: 30, tier: 'sell', origin: 'observed', coverageNote: 'Saved coverage note.', hasFullEvidence: true, updatedAt: '2026-09-09T20:00:00.000Z' };
            const matching = clientArchive && url.searchParams.get('market') === 'US' && url.searchParams.get('mode') === 'standard' && url.searchParams.get('enableSocial') === 'false';
            if (matching && url.searchParams.get('date') === summary.date) return ok({ summary, confidenceLevel: 'normal', agreementPercent: 60, majoritySignal: 'NEUTRAL', components: [{ key: 'vix', displayName: 'Archived VIX', rawValue: 23.4, score: 30, weight: .35, signal: 'neutral', lastUpdated: '2026-09-08', timestampBasis: 'observed', unit: 'points' }], scoreDrivers: [], indexTrend: [], signalQuality: {}, interpretationContext: {}, metadata: { scoring_model_version: '2.2.0' } });
            return ok({ market: url.searchParams.get('market'), mode: url.searchParams.get('mode'), enableSocial: url.searchParams.get('enableSocial') === 'true', summaries: matching ? [summary] : [] });
        }
        if (path === '/api/owner/session') return ok({ configured: false, unlocked: false });
        if (path === '/api/research/watchlist') return ok([]);
        if (path.startsWith('/api/research/symbol/')) return ok(researchSnapshotFixture.data);
        if (path.startsWith('/api/research/chart/')) return ok({ symbol: 'AAPL', market: 'US', fetchedAt: template.updatedAt, chart: { interval: '1d', points: [] } });
        if (path === '/api/research/quotes') return ok({ fetchedAt: template.updatedAt, items: [] });
        if (path === '/api/research/calendar') return route.fulfill({ json: emptyEarningsCalendarFixture(req, url) });
        if (path === '/api/signals/internals') return ok({ market: url.searchParams.get('market'), available: false, updatedAt: null, items: [] });
        if (path === '/api/signals/fear-greed') return ok({ available: false, score: null, rating: null, updatedAt: null });
        if (path === '/api/signals/intraday') return ok({ market: url.searchParams.get('market'), mode: url.searchParams.get('mode'), enableSocial: url.searchParams.get('enableSocial') === 'true', day: new Date().toISOString().slice(0, 10), entries: [], hasEarlierCaptures: false });
        report.errors.push(`Unexpected pulse fixture request ${req.method()} ${path}`);
        return route.fulfill({ status: 404, json: { success: false, error: 'Outside synthetic fixture' } });
    });
    try {
        await page.clock.install();
        const requested = page.waitForRequest(request => new URL(request.url()).pathname === '/api/signals/v2');
        await page.goto(`${base}/v9?view=${clientArchive ? 'research&ticker=AAPL' : 'market'}&market=${noArchive ? 'MY' : 'US'}&mode=standard&enableSocial=false`, { waitUntil: 'domcontentloaded' });
        if (clientArchive) {
            assert.equal(await page.getByTestId('v9-archived-indicators').count(), 0, 'Research entry has no server-rendered Market archive');
            const nav = page.getByRole('navigation', { name: width <= 768 ? 'Mobile navigation' : 'Primary navigation' });
            await nav.getByRole('button', { name: /Market/i }).click();
        }
        await requested;
        await page.clock.fastForward(31000);
        if (!noArchive) {
            const archived = page.getByTestId('v9-archived-indicators'); await archived.waitFor();
            await archived.getByText(/Archived VIX/).waitFor(); await archived.getByText(/23\.4/).waitFor();
            await archived.getByText(/35%/).first().waitFor(); await page.getByText(/Saved coverage note\./).first().waitFor();
            const card = archived.locator('article').filter({ hasText: 'Archived VIX' });
            await geometry(page, archived); await geometry(page, card); await geometry(page, card.getByRole('heading', { name: 'Archived VIX' }));
            await geometry(page, card.locator('strong')); await noOverlap(card.getByRole('heading', { name: 'Archived VIX' }), card.locator('strong'));
            await page.locator('time[datetime="2026-09-09"]').first().waitFor();
            await page.getByRole('region', { name: 'Market assessment' }).getByRole('button', { name: 'Retry', exact: true }).waitFor();
            const assessment = page.getByRole('region', { name: 'Market assessment' });
            await assessment.getByText(/Refresh timed out/).waitFor();
            await assessment.getByText(/Recorded coverage · 35% of score weight/).waitFor();
            assert.doesNotMatch(await assessment.innerText(), /Stale snapshot|Last updated/i);
            assert.equal(await page.getByText(/2026-09-12/).count(), 0, 'Do not mix live evidence into archive');
            await page.screenshot({ path: `${output}/pulse-${clientArchive ? 'client' : 'server'}-archive-${theme}-${width}.png`, fullPage: true });
            await archived.scrollIntoViewIfNeeded(); await page.screenshot({ path: `${output}/pulse-${clientArchive ? 'client' : 'server'}-viewport-${theme}-${width}.png` });
            for (const [failure, reason] of [['source', /selected source setting/], ['chart', /matching score and chart/]]) {
                state = failure;
                await assessment.getByRole('button', { name: 'Retry', exact: true }).click();
                await assessment.getByText(reason).waitFor();
                assert.equal(await assessment.getByTestId('connected-score').innerText(), '30');
            }
            state = 'live'; await assessment.getByRole('button', { name: 'Retry', exact: true }).click();
            await page.locator('time[datetime^="2026-09-12"]').first().waitFor();
            assert.equal(await page.getByTestId('v9-archived-indicators').count(), 0, 'Live and saved indicators must not mix');
            state = 'fail'; await page.getByRole('button', { name: 'Reload data', exact: true }).click();
            const failedRefresh = page.getByRole('alert').filter({ hasText: 'Refresh failed.' }); await failedRefresh.waitFor();
            await failedRefresh.getByRole('button', { name: 'Retry', exact: true }).waitFor();
            await page.locator('time[datetime^="2026-09-12"]').first().waitFor();
            const source = page.locator('input[aria-label="Include social in score"]');
            await Promise.all([page.waitForRequest(request => { const url = new URL(request.url()); return url.pathname === '/api/signals/v2' && url.searchParams.get('market') === 'US' && url.searchParams.get('enableSocial') === 'true'; }), source.check({ force: true })]);
            assert.equal(await source.isChecked(), true, 'Changed configuration must be selected');
            await page.waitForURL(url => url.searchParams.get('enableSocial') === 'true');
            assert.equal(await page.getByTestId('v9-archived-indicators').count(), 0, 'A different configuration must not leak saved archive');
            report.checks.push(`${clientArchive ? 'client' : 'server'} archive timeout, retry, live failure and configuration isolation ${theme} ${width}`);
        } else {
            assert.equal(await page.getByTestId('v9-archived-indicators').count(), 0, 'No matching archive must remain empty');
            await page.getByRole('button', { name: /Retry/i }).first().waitFor();
            report.checks.push(`missing matching archive ${theme} ${width}`);
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'Market fits viewport');
    } catch (error) { report.failures.push({ scenario: noArchive ? 'pulse-no-archive' : clientArchive ? 'client-archive' : 'pulse', width, theme, error: error.stack }); }
    finally { releaseHeld(); await context.close(); }
}

try { for (const width of widthArg ? [Number(widthArg)] : [1280, 768, 375]) for (const theme of themeArg ? [themeArg] : ['light', 'dark']) {
    if (only === 'all' || only === 'owner') await run(width, theme);
    if (only === 'all' || only === 'guest') await guest(width, theme);
    if (only === 'all' || only === 'pulse') await pulse(width, theme);
    if (only === 'all' || only === 'no-archive') await pulse(width, theme, true);
    if (only === 'all' || only === 'client-archive') await pulse(width, theme, false, true);
} }
finally { await browser.close(); await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2)); }
console.log(JSON.stringify({ checks: report.checks, failures: report.failures, errors: report.errors }, null, 2));
if (report.failures.length || report.errors.length) process.exitCode = 1;
