import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { researchSnapshotFixture } from './harness/research-read-fixture.mjs';
import { accessibilityContext, auditV9Accessibility } from './harness/v9-accessibility-qa.mjs';

const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const output = '.tmp/v9-enhancements';
const accessibilityOnly = process.argv.includes('--accessibility');
const socialOnly = process.argv.includes('--social-only');
const valuationScopeOnly = process.argv.includes('--valuation-scope-only');
const valuationVisualOnly = process.argv.includes('--valuation-visual-only');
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

const marketFixture = marketRequestFixture({
    providerOverrides: {
        fetchVIX: () => ({ price: 30.4, change: 0, observedAt: new Date('2026-09-11T20:00:00Z') }),
        fetchMarketNews: () => [
            { title: 'Tech leads US pullback as VIX climbs past 30', source: 'CNBC Finance', link: 'https://example.test/h1', pubDate: '2026-09-11T22:00:00Z' },
            { title: 'Treasury yields slip as investors add defensive hedges', source: 'Reuters Markets', link: 'https://example.test/h2', pubDate: '2026-09-11T20:30:00Z' },
            { title: 'Options volume tilts toward index puts ahead of CPI', source: 'MarketWatch', link: 'https://example.test/h3', pubDate: '2026-09-11T19:15:00Z' },
            { title: 'Equal-weight breadth lags megacap benchmarks for third session', source: 'Bloomberg', link: 'https://example.test/h4', pubDate: '2026-09-11T17:45:00Z' },
        ],
    },
    providerReadings: {
        putCallRatio: {
            ratio: 1.08,
            reportDate: '2026-09-11',
            observedAt: '2026-09-11T20:00:00Z',
            source: 'Cboe',
            totalCalls: 1200000,
            totalPuts: 1296000,
            sourceUrl: 'https://www.cboe.com/',
        },
    },
});
const usSignal = await (await marketFixture.route.GET(marketFixture.request('market=US&mode=standard&enableSocial=false'))).json();
const usContrarianSignal = await (await marketFixture.route.GET(marketFixture.request('market=US&mode=contrarian&enableSocial=false'))).json();
const mySignal = await (await marketFixture.route.GET(marketFixture.request('market=MY&mode=standard&enableSocial=false'))).json();
assert.ok(usSignal.success && Object.keys(usSignal.data?.components ?? {}).length >= 2, 'US fixture needs >= 2 indicators');

async function readSocialSignal(available, enabled = true) {
    const market = marketRequestFixture({
        sourceConfiguration: { reddit: available },
        providerReadings: {
            institutionalData: [{ indicator_name: 'aaii', value: 37.1, report_date: '2026-09-09' }],
            putCallRatio: { ratio: .89, reportDate: '2026-09-11', source: 'Cboe', sourceUrl: 'https://www.cboe.com/' },
        },
        providerOverrides: {
            fetchMultipleSubreddits: () => available ? [{
                title: 'Bullish breakout rally', selftext: 'buy long', score: 100,
                created_utc: Date.parse('2026-09-11T23:00:00Z') / 1000,
                permalink: '/r/wallstreetbets/fixture', subreddit: 'wallstreetbets',
            }] : [],
        },
    });
    const mode = available ? 'contrarian' : 'standard';
    const result = await market.route.GET(market.request(`market=US&mode=${mode}&enableSocial=${enabled}`));
    const response = await result.json();
    market.parseSignal(response, 'US', mode);
    assert.equal(Boolean(response.data.components.social), available && enabled);
    return response;
}

const socialSignals = socialOnly ? await Promise.all([readSocialSignal(false), readSocialSignal(true)]) : null;
const socialOffSignal = socialOnly ? await readSocialSignal(true, false) : null;
const mySignals = socialOnly ? Object.fromEntries(await Promise.all(['standard', 'contrarian'].flatMap(mode => [true, false].map(async enabled => [`${mode}:${enabled}`, await (await marketFixture.route.GET(marketFixture.request(`market=MY&mode=${mode}&enableSocial=${enabled}`))).json()])))) : null;
if (accessibilityOnly) {
    mySignal.data.metadata.score_history = [
        { date: '2026-09-10', score: 42, tier: 'neutral', origin: 'observed' },
        { date: '2026-09-11', score: 67, tier: 'buy', origin: 'reconstructed' },
    ];
}

const peerMsftPoints = Array.from({ length: 66 }, (_, i) => {
    const dt = new Date(Date.UTC(2026, 6, 8 + i));
    const close = Number((410 + i * 0.31 + Math.cos(i / 6) * 5.4).toFixed(2));
    return {
        time: dt.toISOString().slice(0, 10),
        open: close - 1,
        high: close + 2,
        low: close - 2,
        close,
        volume: 25_000_000,
        ma50: close - 3,
        ma200: close - 12,
        ema20: close - 1.5,
        ema50: close - 3,
        sma200: close - 12,
        averageVolume20: 24_000_000,
        rsi14: 54,
        macd: 0.9,
        macdSignal: 0.7,
        macdHistogram: 0.2,
        atr14: 4.1,
        atrPercent14: 1.0,
        anchoredVwap: close - 2,
        adx14: 22,
        plusDi14: 24,
        minusDi14: 18,
        supertrend: close - 4,
        supertrendDirection: 1,
    };
});

