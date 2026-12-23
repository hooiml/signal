import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { researchSnapshotFixture } from './harness/research-read-fixture.mjs';

const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const output = '.tmp/v9-pr2-overview';
await mkdir(output, { recursive: true });

const cache = new Map();
function loadTs(file) {
    const absolute = path.resolve(file);
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const mod = { exports: {} };
    cache.set(absolute, mod);
    const req = id => {
        const resolved = id.startsWith('@/') ? path.resolve('src', id.slice(2)) : path.resolve(path.dirname(absolute), id);
        return loadTs(`${resolved}.ts`);
    };
    const code = ts.transpileModule(readFileSync(absolute, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    new Function('require', 'module', 'exports', code)(req, mod, mod.exports);
    return mod.exports;
}

const { createResearchRecord } = loadTs('src/lib/research/records.ts');

const marketFixture = marketRequestFixture();
const usSignal = await (await marketFixture.route.GET(marketFixture.request('market=US&mode=standard&enableSocial=false'))).json();
const mySignal = await (await marketFixture.route.GET(marketFixture.request('market=MY&mode=standard&enableSocial=false'))).json();

function buildSnapshot({ symbol, market, name, price, currency, low52, high52, emptyHistory = false }) {
    const snap = structuredClone(researchSnapshotFixture.data);
    snap.symbol = symbol;
    snap.market = market;
    snap.quote.name = name;
    snap.quote.price = price;
    snap.quote.currency = currency;
    snap.quote.dailyChangePercent = 1.15;
    snap.quote.observedAt = '2026-09-11T20:00:00Z';
    snap.technicals.low52Week = low52;
    snap.technicals.high52Week = high52;
    snap.valuation.priceEarnings = 27.4;
    snap.valuation.freeCashFlowYieldPercent = 3.85;
    snap.fundamentals.operatingMarginPercent = 31.2;
    snap.fundamentals.grossMarginPercent = 46.5;
    snap.fundamentals.revenueGrowthPercent = 7.4;
    snap.fundamentals.reportingPeriod = '2025-09-30';
    snap.fundamentals.source = 'Yahoo Finance';
    snap.fundamentals.cash = emptyHistory ? null : 65_000_000_000;
    snap.fundamentals.debt = emptyHistory ? null : 42_000_000_000;
    if (!emptyHistory) {
        const balancePeriod = { reportingPeriods: [snap.fundamentals.reportingPeriod], currency };
        snap.fundamentals.metricProvenance = {
            cash: balancePeriod, debt: balancePeriod,
            shares: { reportingPeriods: [], currency: null }, shareChange: { reportingPeriods: [], currency: null },
        };
    }
    snap.fundamentals.history = emptyHistory
        ? []
        : [
            {
                reportingPeriod: '2022-09-30',
                currency,
                source: 'Yahoo Finance',
                comparableAnnual: true,
                annualRevenue: 394_328_000_000,
                revenueGrowthPercent: null,
                annualNetIncome: 99_803_000_000,
                freeCashFlow: 111_443_000_000,
                grossMarginPercent: 43.3,
                operatingMarginPercent: 30.3,
                debt: null,
                cash: null,
                shares: 16_325_819_000,
                shareChangePercent: -2.1,
            },
            {
                reportingPeriod: '2023-09-30',
                currency,
                source: 'Yahoo Finance',
                comparableAnnual: true,
                annualRevenue: 383_285_000_000,
                revenueGrowthPercent: -2.8,
                annualNetIncome: 96_995_000_000,
                freeCashFlow: 99_584_000_000,
                grossMarginPercent: 44.1,
                operatingMarginPercent: 29.8,
                debt: null,
                cash: null,
                shares: 15_812_547_000,
                shareChangePercent: -3.14,
            },
            {
                reportingPeriod: '2024-09-30',
                currency,
                source: 'Yahoo Finance',
                comparableAnnual: true,
                annualRevenue: 391_035_000_000,
                revenueGrowthPercent: 2.0,
                annualNetIncome: 93_736_000_000,
                freeCashFlow: 108_807_000_000,
                grossMarginPercent: 45.6,
                operatingMarginPercent: 30.7,
                debt: null,
                cash: null,
                shares: 15_408_095_000,
                shareChangePercent: -2.56,
            },
            {
                reportingPeriod: '2025-09-30',
                currency,
                source: 'Yahoo Finance',
                comparableAnnual: true,
                annualRevenue: 416_200_000_000,
                revenueGrowthPercent: 6.4,
                annualNetIncome: 104_500_000_000,
                freeCashFlow: 118_100_000_000,
                grossMarginPercent: 46.5,
                operatingMarginPercent: 31.2,
                debt: null,
                cash: null,
                shares: 15_040_000_000,
                shareChangePercent: -2.39,
            },
        ];
    snap.fetchedAt = new Date().toISOString();
    snap.quote.instrumentType = 'EQUITY';
    snap.quote.classification = { source: 'Yahoo Finance', instrumentType: 'EQUITY', sector: 'Technology', industry: 'Hardware', retrievedAt: snap.fetchedAt };
    snap.valuation.reportingPeriod = snap.fundamentals.reportingPeriod;
    snap.warnings = [];
    const latest = snap.fundamentals.history.at(-1);
    if (latest) {
        for (const field of ['annualRevenue', 'annualNetIncome', 'freeCashFlow', 'revenueGrowthPercent']) {
            snap.fundamentals[field] = latest[field];
        }
    }
    snap.chart.points = Array.from({ length: 45 }, (_, i) => {
        const dt = new Date(Date.UTC(2026, 7, 1 + i));
        const close = Number((price * 0.92 + i * (price * 0.002)).toFixed(2));
        return {
            time: dt.toISOString().slice(0, 10),
            open: close - 1,
            high: close + 2,
            low: close - 2,
            close,
            volume: 20_000_000,
            ma50: close - 2,
            ma200: close - 10,
            ema20: close - 1,
            ema50: close - 2,
            sma200: close - 10,
            averageVolume20: 19_000_000,
            rsi14: 54,
            macd: 1.0,
            macdSignal: 0.8,
            macdHistogram: 0.2,
            atr14: 2.5,
            atrPercent14: 1.2,
            anchoredVwap: close - 1,
            adx14: 22,
            plusDi14: 25,
            minusDi14: 17,
            supertrend: close - 3,
            supertrendDirection: 1,
        };
    });
    return snap;
}

const aaplSnapshot = buildSnapshot({ symbol: 'AAPL', market: 'US', name: 'Apple Inc.', price: 228.5, currency: 'USD', low52: 175, high52: 242 });
const msftSnapshot = buildSnapshot({ symbol: 'MSFT', market: 'US', name: 'Microsoft Corp.', price: 425, currency: 'USD', low52: 360, high52: 468 });
const nvdaSnapshot = buildSnapshot({ symbol: 'NVDA', market: 'US', name: 'NVIDIA Corp.', price: 132, currency: 'USD', low52: 90, high52: 148, emptyHistory: true });
const mySnapshot = buildSnapshot({ symbol: '5347', market: 'MY', name: 'Tenaga Nasional Bhd', price: 14.2, currency: 'MYR', low52: 11.4, high52: 15.1 });

const flowSnapshot = structuredClone(aaplSnapshot);
flowSnapshot.symbol = 'FLOW';
flowSnapshot.quote.name = 'Cash flow fixture';
const lastYear = new Date(flowSnapshot.fetchedAt).getUTCFullYear() - 1;
const annualRows = [0, 1].map(index => {
    const year = lastYear - index;
    const start = `${year}-01-01`;
    return {
        ...aaplSnapshot.fundamentals.history.at(-1), reportingPeriod: `${year}-12-31`, source: 'SEC EDGAR',
        annualRevenue: index ? 1000 : 1100, revenueGrowthPercent: index ? null : 10,
        annualNetIncome: index ? 100 : 125, netIncomePeriodStart: start, freeCashFlow: index ? 100 : 90,
        cashFlowInputs: { operatingStart: start, capitalStart: start, operatingCashFlow: index ? 120 : 130, capitalExpenditure: index ? 20 : 40 },
    };
});
flowSnapshot.fundamentals = { ...annualRows[0], history: annualRows };
flowSnapshot.valuation = { ...researchSnapshotFixture.data.valuation, reportingPeriod: annualRows[0].reportingPeriod };
flowSnapshot.warnings = ['Yahoo split coverage does not span the SEC share reporting date through the current quote.'];

// Keep the detailed annual rows on the same basis as the Overview figures.
for (const period of [msftSnapshot.fundamentals, msftSnapshot.fundamentals.history.at(-1)]) {
    Object.assign(period, { annualNetIncome: -50, freeCashFlow: null, operatingMarginPercent: 0, revenueGrowthPercent: null });
}
Object.assign(msftSnapshot.valuation, { priceEarnings: null, freeCashFlowYieldPercent: null });
msftSnapshot.technicals.low52Week = 400; // 10% below 425 would fall outside the range.
Object.assign(nvdaSnapshot.fundamentals, { annualNetIncome: 0, freeCashFlow: 0, revenueGrowthPercent: 0 });
Object.assign(nvdaSnapshot.valuation, { priceEarnings: null, freeCashFlowYieldPercent: 0 });
const fundSnapshot = buildSnapshot({ symbol: 'FUND', market: 'US', name: 'Example fund', price: 100, currency: 'USD', low52: 80, high52: 120 });
Object.assign(fundSnapshot.quote, { instrumentType: 'ETF', classification: { source: 'Yahoo Finance', instrumentType: 'ETF', sector: null, industry: null, retrievedAt: fundSnapshot.fetchedAt } });
fundSnapshot.warnings = ['Price history has a genuine coverage gap.', 'Company financial statements were not supplied.'];
const missingSnapshot = { ...structuredClone(researchSnapshotFixture.data), symbol: 'EMPTY', fetchedAt: aaplSnapshot.fetchedAt,
    quote: { ...aaplSnapshot.quote, name: 'Example company' } };
const unknownSnapshot = structuredClone(aaplSnapshot);
Object.assign(unknownSnapshot, { symbol: 'UNKNOWN' });
Object.assign(unknownSnapshot.quote, { name: 'Unknown security', instrumentType: null, classification: null });
const sharedUsSnapshot = structuredClone(aaplSnapshot);
Object.assign(sharedUsSnapshot, { symbol: 'SHARED' });
sharedUsSnapshot.quote.name = 'US shared equity';
const sharedMySnapshot = structuredClone(fundSnapshot);
Object.assign(sharedMySnapshot, { symbol: 'SHARED', market: 'MY' });
Object.assign(sharedMySnapshot.quote, { name: 'MY shared fund', currency: 'MYR' });

const baseAapl = createResearchRecord({ symbol: 'AAPL', market: 'US', companyName: 'Apple Inc.' });
const ownerAapl = {
    ...baseAapl,
    targetBuyZone: '210-215',
    positionPlan: {
        plannedAllocationPercent: 8,
        averageCost: 205,
        plannedEntryPrice: 215,
        invalidationPrice: 185,
        currency: 'USD',
    },
};

const baseNvda = createResearchRecord({ symbol: 'NVDA', market: 'US', companyName: 'NVIDIA Corp.' });
const ownerNvdaMismatch = {
    ...baseNvda,
    positionPlan: {
        plannedAllocationPercent: 5,
        averageCost: null,
        plannedEntryPrice: 120,
        invalidationPrice: 95,
        currency: 'MYR',
    },
};

const internalsFixture = {
    market: 'US',
    available: true,
    updatedAt: '2026-09-12T00:00:00.000Z',
    items: [
        {
            id: 'credit',
            name: 'Credit Stress',
            subtitle: 'HYG / LQD ratio vs 50-day MA',
            latestLabel: '0.731',
            baselineLabel: '50D MA: 0.728',
            tone: 'up',
            description: 'High-yield vs investment-grade spreads remain stable.',
            points: Array.from({ length: 12 }, (_, i) => ({ date: `2026-09-${String(i + 1).padStart(2, '0')}`, value: Number((0.72 + i * 0.001).toFixed(3)), baseline: 0.728 })),
        },
        {
            id: 'breadth',
            name: 'Equal-Weight Breadth',
            subtitle: 'RSP / SPY ratio vs 50-day MA',
            latestLabel: '0.305',
            baselineLabel: '50D MA: 0.308',
            tone: 'neutral',
            description: 'Equal-weight participation slightly trails mega-caps.',
            points: Array.from({ length: 12 }, (_, i) => ({ date: `2026-09-${String(i + 1).padStart(2, '0')}`, value: Number((0.309 - i * 0.0003).toFixed(3)), baseline: 0.308 })),
        },
        {
            id: 'safe_haven',
            name: 'Safe-Haven Demand',
            subtitle: 'SPY vs TLT 20D relative return',
            latestLabel: '+1.8%',
            baselineLabel: '0% parity',
            tone: 'up',
            description: 'Equities lead long-duration Treasuries over 20 sessions.',
            points: Array.from({ length: 12 }, (_, i) => ({ date: `2026-09-${String(i + 1).padStart(2, '0')}`, value: Number((0.4 + i * 0.12).toFixed(2)), baseline: 0 })),
        },
    ],
};

const todayPlus14 = new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);
const report = { checks: [], failures: [], errors: [] };
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });

