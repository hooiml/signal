import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import ts from 'typescript';

const base = new URL(process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3272');
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const runStartedAt = Date.now();
const now = new Date(runStartedAt).toISOString();
const date = new Date(runStartedAt + 86_400_000).toISOString().slice(0, 10);
const holdingsKey = 'signal-portfolio-holdings-v1';

const modules = new Map();
function loadTs(file) {
    const absolute = path.resolve(file);
    if (modules.has(absolute)) return modules.get(absolute).exports;
    const loaded = { exports: {} };
    modules.set(absolute, loaded);
    const req = id => loadTs(path.resolve(path.dirname(absolute), `${id}.ts`));
    const { outputText } = ts.transpileModule(readFileSync(absolute, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    new Function('require', 'module', 'exports', outputText)(req, loaded, loaded.exports);
    return loaded.exports;
}

const { createResearchRecord } = loadTs('src/lib/research/records.ts');
const boundary = [
    { market: 'US', symbol: 'DUAL' },
    { market: 'MY', symbol: 'DUAL' },
    { market: 'US', symbol: 'LAST' },
];
const portfolioOnly = { market: 'US', symbol: 'FREE' };
const listings = [
    ...Array.from({ length: 48 }, (_, index) => ({ market: 'US', symbol: `A${String(index).padStart(2, '0')}` })),
    ...boundary,
];
const rule = { id: 'fixture-rsi', enabled: true, purpose: 'opportunity-review', metric: 'rsi14', operator: 'below', threshold: 35 };
const saved = listings.map(listing => {
    const record = createResearchRecord({ ...listing, companyName: `${listing.symbol} ${listing.market}`, saveOnly: true });
    const { monitoringRules } = record;
    return { ...record, decisionJournal: { ...record.decisionJournal, nextReviewAt: boundary.includes(listing) ? date : null },
        monitoringRules: { ...monitoringRules, structuredTriggers: { ...monitoringRules.structuredTriggers, rules: [rule] } } };
});
const holding = (accountLabel, listing) => ({
    ...listing, accountLabel, quantity: 2, averageCost: 5, currency: listing.market === 'US' ? 'USD' : 'MYR',
    importedAt: now, provenanceLabel: 'Fixture holdings',
});
const holdings = {
    version: 1, updatedAt: now, cashBalances: [],
    holdings: [holding('Core', boundary[1]), holding('Other', boundary[1]), holding('Core', boundary[2]), holding('Core', portfolioOnly)],
};
const eventListings = [...boundary, portfolioOnly];
const events = eventListings.map(({ symbol, market }) => ({
    id: `${market}:${symbol}`, symbol, market, type: 'review', title: `${symbol} ${market} scheduled review`, detail: 'Fixture review',
    source: 'Research journal', sourceDate: date, displayDate: date, timezone: 'UTC', freshness: 'scheduled', urgency: 'upcoming',
    targetHref: `/research?ticker=${symbol}&market=${market}&tab=overview&review=edit`,
}));
const macroEvents = [{
    id: 'macro', market: 'US', category: 'monetary-policy', title: 'Fixture rate decision', date,
    timeLabel: null, source: 'Federal Reserve', sourceUrl: 'https://www.federalreserve.gov/', detail: 'Fixture release', trackedSymbols: [],
}];
const triggers = eventListings.map(({ symbol, market }) => ({
    symbol, market, rule, status: 'matched', severity: 'opportunity', title: `${symbol} ${market} rule`, detail: 'Fixture trigger', observed: null,
}));
const alerts = eventListings.map(({ symbol, market }) => ({
    id: `${market}:${symbol}`, symbol, market, kind: 'market-condition', severity: 'watch',
    title: `${symbol} ${market} alert`, detail: 'Fixture alert', structuredTrigger: null,
}));

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const errors = [];
const success = data => ({ success: true, data });

async function assertVisible(locator) {
    await locator.waitFor({ state: 'visible' });
}

async function assertHidden(locator) {
    await locator.waitFor({ state: 'hidden' });
}

async function exercise(width, theme, partial = false) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    try {
        const requests = [];
        let badAlertCount = partial;
        await context.addInitScript(({ holdingsKey, holdings, theme }) => {
            localStorage.setItem(holdingsKey, JSON.stringify(holdings));
            localStorage.setItem('signal-v8-theme-v1', theme);
        }, { holdingsKey, holdings, theme });
        await context.route('**/api/**', async route => {
            const request = route.request();
            const { pathname, searchParams } = new URL(request.url());
            const body = request.postDataJSON();
            requests.push({ pathname, method: request.method(), body });
            if (pathname === '/api/owner/session') return route.fulfill({ json: success({ configured: true, unlocked: true }) });
            if (pathname === '/api/research/watchlist') return route.fulfill({ json: { ...success(saved), archivedSymbols: [] } });
            if (pathname === '/api/research/quotes') return route.fulfill({ json: success({ fetchedAt: now, items: [] }) });
            if (pathname === '/api/research/discovery') return route.fulfill({ json: success({
                generatedAt: now, universeSize: 0, scannedCount: 0, candidates: [], contenders: [], emergingCandidates: [],
                performance: [], historySnapshotCount: 0, warnings: [],
            }) });
            if (pathname === '/api/research/calendar') return route.fulfill({ json: success({
                generatedAt: now, rangeDays: Number(searchParams.get('range')), timezone: 'UTC',
                events, macroEvents, warnings: [],
            }) });
            if (pathname === '/api/research/alerts') {
                const monitoredCount = badAlertCount ? 51 : partial ? 49 : 50;
                badAlertCount = false;
                return route.fulfill({ json: success({
                    generatedAt: now, monitoredCount, alerts: partial ? [] : alerts,
                    triggerCoverage: partial ? [] : triggers, warnings: partial ? ['1 ticker has unavailable current price coverage.'] : [],
                }) });
            }
            return route.fulfill({ json: success({}) });
        });
        const page = await context.newPage();
        page.setDefaultTimeout(12000);
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('requestfailed', request => {
            if (new URL(request.url()).origin === base.origin && !request.failure()?.errorText.includes('ABORTED')) {
                errors.push(`${request.url()}: ${request.failure()?.errorText}`);
            }
        });
        const scope = page.getByRole('group', { name: 'Saved listing scope' });
        const held = scope.getByRole('button', { name: 'Held in portfolio' });
        const watchlist = scope.getByRole('button', { name: 'Watchlist only' });
        const all = scope.getByRole('button', { name: 'All saved' });
        const panel = page.getByRole('tabpanel');
        const requestCount = () => requests.length;
        const assertCoverage = async () => {
            const details = panel.getByText(/^(Export details|Check details)$/);
            if (await details.count()) {
                await assertVisible(panel.getByText(/Portfolio-only listings are excluded/).filter({ visible: true }).first());
                await details.press('Enter');
            }
            await assertVisible(panel.getByText(/first 50 distinct saved listings.*Portfolio-only listings are excluded/));
            if (await details.count()) await details.press('Enter');
        };
        const assertRequests = pathname => {
            const matching = requests.filter(request => request.pathname === pathname);
            if (pathname.endsWith('/calendar')) {
                assert.equal(matching.length, 2);
                assert.deepEqual(matching[0].body, []);
                assert.deepEqual(matching[1].body.map(({ market, symbol }) => ({ market, symbol })), listings.slice(0, 49));
                assert.ok(matching[1].body.every(item => item.nextReviewAt === null));
                return;
            }
            assert.equal(matching.length, partial ? 2 : 1);
            for (const { method, body } of matching) {
                assert.equal(method, 'POST');
                assert.deepEqual(body.map(({ market, symbol }) => ({ market, symbol })), listings.slice(0, 50));
            }
        };
        const assertOverflow = async () => {
            const width = await page.evaluate(() => document.documentElement.scrollWidth);
            assert.ok(width <= page.viewportSize().width, `Horizontal overflow at ${page.viewportSize().width}: ${width}`);
        };
        const url = tab => new URL(`/v9?view=discover&discover=${tab}`, base).href;
        const assertPair = async (region, content) => {
            await assertVisible(region.getByText(`DUAL US ${content}`, { exact: true }));
            await assertVisible(region.getByText(`DUAL MY ${content}`, { exact: true }));
            await assertHidden(region.getByText(`LAST US ${content}`, { exact: true }));
            await assertHidden(region.getByText(`FREE US ${content}`, { exact: true }));
        };

        if (!partial) {
            await page.goto(url('calendar'), { waitUntil: 'networkidle' });
            await assertCoverage();
            await page.getByTestId('research-calendar-grid').locator(`button:has(time[datetime="${date}"])`).click();
            const agenda = page.getByRole('region', { name: 'Selected day' });
            const dualUs = agenda.getByRole('button', { name: 'DUAL · US' });
            const dualMy = agenda.getByRole('button', { name: 'DUAL · MY' });
            await assertVisible(dualUs);
            await assertVisible(dualMy);
            assert.equal(await agenda.getByText('Scheduled research review').count(), 2);
            await assertHidden(agenda.getByRole('button', { name: /LAST|FREE/ }));
            await assertVisible(agenda.getByText('Fixture rate decision'));
            const calendarRequestsBefore = requestCount();
            await held.press('Space');
            assert.equal(await held.getAttribute('aria-pressed'), 'true');
            await assertHidden(dualUs);
            await assertVisible(dualMy);
            await assertVisible(agenda.getByText('Fixture rate decision'));
            await panel.getByRole('button', { name: 'Reviews', exact: true }).click();
            await assertHidden(agenda.getByText('Fixture rate decision'));
            await watchlist.click();
            await assertVisible(dualUs);
            await assertHidden(dualMy);
            await all.click();
            await assertVisible(dualUs);
            await assertVisible(dualMy);
            await assertOverflow();
            assert.equal(requestCount(), calendarRequestsBefore, 'Calendar filters must not make requests');
            assertRequests('/api/research/calendar');
        }

        await page.goto(url('alerts'), { waitUntil: 'networkidle' });
        if (partial) {
            const error = panel.getByRole('alert').filter({ hasText: 'We couldn’t verify how many stocks were checked.' });
            await assertVisible(error);
            assert.doesNotMatch(await panel.innerText(), /51 (stocks )?monitored|No active conditions/);
            await error.getByRole('button', { name: 'Retry', exact: true }).click();
            await assertVisible(panel.getByText('No active conditions reported in the available results.'));
            await assertHidden(error);
        }
        await assertCoverage();
        const alertRequestsBefore = requestCount();
        await held.press('Enter');
        assert.equal(await held.getAttribute('aria-pressed'), 'true');
        await assertVisible(panel.getByText(/1 saved in scope/));
        if (partial) {
            if (width <= 600) await assertVisible(panel.getByText(/Partial results · 49 of 50 saved listings checked/));
            await assertVisible(panel.getByText('No active conditions reported in the available results.'));
            await assertVisible(panel.getByText(/unavailable current price coverage/));
            await assertHidden(panel.getByText(/No active conditions right now for/));
        } else {
            await assertVisible(panel.getByText('DUAL MY alert', { exact: true }));
            await assertHidden(panel.getByText('DUAL US alert', { exact: true }));
            await panel.getByText('Your review triggers · 1 matched of 1').click();
            await assertVisible(panel.getByTestId('alert-trigger-link-MY-DUAL-fixture-rsi'));
            await assertHidden(panel.getByTestId('alert-trigger-link-US-DUAL-fixture-rsi'));
            await watchlist.click();
            await assertVisible(panel.getByText(/49 saved in scope/));
            await assertVisible(panel.getByText('DUAL US alert', { exact: true }));
            await assertHidden(panel.getByText('DUAL MY alert', { exact: true }));
            await assertVisible(panel.getByTestId('alert-trigger-link-US-DUAL-fixture-rsi'));
            await assertHidden(panel.getByTestId('alert-trigger-link-MY-DUAL-fixture-rsi'));
            await all.click();
            await assertPair(panel, 'alert');
            await panel.getByText('Your review triggers · 2 matched of 2').waitFor();
            await assertHidden(panel.getByTestId('alert-trigger-link-US-LAST-fixture-rsi'));
            await assertHidden(panel.getByTestId('alert-trigger-link-US-FREE-fixture-rsi'));
            await held.click();
            await page.evaluate(key => {
                localStorage.setItem(key, '{broken');
                window.dispatchEvent(new Event('signal:portfolio-holdings-change'));
            }, holdingsKey);
            await assertVisible(panel.getByText('Portfolio holdings could not be read on this device.'));
            await assertHidden(panel.getByText('DUAL MY alert', { exact: true }));
            assert.equal(await watchlist.isDisabled(), true);
            await page.evaluate(({ key, snapshot }) => {
                localStorage.setItem(key, JSON.stringify({ ...snapshot, holdings: [] }));
                window.dispatchEvent(new Event('signal:portfolio-holdings-change'));
            }, { key: holdingsKey, snapshot: holdings });
            await assertVisible(panel.getByText('No saved listings in this scope.'));
            await watchlist.click();
            await assertPair(panel, 'alert');
        }
        await assertOverflow();
        assert.equal(requestCount(), alertRequestsBefore, 'Alerts filters must not make requests');
        assertRequests('/api/research/alerts');
        for (const { method, pathname, body } of requests) {
            if (method === 'GET') continue;
            assert.equal(method, 'POST');
            assert.ok(['/api/research/calendar', '/api/research/alerts', '/api/research/quotes'].includes(pathname),
                'Filters must not write saved records: ' + pathname);
            if (pathname === '/api/research/quotes') {
                assert.ok(body.length > 0);
                for (const { symbol, market } of body) assert.ok(listings.some(item => item.symbol === symbol && item.market === market));
                assert.deepEqual(body, body.map(({ market, symbol }) => ({ market, symbol })));
            }
        }
        console.log(`PASS ${partial ? 'partial Alerts coverage' : 'Calendar and Alerts scopes'} at ${width}px ${theme}`);
    } finally {
        await context.close();
    }
}

try {
    for (const [width, theme] of [[1280, 'light'], [768, 'light'], [375, 'dark']]) await exercise(width, theme);
    await exercise(1280, 'light', true);
    await exercise(375, 'dark', true);
    assert.deepEqual(errors, [], 'Browser errors');
} finally {
    await browser.close();
}