const aaplSnapshot = structuredClone(researchSnapshotFixture.data);
aaplSnapshot.symbol = 'AAPL';
aaplSnapshot.market = 'US';
aaplSnapshot.quote.name = 'Apple Inc.';
aaplSnapshot.quote.price = 228.5;
aaplSnapshot.quote.currency = 'USD';
aaplSnapshot.quote.dailyChangePercent = 1.42;
aaplSnapshot.quote.observedAt = '2026-09-11T20:00:00Z';
aaplSnapshot.quote.instrumentType = 'EQUITY';
aaplSnapshot.quote.classification = { source: 'Yahoo Finance', instrumentType: 'EQUITY', sector: 'Technology', industry: 'Hardware', retrievedAt: new Date().toISOString() };
aaplSnapshot.chart.points = Array.from({ length: 66 }, (_, i) => {
    const dt = new Date(Date.UTC(2026, 6, 8 + i));
    const close = Number((200 + i * 0.42 + Math.sin(i / 5) * 4.2).toFixed(2));
    return {
        time: dt.toISOString().slice(0, 10),
        open: close - 1,
        high: close + 2,
        low: close - 2,
        close,
        volume: 45_000_000,
        ma50: close - 2,
        ma200: close - 10,
        ema20: close - 1,
        ema50: close - 2,
        sma200: close - 10,
        averageVolume20: 42_000_000,
        rsi14: 56,
        macd: 1.1,
        macdSignal: 0.9,
        macdHistogram: 0.2,
        atr14: 3.1,
        atrPercent14: 1.4,
        anchoredVwap: close - 1.5,
        adx14: 24,
        plusDi14: 26,
        minusDi14: 17,
        supertrend: close - 3,
        supertrendDirection: 1,
    };
});
aaplSnapshot.technicals.low52Week = 175;
aaplSnapshot.technicals.high52Week = 242;
if (accessibilityOnly) {
    aaplSnapshot.fundamentals = {
        ...aaplSnapshot.fundamentals, source: 'Yahoo Finance', reportingPeriod: '2025-09-30', cash: 10e9, debt: 5e9,
        grossMarginPercent: 41, operatingMarginPercent: 25,
        history: ['2024-09-30', '2025-09-30'].map((reportingPeriod, index) => ({
            reportingPeriod, comparableAnnual: true, currency: 'USD', source: 'Yahoo Finance',
            annualRevenue: (90 + index * 10) * 1e9, freeCashFlow: index ? 12e9 : null,
            revenueGrowthPercent: null, annualNetIncome: null, debt: null, cash: null,
            grossMarginPercent: 40 + index, operatingMarginPercent: 24 + index,
            shares: (10 - index) * 1e9, shareChangePercent: index ? -10 : null,
        })),
    };
}

const discoveryRow = {
    symbol: 'MSFT', name: 'Microsoft Corp.', price: 425.5, momentum3MonthPercent: 18.4,
    momentum6MonthPercent: 28.2, distanceFromMa50Percent: 5.5, averageDollarVolume: 1_200_000_000,
    volumeSpikeRatio: 1.25, maxDailyMovePercent: 3.1, annualizedVolatilityPercent: 21.4,
    aboveMa50: true, aboveMa200: true, trendScore: 86, riskScore: 11, risk: 'low',
    reasons: ['Sustained trend'], flags: [], qualityScore: 89, discoveryScore: 88,
    category: 'quality compounder', qualityReasons: ['Positive free cash flow'], sector: 'Technology',
    sectorRelativeStrengthPercent: 5.2, scoreChange1Day: null, scoreChange1Week: null,
    scoreChange1Month: null, rankChange1Week: null, firstSeenAt: '2026-09-10T00:00:00Z',
    earlyTrendStage: 'confirmed', catalyst: null, ownership: null,
    valuation: { guardrail: 'fair', priceEarnings: 31.2, priceSales: 10.4, freeCashFlowYieldPercent: 2.8 },
};

const baseRecord = createResearchRecord({ symbol: 'AAPL', market: 'US', companyName: 'Apple Inc.' });
const ownerRecord = {
    ...baseRecord,
    whyInterested: 'Services mix expanding operating margins while steady buybacks shrink share count.',
    notes: 'Waiting for pullback near 215 USD before adding.',
    positionPlan: { ...baseRecord.positionPlan, plannedEntryPrice: 215, invalidationPrice: 185, currency: 'USD' },
    factorAssumptions: {
        version: 1,
        migrationState: 'current',
        assumptions: [
            { factor: 'interest-rates', direction: 'harmed-when-rises', materiality: 'moderate', evidenceNote: 'Higher discount rates weigh on long-duration valuation multiples.', evidenceDate: '2026-08-20', evidenceId: null },
            { factor: 'consumer-demand', direction: 'benefits-when-rises', materiality: 'high', evidenceNote: 'Hardware upgrade cycles and services ARPU track household spending.', evidenceDate: '2026-08-20', evidenceId: null },
            { factor: 'china-growth', direction: 'benefits-when-rises', materiality: 'high', evidenceNote: 'Greater China remains a material revenue and supply-chain region.', evidenceDate: '2026-08-20', evidenceId: null },
        ],
    },
    decisionJournal: { ...baseRecord.decisionJournal, decision: 'Wait for price', observedPrice: 210, observedCurrency: 'USD', nextReviewAt: '2020-01-01' },
    reviewHistory: [
        {
            id: 'rev-1',
            reviewedAt: aaplSnapshot.chart.points[20].time + 'T12:00:00Z',
            positionState: 'not-owned',
            inBuyZone: false,
            status: 'watch',
            targetBuyZone: '210-215',
            valuationState: 'fair',
            thesisStrength: 'high',
            whyInterested: 'Services mix expanding operating margins while steady buybacks shrink share count.',
            bullCase: 'AI cycle upgrade',
            bearCase: 'China demand slowdown',
            buyTrigger: '215',
            sellTrigger: '',
            thesisBreak: 'Services margin compression',
            notes: 'Reviewed after Q3 earnings.',
            checklist: baseRecord.checklist,
            monitoringRules: baseRecord.monitoringRules,
            acceptedEvidence: [],
            documentEvidence: baseRecord.documentEvidence,
            factorAssumptions: baseRecord.factorAssumptions,
            decisionJournal: { ...baseRecord.decisionJournal, decision: 'Wait for price', observedPrice: 210, observedCurrency: 'USD' },
            positionPlan: { ...baseRecord.positionPlan, plannedEntryPrice: 215, invalidationPrice: 185, currency: 'USD' },
        },
    ],
};

const valuationPlan = {
    ticker: 'AAPL',
    currentEps: 6.75,
    epsProvenance: { source: 'Annual report', basis: 'annual', period: 'FY 2025', currency: 'USD', capturedAt: '2026-09-01T00:00:00.000Z' },
    assumptionsStatus: 'authored',
    years: 5,
    annualDiscountRatePct: 10,
    scenarios: [
        { id: 'bear', label: 'Bear', currentEps: 6.75, epsCagrPct: 5, terminalPe: 20, years: 5, annualDiscountRatePct: 10 },
        { id: 'base', label: 'Base', currentEps: 6.75, epsCagrPct: 11, terminalPe: 26, years: 5, annualDiscountRatePct: 10 },
        { id: 'bull', label: 'Bull', currentEps: 6.75, epsCagrPct: 16, terminalPe: 30, years: 5, annualDiscountRatePct: 10 },
    ],
    updatedAt: '2026-09-10T00:00:00.000Z',
};