async function runCheck(name, fn) {
    try {
        await fn();
        report.checks.push(name);
        console.log(`PASS ${name}`);
    } catch (error) {
        report.failures.push({ name, error: error.stack || error.message });
        console.error(`FAIL ${name}: ${error.message}`);
    }
}

async function createPage(width, theme, owner = true, mobile = false) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, isMobile: mobile, hasTouch: mobile, colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    let allowExpected503 = false;
    page.on('pageerror', e => report.errors.push(e.message));
    page.on('requestfailed', request => {
        if (new URL(request.url()).origin === new URL(base).origin && !request.failure()?.errorText.includes('ABORTED')) {
            report.errors.push(`Failed request ${request.url()}: ${request.failure()?.errorText}`);
        }
    });
    page.on('console', m => {
        if (m.type() === 'error') {
            if (allowExpected503 && /503/.test(m.text())) return;
            report.errors.push(m.text());
        }
    });

    const stats = { calendarPosts: [], mutations: [], msftCalendarAttempts: 0 };
    const savedRecords = owner ? [ownerAapl, ownerNvdaMismatch, createResearchRecord({ symbol: 'UNKNOWN', market: 'US', companyName: 'Unknown security' })] : [];
    await context.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin !== new URL(base).origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (url.pathname === '/api/research/watchlist' && req.method() === 'POST' && owner) {
            stats.mutations.push({ method: req.method(), path: url.pathname, input: req.postDataJSON() });
            const record = createResearchRecord(req.postDataJSON());
            savedRecords.push(record);
            return route.fulfill({ json: { success: true, data: record } });
        }
        const readOnlyPost = req.method() === 'POST' && ['/api/research/calendar', '/api/research/quotes', '/api/research/alerts'].includes(url.pathname);
        if (!['GET', 'HEAD'].includes(req.method()) && !readOnlyPost) {
            stats.mutations.push(`${req.method()} ${url.pathname}`);
            return route.fulfill({ status: 405, json: { error: 'Mutation blocked in read-only QA' } });
        }
        if (url.pathname === '/api/owner/session') return route.fulfill({ json: { success: true, data: { configured: owner, unlocked: owner } } });
        if (url.pathname === '/api/research/watchlist') return route.fulfill({ json: { success: true, data: savedRecords, archivedSymbols: [] } });
        if (url.pathname === '/api/signals/v2') {
            const mkt = url.searchParams.get('market');
            return route.fulfill({ json: mkt === 'MY' ? mySignal : usSignal });
        }
        if (url.pathname === '/api/signals/intraday') return route.fulfill({ json: { success: true, data: { market: 'US', mode: 'standard', enableSocial: false, day: '2026-09-12', entries: [], hasEarlierCaptures: false } } });
        if (url.pathname === '/api/signals/replay') return route.fulfill({ json: { success: true, data: { market: 'US', mode: 'standard', enableSocial: false, summaries: [] } } });
        if (url.pathname === '/api/signals/internals') return route.fulfill({ json: { success: true, data: internalsFixture } });
        if (url.pathname === '/api/signals/fear-greed') return route.fulfill({ json: { success: true, data: { available: false, score: null, rating: null, previousClose: null, oneWeekAgo: null, oneMonthAgo: null, updatedAt: null, history: [] } } });
        if (url.pathname === '/api/research/calendar') {
            const ticker = (url.searchParams.get('ticker') || '').toUpperCase();
            stats.calendarPosts.push({ ticker, market: url.searchParams.get('market') });
            if (ticker === 'MSFT') {
                stats.msftCalendarAttempts += 1;
                if (stats.msftCalendarAttempts === 1) {
                    return route.fulfill({ status: 503, json: { error: 'Temporary calendar error' } });
                }
            }
            return route.fulfill({
                json: {
                    success: true,
                    data: {
                        generatedAt: new Date().toISOString(),
                        rangeDays: 30,
                        timezone: 'UTC',
                        events: [
                            {
                                id: `earn-${ticker}`,
                                type: 'earnings',
                                market: 'US',
                                symbol: ticker,
                                title: `${ticker} earnings`,
                                detail: 'Fixture',
                                source: 'Fizland earnings calendar',
                                sourceDate: todayPlus14,
                                displayDate: todayPlus14,
                                timezone: 'UTC',
                                freshness: 'scheduled',
                                urgency: 'upcoming',
                                targetHref: `/research?ticker=${ticker}&tab=events`,
                                earningsTiming: 'after-hours',
                            },
                        ],
                        macroEvents: [],
                        warnings: [],
                    },
                },
            });
        }
        if (url.pathname.startsWith('/api/research/symbol/')) {
            const sym = decodeURIComponent(url.pathname.split('/').at(-1) || 'AAPL').toUpperCase();
            const data = sym === 'SHARED' ? (url.searchParams.get('market') === 'MY' ? sharedMySnapshot : sharedUsSnapshot)
                : { MSFT: msftSnapshot, NVDA: nvdaSnapshot, '5347': mySnapshot, FUND: fundSnapshot, EMPTY: missingSnapshot, UNKNOWN: unknownSnapshot, AAPL: aaplSnapshot, FLOW: flowSnapshot }[sym];
            return route.fulfill({ json: { success: true, data } });
        }
        if (url.pathname.startsWith('/api/research/chart/')) {
            return route.fulfill({ json: { success: true, data: { symbol: 'MSFT', market: url.searchParams.get('market'), fetchedAt: msftSnapshot.fetchedAt, chart: msftSnapshot.chart } } });
        }
        if (url.pathname.startsWith('/api/research/valuation-plan/')) return route.fulfill({ json: { success: true, data: {
            ticker: 'UNKNOWN', currentEps: 6.75, epsProvenance: { source: 'Annual report', basis: 'annual', period: 'FY 2025', currency: 'USD', capturedAt: '2026-09-01T00:00:00Z' },
            assumptionsStatus: 'authored', years: 5, annualDiscountRatePct: 10,
            scenarios: ['bear', 'base', 'bull'].map(id => ({ id, label: id, currentEps: 6.75, epsCagrPct: 5, terminalPe: 20, years: 5, annualDiscountRatePct: 10 })), updatedAt: '2026-09-10T00:00:00Z',
        } } });
        if (url.pathname.startsWith('/api/research/valuation-history/')) {
            return route.fulfill({ json: { success: true, data: { symbol: 'AAPL', market: 'US', observations: [], capabilities: {}, warnings: [] } } });
        }
        return route.fulfill({ json: { success: true, data: {} } });
    });
    return { context, page, stats, setAllow503: value => { allowExpected503 = value; } };
}

