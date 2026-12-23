import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import ts from 'typescript';

const base = new URL(process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3358');
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const now = new Date();
const day = offset => new Date(now.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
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
const listings = [
    ...Array.from({ length: 48 }, (_, index) => ({ market: 'US', symbol: `A${String(index).padStart(2, '0')}` })),
    { market: 'US', symbol: 'DUAL' }, { market: 'MY', symbol: 'DUAL' }, { market: 'US', symbol: 'LAST' },
];
const saved = listings.map(listing => {
    const record = createResearchRecord({ ...listing, companyName: `${listing.symbol} ${listing.market}`, saveOnly: true });
    const offset = listing.symbol === 'DUAL' ? listing.market === 'MY' ? 2 : -3
        : listing.symbol === 'A01' ? 65 : listing.symbol === 'LAST' ? 2 : null;
    return { ...record, decisionJournal: { ...record.decisionJournal, nextReviewAt: offset === null ? null : day(offset) } };
});
const holdings = { version: 1, updatedAt: now.toISOString(), cashBalances: [], holdings: [
    { market: 'MY', symbol: 'DUAL', accountLabel: 'Core', quantity: 2, averageCost: 5, currency: 'MYR', importedAt: now.toISOString(), provenanceLabel: 'Fixture holdings' },
] };
const event = (market, symbol, type, offset, options = {}) => ({
    id: `${market}:${symbol}:${type}:${day(offset)}`, market, symbol, type,
    title: options.title || `${symbol} ${market} ${type}`, detail: options.detail || 'Fixture detail',
    source: type === 'earnings' ? 'Nasdaq earnings calendar' : 'Research journal',
    sourceDate: day(offset), displayDate: options.displayDate || day(offset), timezone: 'UTC',
    freshness: offset < 0 ? 'overdue' : 'scheduled', urgency: offset < 0 ? 'action' : 'upcoming',
    targetHref: `/research?ticker=${symbol}&market=${market}&tab=${type === 'earnings' ? 'events' : 'overview&review=edit'}`,
    ...(type === 'earnings' ? { earningsTiming: 'after-hours' } : {}),
});
const dualEarnings = { ...event('US', 'DUAL', 'earnings', 10, { detail: 'After market close' }), source: 'Fizland earnings calendar' };
const success = data => ({ success: true, data });
const trending = {
    symbol: 'TREND', name: 'Trending fixture', price: 100,
    momentum3MonthPercent: 18, momentum6MonthPercent: 28, distanceFromMa50Percent: 5,
    averageDollarVolume: 1_200_000_000, volumeSpikeRatio: 1.25, maxDailyMovePercent: 3,
    annualizedVolatilityPercent: 21, aboveMa50: true, aboveMa200: true, trendScore: 86,
    riskScore: 11, risk: 'low', reasons: ['Positive trend'], flags: [], qualityScore: 88,
    discoveryScore: 87, category: 'quality compounder', qualityReasons: ['Positive cash flow'],
    sector: 'Technology', sectorRelativeStrengthPercent: 5, scoreChange1Day: 2,
    scoreChange1Week: 4, scoreChange1Month: null, rankChange1Week: 4,
    firstSeenAt: now.toISOString(), earlyTrendStage: 'confirmed',
    valuation: { guardrail: 'fair', priceEarnings: 31, priceSales: 10, freeCashFlowYieldPercent: 2.8 }, ownership: null,
    catalyst: null,
};
const early = { ...trending, symbol: 'EARLY', name: 'Early fixture', earlyTrendStage: 'emerging', catalyst: null };
const recovery = { ...trending, symbol: 'RECOVERY', name: 'Recovery fixture', catalyst: null };
const discoveryEvents = [dualEarnings, event('US', 'TREND', 'earnings', 4), event('US', 'EARLY', 'earnings', 28), event('US', 'RECOVERY', 'earnings', 68)];
const dividend = { version: 1, revision: 1, updatedAt: now.toISOString(), history: [], events: [{
    id: '00000000-0000-4000-8000-000000000001', revision: 1, accountLabel: 'Primary', currency: 'USD',
    notes: 'Fixture dividend', createdAt: now.toISOString(), updatedAt: now.toISOString(), kind: 'dividend',
    symbol: 'DIV', market: 'US', status: 'declared', declarationDate: day(0), recordDate: day(1),
    exDate: day(1), paymentDate: day(7), amountPerShare: 0.25, source: 'user-entered', providerEvidence: null,
}] };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const errors = [];

function parseCalendar(bytes) {
    const text = bytes.toString('utf8');
    assert.ok(text.endsWith('\r\n'), 'Calendar ends with CRLF');
    assert.ok(!/(?<!\r)\n/.test(text), 'Only CRLF line endings');
    const physical = text.slice(0, -2).split('\r\n');
    assert.ok(physical.every(line => Buffer.byteLength(line) <= 75), 'Lines are folded at 75 octets');
    const unfolded = text.replace(/\r\n[ \t]/g, '');
    assert.match(unfolded, /^BEGIN:VCALENDAR\r\n/);
    assert.match(unfolded, /END:VCALENDAR\r\n$/);
    return { text: unfolded, events: [...unfolded.matchAll(/BEGIN:VEVENT\r\n([\s\S]*?)END:VEVENT\r\n/g)].map(match => match[1]) };
}
async function download(page) {
    const button = page.getByRole('button', { name: /^Download \d+ events? \(\.ics\)$/ });
    const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
    const stream = await file.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    assert.match(file.suggestedFilename(), /\.ics$/i);
    return parseCalendar(Buffer.concat(chunks));
}
async function exercise(width, owner) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', acceptDownloads: true });
    const requests = [];
    let providerDown = false;
    let partial = false;
    let stallEarnings = false;
    let releaseEarnings;
    const delayed = new Promise(resolve => { releaseEarnings = resolve; });
    let releaseRange;
    const pendingRange = new Promise(resolve => { releaseRange = resolve; });
    let rangeRequested;
    const requestedRange = new Promise(resolve => { rangeRequested = resolve; });
    await context.addInitScript(({ holdings, records, owner, dividend }) => {
        localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(holdings));
        localStorage.setItem('signal-dividend-cashflow-v1', JSON.stringify(dividend));
        if (!owner) localStorage.setItem('signal.guest-research.v1', JSON.stringify({ version: 1, guestId: '11111111-1111-4111-8111-111111111111', records }));
    }, { holdings, records: owner ? saved : [{ symbol: 'GUEST', market: 'US', companyName: 'Guest listing', notes: '' }], owner, dividend });
    await context.route('**/api/**', async route => {
        const request = route.request();
        const url = new URL(request.url());
        requests.push({ path: url.pathname, method: request.method(), body: request.postDataJSON(), discovery: url.searchParams.get('discoverySymbols'), type: url.searchParams.get('type') });
        if (url.pathname === '/api/owner/session') return route.fulfill({ json: success({ configured: true, unlocked: owner }) });
        if (url.pathname === '/api/research/watchlist') return route.fulfill({ json: { ...success(saved), archivedSymbols: [] } });
        if (url.pathname === '/api/research/discovery') return route.fulfill({ json: success({ generatedAt: now.toISOString(), universeSize: 4, scannedCount: 4, candidates: [trending, { ...trending, symbol: 'DUAL' }], contenders: [], emergingCandidates: [early], recoveryCandidates: [recovery], performance: [], historySnapshotCount: 0, warnings: [] }) });
        if (url.pathname === '/api/research/calendar') {
            const range = Number(url.searchParams.get('range'));
            const discovery = url.searchParams.get('discoverySymbols')?.split(',') ?? [];
            if (discovery.length) {
                assert.equal(range, 90);
                assert.deepEqual(request.postDataJSON(), [], 'Saved listings never enter the shared Discovery read');
                assert.deepEqual(discovery, ['DUAL', 'EARLY', 'RECOVERY', 'TREND']);
            } else if (range === 90) { rangeRequested(); await pendingRange; }
            if (!url.searchParams.has('type')) {
                assert.deepEqual(request.postDataJSON(), []);
                const release = { id: 'gdp', market: 'US', category: 'growth', title: 'Fixture GDP', date: day(2), timeLabel: '08:30 ET',
                    source: 'U.S. Bureau of Economic Analysis', sourceUrl: 'https://www.bea.gov/news/schedule', detail: 'Fixture release', trackedSymbols: [] };
                return route.fulfill({ json: success({ generatedAt: now.toISOString(), rangeDays: range, timezone: 'UTC', events: [], warnings: [],
                    macroEvents: [release, { ...release, id: 'pce', title: 'Fixture PCE', category: 'inflation' }] }) });
            }
            assert.equal(url.searchParams.get('type'), 'earnings');
            for (const item of request.postDataJSON()) assert.deepEqual(item, { symbol: item.symbol, market: 'US', nextReviewAt: null,
                lastReviewedAt: null, reviewAgeDays: null, earningsWithinDays: 30 });
            if (stallEarnings) await delayed;
            return route.fulfill({ json: success({ generatedAt: now.toISOString(), rangeDays: range, timezone: 'UTC',
                events: url.searchParams.has('ticker') ? [dualEarnings] : providerDown || !request.postDataJSON().length ? [] : owner ? [dualEarnings] : [event('US', 'GUEST', 'earnings', 10)],
                macroEvents: [],
                ...(discovery.length ? { discoveryEarnings: providerDown ? [] : discoveryEvents.filter(item => discovery.includes(item.symbol) && item.sourceDate <= day(range)) } : {}),
                warnings: providerDown && !url.searchParams.has('ticker') ? ['Upcoming earnings coverage is temporarily unavailable.']
                    : partial ? ['Upcoming earnings coverage is partial. Some dates could not be checked.'] : [],
            }) });
        }
        return route.fulfill({ json: success({}) });
    });
    const page = await context.newPage();
    const allRequests = [];
    page.on('request', request => allRequests.push(request.url()));
    page.setDefaultTimeout(12000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('requestfailed', request => { if (new URL(request.url()).origin === base.origin && !request.failure()?.errorText.includes('ABORTED')) errors.push(request.failure()?.errorText); });
    try {
        await page.goto(new URL('/v9?view=discover&discover=calendar', base).href, { waitUntil: 'networkidle' });
        const button = page.getByRole('button', { name: /^Download \d+ events? \(\.ics\)$/ });
        await button.waitFor({ state: 'visible' });
        await page.getByTestId('research-calendar-grid').waitFor();
        await page.getByTestId('calendar-dividend-toggle').click();
        const grid = page.getByTestId('research-calendar-grid');
        await grid.locator('[data-kind="dividend"]').first().waitFor();
        await grid.getByRole('button', { name: /TREND Discovery earnings/ }).waitFor();
        await grid.getByRole('button', { name: /EARLY Discovery earnings/ }).waitFor();
        assert.equal(await grid.getByRole('button', { name: /RECOVERY Discovery earnings/ }).count(), 0, 'Later Discovery earnings stay outside the 30-day window.');
        await page.getByText(/1 Discovery estimate falls after day 30/).waitFor();
        assert.ok(await grid.locator('[data-kind="dividend"]').count() > 0, 'Opted-in local dividend appears in the grid');
        if (owner && (width === 1280 || width === 375)) {
            const geometry = await button.evaluate(node => {
                const a = node.getBoundingClientRect();
                const b = node.parentElement.querySelector('p').getBoundingClientRect();
                return { overlap: a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top };
            });
            assert.equal(geometry.overlap, false, 'Download button and coverage text do not overlap');
            mkdirSync('.tmp/calendar-download-qa', { recursive: true });
            if (width === 375) await button.evaluate(node => node.scrollIntoView({ block: 'center' }));
            await page.screenshot({ path: `.tmp/calendar-download-qa/calendar-${width}.png` });
        }
        const beforeStorage = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
        const beforeRequests = requests.length;
        const beforeAllRequests = allRequests.length;
        const first = await download(page);
        assert.equal(requests.length, beforeRequests, 'Download must not issue requests');
        assert.equal(allRequests.length, beforeAllRequests, 'Download must not issue any network request');
        assert.equal(await page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort())), beforeStorage, 'Download must not change local storage');
        if (!owner) {
            assert.equal(first.events.length, 1);
            assert.match(first.text, /GUEST \(US\)/);
            assert.doesNotMatch(first.text, /DUAL|LAST|A00/);
            assert.equal(requests.filter(item => item.path === '/api/research/watchlist').length, 0, 'Guest does not read owner watchlist');
            const calls = requests.filter(item => item.path === '/api/research/calendar');
            assert.ok(calls.some(call => call.discovery === 'DUAL,EARLY,RECOVERY,TREND'));
            assert.equal(calls.filter(call => !call.type).length, 1, 'Loading the scan must not restart the macro read');
            for (const call of calls.filter(call => call.body.length)) assert.deepEqual(call.body.map(({ market, symbol }) => ({ market, symbol })), [{ market: 'US', symbol: 'GUEST' }]);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
            console.log(`PASS calendar download guest ${width}px`);
            return;
        }
        assert.equal(first.events.length, 3);
        assert.match(first.text, /X-SIGNAL-COVERAGE:.*50 of 50 checked saved listings/i);
        assert.match(first.text, /first 50 distinct saved listings/i);
        assert.match(first.text, /Malaysia earnings coverage is unavailable/i);
        assert.doesNotMatch(first.text, /Upcoming earnings coverage is temporarily unavailable/i);
        assert.ok(first.events.some(item => item.includes(`DTSTART;VALUE=DATE:${day(-3).replaceAll('-', '')}`)), 'Overdue date remains source date');
        assert.ok(first.events.some(item => /STATUS:TENTATIVE/.test(item) && /Fizland/.test(item) && /unconfirmed/i.test(item) && /After market close/i.test(item)));
        assert.ok(!/Fixture GDP|Fixture PCE|LAST \(US\)|stale|TREND|EARLY|RECOVERY|DIV \(US\)/i.test(first.text));
        const ids = first.events.map(item => item.match(/^UID:(.+)$/m)?.[1]);
        assert.equal(new Set(ids).size, 3);
        const repeat = await download(page);
        assert.deepEqual(repeat.events.map(item => item.match(/^UID:(.+)$/m)?.[1]), ids, 'Event IDs remain stable');
        await page.getByTestId('calendar-kind-filters').getByRole('button', { name: 'Reviews', exact: true }).click();
        assert.equal((await download(page)).events.length, 3, 'Grid filters do not change export');
        const scope = page.getByRole('group', { name: 'Saved listing scope' });
        const kinds = page.getByTestId('calendar-kind-filters');
        await kinds.getByRole('button', { name: 'Macro', exact: true }).click();
        const count = page.getByTestId('calendar-count');
        assert.match(await count.innerText(), /2 events on 1 date\b/);
        assert.equal(await button.innerText(), 'Download 3 events (.ics)');
        const agenda = page.getByRole('region', { name: 'Selected day' });
        assert.match(await agenda.innerText(), /Fixture GDP[\s\S]*2[01]:30 MYT · 08:30 ET[\s\S]*Fixture PCE/);
        await kinds.getByRole('button', { name: 'Dividends', exact: true }).click();
        assert.match(await count.innerText(), /2 events on 2 dates/);
        await kinds.getByRole('button', { name: 'Earnings', exact: true }).click();
        assert.match(await count.innerText(), /1 event on 1 date\b/);
        assert.match(await agenda.innerText(), /After market close · Estimated \(unconfirmed\)/);
        assert.doesNotMatch(await agenda.innerText(), /MYT|\d\d:\d\d ET/);
        await kinds.getByRole('button', { name: 'All', exact: true }).click();
        const dualDiscovery = grid.getByRole('button', { name: /DUAL.*Discovery earnings/ });
        assert.equal(await dualDiscovery.count(), 0, 'The visible saved event replaces its Discovery copy');
        await kinds.getByRole('button', { name: 'Discovery earnings' }).click();
        await dualDiscovery.waitFor();
        await kinds.getByRole('button', { name: 'All', exact: true }).click();
        await scope.getByRole('button', { name: 'Held in portfolio' }).click();
        await dualDiscovery.waitFor();
        const held = await download(page);
        assert.equal(await button.innerText(), 'Download 1 event (.ics)');
        assert.equal(held.events.length, 1);
        assert.match(held.text, /DUAL \(MY\)/);
        assert.match(held.text, /1 of 50 checked saved listings/i);
        await scope.getByRole('button', { name: 'Watchlist only' }).click();
        const watchlist = await download(page);
        assert.equal(watchlist.events.length, 2);
        assert.doesNotMatch(watchlist.text, /DUAL \(MY\)/);
        await scope.getByRole('button', { name: 'Held in portfolio' }).click();
        await page.evaluate(() => {
            const key = 'signal-portfolio-holdings-v1';
            const holdings = JSON.parse(localStorage.getItem(key));
            localStorage.setItem(key, JSON.stringify({ ...holdings, holdings: [] }));
            window.dispatchEvent(new Event('signal:portfolio-holdings-change'));
        });
        await page.getByText('No saved listings in this scope.').waitFor();
        assert.equal(await button.count(), 0, 'An empty scope cannot download stale events');
        await page.getByText('No events to download.').waitFor();
        await page.getByText(/0 of 50 checked listings in scope/).waitFor();
        await page.getByText('Export details').press('Enter');
        await page.getByText(/Event type filters only change the calendar view/).waitFor();
        await scope.getByRole('button', { name: 'All saved' }).click();
        const response90 = page.waitForResponse(response => new URL(response.url()).pathname === '/api/research/calendar' && new URL(response.url()).searchParams.get('range') === '90' && response.request().postDataJSON().length);
        await page.getByRole('button', { name: '90 days', exact: true }).click();
        await requestedRange;
        const pending = await download(page);
        assert.equal(pending.events.length, 3, 'Only local reviews for the new range are ready');
        assert.doesNotMatch(pending.text, /STATUS:TENTATIVE/);
        assert.match(pending.text, /Earnings check in progress/);
        releaseRange();
        await response90;
        await button.filter({ hasText: 'Download 4 events' }).waitFor();
        assert.equal(requests.filter(r => r.discovery).length, 1, 'Range changes reuse the public 90-day check');
        await grid.getByRole('button', { name: /TREND Discovery earnings/ }).waitFor();
        const extended = await download(page);
        assert.equal(extended.events.length, 4, '90-day export includes later weeks');
        assert.ok(extended.events.some(item => item.includes(`DTSTART;VALUE=DATE:${day(65).replaceAll('-', '')}`)));
        await page.getByRole('button', { name: 'Discovery earnings', exact: true }).click();
        await page.getByRole('button', { name: 'Later weeks' }).click();
        await grid.getByRole('button', { name: /RECOVERY Discovery earnings/ }).waitFor();
        if (owner && width === 1280) {
            mkdirSync('.tmp/calendar-download-qa', { recursive: true });
            // Retain the actual downloaded bytes for independent parser verification.
            const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
            const stream = await file.createReadStream();
            const chunks = [];
            for await (const chunk of stream) chunks.push(chunk);
            writeFileSync('.tmp/calendar-download-qa/calendar.ics', Buffer.concat(chunks));
            await page.goto(new URL('/v9?view=discover&discover=calendar&window=90', base).href, { waitUntil: 'networkidle' });
            assert.equal(await page.getByRole('button', { name: '90 days', exact: true }).getAttribute('aria-pressed'), 'true');
            providerDown = true;
            await page.goto(new URL('/v9?view=discover&discover=calendar', base).href, { waitUntil: 'networkidle' });
            await button.waitFor({ state: 'visible' });
            const reviews = await download(page);
            assert.equal(reviews.events.length, 2);
            assert.doesNotMatch(reviews.text, /STATUS:TENTATIVE/);
            assert.match(reviews.text, /Upcoming earnings coverage is temporarily unavailable/i);
            assert.equal(await grid.getByRole('button', { name: /TREND Discovery earnings/ }).count(), 0, 'The current Calendar request owns coverage.');
            const macroCalls = () => requests.filter(item => item.path === '/api/research/calendar' && !item.type).length;
            const beforeRetry = macroCalls();
            providerDown = false;
            stallEarnings = true;
            const retry = page.getByRole('button', { name: 'Retry earnings', exact: true });
            await retry.click();
            await page.getByText('Checking earnings…', { exact: true }).waitFor();
            assert.match(await count.innerText(), /4 events on 2 dates.*Partial coverage/);
            assert.equal((await download(page)).events.length, 2);
            await page.getByText(/Earnings timed out/).waitFor({ timeout: 19000 });
            await grid.getByRole('button', { name: /Fixture GDP.*Fixture PCE/ }).click();
            assert.match(await agenda.innerText(), /Fixture GDP[\s\S]*Fixture PCE/);
            await kinds.getByRole('button', { name: 'Discovery earnings', exact: true }).click();
            assert.match(await count.innerText(), /Dates unavailable/);
            stallEarnings = false;
            partial = true;
            const publicRetry = page.getByRole('button', { name: 'Retry Discovery earnings' });
            await publicRetry.click();
            await grid.getByRole('button', { name: /TREND Discovery earnings/ }).waitFor();
            assert.match(await count.innerText(), /3 events on 3 dates.*Partial coverage/);
            await kinds.getByRole('button', { name: 'All', exact: true }).click();
            await retry.click();
            await button.filter({ hasText: 'Download 3 events' }).waitFor();
            const partialFile = await download(page);
            assert.equal(partialFile.events.length, 3);
            assert.match(partialFile.text, /earnings coverage is partial/);
            partial = false;
            await retry.click();
            await publicRetry.click();
            await page.getByTestId('calendar-count').filter({ hasNotText: 'Partial coverage' }).waitFor();
            assert.equal(macroCalls(), beforeRetry, 'Earnings retry must not refetch macro dates');
            releaseEarnings();
            assert.equal((await download(page)).events.length, 3);
            await page.goto(new URL(`/v9?view=discover&discover=calendar&ticker=DUAL&market=US&calendarDate=${day(10)}`, base).href, { waitUntil: 'networkidle' });
            await button.waitFor({ state: 'visible' });
            const target = await download(page);
            assert.equal(target.events.length, 1);
            assert.match(target.text, /DUAL \(US\)/);
            assert.match(target.text, /STATUS:TENTATIVE/);
            assert.match(target.text, /Fizland earnings calendar/);
            assert.doesNotMatch(target.text, /Nasdaq/);
            assert.doesNotMatch(target.text, /DUAL \(MY\)|scheduled review/);
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px has no horizontal overflow`);
        console.log(`PASS calendar download ${owner ? 'owner' : 'guest'} ${width}px`);
    } finally {
        releaseEarnings();
        releaseRange();
        await context.close();
        const readPaths = ['/api/research/calendar', '/api/research/quotes'];
        assert.deepEqual(requests.filter(({ method, path }) => method !== 'GET' && !(method === 'POST' && readPaths.includes(path)))
            .map(({ method, path }) => ({ method, path })), [], 'Unexpected requests outside calendar and quote reads');
        for (const { body } of requests.filter(item => item.path === '/api/research/quotes')) {
            assert.deepEqual(body, body.map(({ market, symbol }) => ({ market, symbol })), 'Quotes contain only listing identifiers');
        }
    }
}
try {
    await exercise(1280, true);
    await exercise(768, true);
    await exercise(375, true);
    await exercise(375, false);
    assert.deepEqual(errors, [], 'Browser errors');
} finally { await browser.close(); }