const fngHistory = Array.from({ length: 40 }, (_, i) => {
    const dt = new Date(Date.UTC(2026, 7, 1 + i));
    return { date: dt.toISOString().slice(0, 10), score: Math.round(35 + Math.sin(i / 4) * 18), rating: i % 2 === 0 ? 'fear' : 'neutral' };
});

const report = { checks: [], failures: [], errors: [] };
const browser = accessibilityOnly ? null : await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });

async function runCheck(name, fn) {
    if (valuationVisualOnly && !name.startsWith('valuation reasoning V9') && !name.startsWith('guest valuation')) return;
    try {
        await fn();
        report.checks.push(name);
        console.log(`PASS ${name}`);
    } catch (error) {
        report.failures.push({ name, error: error.stack || error.message });
        console.error(`FAIL ${name}: ${error.message}`);
    }
}

async function createPage(width, theme, owner = false, existingContext, options = {}) {
    const context = existingContext ?? await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = context.pages()[0] ?? await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', e => report.errors.push(e.message));
    page.on('console', m => {
        if (m.type() === 'error' && !(valuationScopeOnly && /Failed to load resource: the server responded with a status of (409|503)/.test(m.text()))) report.errors.push(m.text());
    });
    if (owner) {
        await context.addInitScript(() => {
            localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify({
                version: 1,
                updatedAt: '2026-09-10T10:00:00.000Z',
                holdings: [
                    { accountLabel: 'Core US', market: 'US', symbol: 'AAPL', quantity: 40, averageCost: 195, currency: 'USD', importedAt: '2026-09-10T10:00:00.000Z', provenanceLabel: 'Broker CSV snapshot' },
                    { accountLabel: 'Core US', market: 'US', symbol: 'MSFT', quantity: 15, averageCost: 390, currency: 'USD', importedAt: '2026-09-10T10:00:00.000Z', provenanceLabel: 'Broker CSV snapshot' },
                ],
                cashBalances: [{ accountLabel: 'Core US', currency: 'USD', balance: 4200, importedAt: '2026-09-10T10:00:00.000Z', provenanceLabel: 'Broker CSV snapshot' }],
            }));
        });
    }
    await context.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin !== new URL(base).origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (url.pathname === '/api/owner/session') return route.fulfill({ json: { success: true, data: { configured: owner, unlocked: owner } } });
        if (url.pathname === '/api/research/watchlist') return route.fulfill({ json: { success: true, data: owner ? (options.records ?? [ownerRecord]) : [], archivedSymbols: [] } });
        if (url.pathname === '/api/signals/v2') {
            const mkt = url.searchParams.get('market');
            const mode = url.searchParams.get('mode');
            if (options.signal && mkt === 'US') {
                const enabled = url.searchParams.get('enableSocial') === 'true';
                if (!enabled && options.delay) await options.delay;
                return route.fulfill({ json: options.signal(enabled) });
            }
            if (mkt === 'MY') return route.fulfill({ json: mySignals?.[`${mode}:${url.searchParams.get('enableSocial') === 'true'}`] ?? mySignal });
            if (socialSignals && url.searchParams.get('enableSocial') === 'true') return route.fulfill({ json: socialSignals[mode === 'contrarian' ? 1 : 0] });
            return route.fulfill({ json: mode === 'contrarian' ? usContrarianSignal : usSignal });
        }
        if (url.pathname === '/api/signals/intraday') return route.fulfill({ json: { success: true, data: { market: 'US', mode: 'standard', enableSocial: false, day: '2026-09-12', entries: [], hasEarlierCaptures: false } } });
        if (url.pathname === '/api/signals/replay') return route.fulfill({ json: { success: true, data: { market: 'US', mode: 'standard', enableSocial: false, summaries: [] } } });
        if (url.pathname === '/api/signals/internals') return route.fulfill({ json: { success: true, data: { market: 'US', available: false, updatedAt: null, items: [] } } });
        if (url.pathname === '/api/signals/fear-greed') return route.fulfill({ json: { success: true, data: { available: true, score: 31, rating: 'fear', previousClose: 35, oneWeekAgo: 44, oneMonthAgo: 56, updatedAt: '2026-09-12T00:00:00.000Z', history: fngHistory } } });
        if (accessibilityOnly && url.pathname === '/api/research/discovery') return route.fulfill({ json: { success: true, data: {
            generatedAt: '2026-09-12T00:00:00Z', universeSize: 1, scannedCount: 1, candidates: [discoveryRow],
            contenders: [], emergingCandidates: [], performance: [], historySnapshotCount: 0, warnings: [],
        } } });
        if (url.pathname.startsWith('/api/research/symbol/')) return (typeof options.snapshotUnavailable === 'function' ? options.snapshotUnavailable() : options.snapshotUnavailable)
            ? route.fulfill({ status: 503, json: { success: false, error: 'Fixture snapshot unavailable.' } })
            : route.fulfill({ json: { success: true, data: { ...aaplSnapshot, market: url.searchParams.get('market') || 'US',
                quote: { ...aaplSnapshot.quote, classification: { ...aaplSnapshot.quote.classification, retrievedAt: options.classificationRetrievedAt ?? aaplSnapshot.quote.classification.retrievedAt } } } } });
        if (url.pathname.startsWith('/api/research/chart/')) {
            const sym = decodeURIComponent(url.pathname.split('/').at(-1) || 'AAPL').toUpperCase();
            const peerPoints = accessibilityOnly ? peerMsftPoints.slice(1) : peerMsftPoints;
            return route.fulfill({ json: { success: true, data: { symbol: sym, market: 'US', fetchedAt: '2026-09-12T00:00:00Z', chart: { interval: '1d', points: sym === 'MSFT' ? peerPoints : aaplSnapshot.chart.points } } } });
        }
        if (url.pathname.startsWith('/api/research/valuation-plan/')) return options.planRoute ? options.planRoute(route, url) : route.fulfill({ json: { success: true, data: valuationPlan } });
        if (url.pathname.startsWith('/api/research/valuation-history/')) return route.fulfill({ json: { success: true, data: { symbol: 'AAPL', market: 'US', observations: [], capabilities: {}, warnings: [] } } });
        return route.fulfill({ json: { success: true, data: {} } });
    });
    return { context, page };
}