async function checkUnsavedOverview(width, owner) {
    const { context, page, stats, setAllow503 } = await createPage(width, 'light', owner);
    try {
        setAllow503(true); // MSFT calendar has an intentional first-read failure.
        await page.goto(`${base}/v9?view=research&ticker=MSFT&market=US`);
        const note = page.getByRole('region', { name: 'Thesis and note' });
        const save = note.getByRole('button', { name: owner ? 'Save stock' : 'Save to watchlist', exact: true });
        await save.waitFor();
        const guestRecords = () => page.evaluate(() => localStorage.getItem('signal.guest-research.v1'));
        const before = await guestRecords();
        assert.equal(before, null, 'opening Overview must leave a fresh guest workspace unsaved');
        const evidence = page.getByTestId('v9-research-evidence');
        const guardrail = page.getByTestId('v9-entry-guardrail');
        const slider = guardrail.getByRole('slider');
        await guardrail.getByText('No target selected', { exact: true }).waitFor();
        assert.equal(await slider.count(), 0);
        await guardrail.getByRole('button', { name: 'Show example' }).click();
        await guardrail.getByText('Example entry target', { exact: true }).waitFor();
        assert.match(await guardrail.innerText(), /10% below.*52-week range/);
        assert.equal(await slider.inputValue(), '400');
        await slider.fill('411');
        await guardrail.getByText('Temporary entry target', { exact: true }).waitFor();
        await guardrail.getByRole('button', { name: 'Clear target' }).click();
        await guardrail.getByText('No target selected', { exact: true }).waitFor();
        const summary = await evidence.innerText();
        assert.match(summary, /net loss/i);
        assert.match(summary, /free cash flow.*unavailable/i);
        assert.match(summary, /2025-09-30/);
        assert.ok(await evidence.evaluate(el => Boolean(el.compareDocumentPosition(document.querySelector('[aria-label="Thesis and note"]')) & Node.DOCUMENT_POSITION_FOLLOWING)));
        const pe = page.locator('[data-metric="priceEarnings"]');
        assert.match(await pe.innerText(), /net income was negative/i);
        assert.match(await pe.innerText(), /2025-09-30/);
        assert.match(await page.locator('[data-metric="operatingMarginPercent"] strong').innerText(), /^0\.0%$/);
        await pe.getByRole('button').first().click();
        await page.keyboard.press('Escape');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
        if (owner) {
            const clipped = await page.locator('[aria-label="Security price and key metrics"] [data-metric], [data-testid="v9-research-evidence"] dd')
                .evaluateAll(nodes => nodes.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent));
            assert.deepEqual(clipped, []);
            await evidence.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
            await evidence.screenshot({ path: `${output}/partial-evidence-${width}.png` });
            await pe.locator('..').screenshot({ path: `${output}/metric-explanations-${width}.png` });
        }
        await evidence.locator('a[href*="tab=financials"]').first().click();
        const row = page.getByRole('row').filter({ hasText: '2025-09-30' }).filter({ hasText: '-50' });
        await row.first().waitFor();
        assert.match(await row.first().innerText(), /Unavailable/);
        await page.getByRole('navigation', { name: 'Financials and valuation views' })
            .getByRole('link', { name: 'Valuation', exact: true }).click();
        await page.getByText(/Annual net income is zero or negative/).first().waitFor();
        await page.goBack();
        await page.goBack();
        await guardrail.getByText('No target selected', { exact: true }).waitFor();
        assert.deepEqual(stats.mutations, []);
        assert.equal(await guestRecords(), before);
        // Leave a temporary value on screen during Save to prove it is never copied into a record.
        await guardrail.getByRole('button', { name: 'Show example' }).click();
        await slider.fill('412');
        if (!owner) await note.getByRole('textbox').fill('Review the annual loss.');
        await save.click();
        await note.getByText('Saved', { exact: true }).waitFor();
        if (owner) {
            assert.deepEqual(stats.mutations, [{ method: 'POST', path: '/api/research/watchlist',
                input: { symbol: 'MSFT', market: 'US', companyName: 'Microsoft Corp.', saveOnly: true } }]);
        } else {
            assert.deepEqual(stats.mutations, []);
            const records = JSON.parse(await guestRecords()).records;
            assert.deepEqual(records, [{ symbol: 'MSFT', market: 'US', companyName: 'Microsoft Corp.', notes: 'Review the annual loss.' }]);
        }
        await page.reload();
        await note.getByText('Saved', { exact: true }).waitFor();
        await guardrail.getByText('No target selected', { exact: true }).waitFor();
    } finally {
        await context.close();
    }
}

