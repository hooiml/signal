import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import ts from 'typescript';

const base = new URL(process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3146');
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const output = '.tmp/v9-pr46-qa';
await mkdir(output, { recursive: true });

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

const { appendResearchReview, createResearchRecord } = loadTs('src/lib/research/records.ts');
const now = '2026-12-01T12:00:00.000Z';
function record(symbol, market, { saveOnly = false, lastReviewedAt = '2026-11-30', nextReviewAt = null } = {}) {
    const initial = createResearchRecord({ symbol, market, companyName: `${symbol} ${market}`, saveOnly });
    return { ...initial, lastReviewedAt, updatedAt: now, decisionJournal: { ...initial.decisionJournal, nextReviewAt } };
}
const records = [
    record('AAPL', 'US'),
    record('MSFT', 'US', { lastReviewedAt: '2026-10-01', nextReviewAt: '2026-12-01' }),
    record('ZZZZ', 'US'),
    record('AAPL', 'MY', { saveOnly: true, nextReviewAt: '2026-12-01' }),
    appendResearchReview(record('1155', 'MY', { saveOnly: true }), '2026-11-30T12:00:00.000Z'),
];
const holding = (accountLabel, market, symbol, quantity, currency) => ({
    accountLabel, market, symbol, quantity, currency, averageCost: 10, importedAt: now, provenanceLabel: 'Fixture',
});
const snapshot = {
    version: 1, updatedAt: now, holdings: [
        holding('Core', 'US', 'AAPL', 6, 'USD'), holding('Other', 'US', 'AAPL', 3, 'USD'),
        holding('Core', 'US', 'MSFT', 1, 'USD'),
        holding('Core', 'US', 'ZZZZ', 2, 'USD'), holding('Other', 'US', 'ZZZZ', 2, 'USD'),
        holding('Core', 'US', 'FREE', 1, 'USD'), holding('Other', 'US', 'FREE', 2, 'USD'),
        holding('FX desk', 'US', 'AAPL', 5, 'MYR'),
        holding('Bursa', 'MY', 'AAPL', 1, 'MYR'), holding('Bursa', 'MY', '1155', 3, 'MYR'),
    ],
    cashBalances: [{ accountLabel: 'Core', currency: 'USD', balance: 5000, importedAt: now, provenanceLabel: 'Fixture' }],
};
const cashOnly = { ...snapshot, holdings: [] };
const emptySnapshot = { ...cashOnly, cashBalances: [] };
const zeroHolding = { ...snapshot, holdings: [snapshot.holdings[0]] };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
const pageErrors = [];
const consoleErrors = [];

async function scenario(width, options, test) {
    const { owner = true, entries = snapshot, saved = records, guestStorage, invalidOwner, zeroPrice,
        waitForRecords, waitForQuotes } = options;
    const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    try {
        const page = await context.newPage();
        page.on('pageerror', error => pageErrors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
        page.setDefaultTimeout(15_000);
        await page.clock.setFixedTime(new Date(now));
        await context.addInitScript(({ entries, owner, guestStorage, saved }) => {
            // Isolate the holdings request budget after the daily brief has been seen.
            localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
            }).format());
            if (entries) localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(entries));
            if (!owner) localStorage.setItem('signal.guest-research.v1', guestStorage ?? JSON.stringify({
                version: 1,
                guestId: '11111111-1111-4111-8111-111111111111',
                records: saved.map(({ symbol, market, companyName }) => ({ symbol, market, companyName, notes: 'Saved guest note' })),
            }));
        }, { entries, owner, guestStorage, saved });
        const requests = [];
        await context.route('**/api/**', async route => {
            const request = route.request();
            const url = new URL(request.url());
            requests.push({ method: request.method(), path: url.pathname, body: request.postDataJSON() });
            if (url.pathname === '/api/owner/session') return route.fulfill({ json: { success: true, data: { configured: true, unlocked: owner } } });
            if (url.pathname === '/api/research/watchlist') {
                await waitForRecords;
                return route.fulfill({ json: invalidOwner ? { success: true, data: null } : { success: true, data: saved, archivedSymbols: [] } });
            }
            if (url.pathname === '/api/research/quotes') {
                await waitForQuotes;
                const items = request.postDataJSON().map(({ market, symbol }) => symbol === 'ZZZZ'
                    ? { success: false, market, symbol, error: 'Fixture quote missing' }
                    : { success: true, data: {
                        market, symbol, providerSymbol: symbol, fetchedAt: now,
                        quote: { name: symbol, currency: market === 'US' ? 'USD' : 'MYR',
                            price: zeroPrice ? 0 : 100, dailyChangePercent: 0, fiftyTwoWeekHigh: 200, observedAt: now },
                    } });
                return route.fulfill({ json: { success: true, data: { fetchedAt: now, items } } });
            }
            if (url.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true, data: {
                generatedAt: now, rangeDays: 30, timezone: 'UTC', events: [], macroEvents: [], warnings: [],
            } } });
            return route.abort();
        });
        await page.goto(new URL('/v9?view=portfolio', base).href, { waitUntil: 'domcontentloaded' });
        const region = page.getByRole('region', { name: 'Research readiness' });
        if (entries && (entries.holdings.length || entries.cashBalances.length)) await region.waitFor();
        await test({ page, region, requests });
    } finally {
        await context.close();
    }
}