try {
    if (valuationScopeOnly) {
        // In-memory network fixture: proves browser requests and UI state, not SQL persistence.
        const plans = new Map();
        const requests = [];
        let ambiguous = false;
        const legacyPlan = { ...valuationPlan, epsProvenance: null };
        const planRoute = async (route, url) => {
            const request = route.request();
            const market = url.searchParams.get('market');
            const body = request.method() === 'POST' ? request.postDataJSON() : null;
            requests.push({ market, method: request.method(), body });
            assert.ok(['US', 'MY'].includes(market), `Market missing from ${request.url()}`);
            if (ambiguous && !(body && body.assignLegacy === true)) return route.fulfill({ status: 409, json: { success: false, code: 'VALUATION_ASSIGNMENT_REQUIRED', error: 'Assignment required', data: legacyPlan } });
            if (body?.assignLegacy === true) {
                assert.deepEqual(body, { assignLegacy: true });
                ambiguous = false;
                plans.set(market, structuredClone(legacyPlan));
            } else if (body) plans.set(market, body);
            return route.fulfill({ json: { success: true, data: plans.get(market) ?? valuationPlan } });
        };
        const fixture = await createPage(1280, 'light', true, undefined, { records: [ownerRecord, { ...ownerRecord, market: 'MY' }], planRoute });
        const { page } = fixture;
        const open = async market => {
            await page.goto(`${base}/v9?view=research&ticker=AAPL&market=${market}&tab=valuation`, { waitUntil: 'domcontentloaded' });
            const panel = page.getByTestId('valuation-reasoning-v9');
            await panel.waitFor();
            return panel;
        };
        await runCheck('listing-scoped saves and reloads use separate markets', async () => {
            for (const [market, value] of [['US', '11.11'], ['MY', '22.22']]) {
                const panel = await open(market);
                await panel.getByLabel('Current EPS').fill(value);
                await panel.getByLabel('EPS source or reference').fill(`${market} report`);
                await panel.getByLabel('EPS reporting basis').selectOption('trailing');
                await panel.getByLabel('EPS period or forecast horizon').fill('Trailing twelve months');
                await panel.getByLabel('EPS currency').fill(market === 'US' ? 'USD' : 'MYR');
                await panel.getByRole('button', { name: 'Save assumptions' }).click();
                await panel.getByText('Valuation assumptions saved.').waitFor();
                const sent = requests.at(-1).body;
                assert.equal(sent.epsProvenance.source, `${market} report`);
                assert.equal(sent.epsProvenance.basis, 'trailing');
                assert.equal(sent.epsProvenance.period, 'Trailing twelve months');
                assert.equal(sent.epsProvenance.currency, market === 'US' ? 'USD' : 'MYR');
                assert.ok(!Number.isNaN(Date.parse(sent.epsProvenance.capturedAt)), 'capture time is recorded');
            }
            for (const [market, value] of [['US', '11.11'], ['MY', '22.22']]) {
                const panel = await open(market);
                await panel.getByLabel('Current EPS').waitFor();
                assert.equal(await panel.getByLabel('Current EPS').inputValue(), value);
                assert.equal(await panel.getByLabel('EPS source or reference').inputValue(), `${market} report`);
                assert.equal(await panel.getByLabel('EPS reporting basis').inputValue(), 'trailing');
                assert.equal(await panel.getByLabel('EPS period or forecast horizon').inputValue(), 'Trailing twelve months');
                assert.equal(await panel.getByLabel('EPS currency').inputValue(), market === 'US' ? 'USD' : 'MYR');
            }
            assert.deepEqual(requests.filter(item => item.method === 'POST').map(item => item.market), ['US', 'MY']);
        });
        await runCheck('ambiguous legacy plan requires explicit assignment', async () => {
            ambiguous = true;
            const panel = await open('US');
            await panel.getByRole('heading', { name: 'Assign saved valuation assumptions' }).waitFor();
            assert.equal(await panel.getByLabel('Current EPS').count(), 0);
            assert.equal(await panel.getByRole('button', { name: 'Save assumptions' }).count(), 0);
            await panel.getByRole('button', { name: 'Assign to AAPL (US)' }).click();
            await panel.getByText('Valuation assumptions assigned.').waitFor();
            assert.equal(await panel.getByLabel('Current EPS').inputValue(), '6.75');
            await panel.getByText('Source not recorded').first().waitFor();
            assert.deepEqual(requests.at(-1), { market: 'US', method: 'POST', body: { assignLegacy: true } });
        });
        await fixture.context.close();
        ambiguous = true;
        let snapshotUnavailable = true;
        const unavailable = await createPage(1280, 'light', true, undefined, { planRoute, snapshotUnavailable: () => snapshotUnavailable, classificationRetrievedAt: '2026-09-10T12:00:00Z' });
        await unavailable.page.clock.install({ time: new Date('2026-09-10T12:00:00Z') });
        await runCheck('owner can assign legacy plan when snapshot is unavailable', async () => {
            await unavailable.page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=valuation`, { waitUntil: 'domcontentloaded' });
            const panel = unavailable.page.getByTestId('valuation-reasoning-v9');
            await panel.getByRole('heading', { name: 'Assign saved valuation assumptions' }).waitFor();
            await panel.getByRole('button', { name: 'Assign to AAPL (US)' }).click();
            await panel.getByText('Valuation assumptions assigned.').waitFor();
            assert.deepEqual(requests.at(-1), { market: 'US', method: 'POST', body: { assignLegacy: true } });
        });
        await runCheck('retrying provider data preserves unsaved valuation provenance and assumptions', async () => {
            const panel = unavailable.page.getByTestId('valuation-reasoning-v9');
            await panel.getByLabel('Current EPS').fill('8.25');
            await panel.getByLabel('EPS source or reference').fill('Draft filing');
            await panel.getByLabel('EPS reporting basis').selectOption('annual');
            await panel.getByLabel('EPS period or forecast horizon').fill('FY 2025');
            await panel.getByLabel('EPS currency').fill('USD');
            await panel.getByLabel('Base EPS CAGR percent').fill('13');
            const captured = await panel.locator('p').filter({ hasText: 'EPS captured' }).innerText();
            const planRequests = requests.length;
            await unavailable.page.clock.fastForward('01:00:00');
            snapshotUnavailable = false;
            await unavailable.page.getByRole('button', { name: 'Retry provider data' }).click();
            await panel.getByText('228.50 USD', { exact: true }).waitFor();
            await panel.getByText(/Quote observed · 11 Sept 2026/).waitFor();
            assert.equal(await panel.getByLabel('Current EPS').inputValue(), '8.25');
            assert.equal(await panel.getByLabel('EPS source or reference').inputValue(), 'Draft filing');
            assert.equal(await panel.getByLabel('EPS reporting basis').inputValue(), 'annual');
            assert.equal(await panel.getByLabel('EPS period or forecast horizon').inputValue(), 'FY 2025');
            assert.equal(await panel.getByLabel('EPS currency').inputValue(), 'USD');
            assert.equal(await panel.getByLabel('Base EPS CAGR percent').inputValue(), '13');
            assert.equal(await panel.locator('p').filter({ hasText: 'EPS captured' }).innerText(), captured);
            assert.equal(requests.length, planRequests, 'provider retry does not read or write the valuation plan');
        });
        await unavailable.context.close();
        const guest = await createPage(1280, 'light', false);
        await runCheck('guest valuation makes no owner plan requests', async () => {
            let count = 0;
            guest.page.on('request', request => { if (request.url().includes('/api/research/valuation-plan/')) count++; });
            await guest.page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=valuation`, { waitUntil: 'domcontentloaded' });
            await guest.page.getByTestId('valuation-reasoning-v9').getByLabel('Current EPS').fill('6.75');
            assert.equal(count, 0);
        });
        await guest.context.close();
    } else if (socialOnly) {
        async function openMarketSettings(page) {
            await page.getByRole('region', { name: 'Explore indicators' }).waitFor();
            const settings = page.locator('#market-settings details').filter({ hasText: 'About these settings' });
            if (await settings.getAttribute('open') === null) await settings.locator('summary').press('Enter');
        }
        for (const [width, theme] of [[1280, 'dark'], [768, 'light'], [700, 'light'], [375, 'dark']]) {
            const { context, page } = await createPage(width, theme);
            await runCheck(`social source coverage ${width} ${theme}`, async () => {
                await page.goto(`${base}/v9?view=market&market=US&mode=standard&enableSocial=true`, { waitUntil: 'domcontentloaded' });
                const evidence = page.getByRole('region', { name: 'Explore indicators' });
                const social = evidence.getByRole('button', { name: 'Social Sentiment', exact: true });
                await social.getByText('15% weight · counted at 50/100 (neutral)', { exact: true }).waitFor();
                const checkbox = page.getByRole('checkbox', { name: 'Include social in score' });
                const comparison = page.locator('#v9-social-comparison');
                assert.match(await checkbox.getAttribute('aria-describedby'), /v9-social-comparison/);
                assert.equal(await comparison.isVisible(), false);
                await openMarketSettings(page);
                await comparison.getByText(/No usable social reading/).waitFor();
                assert.match(await comparison.innerText(), /neutral fallback/i);
                assert.equal(await social.getAttribute('data-available'), 'false');
                assert.match(await social.innerText(), /Reddit: OAuth is not configured\s+StockTwits: disabled by configuration/);
                assert.equal(await social.getByText('Next update: on refresh').count(), 0);

                const tiles = await evidence.locator('button[data-indicator]').evaluateAll(buttons => Object.fromEntries(buttons.map(button => {
                    const { left, top, bottom, right } = button.getBoundingClientRect();
                    const label = button.querySelector('b').getBoundingClientRect();
                    const value = button.querySelector('strong');
                    const mark = getComputedStyle(value.parentElement, '::after');
                    const reserved = parseFloat(getComputedStyle(value.parentElement).paddingRight);
                    return [button.dataset.indicator, { left, top, bottom, right, contentLeft: label.left,
                        labelRight: label.right, labelTop: label.top, metric: button.dataset.signalMetric,
                        mask: mark.maskImage, reserved, markWidth: parseFloat(mark.width), valueRight: value.getBoundingClientRect().right }];
                })));
                assert.equal(Object.keys(tiles).length, 4);
                for (const tile of Object.values(tiles)) {
                    assert.ok(Math.abs(tile.contentLeft - tile.left - 15) <= 1, '14px content inset inside the card border');
                    assert.ok(tile.labelRight <= tile.right && tile.labelTop >= tile.top && tile.labelTop < tile.bottom);
                    if (tile.metric && width === 1280) {
                        assert.match(tile.mask, /v9-art/);
                        assert.ok(tile.reserved >= tile.markWidth + 12 && tile.valueRight <= tile.right - tile.reserved + 1, 'engraving clears the reading');
                    } else assert.equal(tile.mask, 'none', 'no mark for missing readings or narrow cards');
                }
                assert.equal(tiles.social.metric, undefined);
                assert.equal(tiles.vix.metric, 'vix');
                assert.equal(tiles.aaii.metric, 'aaii');
                assert.equal(tiles.put_call.metric, 'put_call');
                if (width >= 768) {
                    assert.ok(tiles.vix.right < tiles.aaii.left && tiles.aaii.right < tiles.put_call.left && tiles.put_call.right < tiles.social.left);
                    assert.ok([tiles.aaii, tiles.put_call, tiles.social].every(tile => Math.abs(tile.top - tiles.vix.top) <= 1), 'all four indicators share one row');
                } else if (width === 700) {
                    assert.ok(tiles.vix.right < tiles.aaii.left && tiles.aaii.right < tiles.put_call.left);
                    assert.ok([tiles.aaii, tiles.put_call].every(tile => Math.abs(tile.top - tiles.vix.top) <= 1), 'three cards fit on the first row');
                    assert.ok(tiles.social.top >= Math.max(tiles.vix.bottom, tiles.aaii.bottom, tiles.put_call.bottom) + 11);
                    assert.ok(Math.abs(tiles.social.left - tiles.vix.left) <= 1, 'fourth card wraps to the start of the second row');
                } else {
                    assert.ok(tiles.vix.bottom < tiles.aaii.top && tiles.aaii.bottom < tiles.put_call.top, 'observed cards stack on phones');
                    assert.ok(Math.abs(tiles.social.contentLeft - tiles.vix.contentLeft) <= 1);
                    assert.ok(tiles.social.top >= tiles.put_call.bottom + 11, 'Social clears the last observed card');
                }
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'no horizontal overflow');
                await evidence.screenshot({ path: `${output}/market-social-${width}-${theme}.png` });

                await social.focus();
                await social.press('Enter');
                const close = page.getByRole('button', { name: 'Close indicator detail' }).filter({ visible: true });
                await close.waitFor();
                await page.getByText(/Reddit: OAuth is not configured; StockTwits: disabled by configuration/).filter({ visible: true }).waitFor();
                await close.press('Enter');
                await close.waitFor({ state: 'hidden' });

                await page.goto(`${base}/v9?view=market&market=US&mode=contrarian&enableSocial=true`, { waitUntil: 'domcontentloaded' });
                const availableSocial = evidence.locator('button[data-indicator="social"][data-available="true"]');
                await availableSocial.waitFor({ state: 'attached' });
                assert.equal(await evidence.getByRole('button', { name: /Show all 4 observed inputs/ }).count(), 0);
                await availableSocial.waitFor();
                assert.equal(await availableSocial.getAttribute('data-signal-metric'), 'social');
                const pair = socialSignals[1].data.metadata.counterfactuals.source_toggle;
                await openMarketSettings(page);
                await comparison.getByText(`Score with social ${Math.round(pair.with_source_score)}/100. Without social ${Math.round(pair.without_source_score)}/100.`, { exact: false }).waitFor();
                assert.match(await comparison.innerText(), /This score includes the social reading/);
                await comparison.locator('..').screenshot({ path: `${output}/social-comparison-${width}-${theme}.png` });
                // The current reading can be available even when its historical series is missing.
                assert.equal(await availableSocial.getByText('Unavailable', { exact: true }).count(), 0);
                assert.match(await availableSocial.locator('strong').innerText(), /\d/);
                assert.match(await availableSocial.innerText(), /15\.0% weight/);
                await page.getByRole('checkbox', { name: 'Include social in score' }).uncheck();
                await evidence.locator('button[data-indicator="social"]').waitFor({ state: 'detached' });
            });
            await context.close();
        }
        const makeSignal = (enabled, kind = 'normal') => {
            const payload = structuredClone(enabled ? socialSignals[1] : socialOffSignal);
            const data = payload.data, pair = data.metadata.counterfactuals.source_toggle;
            if (kind === 'equal') {
                pair.with_source_score = pair.without_source_score;
                data.composite_score = pair.current_score = pair.without_source_score;
            }
            if (kind === 'incomplete') pair.without_source_score = null;
            return payload;
        };
        for (const kind of ['normal', 'equal', 'incomplete']) {
            const test = await createPage(1280, 'light', false, undefined, { signal: enabled => makeSignal(enabled, kind) });
            await runCheck(`social comparison ${kind}`, async () => {
                await test.page.goto(`${base}/v9?view=market&market=US&mode=contrarian&enableSocial=true`, { waitUntil: 'domcontentloaded' });
                const comparison = test.page.locator('#v9-social-comparison');
                if (kind === 'incomplete') {
                    await test.page.getByRole('region', { name: 'Explore indicators' }).waitFor();
                    assert.equal(await comparison.count(), 0);
                } else {
                    await openMarketSettings(test.page);
                    await comparison.waitFor();
                    if (kind === 'equal') assert.match(await comparison.innerText(), /Both settings give the same rounded score/);
                    await test.page.getByRole('checkbox', { name: 'Include social in score' }).uncheck();
                    await openMarketSettings(test.page);
                    await comparison.getByText(/Social is available and excluded from the current score/).waitFor();
                    assert.match(await comparison.innerText(), /Score with social .* Without social/);
                }
                await test.page.getByRole('button', { name: 'Malaysia · Bursa', exact: true }).click();
                await test.page.waitForURL(url => url.searchParams.get('market') === 'MY');
                await test.page.getByRole('checkbox', { name: 'Include news in score' }).waitFor();
                await test.page.getByRole('region', { name: 'Explore indicators' }).waitFor();
                assert.equal(await test.page.getByText('No usable observations returned.').count(), 0);
                assert.equal(await test.page.locator('#v9-social-comparison').count(), 0);
            });
            await test.context.close();
        }
        let release;
        const delay = new Promise(resolve => { release = resolve; });
        const changing = await createPage(1280, 'light', false, undefined, { signal: enabled => makeSignal(enabled), delay });
        await runCheck('social comparison withheld while setting changes', async () => {
            await changing.page.goto(`${base}/v9?view=market&market=US&mode=contrarian&enableSocial=true`, { waitUntil: 'domcontentloaded' });
            const comparison = changing.page.locator('#v9-social-comparison');
            await openMarketSettings(changing.page);
            await comparison.getByText(/Score with social/).waitFor();
            await changing.page.getByRole('checkbox', { name: 'Include social in score' }).uncheck();
            await comparison.waitFor({ state: 'detached' });
            release();
            await openMarketSettings(changing.page);
            await comparison.getByText(/Social is available and excluded from the current score/).waitFor();
        });
        release();
        await changing.context.close();
    } else if (accessibilityOnly) {
        const zoom = await accessibilityContext();
        try {
            const { page } = await createPage(1280, 'light', true, zoom.context);
            await auditV9Accessibility({ page, base, zoom, runCheck, report, output });
        } finally { await zoom.close(); }
    } else {
    for (const [width, theme] of [[1280, 'dark'], [1280, 'light'], [768, 'light'], [375, 'dark']]) {
        const { context, page } = await createPage(width, theme, true);

        await runCheck(`market score anatomy & cadence ${width} ${theme}`, async () => {
            await page.goto(`${base}/v9?market=US&mode=standard&enableSocial=false`, { waitUntil: 'domcontentloaded' });
            await page.getByTestId('v9-workspace').filter({ visible: true }).waitFor();
            const evidence = page.getByRole('region', { name: 'Explore indicators' });
            try {
                await evidence.waitFor({ timeout: 8000 });
            } catch (err) {
                const body = (await page.locator('main:visible').first().innerText().catch(() => '')).slice(0, 500);
                throw new Error(`${err.message} | MAIN: ${body}`);
            }
            await evidence.getByTitle('Next expected: Cboe trading session').first().waitFor();
            await evidence.getByRole('button', { name: 'Explore score anatomy' }).click();
            const anatomy = page.getByTestId('market-score-anatomy');
            await anatomy.waitFor();
            await anatomy.getByRole('button', { name: /VIX Index/ }).click();
            assert.match(await anatomy.innerText(), /without VIX Index/);
            assert.match(await anatomy.innerText(), /Exploring · not saved/);
            await anatomy.scrollIntoViewIfNeeded();
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'no horizontal overflow');
            await page.screenshot({ path: `${output}/market-anatomy-${width}-${theme}.png` });
            await anatomy.getByRole('button', { name: 'Reset' }).click();
            assert.match(await anatomy.innerText(), /Official score/);

            // Dual-Market US vs MY & Dual-Mode Momentum vs Contrarian Compare
            await page.evaluate(() => window.scrollTo(0, 0));
            await page.getByRole('button', { name: 'Compare', exact: true }).click();
            const compare = page.getByTestId('v9-market-compare');
            await compare.waitFor();
            await compare.getByRole('heading', { name: 'Malaysia · Bursa', exact: true }).waitFor();
            await compare.getByRole('button', { name: 'Momentum vs. Contrarian' }).click();
            await compare.getByTestId('v9-market-mode-comparison-status').filter({ hasText: 'Both lenses use the same US observations and weights.' }).waitFor();
            await compare.getByTestId('v9-market-mode-drivers').waitFor();
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'no horizontal overflow');
            await page.screenshot({ path: `${output}/market-compare-${width}-${theme}.png` });
            await compare.getByRole('button', { name: 'Close compare' }).click();
        });

        await runCheck(`research chart measure, pins, peer overlay, due review & readiness ${width} ${theme}`, async () => {
            await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US`, { waitUntil: 'domcontentloaded' });
            await page.getByTestId('v9-due-review').waitFor();
            await page.getByTestId('v9-research-readiness').waitFor();
            await page.getByText(/1 saved review in this range/).waitFor();
            await page.getByRole('button', { name: 'Measure' }).click();
            const chart = page.getByRole('slider', { name: /Price history over 3M/ });
            await chart.scrollIntoViewIfNeeded();
            const box = await chart.boundingBox();
            assert.ok(box && box.width > 100);
            await chart.click({ position: { x: Math.round(box.width * 0.25), y: Math.round(box.height * 0.5) } });
            await chart.click({ position: { x: Math.round(box.width * 0.80), y: Math.round(box.height * 0.5) } });
            const readout = page.getByTestId('v9-chart-measurement');
            await readout.waitFor();
            assert.match(await readout.innerText(), /returned observations/);
            assert.match(await readout.innerText(), /Exploring · not saved/);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'no horizontal overflow');
            await page.screenshot({ path: `${output}/research-overview-${width}-${theme}.png` });

            // Peer Rebased Chart Overlay (R4)
            const overlayBar = page.getByTestId('v9-peer-overlay-bar');
            await overlayBar.getByRole('button', { name: '+ MSFT' }).click();
            await page.getByTestId('v9-peer-overlay-line-MSFT').waitFor();
            await page.getByTestId('v9-peer-overlay-note').waitFor();
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'no horizontal overflow');
            await page.screenshot({ path: `${output}/research-peer-overlay-${width}-${theme}.png` });
            await overlayBar.getByRole('button', { name: 'Clear overlay' }).click();
        });

        await runCheck(`portfolio factor exposure matrix ${width} ${theme}`, async () => {
            await page.goto(`${base}/v9?view=portfolio&tab=factors`, { waitUntil: 'domcontentloaded' });
            const panel = page.getByTestId('v9-factor-exposure');
            await panel.waitFor();
            await panel.getByText('Core US · USD').waitFor();
            await panel.getByText('Consumer demand').first().waitFor();
            await panel.getByRole('button', { name: /Benefits.*High/ }).first().click();
            await panel.getByTestId('v9-factor-detail').waitFor();
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'no horizontal overflow');
            await page.screenshot({ path: `${output}/portfolio-factors-${width}-${theme}.png` });
        });

        await runCheck(`valuation reasoning V9 visual range bar ${width} ${theme}`, async () => {
            const writes = [];
            page.on('request', request => {
                if (request.url().includes('/api/research/valuation-plan/') && request.method() !== 'GET') writes.push(request.method());
            });
            await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=valuation`, { waitUntil: 'domcontentloaded' });
            const panel = page.getByTestId('valuation-reasoning-v9');
            await panel.waitFor();
            await panel.getByText(/Scenario present-value range vs\. market price/).waitFor();
            await panel.getByText(/Market-implied EPS CAGR:/).waitFor();
            const select = panel.getByLabel('Sensitivity case');
            assert.equal(await select.inputValue(), 'base');
            const inputValues = await panel.locator('input').evaluateAll(inputs => inputs.map(input => input.value));
            for (const scenario of [valuationPlan.scenarios[1], valuationPlan.scenarios[0], valuationPlan.scenarios[2]]) {
                await select.selectOption(scenario.id);
                const table = panel.getByRole('table', { name: `${scenario.label} valuation sensitivity` });
                await table.waitFor();
                const cells = table.locator('tbody td');
                assert.equal(await cells.count(), 9, `${scenario.label} has nine sensitivity values`);
                for (let row = 0; row < 3; row++) {
                    for (let column = 0; column < 3; column++) {
                        const growth = scenario.epsCagrPct + (row - 1) * 2;
                        const pe = scenario.terminalPe + (column - 1) * 2;
                        const value = 6.75 * Math.pow(1 + growth / 100, 5) * pe / Math.pow(1.1, 5);
                        const expected = `${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)} USD`;
                        assert.equal((await cells.nth(row * 3 + column).innerText()).trim(), expected, `${scenario.label} row ${row}, column ${column}`);
                    }
                }
                const card = panel.locator('article').filter({ has: page.getByLabel(`${scenario.label} terminal PE`) });
                assert.ok((await card.innerText()).includes((await cells.nth(4).innerText()).trim()), `${scenario.label} center matches its scenario card`);
            }
            assert.deepEqual(await panel.locator('input').evaluateAll(inputs => inputs.map(input => input.value)), inputValues, 'case selection preserves editable assumptions');
            const table = panel.getByRole('table', { name: 'Bull valuation sensitivity' });
            await table.scrollIntoViewIfNeeded();
            const geometry = await table.evaluate(element => {
                const box = element.getBoundingClientRect();
                const cells = [...element.querySelectorAll('th, td')].map(cell => cell.getBoundingClientRect());
                const select = element.parentElement.querySelector('select').getBoundingClientRect();
                return { box: { left: box.left, right: box.right, top: box.top }, select: { left: select.left, right: select.right, bottom: select.bottom }, cells: cells.map(cell => ({ left: cell.left, right: cell.right, width: cell.width })) };
            });
            assert.ok(geometry.box.left >= -1 && geometry.box.right <= width + 1, 'table fits viewport');
            assert.ok(geometry.select.left >= -1 && geometry.select.right <= width + 1 && geometry.select.bottom <= geometry.box.top + 1, 'case selector fits and precedes table');
            assert.ok(geometry.cells.every(cell => cell.width > 0 && cell.left >= geometry.box.left - 1 && cell.right <= geometry.box.right + 1), 'headers and values stay within table');
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'no horizontal overflow');
            await panel.getByRole('region', { name: 'Valuation sensitivity' }).screenshot({ path: `${output}/valuation-v9-${width}-${theme}.png` });
            await panel.getByLabel('Bull EPS CAGR percent').fill('-50');
            await panel.getByLabel('Bull terminal PE').fill('1');
            const boundaryCells = panel.getByRole('table', { name: 'Bull valuation sensitivity' }).locator('tbody td');
            for (const index of [0, 1, 2, 3, 6]) assert.match(await boundaryCells.nth(index).innerText(), /unavailable/i);
            assert.doesNotMatch(await boundaryCells.nth(4).innerText(), /unavailable/i);
            await panel.getByLabel('Current EPS').fill('');
            await panel.getByText('Valuation sensitivity unavailable').waitFor();
            assert.equal(await panel.getByRole('table', { name: 'Bull valuation sensitivity' }).count(), 0);
            assert.deepEqual(writes, [], 'exploration must not write an owner plan');
        });

        await context.close();
    }

    // The assessment and chart lead; external context follows indicator evidence.
    for (const wideWidth of [1280, 1600]) {
        const wide = await createPage(wideWidth, 'dark', true);
        await runCheck(`Market assessment hierarchy at ${wideWidth}px`, async () => {
            await wide.page.goto(`${base}/v9?market=US&mode=standard&enableSocial=false`, { waitUntil: 'domcontentloaded' });
            await wide.page.getByTestId('v9-top-stage').waitFor();
            const boxes = await wide.page.evaluate(() => {
                const score = document.querySelector('[aria-label="Market assessment"]')?.getBoundingClientRect();
                const fng = document.querySelector('[aria-label="CNN Fear & Greed"]')?.getBoundingClientRect();
                const checks = document.querySelector('[aria-label="Cross-Market Check"]')?.getBoundingClientRect();
                const chart = document.querySelector('[aria-label="Market score and history"]')?.getBoundingClientRect();
                const headlines = document.querySelector('[aria-label="Market headlines"]')?.getBoundingClientRect();
                const indices = document.querySelector('[aria-label="Market context"]')?.getBoundingClientRect();
                const evidence = document.querySelector('[aria-label="Explore indicators"]')?.getBoundingClientRect();
                return { score, fng, checks, chart, headlines, indices, evidence };
            });
            assert.ok(boxes.score && boxes.fng && boxes.chart && boxes.headlines && boxes.evidence, 'all Market sections rendered');
            assert.ok(boxes.chart.left >= boxes.score.right - 2, 'chart sits beside assessment');
            assert.ok(boxes.fng.top >= boxes.evidence.bottom - 2 && boxes.headlines.top >= boxes.evidence.bottom - 2, 'external context follows indicator evidence');
            assert.ok(boxes.checks && boxes.fng.left >= boxes.checks.right - 2 && Math.abs(boxes.fng.top - boxes.checks.top) <= 2,
                'CNN sentiment sits beside cross-market checks');
            assert.ok(boxes.indices && boxes.headlines.left >= boxes.indices.right && Math.abs(boxes.headlines.top - boxes.indices.top) <= 2,
                'headlines sit beside market indexes');
            assert.ok(boxes.fng.top >= boxes.headlines.bottom - 2, 'external sentiment follows headlines');
            assert.ok(await wide.page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'no horizontal overflow');
            await wide.page.screenshot({ path: `${output}/market-top-stage-${wideWidth}-dark.png` });
        });
        await wide.context.close();
    }

    // Guest local-only valuation check (zero /api/research/valuation-plan calls)
    const guest = await createPage(1280, 'light', false);
    await runCheck('guest valuation local-only mode makes zero owner plan calls', async () => {
        let planRequests = 0;
        guest.page.on('request', req => { if (req.url().includes('/api/research/valuation-plan/')) planRequests += 1; });
        await guest.page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=valuation`, { waitUntil: 'domcontentloaded' });
        const panel = guest.page.getByTestId('valuation-reasoning-v9');
        await panel.waitFor();
        await panel.getByLabel('Current EPS').fill('6.75');
        await panel.getByLabel('EPS reporting basis').selectOption('annual');
        await panel.getByLabel('EPS period or forecast horizon').fill('FY 2025');
        await panel.getByLabel('EPS currency').fill('USD');
        await panel.getByText(/Scenario present-value range vs\. market price/).waitFor();
        await panel.getByText('Exploring · not saved').waitFor();
        await panel.getByRole('table', { name: 'Base valuation sensitivity' }).waitFor();
        await panel.getByLabel('Sensitivity case').selectOption('bear');
        await panel.getByRole('table', { name: 'Bear valuation sensitivity' }).waitFor();
        assert.equal(planRequests, 0, 'guest local-only valuation must not call owner valuation-plan API');
    });
    await guest.context.close();
    }
} finally {
    await browser?.close();
    const reportName = valuationScopeOnly ? 'valuation-scope' : socialOnly ? 'social' : accessibilityOnly ? 'accessibility' : 'report';
    await writeFile(`${output}/${reportName}.json`, JSON.stringify(report, null, 2));
}

if (report.failures.length || report.errors.length) {
    console.error('QA failures/errors:', JSON.stringify({ failures: report.failures, errors: report.errors }, null, 2));
    process.exitCode = 1;
}