async function checkInstrumentOverview(width) {
    const { context, page, stats } = await createPage(width, 'light', false);
    try {
        for (const [symbol, market, identity, name] of [
            ['SHARED', 'US', 'Equity', 'US shared equity'],
            ['SHARED', 'MY', 'Exchange-traded fund (ETF)', 'MY shared fund'],
            ['FUND', 'US', 'Exchange-traded fund (ETF)', 'Example fund'],
            ['UNKNOWN', 'US', 'Instrument type unknown', 'Unknown security'],
        ]) {
            await page.goto(`${base}/v9?view=research&ticker=${symbol}&market=${market}`);
            await page.getByText(name, { exact: true }).first().waitFor();
            await page.getByText(`${symbol} ${market === 'MY' ? 'Malaysia' : 'US'} · ${identity}`, { exact: true }).waitFor();
            await page.locator('#research-price-chart svg').first().waitFor();
            const evidence = page.getByTestId('v9-research-evidence');
            if (identity === 'Equity') {
                await page.getByTestId('v9-annual-financials').waitFor();
                assert.notEqual(await evidence.getAttribute('data-status'), 'unsupported');
            } else {
                assert.equal(await evidence.getAttribute('data-status'), 'unsupported');
                assert.match(await evidence.innerText(), /company|corporate|financial/i);
                assert.match(await evidence.innerText(), identity.startsWith('Exchange') ? /fund|ETF/i : /unknown|unverified|classif/i);
                assert.equal(await page.getByTestId('v9-annual-financials').count(), 0);
                assert.equal(stats.calendarPosts.filter(post => post.ticker === symbol && post.market === market).length, 0, `${symbol} ${market} must not request company earnings`);
                for (const [metric, label] of [['low52Week', '52-week closing low'], ['high52Week', '52-week closing high'], ['averageVolume20', '20-session average volume']]) {
                    assert.match(await page.locator(`[data-metric="${metric}"]`).innerText(), new RegExp(label, 'i'));
                }
                assert.equal(await page.locator('[data-metric="priceEarnings"]').count(), 0);
                await page.getByRole('link', { name: 'Sources & coverage', exact: true }).first().waitFor();
                if (symbol === 'FUND') {
                    assert.match(await page.locator('[data-metric="averageVolume20"]').innerText(), /Unavailable/);
                    assert.match(await page.locator('[data-metric="low52Week"]').innerText(), /80\.00/);
                    await page.screenshot({ path: `${output}/instrument-etf-${width}.png`, fullPage: true });
                    await page.getByRole('link', { name: 'Sources & coverage', exact: true }).first().click();
                    await page.getByText('Raw provider notices', { exact: true }).click();
                    await page.getByText(/Notices about missing company statements or ratios do not describe gaps/).waitFor();
                    await page.getByText('Price history has a genuine coverage gap.').waitFor();
                    await page.getByText('Company financial statements were not supplied.').waitFor();
                }
                for (const tab of ['financials', 'valuation']) {
                    await page.goto(`${base}/v9?view=research&ticker=${symbol}&market=${market}&tab=${tab}`);
                    await page.getByText(identity.startsWith('Exchange') ? /Company earnings, corporate financial statements/ : /quote and current listing classification must agree/).first().waitFor();
                    if (symbol === 'FUND') {
                        const nav = page.getByRole('navigation', { name: 'Security research' });
                        const label = tab === 'valuation' ? 'Valuation unavailable' : 'Financials unavailable';
                        const trigger = nav.getByRole('button', { name: 'More research sections' });
                        if (await trigger.isVisible()) {
                            await nav.getByText(label, { exact: true }).filter({ visible: true }).waitFor();
                            assert.equal(await trigger.getAttribute('data-active'), 'true');
                            await trigger.click();
                            const dialog = nav.getByRole('dialog', { name: 'Research sections' });
                            await dialog.locator('span[aria-current="page"]').filter({ hasText: label }).waitFor();
                            assert.equal(await dialog.getByRole('link', { name: label, exact: true }).count(), 0);
                            await dialog.getByRole('link', { name: 'Sources & coverage', exact: true }).waitFor();
                            await dialog.getByRole('button', { name: 'Close research sections' }).click();
                            await dialog.waitFor({ state: 'hidden' });
                        } else {
                            await nav.locator('span[aria-current="page"]').filter({ hasText: label }).waitFor();
                            await nav.getByRole('link', { name: 'Sources & coverage', exact: true }).waitFor();
                        }
                    }
                    await page.getByRole('link', { name: 'Back to overview', exact: true }).first().waitFor();
                    await page.getByRole('link', { name: 'Sources & coverage', exact: true }).first().waitFor();
                    assert.equal(await page.getByTestId('v9-annual-financials').count(), 0);
                    assert.equal(await page.getByTestId('valuation-reasoning-v9').count(), 0);
                    assert.match(await page.locator('main').innerText(), /company|corporate|financial/i);
                }
            }
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${symbol} ${market} overflows`);
        }
        await page.goto(`${base}/v9?view=research&ticker=FUND&market=US&overlay=MSFT`);
        await page.getByTestId('v9-peer-overlay-line-MSFT').waitFor();
        assert.equal(await page.evaluate(() => localStorage.getItem('signal.guest-research.v1')), null);
        assert.deepEqual(stats.mutations, []);
        const note = page.getByRole('region', { name: 'Thesis and note' });
        await note.getByRole('button', { name: 'Save to watchlist', exact: true }).click();
        await note.getByText('Saved', { exact: true }).waitFor();
        const saved = JSON.parse(await page.evaluate(() => localStorage.getItem('signal.guest-research.v1')));
        assert.ok(saved.records.some(record => record.symbol === 'FUND' && record.market === 'US'));
        assert.deepEqual(stats.mutations, []);
    } finally {
        await context.close();
    }
}

async function checkUnknownOwnerPlan(width) {
    const { context, page, stats } = await createPage(width, 'light', true);
    try {
        await page.goto(`${base}/v9?view=research&ticker=UNKNOWN&market=US`);
        await page.getByRole('link', { name: 'Your valuation assumptions' }).click();
        await page.getByRole('button', { name: 'Show valuation assumptions' }).click();
        const panel = page.getByTestId('valuation-reasoning-v9');
        await panel.getByLabel('Current EPS').waitFor();
        assert.equal(await panel.getByLabel('Current EPS').inputValue(), '6.75');
        assert.deepEqual(stats.mutations, []);
    } finally {
        await context.close();
    }
}

async function checkInstrumentCompare(width) {
    const { context, page, stats } = await createPage(width, 'light', false);
    try {
        for (const [subject, peer, firstExpected, secondExpected] of [
            ['FUND', 'AAPL', 'Not applicable', '31.2%'],
            ['UNKNOWN', 'AAPL', 'Classification unverified', '31.2%'],
            ['AAPL', 'FUND', '31.2%', 'Not applicable'],
            ['AAPL', 'UNKNOWN', '31.2%', 'Classification unverified'],
        ]) {
            await page.goto(`${base}/v9?view=research&ticker=${subject}&market=US&tab=compare&comparePeer=US%3A${peer}`);
            const compare = page.getByRole('region', { name: 'Compare stocks' });
            const table = compare.getByRole('table', { name: 'Stock comparison' });
            assert.equal(await compare.getByLabel('First stock').inputValue(), `US:${subject}`);
            assert.equal(await compare.getByLabel('Second stock').inputValue(), `US:${peer}`);
            const margin = table.getByRole('row', { name: /^Operating margin/ }).getByRole('cell');
            await margin.nth(0).getByText(firstExpected, { exact: true }).waitFor();
            await margin.nth(1).getByText(secondExpected, { exact: true }).waitFor();
            const valuation = table.getByRole('row', { name: /^Price \/ earnings/ }).getByRole('cell');
            assert.equal(await valuation.nth(0).innerText(), firstExpected === '31.2%' ? '27.40×' : firstExpected);
            assert.equal(await valuation.nth(1).innerText(), secondExpected === '31.2%' ? '27.40×' : secondExpected);
            const cash = table.getByRole('row', { name: /^Cash / }).getByRole('cell');
            assert.match(await cash.nth(0).innerText(), firstExpected === '31.2%' ? /65.*b/i : new RegExp(firstExpected));
            assert.match(await cash.nth(1).innerText(), secondExpected === '31.2%' ? /65.*b/i : new RegExp(secondExpected));
            const price = table.getByRole('row', { name: /^Price / }).getByRole('cell');
            assert.match(await price.nth(0).innerText(), /^USD /);
            assert.match(await price.nth(1).innerText(), /^USD /);
            const annual = table.getByRole('row', { name: /Year ended in 2025/ }).getByRole('cell');
            assert.match(await annual.nth(0).innerText(), firstExpected === '31.2%' ? /31\.2%/ : new RegExp(firstExpected));
            assert.match(await annual.nth(1).innerText(), secondExpected === '31.2%' ? /31\.2%/ : new RegExp(secondExpected));
        }
        await page.goto(`${base}/v9?view=research&ticker=FUND&market=US&tab=compare&comparePeer=US%3AUNKNOWN`);
        const table = page.getByRole('table', { name: 'Stock comparison' });
        await table.getByRole('row', { name: /^Operating margin/ }).getByText('Classification unverified').waitFor();
        assert.equal(await table.getByRole('row', { name: /Year ended in/ }).count(), 0, 'Unverified annual years must not create rows');
        assert.equal(await page.evaluate(() => localStorage.getItem('signal.guest-research.v1')), null);
        assert.deepEqual(stats.mutations, []);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
    } finally {
        await context.close();
    }
}

async function checkResearchSections(owner) {
    const { context, page } = await createPage(320, 'light', owner, true);
    try {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US`);
        const nav = page.getByRole('navigation', { name: 'Company research' });
        const trigger = nav.getByRole('button', { name: 'More research sections' });
        const dialog = nav.getByRole('dialog', { name: 'Research sections' });
        const close = dialog.getByRole('button', { name: 'Close research sections' });
        const compactLinks = nav.getByRole('link');
        const overview = compactLinks.filter({ hasText: /^Overview$/ });
        const focused = page.locator(':focus');
        // The native dialog restores focus before its asynchronous close event.
        const collapsed = trigger.and(page.locator('[aria-expanded="false"]:focus'));
        const ownerLinks = owner ? ['Review', 'Cited evidence', 'Monitoring rules'] : [];
        await page.getByTestId('v9-annual-financials').waitFor();
        await trigger.waitFor();
        assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
        assert.deepEqual(await compactLinks.allTextContents(), ['Overview', 'Technicals']);
        assert.equal(await overview.getAttribute('aria-current'), 'page');
        assert.notEqual(await trigger.getAttribute('data-active'), 'true');

        await nav.evaluate(n => {
            n.scrollIntoView({ block: 'start', behavior: 'instant' });
            window.scrollBy({ top: 320, behavior: 'instant' });
        });
        const header = page.getByTestId('v9-workspace').locator('header').first();
        const headerBottom = await header.evaluate(n => n.getBoundingClientRect().bottom);
        assert.ok(await trigger.evaluate((button, headerBottom) => {
            const { x, y, bottom } = button.getBoundingClientRect();
            return y >= headerBottom - 1 && bottom < headerBottom + 100
                && button.contains(document.elementFromPoint(x + 10, y + 10));
        }, headerBottom), 'Compact Research bar stays visible below the header while scrolling');
        const scrollPosition = await page.evaluate(() => window.scrollY);
        assert.ok(scrollPosition > 0, 'Research content is scrolled before opening the dialog');

        await trigger.press('Enter');
        await close.and(focused).waitFor();
        assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
        assert.equal(await page.evaluate(() => window.scrollY), scrollPosition);
        const links = dialog.getByRole('link');
        const sectionNames = [
            'Overview', 'Technicals', 'Financials', 'Valuation', 'Filings', 'Peers', 'Compare', 'Sources & coverage',
            ...ownerLinks,
        ];
        assert.deepEqual(await links.allTextContents(), sectionNames);
        assert.equal(await dialog.getByRole('link', { name: 'Overview', exact: true }).getAttribute('aria-current'), 'page');
        for (const name of sectionNames) {
            await page.keyboard.press('Tab');
            await dialog.getByRole('link', { name, exact: true }).and(focused).waitFor();
        }
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        await collapsed.waitFor();
        assert.equal(await page.evaluate(() => window.scrollY), scrollPosition);
        await trigger.press('Enter');
        await close.and(focused).waitFor();
        await close.press('Enter');
        await dialog.waitFor({ state: 'hidden' });
        await collapsed.waitFor();
        assert.equal(await page.evaluate(() => window.scrollY), scrollPosition);

        await trigger.click();
        await dialog.waitFor();
        const bounds = await dialog.boundingBox();
        assert.ok(bounds.y > 1, 'The dialog leaves a backdrop above it');
        await page.mouse.click(1, Math.floor(bounds.y / 2));
        await dialog.waitFor({ state: 'hidden' });
        await collapsed.waitFor();
        assert.equal(await page.evaluate(() => window.scrollY), scrollPosition);

        await overview.focus();
        await page.setViewportSize({ width: 375, height: 640 });
        await nav.getByRole('link', { name: 'Financials', exact: true }).waitFor();
        await overview.and(focused).waitFor();
        assert.deepEqual(await compactLinks.allTextContents(), ['Overview', 'Technicals', 'Financials']);

        await trigger.click();
        await close.and(focused).waitFor();
        const readingPosition = await page.evaluate(() => window.scrollY);
        assert.ok(readingPosition > 0);
        for (const viewport of [{ width: 812, height: 375 }, { width: 375, height: 640 }]) {
            await page.setViewportSize(viewport);
            await page.waitForFunction(({ width, top }) => innerWidth === width && scrollY === top,
                { width: viewport.width, top: readingPosition });
            await close.and(focused).waitFor();
        }
        await dialog.getByRole('link', { name: 'Valuation', exact: true }).click();
        await page.waitForURL(/tab=valuation/);
        await dialog.waitFor({ state: 'hidden' });
        await page.reload();
        await nav.getByText('Valuation', { exact: true }).filter({ visible: true }).waitFor();
        assert.equal(await trigger.getAttribute('data-active'), 'true');
        await trigger.press('Enter');
        await close.and(focused).waitFor();
        assert.equal(await dialog.getByRole('link', { name: 'Valuation', exact: true }).getAttribute('aria-current'), 'page');
        await page.setViewportSize({ width: 1280, height: 900 });
        await trigger.waitFor({ state: 'hidden' });
        await dialog.waitFor({ state: 'hidden' });
        const active = nav.getByRole('link', { name: 'Financials & valuation', exact: true });
        await active.and(focused).waitFor();
        assert.equal(await active.getAttribute('aria-current'), 'page');
        assert.deepEqual(await nav.getByRole('link').allTextContents(), [
            'Overview', 'Technicals', 'Financials & valuation', 'Filings', 'Peers', 'Compare', ...ownerLinks,
        ]);
        assert.ok(await nav.evaluate(n => n.scrollWidth <= n.clientWidth));

        await page.setViewportSize({ width: 320, height: 640 });
        await trigger.waitFor();
        await nav.getByText('Valuation', { exact: true }).filter({ visible: true }).waitFor();
        await page.goBack();
        await overview.waitFor();
        assert.equal(await overview.getAttribute('aria-current'), 'page');
        if (!owner) {
            const modes = page.getByTestId('v9-annual-financials-modes');
            for (const name of ['Margins %', 'Cushion & Shares', 'Revenue & FCF']) {
                const button = modes.getByRole('button', { name });
                await button.click();
                assert.equal(await button.getAttribute('aria-pressed'), 'true');
                assert.ok(await button.evaluate(b => b.offsetHeight >= 44 && b.scrollWidth <= b.clientWidth
                    && document.documentElement.scrollWidth <= innerWidth));
            }
        }
    } finally { await context.close(); }
}