function currency(region, name) {
    return region.getByRole('region', { name, exact: true });
}

async function summaryRows(region, currencyName, expected) {
    const section = currency(region, currencyName);
    await section.getByText('Unsaved listings', { exact: true }).waitFor();
    const actual = await section.locator('p').evaluateAll(rows => rows.map(row => row.textContent.replace(/\s+/g, ' ').trim()));
    assert.deepEqual(actual, expected);
}

function requestPaths(requests) {
    return requests.map(({ method, path: pathname }) => `${method} ${pathname}`).sort();
}

try {
    for (const width of [1280, 768, 375]) {
        const watchlist = Promise.withResolvers();
        const quoteBatch = Promise.withResolvers();
        if (width !== 1280) {
            watchlist.resolve();
            quoteBatch.resolve();
        }
        await scenario(width, { waitForRecords: watchlist.promise, waitForQuotes: quoteBatch.promise }, async ({ page, region, requests }) => {
            try {
                if (width === 1280) {
                    await region.getByRole('status').filter({ hasText: 'Loading saved research' }).waitFor();
                    assert.equal(await region.getByText('Unsaved listings').count(), 0);
                    watchlist.resolve();
                    await region.getByRole('status').filter({ hasText: 'Loading holding prices' }).waitFor();
                    assert.equal(await region.getByText('Saved but unpriced listings').count(), 0);
                }
            } finally {
                watchlist.resolve();
                quoteBatch.resolve();
            }
            const usd = ['Total priced value$1,000.00', 'Never reviewed0%', 'Reviewed and due/stale10%',
                'Reviewed and current90%', 'Unsaved listings1', 'Saved but unpriced listings1'];
            await summaryRows(region, 'USD', usd);
            await summaryRows(region, 'MYR', ['Total priced valueMYR 400.00', 'Never reviewed25%', 'Reviewed and due/stale0%',
                'Reviewed and current75%', 'Unsaved listings0', 'Saved but unpriced listings1']);
            await page.getByRole('radio', { name: 'By stock' }).check();
            await page.getByRole('region', { name: 'Holdings by stock' }).getByText('$900.00 priced value', { exact: true }).waitFor();
            await summaryRows(region, 'USD', usd);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
            assert.deepEqual(requestPaths(requests), ['GET /api/owner/session', 'GET /api/research/watchlist',
                'POST /api/research/calendar', 'POST /api/research/quotes']);
            assert.deepEqual(requests.find(item => item.path === '/api/research/quotes').body, [
                { market: 'MY', symbol: '1155' }, { market: 'MY', symbol: 'AAPL' },
                { market: 'US', symbol: 'AAPL' }, { market: 'US', symbol: 'MSFT' }, { market: 'US', symbol: 'ZZZZ' },
            ]);
            await region.evaluate(element => element.scrollIntoView({ block: 'center' }));
            await region.screenshot({ path: `${output}/owner-${width}.png` });
        });
        console.log(`PASS owner readiness and existing requests at ${width}px`);
    }

    await scenario(375, { owner: false }, async ({ region, requests }) => {
        await summaryRows(region, 'USD', ['Total priced value$1,000.00', 'Never reviewed100%', 'Reviewed and due/stale0%',
            'Reviewed and current0%', 'Unsaved listings1', 'Saved but unpriced listings1']);
        await summaryRows(region, 'MYR', ['Total priced valueMYR 400.00', 'Never reviewed100%', 'Reviewed and due/stale0%',
            'Reviewed and current0%', 'Unsaved listings0', 'Saved but unpriced listings1']);
        assert.deepEqual(requestPaths(requests), ['GET /api/owner/session', 'POST /api/research/calendar', 'POST /api/research/quotes']);
    });
    console.log('PASS guest bookmarks and notes remain never reviewed');

    for (const options of [{ invalidOwner: true }, { owner: false, guestStorage: 'invalid' }]) {
        await scenario(1280, options, async ({ region, requests }) => {
            await region.getByRole('status').getByText('Saved research is unavailable.').waitFor();
            assert.equal(await region.getByText('Unsaved listings').count(), 0);
            assert.equal(await region.getByText('Saved but unpriced listings').count(), 0);
            assert.deepEqual(requestPaths(requests), options.invalidOwner
                ? ['GET /api/owner/session', 'GET /api/research/watchlist'] : ['GET /api/owner/session']);
        });
    }
    console.log('PASS failed owner and guest records withhold classification');

    await scenario(1280, { saved: [] }, async ({ region, requests }) => {
        await summaryRows(region, 'USD', ['No priced holdings', 'Unsaved listings4', 'Saved but unpriced listings0']);
        await summaryRows(region, 'MYR', ['No priced holdings', 'Unsaved listings3', 'Saved but unpriced listings0']);
        assert.deepEqual(requestPaths(requests), ['GET /api/owner/session', 'GET /api/research/watchlist']);
    });
    await scenario(1280, { entries: zeroHolding, saved: [records[0]], zeroPrice: true }, async ({ region }) => {
        await summaryRows(region, 'USD', ['No priced holdings', 'Unsaved listings0', 'Saved but unpriced listings0']);
    });
    console.log('PASS empty saved list and zero-valued quote');

    for (const [entries, message] of [
        [null, 'No holdings have been imported in this browser.'],
        [emptySnapshot, 'The saved snapshot contains no holdings or cash balances.'],
    ]) {
        await scenario(375, { entries }, async ({ page, region }) => {
            await page.getByText(message, { exact: true }).waitFor();
            const action = page.getByRole('link', { name: 'Import holdings', exact: true });
            assert.equal(await page.getByRole('button', { name: 'Download CSV template' }).count(), 1);
            assert.equal(await action.count(), 1);
            assert.equal(new URL(await action.getAttribute('href'), base).searchParams.get('tab'), 'manage');
            assert.equal(new URL(await action.getAttribute('href'), base).hash, '#portfolio-import-title');
            assert.equal(await region.count(), 0);
        });
    }
    await scenario(375, { entries: cashOnly }, async ({ region }) => {
        await region.getByText('No priced holdings', { exact: true }).waitFor();
        assert.equal(await region.getByText('Unsaved listings').count(), 0);
    });
    console.log('PASS missing, empty and cash-only holdings');
    assert.deepEqual(pageErrors, []);
    assert.deepEqual(consoleErrors, []);
    console.log('PASS no browser runtime or console errors');
} finally {
    await browser.close();
}