try {
    for (const owner of [false, true]) {
        await runCheck(`Responsive Research sections (${owner ? 'saved owner' : 'guest'})`, () => checkResearchSections(owner));
    }
    for (const [width, theme] of [[1280, 'light'], [768, 'dark'], [375, 'dark']]) {
        const { context, page, stats } = await createPage(width, theme, true);

        await runCheck(`PR-2 Research Overview E2/E3/E4/E20 (${width} ${theme})`, async () => {
            await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US`, { waitUntil: 'domcontentloaded' });
            await page.getByTestId('v9-workspace').filter({ visible: true }).waitFor();

            // V9-E2: Earnings Ticket in quote header linking to V9 Discover Calendar
            const ticket = page.getByTestId('earnings-ticket');
            await ticket.getByText(/after close/i).waitFor();
            const ticketText = await ticket.innerText();
            assert.match(ticketText, /Earnings/);
            assert.match(ticketText, /after close/i);
            assert.match(ticketText, /Date unconfirmed/);
            assert.match(ticketText, /Fizland earnings calendar/);
            const href = await ticket.getAttribute('href');
            assert.ok(href && href.includes('/v9?') && href.includes('view=discover') && href.includes('discover=calendar') && href.includes('ticker=AAPL') && href.includes(`calendarDate=${todayPlus14}`), `unexpected ticket href: ${href}`);
            assert.equal(await ticket.getAttribute('target'), '_blank');

            // V9-E3: Guardrail initialized to owner plannedEntryPrice (215), pins & distances visible, drag -> Reset
            const guardrail = page.getByTestId('v9-entry-guardrail');
            const evidence = page.getByTestId('v9-research-evidence');
            const supporting = evidence.getByRole('table', { name: 'Supporting evidence figures' });
            const revenue = supporting.getByRole('row').filter({ hasText: 'Revenue' });
            assert.match(await revenue.innerText(), /USD 416\.2B.*\+6\.4%/s);
            await evidence.getByText('Evidence details', { exact: true }).click();
            assert.match(await evidence.innerText(), /grew 6\.4% year over year/i);
            await evidence.getByText('Evidence details', { exact: true }).click();
            await guardrail.waitFor();
            const slider = guardrail.getByRole('slider', { name: 'Target entry price' });
            assert.equal(await slider.inputValue(), '215');
            await guardrail.getByText('Saved entry target', { exact: true }).waitFor();
            await guardrail.getByTestId('v9-guardrail-pins').waitFor();
            assert.ok(await guardrail.locator('[data-pin="invalidation"]').count() === 1);
            assert.ok(await guardrail.locator('[data-pin="entry"]').count() === 1);
            assert.ok(await guardrail.locator('[data-pin="cost"]').count() === 1);
            const distancesText = await guardrail.getByTestId('v9-guardrail-distances').innerText();
            assert.match(distancesText, /vs\. Saved entry/);
            assert.match(distancesText, /Stop buffer/);
            assert.match(distancesText, /vs\. Avg cost/);
            assert.match(await guardrail.innerText(), /Saved target zone: 210-215/);

            await slider.fill('200');
            await guardrail.getByText('Exploring · not saved').waitFor();
            await guardrail.getByText('Temporary entry target', { exact: true }).waitFor();
            const resetBtn = guardrail.getByRole('button', { name: 'Reset to saved plan' });
            await resetBtn.waitFor();
            await resetBtn.click();
            assert.equal(await slider.inputValue(), '215');
            assert.equal(await resetBtn.count(), 0);

            // V9-E4: Annual Financials 3-mode toggle
            const finCard = page.getByTestId('v9-annual-financials');
            await finCard.waitFor();
            await finCard.getByText('Free Cash Flow', { exact: true }).waitFor();
            const firstYear = finCard.getByRole('button', { name: /^2022-09-30\. Revenue/ });
            await firstYear.press('Enter');
            await finCard.getByText('FY 2022', { exact: true }).waitFor();
            assert.equal(await firstYear.getAttribute('aria-pressed'), 'true');
            assert.match(await finCard.innerText(), /394\.33B/);
            await finCard.getByRole('button', { name: /^2024-09-30\. Revenue/ }).click();
            await finCard.getByText('FY 2024', { exact: true }).waitFor();
            assert.match(await finCard.innerText(), /108\.81B/);
            await finCard.getByRole('button', { name: 'Margins %' }).click();
            await finCard.getByText('Gross Margin %').waitFor();
            await finCard.getByText(/pp YoY/).first().waitFor();
            await finCard.getByRole('button', { name: 'Cushion & Shares' }).click();
            await finCard.getByText('Balance-sheet cushion').waitFor();
            await finCard.getByText(/Net cash:/).waitFor();
            await finCard.getByRole('strong').filter({ hasText: 'Annual diluted average shares' }).waitFor();
            await finCard.getByRole('button', { name: 'Revenue & FCF' }).click();

            // V9-E20: MetricGlossary popovers on all 4 Overview metric tiles
            for (const metricId of ['pe', 'fcf-yield', 'operating-margin', 'revenue-growth']) {
                const trigger = page.locator(`button[data-glossary="${metricId}"]:visible`).first();
                await trigger.click();
                const panel = page.locator(`[data-glossary-panel="${metricId}"]:popover-open`);
                await panel.waitFor();
                const box = await panel.evaluate(el => {
                    const r = el.getBoundingClientRect();
                    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: window.innerWidth, vh: window.innerHeight };
                });
                assert.ok(box.left >= 6 && box.right <= box.vw - 6 && box.top >= 6 && box.bottom <= box.vh - 6, `popover out of viewport: ${JSON.stringify(box)}`);
                const learnLink = panel.getByRole('link');
                assert.equal(await learnLink.getAttribute('target'), '_blank');
                await panel.getByRole('button', { name: /^Close/ }).click();
                await panel.waitFor({ state: 'hidden' });
                assert.equal(await page.locator('[data-glossary-panel]:visible').count(), 0, 'closed glossary popover must remain hidden');
            }

            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'no horizontal overflow');
            await page.evaluate(() => window.scrollTo(0, 0));
            await page.screenshot({ path: `${output}/research-overview-${width}-${theme}.png`, fullPage: true });
            await finCard.getByRole('button', { name: 'Cushion & Shares' }).click();
            await finCard.scrollIntoViewIfNeeded();
            await page.screenshot({ path: `${output}/research-cushion-${width}-${theme}.png` });
            assert.equal(stats.mutations.length, 0, 'zero mutations allowed');
        });

        await runCheck(`Research accounting trend and cash-flow bridge (${width} ${theme})`, async () => {
            let release;
            const pending = new Promise(resolve => { release = resolve; });
            await page.route('**/api/research/calendar?**ticker=FLOW', async route => { await pending; await route.fallback(); });
            const evidence = page.getByTestId('v9-research-evidence');
            try {
                await page.goto(`${base}/v9?view=research&ticker=FLOW&market=US`, { waitUntil: 'domcontentloaded' });
                await evidence.getByText(/Checking earnings dates/).waitFor();
                const text = await evidence.innerText();
                assert.match(text, /3 accounting checks available/);
                assert.match(text, /Net income rose 25%\. Free cash flow stayed positive and fell 10% year over year/);
                assert.match(text, /None flagged by the current-period checks/);
                assert.match(text, /Valuation ratios unavailable.*Yahoo split coverage/s);
                assert.match(text, /Compare operating cash flow and capital spending/);
                assert.ok(await evidence.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
                await evidence.screenshot({ path: `${output}/cash-flow-evidence-${width}-${theme}.png` });
            } finally {
                release();
            }
            await evidence.getByRole('link', { name: 'Earnings date unconfirmed' }).waitFor();
            assert.equal(stats.calendarPosts.filter(post => post.ticker === 'FLOW').length, 1);
            const conditions = evidence.getByText('What could change this assessment?', { exact: true });
            await conditions.press('Enter');
            const section = conditions.locator('..');
            assert.match(await section.innerText(), /Revenue growth \(10%\) becomes a concern below 0%/);
            assert.match(await section.innerText(), /Free cash flow .*becomes a concern at zero or below/);
            assert.ok(await section.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
            await section.screenshot({ path: `${output}/assessment-${width}-${theme}.png` });
            await conditions.press('Enter');
            await evidence.getByRole('link', { name: 'Cash-flow bridge' }).press('Enter');
            const table = page.getByRole('table', { name: 'Profit and free cash flow' });
            await table.waitFor();
            assert.equal(new URL(page.url()).hash, '#v9-profit-title');
            assert.match(await table.innerText(), /Operating cash flow 130.*Less capital spending 40.*Operating cash flow 120.*Less capital spending 20/s);
            assert.deepEqual(stats.mutations, []);
        });

        await context.close();
        await runCheck(`PR-43 instrument identity, detail, chart and explicit save (${width})`, () => checkInstrumentOverview(width));
        await runCheck(`PR-43 Compare instrument scope by column (${width})`, () => checkInstrumentCompare(width));
        await runCheck(`PR-43 unknown owner valuation assumptions (${width})`, () => checkUnknownOwnerPlan(width));
        for (const owner of [true, false]) {
            await runCheck(`PR-34 ${owner ? 'unsaved owner' : 'guest'} evidence, exploration and explicit Save (${width})`, () => checkUnsavedOverview(width, owner));
        }
    }

    // Boundary checks at 1280px light: MSFT retry, MY coverage note (zero calendar calls), NVDA currency mismatch & empty financials, V9MarketInternals glossary
    const { context, page, stats, setAllow503 } = await createPage(1280, 'light', true);

    await runCheck('PR-2 boundary: MSFT retry, MY no-call coverage, NVDA currency mismatch & empty financials', async () => {
        setAllow503(true);
        await page.goto(`${base}/v9?view=research&ticker=MSFT&market=US`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Retry earnings' }).waitFor();
        await page.getByTestId('v9-research-evidence').getByText(/Earnings dates unavailable/).waitFor();
        setAllow503(false);
        const msftCalendar = '**/api/research/calendar?*ticker=MSFT';
        await page.route(msftCalendar, route => route.fulfill({ json: { success: true, data: {
            generatedAt: new Date().toISOString(), rangeDays: 30, timezone: 'UTC', events: [], macroEvents: [],
            warnings: ['Upcoming earnings coverage is partial. Some dates could not be checked.'],
        } } }), { times: 1 });
        await page.getByRole('button', { name: 'Retry earnings' }).click();
        const ticket = page.getByTestId('earnings-ticket');
        await ticket.filter({ hasText: 'Partial coverage' }).waitFor();
        await page.getByTestId('v9-research-evidence').getByText(/Partial earnings coverage/).waitFor();
        const hold = route => {
            const url = new URL(route.request().url());
            assert.equal(url.searchParams.get('type'), 'earnings');
            assert.equal(url.searchParams.get('market'), 'US');
            assert.deepEqual(route.request().postDataJSON(), [{ symbol: 'MSFT', market: 'US',
                nextReviewAt: null, lastReviewedAt: null, reviewAgeDays: null, earningsWithinDays: 30 }]);
            // Leave this request pending until the browser deadline or navigation cancels it.
        };
        await page.route(msftCalendar, hold, { times: 1 });
        await page.getByRole('button', { name: 'Retry earnings' }).click();
        await ticket.filter({ hasText: 'Checking dates' }).waitFor();
        await ticket.filter({ hasText: 'Request timed out' }).waitFor({ timeout: 19000 });
        await page.getByRole('button', { name: 'Retry earnings' }).click();
        await page.getByTestId('earnings-ticket').getByText(/after close/i).waitFor();

        await page.route(msftCalendar, hold, { times: 1 });
        const heldRequest = page.waitForRequest(msftCalendar);
        await page.reload({ waitUntil: 'domcontentloaded' });
        await heldRequest;
        await ticket.filter({ hasText: 'Checking dates' }).waitFor();
        const postsBeforeMy = stats.calendarPosts.length;
        await page.goto(`${base}/v9?view=research&ticker=5347&market=MY`, { waitUntil: 'domcontentloaded' });
        await page.getByTestId('v9-earnings-coverage-note').waitFor();
        await page.getByTestId('v9-research-evidence').getByText(/Earnings dates unavailable for Malaysia/).waitFor();
        assert.equal(await ticket.count(), 0);
        assert.equal(stats.calendarPosts.length, postsBeforeMy, 'MY listing must not POST /api/research/calendar');

        await page.goto(`${base}/v9?view=research&ticker=NVDA&market=US`, { waitUntil: 'domcontentloaded' });
        await page.getByTestId('v9-guardrail-currency-mismatch').waitFor();
        assert.equal(await page.getByTestId('v9-guardrail-pins').count(), 0, 'mismatched currency must hide position plan pins');
        const mismatch = page.getByTestId('v9-entry-guardrail');
        await mismatch.getByText('No target selected').waitFor();
        await mismatch.getByRole('button', { name: 'Show example' }).click();
        assert.equal(await mismatch.getByRole('slider').inputValue(), '118.8');
        await mismatch.getByText('Starts 10% below the current quote.', { exact: true }).waitFor();
        assert.match(await page.locator('[data-metric="priceEarnings"]').innerText(), /net income was zero/i);
        assert.equal(await page.locator('[data-metric="freeCashFlowYieldPercent"] strong').innerText(), '0.00%');
        const finCard = page.getByTestId('v9-annual-financials');
        await finCard.getByRole('button', { name: 'Margins %' }).click();
        await finCard.getByText('Latest Gross Margin').waitFor();
        await finCard.getByRole('button', { name: 'Cushion & Shares' }).click();
        await finCard.getByText(/Compatible balance-sheet inputs are unavailable/).waitFor();
        await finCard.getByText(/Comparable multi-year share counts were not supplied/).waitFor();
        await page.goto(`${base}/v9?view=research&ticker=FUND&market=US`);
        const fund = page.getByTestId('v9-research-evidence');
        await page.locator('[data-testid="v9-research-evidence"][data-status="unsupported"]').waitFor();
        assert.doesNotMatch(await fund.innerText(), /net profit|revenue grew/i);
        assert.equal(await page.locator('[data-metric="priceEarnings"]').count(), 0);
        await page.goto(`${base}/v9?view=research&ticker=EMPTY&market=US`);
        await page.locator('[data-testid="v9-research-evidence"][data-status="insufficient"]').waitFor();
        assert.match(await page.locator('[data-metric="operatingMarginPercent"]').innerText(), /reason is unavailable/i);
        assert.deepEqual(stats.mutations, []);
    });

    await runCheck('PR-2 V9MarketInternals MetricGlossary popovers', async () => {
        await page.goto(`${base}/v9?market=US&mode=standard&enableSocial=false`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: /Inspect 3 baseline charts/ }).click();
        await page.getByLabel('Cross-Market Internals').waitFor();
        for (const id of ['internal-credit', 'internal-breadth', 'internal-safe-haven']) {
            const trigger = page.locator(`button[data-glossary="${id}"]:visible`).first();
            await trigger.click();
            const panel = page.locator(`[data-glossary-panel="${id}"]:popover-open`);
            await panel.waitFor();
            assert.match(await panel.innerText(), /Context only/);
            await page.keyboard.press('Escape');
            await panel.waitFor({ state: 'hidden' });
        }
        await page.screenshot({ path: `${output}/market-internals-1280-light.png` });
    });

    await context.close();
} finally {
    await browser.close();
    await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2));
}

if (report.failures.length || report.errors.length) {
    console.error('QA failures/errors:', JSON.stringify({ failures: report.failures, errors: report.errors }, null, 2));
    process.exitCode = 1;
}
