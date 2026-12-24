import assert from 'node:assert/strict';
import { chooseResearchSection } from './qa/v9-research-sections.mjs';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import { chromium } from 'playwright';
import { runClarityQA, runReadabilityQA, scanWidths } from './v9-discover-clarity-qa.mjs';
import { runScreenQA } from './v9-discover-screens-qa.mjs';
import { runEventQA } from './v9-event-qa.mjs';
import { runIconQA } from './action-icon-qa.mjs';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { researchSnapshotFixture } from './harness/research-read-fixture.mjs';

const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const output = '.tmp/v9-pr4';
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
        fetchVIX: () => ({ price: 22.1, change: 0, observedAt: new Date('2026-11-26T20:00:00Z') }),
        fetchMarketNews: () => [
            { title: 'Fixture market pulse headline', source: 'Reuters', link: 'https://example.test/news', pubDate: '2026-11-26T20:00:00Z' },
        ],
    },
});
const usSignal = await (await marketFixture.route.GET(marketFixture.request('market=US&mode=standard&enableSocial=false'))).json();
const mySignal = await (await marketFixture.route.GET(marketFixture.request('market=MY&mode=standard&enableSocial=false'))).json();

const fixtureTime = new Date('2026-11-26T02:00:00.000Z'); // Thu 10:00 MYT (Bursa session · MYT)
const dayOffset = days => new Date(fixtureTime.getTime() + days * 86400000).toISOString().slice(0, 10);

const fixtureCatalyst = {
    date: dayOffset(4), type: 'earnings', timing: 'after-hours',
    fiscalQuarterEnding: '2026-09-30', epsForecast: '3.12', source: 'Nasdaq earnings calendar',
};
const makeDiscoveryRow = (overrides) => ({
    symbol: 'MSFT',
    name: 'Microsoft Corp.',
    price: 425.5,
    momentum3MonthPercent: 18.4,
    momentum6MonthPercent: 28.2,
    distanceFromMa50Percent: 5.5,
    averageDollarVolume: 1_200_000_000,
    volumeSpikeRatio: 1.25,
    maxDailyMovePercent: 3.1,
    annualizedVolatilityPercent: 21.4,
    aboveMa50: true,
    aboveMa200: true,
    trendScore: 86,
    riskScore: 11,
    risk: 'low',
    reasons: ['Sustained 3M/6M trend', 'Above 50D and 200D moving averages'],
    flags: [],
    qualityScore: 88,
    discoveryScore: 87,
    category: 'quality compounder',
    qualityReasons: ['Positive free cash flow', 'High operating margin stability'],
    sector: 'Technology',
    sectorRelativeStrengthPercent: 5.2,
    scoreChange1Day: 2,
    scoreChange1Week: 4,
    scoreChange1Month: null,
    rankChange1Week: 4,
    firstSeenAt: '2026-10-01T00:00:00.000Z',
    earlyTrendStage: 'confirmed',
    valuation: {
        guardrail: 'fair',
        priceEarnings: 31.2,
        priceSales: 10.4,
        freeCashFlowYieldPercent: 2.8,
        secShare: { namespace: 'dei', concept: 'EntityCommonStockSharesOutstanding', basis: 'outstanding',
            source: 'SEC EDGAR', unit: 'shares', reportingDate: '2026-02-01', filedDate: '2026-02-20',
            form: '10-K', accession: '0000000000-26-000001' },
    },
    catalyst: fixtureCatalyst,
    nextEarnings: overrides.catalyst === undefined ? fixtureCatalyst : overrides.catalyst,
    ownership: {
        activity: 'increases-led',
        institutionalOwnershipPercent: 72,
        increasedShares: 120000,
        decreasedShares: 40000,
        reportPeriod: '2026-09-30',
        buyers: [],
        source: 'Nasdaq institutional holdings',
        sourceUrl: 'https://www.nasdaq.com/market-activity/stocks/msft/institutional-holdings',
    },
    ...overrides,
});

const discoveryFixture = {
    success: true,
    data: {
        generatedAt: fixtureTime.toISOString(),
        universeSize: 7,
        scannedCount: 7,
        candidates: [
            makeDiscoveryRow({
                symbol: 'AAPL',
                name: 'Apple Inc.',
                price: 229.4,
                sector: 'Technology',
                risk: 'low',
                trendScore: 91,
                qualityScore: 87,
                discoveryScore: 90,
                rankChange1Week: 4,
            }),
            makeDiscoveryRow({
                symbol: 'LLY',
                name: 'Eli Lilly & Co.',
                price: 812.0,
                sector: 'Healthcare',
                risk: 'low',
                discoveryScore: 87,
                rankChange1Week: null,
                isNewToRankedList: true,
                scoreChange1Day: null,
                scoreChange1Week: null,
                catalyst: {
                    date: dayOffset(6),
                    type: 'earnings',
                    timing: 'pre-market',
                    fiscalQuarterEnding: null,
                    epsForecast: null,
                    source: 'Nasdaq earnings calendar',
                },
            }),
            makeDiscoveryRow({
                symbol: 'NVDA',
                name: 'NVIDIA Corp.',
                price: 138.2,
                sector: 'Technology',
                risk: 'moderate',
                riskScore: 22,
                trendScore: 82,
                discoveryScore: 84,
                rankChange1Week: -2,
                catalyst: null,
            }),
            makeDiscoveryRow({
                symbol: 'CAT',
                name: 'Caterpillar Inc.',
                price: 368.1,
                sector: 'Industrials',
                risk: 'moderate',
                riskScore: 21,
                trendScore: 69,
                discoveryScore: 76,
                rankChange1Week: 0,
                scoreChange1Day: 3,
                scoreChange1Week: 3,
                catalyst: null,
            }),
        ],
        contenders: [
            makeDiscoveryRow({
                symbol: 'COST',
                name: 'Costco Wholesale',
                price: 912.3,
                sector: 'Consumer Defensive',
                risk: 'low',
                trendScore: 65,
                discoveryScore: 73,
                rankChange1Week: 1,
                contenderReason: 'Steady quality compounder outside top 10',
            }),
        ],
        emergingCandidates: [
            makeDiscoveryRow({
                symbol: 'LLY',
                name: 'Eli Lilly & Co.',
                price: 812.0,
                sector: 'Healthcare',
                risk: 'low',
                discoveryScore: 87,
                earlyTrendStage: 'emerging',
                distanceFromMa50Percent: 2.9,
                rankChange1Week: null,
                isNewToRankedList: true,
                scoreChange1Day: null,
                scoreChange1Week: null,
            }),
            makeDiscoveryRow({
                symbol: 'NVDA',
                name: 'NVIDIA Corp.',
                price: 138.2,
                sector: 'Technology',
                risk: 'moderate',
                riskScore: 22,
                trendScore: 82,
                discoveryScore: 84,
                earlyTrendStage: 'confirmed',
                distanceFromMa50Percent: 8.1,
                rankChange1Week: -2,
                catalyst: null,
            }),
        ],
        performance: [
            { period: '1D', averageReturnPercent: 0.9, trackedCount: 5, winnerCount: 4 },
            { period: '1W', averageReturnPercent: 2.1, trackedCount: 5, winnerCount: 4 },
            { period: '1M', averageReturnPercent: 4.6, trackedCount: 5, winnerCount: 4 },
        ],
        historySnapshotCount: 12,
        rankHistory: [
            {
                generatedAt: '2026-11-25T02:00:00.000Z',
                candidates: [{ symbol: 'AAPL', rank: 1, sector: 'Technology', risk: 'low' }],
                earlyCandidates: [{ symbol: 'NVDA', rank: 1, sector: 'Technology', risk: 'moderate' }],
                checkedCandidates: [{ symbol: 'AAPL', sector: 'Technology', risk: 'low' }, { symbol: 'LLY', sector: 'Healthcare', risk: 'low' }, { symbol: 'NVDA', sector: 'Technology', risk: 'moderate' }],
            },
            {
                generatedAt: '2026-11-18T02:00:00.000Z',
                candidates: [{ symbol: 'LLY', rank: 1, sector: 'Healthcare', risk: 'low' }],
                earlyCandidates: null,
                checkedCandidates: [{ symbol: 'LLY', sector: 'Healthcare', risk: 'low' }],
            },
        ],
        scanComparison: {
            previousGeneratedAt: '2026-11-25T02:00:00.000Z',
            candidates: [
                { symbol: 'OLD', rank: 1, sector: 'Healthcare', risk: 'low' },
                { symbol: 'NVDA', rank: 2, sector: 'Technology', risk: 'moderate' },
                { symbol: 'AAPL', rank: 3, sector: 'Technology', risk: 'moderate' },
                { symbol: 'CAT', rank: 4, sector: 'Industrials', risk: 'moderate' },
                { symbol: 'MISSING', rank: 5, sector: 'Technology', risk: 'low' },
                { symbol: 'COST', rank: 6, sector: 'Consumer Defensive', risk: 'low' },
            ],
            earlyCandidates: [
                { symbol: 'OLD', rank: 1, sector: 'Healthcare', risk: 'low' },
                { symbol: 'NVDA', rank: 2, sector: 'Technology', risk: 'moderate' },
            ],
            previousScannedSymbols: ['AAPL', 'LLY', 'NVDA', 'CAT', 'OLD', 'COST', 'MISSING'],
            currentScannedSymbols: ['AAPL', 'LLY', 'NVDA', 'CAT', 'OLD', 'COST', 'MISSING'],
            partialCoverage: false,
        },
        warnings: [],
    },
};

const baseAapl = createResearchRecord({ symbol: 'AAPL', market: 'US', companyName: 'Apple Inc.' });
const baseMaybank = createResearchRecord({ symbol: '1155', market: 'MY', companyName: 'Malayan Banking Berhad' });

const aaplRecord = {
    ...baseAapl,
    monitoringRules: {
        ...baseAapl.monitoringRules,
        structuredTriggers: {
            version: 1,
            migrationState: 'current',
            rules: [
                { id: 'aapl-pe', enabled: true, purpose: 'opportunity-review', metric: 'price-earnings', operator: 'below', threshold: 25 },
            ],
        },
    },
};

const maybankRecord = {
    ...baseMaybank,
    monitoringRules: {
        ...baseMaybank.monitoringRules,
        structuredTriggers: {
            version: 1,
            migrationState: 'current',
            rules: [
                { id: '1155-rsi', enabled: true, purpose: 'opportunity-review', metric: 'rsi14', operator: 'below', threshold: 35 },
            ],
        },
    },
};

const calendarFixture = {
    success: true,
    data: {
        generatedAt: fixtureTime.toISOString(),
        rangeDays: 30,
        timezone: 'UTC',
        warnings: [],
        events: [
            {
                id: 'aapl-earn-1',
                symbol: 'AAPL',
                market: 'US',
                type: 'earnings',
                title: 'Apple Inc. earnings',
                detail: 'After market close',
                source: 'Nasdaq earnings calendar',
                sourceDate: dayOffset(2),
                displayDate: dayOffset(2),
                timezone: 'UTC',
                freshness: 'scheduled',
                urgency: 'upcoming',
                targetHref: '/research?ticker=AAPL&tab=events',
            },
            {
                id: '1155-rev-1',
                symbol: '1155',
                market: 'MY',
                type: 'review',
                title: '1155 scheduled review',
                detail: 'Quarterly thesis check-in',
                source: 'Research journal',
                sourceDate: dayOffset(3),
                displayDate: dayOffset(3),
                timezone: 'UTC',
                freshness: 'scheduled',
                urgency: 'upcoming',
                targetHref: '/research?ticker=1155&tab=overview&review=edit',
            },
        ],
        macroEvents: [
            {
                id: 'macro-fomc-1',
                market: 'US',
                category: 'monetary-policy',
                title: 'FOMC Rate Decision',
                date: dayOffset(5),
                timeLabel: '19:00 UTC',
                source: 'Federal Reserve',
                sourceUrl: 'https://www.federalreserve.gov/',
                detail: 'Scheduled Federal Reserve rate decision.',
                trackedSymbols: ['AAPL'],
            },
        ],
    },
};

const alertsFixture = {
    success: true,
    data: {
        generatedAt: fixtureTime.toISOString(),
        monitoredCount: 2,
        alerts: [
            {
                id: 'alert-aapl-1',
                symbol: 'AAPL', market: 'US',
                kind: 'structured-trigger',
                severity: 'opportunity',
                title: 'Price / earnings below 25',
                detail: 'Observed P/E 23.8 is below 25.',
                structuredTrigger: null,
            },
            {
                id: 'alert-1155-1',
                symbol: '1155', market: 'MY',
                kind: 'market-condition',
                severity: 'watch',
                title: 'RSI (14) below 35',
                detail: 'Observed RSI 33.4.',
                structuredTrigger: null,
            },
        ],
        triggerCoverage: [
            {
                symbol: 'AAPL', market: 'US',
                rule: aaplRecord.monitoringRules.structuredTriggers.rules[0],
                status: 'matched',
                severity: 'opportunity',
                title: 'Price / earnings below 25',
                detail: 'Observed P/E 23.8.',
                observed: null,
            },
            {
                symbol: '1155', market: 'MY',
                rule: maybankRecord.monitoringRules.structuredTriggers.rules[0],
                status: 'not-matched',
                severity: 'opportunity',
                title: 'RSI (14) below 35',
                detail: 'Observed RSI 48.0.',
                observed: null,
            },
        ],
        warnings: [],
    },
};

const dualRecords = [
    { ...aaplRecord, symbol: 'DUAL', companyName: 'Dual US', monitoringRules: { ...aaplRecord.monitoringRules, earningsWithinDays: 11 } },
    { ...maybankRecord, symbol: 'DUAL', companyName: 'Dual MY', monitoringRules: { ...maybankRecord.monitoringRules, earningsWithinDays: 18 },
        decisionJournal: { ...maybankRecord.decisionJournal, nextReviewAt: dayOffset(2) } },
];
const dualCalendar = structuredClone(calendarFixture);
dualCalendar.data.events = [
    { ...calendarFixture.data.events[0], id: 'dual-us', symbol: 'DUAL', title: 'Dual US earnings', targetHref: '/research?ticker=DUAL&market=US&tab=events' },
];
dualCalendar.data.macroEvents = [];
const dualAlerts = structuredClone(alertsFixture);
dualAlerts.data.alerts = [{ ...alertsFixture.data.alerts[1], id: 'dual-my-alert', symbol: 'DUAL', market: 'MY', kind: 'structured-trigger', title: 'Dual MY alert', structuredTrigger: { ...alertsFixture.data.triggerCoverage[1], symbol: 'DUAL', market: 'MY', status: 'matched' } }];
dualAlerts.data.triggerCoverage = [
    { ...alertsFixture.data.triggerCoverage[0], symbol: 'DUAL', market: 'US', status: 'not-matched' },
    { ...alertsFixture.data.triggerCoverage[1], symbol: 'DUAL', market: 'MY', status: 'matched' },
];

const dividendSnapshotFixture = {
    version: 1,
    revision: 1,
    updatedAt: fixtureTime.toISOString(),
    events: [
        {
            id: '00000000-0000-4000-8000-000000000001',
            revision: 1,
            accountLabel: 'Primary',
            currency: 'USD',
            notes: 'Quarterly dividend',
            createdAt: fixtureTime.toISOString(),
            updatedAt: fixtureTime.toISOString(),
            kind: 'dividend',
            symbol: 'AAPL',
            market: 'US',
            status: 'declared',
            declarationDate: dayOffset(0),
            recordDate: dayOffset(1),
            exDate: dayOffset(1),
            paymentDate: dayOffset(7),
            amountPerShare: 0.25,
            source: 'user-entered',
            providerEvidence: null,
        },
    ],
    history: [],
};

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

async function setupContext({ hasTouch = false, width, height = 900, theme, owner = false, seedGuest = true, seedDividends = true, blockPickerPresetWrite = false, corruptPickerPresets = false, dual = false, noScanBaseline = false, partialScan = false, unknownMembership = false, incompleteList = false, sparseHistory = false, partialEvidence = false, qualityCases = false, screenCases = false, rankUniverseCases = false, ownerSaveFailsOnce = false, discoveryHandler, delayedDiscoveryJsonAt }) {
    const context = await browser.newContext({
        viewport: { width, height },
        hasTouch,
        colorScheme: theme,
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
    });
    const requests = [];
    let ownerSaveAttempts = 0;
    await context.addInitScript(({ selectedTheme, isOwner, doSeedGuest, doSeedDividends, blockWrite, corruptPresets }) => {
        if (!sessionStorage.getItem('pr4-qa-init')) {
            sessionStorage.setItem('pr4-qa-init', '1');
            localStorage.setItem('signal-v8-theme-v1', selectedTheme);
            if (!isOwner && doSeedGuest) {
                localStorage.setItem('signal.guest-research.v1', JSON.stringify({
                    version: 1,
                    guestId: '11111111-1111-4111-8111-111111111111',
                    records: [
                        { symbol: 'AAPL', market: 'US', companyName: 'Apple Inc.', notes: '' },
                    ],
                }));
            }
            if (corruptPresets) {
                localStorage.setItem('signal-picker-presets-v1', '{corrupt json');
            }
        }
        if (doSeedDividends) {
            localStorage.setItem('signal-dividend-cashflow-v1', doSeedDividends === 'corrupt' ? '{bad-dividend-json' : JSON.stringify(doSeedDividends));
        }
        if (blockWrite) {
            const orig = Storage.prototype.setItem;
            Storage.prototype.setItem = function setItem(k, v) {
                if (k === 'signal-picker-presets-v1') throw new DOMException('Blocked', 'QuotaExceededError');
                return orig.call(this, k, v);
            };
        }
    }, {
        selectedTheme: theme,
        isOwner: owner,
        doSeedGuest: seedGuest,
        doSeedDividends: seedDividends === true ? dividendSnapshotFixture : seedDividends,
        blockWrite: blockPickerPresetWrite,
        corruptPresets: corruptPickerPresets,
    });

    if (delayedDiscoveryJsonAt) await context.addInitScript(target => {
        const nativeFetch = window.fetch;
        let discoveryCalls = 0;
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        window.__pr38LateJson = { received: false, aborted: false, released: false, release: () => { window.__pr38LateJson.released = true; release(); } };
        window.fetch = async (input, init) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            if (new URL(url, location.href).pathname !== '/api/research/discovery' || ++discoveryCalls !== target) return nativeFetch(input, init);
            const response = await nativeFetch(input, init);
            const payload = await response.json();
            window.__pr38LateJson.received = true;
            init?.signal?.addEventListener('abort', () => { window.__pr38LateJson.aborted = true; }, { once: true });
            return new Proxy(response, { get(original, key) {
                if (key === 'json') return async () => { await gate; window.__pr38LateJson.returned = true; return payload; };
                const value = Reflect.get(original, key, original);
                return typeof value === 'function' ? value.bind(original) : value;
            } });
        };
    }, delayedDiscoveryJsonAt);

    await context.route('**/*', async route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin !== new URL(base).origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        requests.push({ method: req.method(), path: url.pathname, query: url.search, body: req.postData() || '' });

        if (url.pathname === '/api/owner/session') return route.fulfill({ json: { success: true, data: { configured: owner, unlocked: owner } } });
        if (url.pathname === '/api/research/watchlist' && req.method() === 'POST') {
            const input = req.postDataJSON();
            if (ownerSaveFailsOnce && ownerSaveAttempts++ === 0) return route.fulfill({ json: { success: false, error: 'Fixture save rejected' } });
            return route.fulfill({ json: { success: true, data: createResearchRecord(input) } });
        }
        if (url.pathname === '/api/research/watchlist') return route.fulfill({ json: { success: true, data: owner ? (dual ? dualRecords : [aaplRecord, maybankRecord]) : [], archivedSymbols: [] } });
        if (url.pathname === '/api/research/discovery') {
            if (discoveryHandler) return discoveryHandler(route);
            const fixture = structuredClone(discoveryFixture);
            if (screenCases) {
                for (const row of [...fixture.data.candidates, ...fixture.data.emergingCandidates]) {
                    if (row.symbol === 'AAPL') Object.assign(row, {
                        riskScore: 0, riskMissingChecks: [],
                        valuation: { guardrail: 'attractive', priceEarnings: 17, priceSales: 20, freeCashFlowYieldPercent: -2 },
                    });
                    if (row.symbol === 'LLY') Object.assign(row, {
                        risk: 'moderate', riskScore: 20, volumeSpikeRatio: 5, flags: ['Abnormal volume spike'],
                        riskMissingChecks: ['maxDailyMovePercent'],
                        valuation: { guardrail: 'expensive', priceEarnings: null, priceSales: 2, freeCashFlowYieldPercent: null },
                    });
                    if (row.symbol === 'NVDA') Object.assign(row, {
                        risk: 'moderate', riskScore: 20, volumeSpikeRatio: 5, flags: ['Abnormal volume spike'],
                        riskMissingChecks: ['averageDollarVolume', 'maxDailyMovePercent', 'volumeSpikeRatio', 'distanceFromMa50Percent', 'annualizedVolatilityPercent'],
                        valuation: { guardrail: 'unavailable', priceEarnings: null, priceSales: null, freeCashFlowYieldPercent: null },
                    });
                    if (row.symbol === 'CAT') Object.assign(row, {
                        trendScore: 0, qualityScore: 90, discoveryScore: 31, riskMissingChecks: [],
                        riskScore: 35, volumeSpikeRatio: 5, distanceFromMa50Percent: 27, flags: ['Abnormal volume spike', 'Far above 50-day average'],
                        valuation: { guardrail: 'extreme', priceEarnings: 55, priceSales: 20, freeCashFlowYieldPercent: 1 },
                    });
                }
            }
            if (qualityCases) {
                const keys = ['revenueGrowthPercent', 'grossMarginPercent', 'operatingMarginPercent', 'freeCashFlow', 'debt', 'cash', 'shareChangePercent'];
                const cases = [
                    { symbol: 'AAPL', values: [null, null, null, null, null, null, null], score: null, category: 'unconfirmed' },
                    { symbol: 'LLY', values: [12, null, null, 100, null, null, null], score: 38, category: 'momentum only' },
                    { symbol: 'NVDA', values: [null, null, 0, null, null, null, null], score: 0, category: 'momentum only' },
                    { symbol: 'CAT', values: [12, 35, -2, 100, 50, 100, 0], score: 58, category: 'turnaround', balanceComparisonGap: 'currency' },
                    { symbol: 'COST', values: [20, 55, 25, 100, 50, 100, 0], score: 100, category: 'quality compounder' },
                ];
                const rows = cases.map((item, index) => makeDiscoveryRow({
                    symbol: item.symbol, name: item.symbol, trendScore: 80, qualityScore: item.score,
                    discoveryScore: Math.round(52 + (item.score ?? 0) * 0.35), category: item.category,
                    qualityCoverage: {
                        availableCount: item.values.filter(value => value !== null).length,
                        ...(item.balanceComparisonGap && { balanceComparisonGap: item.balanceComparisonGap }),
                        checks: keys.map((key, i) => {
                            const value = item.values[i];
                            const currency = key === 'cash' || (key === 'debt' && item.symbol === 'COST') ? 'EUR'
                                : key === 'debt' || key === 'freeCashFlow' ? 'USD' : null;
                            return {
                                key, value, reportingPeriods: value === null ? [] : ['2025-12-31'],
                                missingReason: value === null ? `${key} unavailable in fixture` : null,
                                ...(value !== null && currency && { currency }),
                            };
                        }),
                    },
                    earlyTrendStage: index < 3 ? 'emerging' : 'confirmed',
                }));
                fixture.data.candidates = rows;
                fixture.data.emergingCandidates = structuredClone(rows);
                fixture.data.contenders = [];
            }
            if (rankUniverseCases) {
                const nvda = fixture.data.candidates.splice(2, 1)[0];
                fixture.data.candidates.push(...['IBM', 'ORCL', 'ADBE', 'CRM'].map(symbol => makeDiscoveryRow({ symbol, name: symbol })), nvda);
                fixture.data.candidates.find(row => row.symbol === 'LLY').risk = 'moderate';
                fixture.data.emergingCandidates[0].discoveryScore = 60;
                fixture.data.emergingCandidates[1].discoveryScore = 95;
                fixture.data.universeSize = 11;
                fixture.data.scannedCount = 10;
                fixture.data.scanCoverage = {
                    universe: ['AAPL', 'LLY', 'NVDA', 'CAT', 'IBM', 'ORCL', 'ADBE', 'CRM', 'COST', 'CHECKED', 'UNAVAILABLE'],
                    checkedSymbols: ['AAPL', 'LLY', 'NVDA', 'CAT', 'IBM', 'ORCL', 'ADBE', 'CRM', 'COST', 'CHECKED'],
                    unrankedReasons: { CHECKED: 'Price $4 is $1 below the $5 minimum.' },
                    missingSymbols: ['UNAVAILABLE'],
                };
                fixture.data.scanComparison.currentScannedSymbols = fixture.data.scanCoverage.checkedSymbols;
            }
            if (sparseHistory) fixture.data.rankHistory = [];
            if (partialEvidence) {
                for (const row of [...fixture.data.candidates, ...fixture.data.emergingCandidates]) {
                    if (row.symbol === 'NVDA') Object.assign(row, { trendScore: 80, momentum3MonthAvailable: false, momentum6MonthAvailable: false, qualityScore: null, qualityReasons: [], discoveryScore: 52, category: 'unconfirmed', catalyst: null, nextEarnings: null });
                    if (row.symbol === 'CAT') Object.assign(row, { trendScore: 80, qualityScore: 0, qualityReasons: [], discoveryScore: 52, category: 'momentum only' });
                    if (row.symbol === 'AAPL') row.momentum3MonthPercent = 0;
                    if (row.symbol === 'LLY') Object.assign(row, { momentum3MonthPercent: 0, momentum3MonthAvailable: true });
                }
            }
            if (noScanBaseline) fixture.data.scanComparison = null;
            if (incompleteList) fixture.data.scanComparison.candidates = null;
            if (partialScan) {
                fixture.data.scannedCount = 6;
                fixture.data.scanComparison.partialCoverage = true;
                fixture.data.scanComparison.currentScannedSymbols = ['AAPL', 'LLY', 'NVDA', 'CAT', 'OLD', 'COST'];
            }
            if (unknownMembership) {
                fixture.data.scanComparison.previousScannedSymbols = fixture.data.scanComparison.previousScannedSymbols.filter(symbol => symbol !== 'LLY');
                fixture.data.scanComparison.currentScannedSymbols = [...fixture.data.scanComparison.currentScannedSymbols.filter(symbol => symbol !== 'OLD'), 'OTHER'];
            }
            return route.fulfill({ json: fixture });
        }
        if (url.pathname === '/api/research/calendar' && req.method() === 'POST') {
            const payload = structuredClone(dual ? dualCalendar : calendarFixture);
            if (req.postDataJSON().length === 0) payload.data.events = [];
            payload.data.rangeDays = Number(url.searchParams.get('range'));
            return route.fulfill({ json: payload });
        }
        if (url.pathname === '/api/research/alerts' && req.method() === 'POST') return route.fulfill({ json: dual ? dualAlerts : alertsFixture });
        if (url.pathname === '/api/signals/v2') return route.fulfill({ json: url.searchParams.get('market') === 'MY' ? mySignal : usSignal });
        if (url.pathname === '/api/signals/intraday') return route.fulfill({ json: { success: true, data: { market: 'US', mode: 'standard', enableSocial: false, day: dayOffset(0), entries: [], hasEarlierCaptures: false } } });
        if (url.pathname === '/api/signals/internals') return route.fulfill({ json: { success: true, data: { market: 'US', available: false, updatedAt: null, items: [] } } });
        if (url.pathname === '/api/signals/fear-greed') return route.fulfill({ json: { success: true, data: { available: false, score: null, rating: null, previousClose: null, oneWeekAgo: null, oneMonthAgo: null, updatedAt: null } } });
        if (url.pathname === '/api/research/quotes' && req.method() === 'POST') {
            const payload = req.postDataJSON();
            const items = payload.map(({ symbol, market }) => ({
                success: true,
                data: {
                    symbol,
                    market,
                    providerSymbol: symbol,
                    fetchedAt: fixtureTime.toISOString(),
                    quote: {
                        ...researchSnapshotFixture.data.quote,
                        currency: market === 'MY' ? 'MYR' : 'USD',
                        price: symbol === 'VOO' ? 512.4 : symbol === 'AAPL' ? 231.0 : symbol === 'LLY' ? 819.5 : 430.0,
                        dailyChangePercent: 1.1,
                    },
                },
            }));
            return route.fulfill({ json: { success: true, data: { fetchedAt: fixtureTime.toISOString(), items } } });
        }
        if (url.pathname.startsWith('/api/research/chart/')) {
            const symbol = decodeURIComponent(url.pathname.split('/').at(-1));
            const price = symbol === 'VOO' ? 512.4 : symbol === 'AAPL' ? 231 : symbol === 'LLY' ? 819.5 : 430;
            const chart = {
                interval: '1d',
                provenance: { source: 'Yahoo Finance', currency: 'USD', exchangeTimezone: 'America/New_York',
                    regularSession: null, splits: { dates: [], coverage: null } },
                points: [-2, -1, 4].map((day, index) => ({
                    time: dayOffset(day), open: price, high: price + 10, low: price, close: price + index * 5,
                    ...Object.fromEntries(['volume', 'ma50', 'ma200', 'ema20', 'ema50', 'sma200', 'averageVolume20', 'rsi14',
                        'macd', 'macdSignal', 'macdHistogram', 'atr14', 'atrPercent14', 'anchoredVwap', 'adx14',
                        'plusDi14', 'minusDi14', 'supertrend', 'supertrendDirection'].map(key => [key, null])),
                })),
            };
            return route.fulfill({ json: { success: true, data: { symbol, market: 'US', chart } } });
        }
        if (url.pathname.startsWith('/api/research/symbol/')) {
            const sym = decodeURIComponent(url.pathname.split('/').at(-1) || 'AAPL').toUpperCase();
            const payload = structuredClone(researchSnapshotFixture);
            payload.data.symbol = sym;
            payload.data.market = url.searchParams.get('market') === 'MY' ? 'MY' : 'US';
            return route.fulfill({ json: payload });
        }
        if (url.pathname.startsWith('/api/research/valuation-plan/')) return route.fulfill({ json: { success: true, data: null } });
        if (url.pathname.startsWith('/api/research/valuation-history/')) return route.fulfill({ json: { success: true, data: { symbol: 'AAPL', market: 'US', observations: [], capabilities: {}, warnings: [] } } });
        if (url.pathname.startsWith('/api/research/filings/')) return route.fulfill({ json: { success: true, data: { symbol: 'AAPL', cik: '0000320193', issuer: 'Apple Inc.', filings: [] } } });
        return route.fulfill({ json: { success: true, data: {} } });
    });

    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    await page.clock.install({ time: fixtureTime });
    page.on('pageerror', error => report.errors.push(error.message));
    page.on('console', msg => {
        const expectedFixtureFailure = discoveryHandler && msg.location().url.includes('/api/research/discovery')
            && /^Failed to load resource: the server responded with a status of 503/.test(msg.text());
        if (msg.type() === 'error' && !expectedFixtureFailure) report.errors.push(msg.text());
    });
    page.on('requestfailed', request => {
        if (new URL(request.url()).origin === new URL(base).origin && !request.failure()?.errorText.includes('ABORTED')) {
            report.errors.push(`Failed request ${request.url()}: ${request.failure()?.errorText}`);
        }
    });
    return { context, page, requests };
}

async function assertNoOverflow(page, label) {
    const dims = await page.evaluate(() => ({
        innerWidth: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
    }));
    assert.ok(dims.scrollWidth <= dims.innerWidth, `${label}: horizontal overflow ${dims.scrollWidth} > ${dims.innerWidth}`);
    const panel = page.getByTestId('discovery-scan-changes');
    if (await panel.count() && await panel.locator('table').isVisible()) {
        const bounds = await panel.evaluate(element => {
            const panelBox = element.getBoundingClientRect();
            const table = element.querySelector('table');
            const box = table.getBoundingClientRect();
            return { panelLeft: panelBox.left, panelRight: panelBox.right, left: box.left, right: box.right };
        });
        assert.ok(bounds.left >= bounds.panelLeft - 1 && bounds.right <= bounds.panelRight + 1,
            `${label}: scan changes table extends outside panel ${JSON.stringify(bounds)}`);
    }
}

async function assertDiscoverLayout(page, listId, label) {
    const list = page.getByTestId(listId);
    await list.waitFor();
    const findings = await list.evaluate(element => {
        const panel = element.closest('#discover');
        const outer = panel.parentElement;
        const panelStyle = getComputedStyle(panel);
        const outerStyle = getComputedStyle(outer);
        const rows = [...element.querySelectorAll('li[data-group], li[data-stage]')];
        const problems = [];
        const header = element.querySelector('li[data-scan-header]');
        if (header && header.scrollWidth > header.clientWidth + 1) problems.push(`header overflow ${header.scrollWidth} > ${header.clientWidth}`);
        if (parseFloat(panelStyle.borderTopWidth) <= 0 || parseFloat(outerStyle.borderTopWidth) !== 0) problems.push('expected one panel border');
        if (parseFloat(panelStyle.borderTopLeftRadius) <= 0) problems.push('panel top corner is not rounded');
        for (const row of rows) {
            const button = row.querySelector('[data-scan-row]');
            const price = button.querySelector('[data-scan-price]');
            const priceBox = price?.getBoundingClientRect();
            const nameBox = price?.parentElement.parentElement.getBoundingClientRect();
            if (!priceBox?.width || priceBox.left < nameBox.left - 1 || priceBox.right > nameBox.right + 1 ||
                price.scrollWidth > price.clientWidth + 1 || price.getClientRects().length !== 1 ||
                !/^\$\d+\.\d{2}$/.test(price.textContent)) problems.push('price missing, clipped or outside stock cell');
            const score = button.querySelector('[class*="_score_"]');
            const riskLabel = button.querySelector('[data-risk] small');
            if (!riskLabel || riskLabel.scrollWidth > riskLabel.clientWidth + 1) problems.push('technical screen label is clipped');
            const metric = score?.querySelector('small');
            if (!score || !metric || !metric.textContent.includes('Trend') || !metric.textContent.includes('Quality')) {
                problems.push('missing score metrics');
                continue;
            }
            const scoreBox = score.getBoundingClientRect();
            const rowBox = row.getBoundingClientRect();
            const peekBox = row.querySelector('button[data-testid^="discover-peek-"]')?.getBoundingClientRect();
            const buttonBox = button.getBoundingClientRect();
            if (button.scrollWidth > button.clientWidth + 1) problems.push(`row content overflow ${button.scrollWidth} > ${button.clientWidth}`);
            const overlapsPeek = box => peekBox && box.left < peekBox.right - 1 && box.right > peekBox.left + 1 && box.top < peekBox.bottom - 1 && box.bottom > peekBox.top + 1;
            if (overlapsPeek(buttonBox) || [...button.children].some(child => overlapsPeek(child.getBoundingClientRect()))) problems.push(`row content overlaps Peek: button right ${buttonBox.right}, Peek left ${peekBox.left}`);
            const range = document.createRange();
            range.selectNodeContents(metric);
            const metricBoxes = [...range.getClientRects()].filter(box => box.width && box.height);
            if (!metricBoxes.length || getComputedStyle(metric).visibility !== 'visible' || getComputedStyle(metric).display === 'none') problems.push('metrics hidden');
            for (const box of metricBoxes) {
                if (box.left < scoreBox.left - 1 || box.right > scoreBox.right + 1 || box.top < scoreBox.top - 1 || box.bottom > scoreBox.bottom + 1) problems.push('metric extends outside score cell');
                if (box.left < rowBox.left - 1 || box.right > rowBox.right + 1 || box.top < rowBox.top - 1 || box.bottom > rowBox.bottom + 1 || box.left < -1 || box.right > innerWidth + 1) problems.push('metric extends outside row or viewport');
            }
            if (metric.scrollWidth > metric.clientWidth + 1 || metric.scrollHeight > metric.clientHeight + 1) problems.push('metric content is clipped');
            const siblings = [...button.children].filter(child => child !== score);
            for (const sibling of siblings) {
                const other = sibling.getBoundingClientRect();
                if (metricBoxes.some(box => box.left < other.right - 1 && box.right > other.left + 1 && box.top < other.bottom - 1 && box.bottom > other.top + 1)) problems.push('metric overlaps another cell');
            }
        }
        if (!rows.length) problems.push('no discovery rows');
        return problems;
    });
    assert.deepEqual(findings, [], `${label}: ${findings.join(', ')}`);
}

async function assertComparisonScores(page, expected) {
    const row = page.getByRole('table', { name: 'Candidate comparison' }).getByRole('row', { name: /^Discovery score/ });
    const cells = row.getByRole('cell');
    assert.deepEqual(await cells.allInnerTexts(), expected);
    const fits = await cells.evaluateAll(elements => elements.every(cell => {
        const bounds = cell.getBoundingClientRect();
        const dialog = cell.closest('dialog').getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(cell);
        return bounds.left >= dialog.left && bounds.right <= dialog.right
            && [...range.getClientRects()].every(box => box.left >= bounds.left - 1 && box.right <= bounds.right + 1
                && box.top >= bounds.top - 1 && box.bottom <= bounds.bottom + 1);
    }));
    assert.ok(fits, 'Score contributions fit inside each candidate cell and the dialog');
}

async function checkResearchContinuity() {
    for (const width of [1280, 768, 375]) {
        await runCheck(`PR-39 filtered contender research round trip at ${width}px`, async () => {
            const ctx = await setupContext({ width, theme: 'light', partialScan: true });
            try {
                const { page, requests } = ctx;
                await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
                const beforeStorage = await page.evaluate(() => localStorage.getItem('signal.guest-research.v1'));
                const beforeRequests = requests.length;
                const sector = page.getByLabel('Filter by sector');
                await sector.selectOption('Consumer Defensive');
                if (width === 375) {
                    await page.getByRole('button', { name: /^Filters/ }).click();
                    await page.getByRole('checkbox', { name: 'No risk warnings' }).check();
                    await page.getByRole('checkbox', { name: 'Hide saved stocks' }).check();
                    await page.getByRole('button', { name: 'Apply filters' }).click();
                } else {
                    await page.getByRole('button', { name: 'No risk warnings' }).click();
                    await page.getByRole('button', { name: 'Hide saved stocks' }).click();
                }
                await page.getByRole('button', { name: 'Show 1 matching contender', exact: true }).click();
                const cost = page.getByTestId('discover-peek-COST');
                await cost.click();
                await page.getByTestId('discover-quick-peek-drawer').getByRole('button', { name: /Open full research/ }).click();
                await page.waitForURL(url => url.searchParams.get('view') === 'research' && url.searchParams.get('ticker') === 'COST');
                const researchUrl = page.url();
                await chooseResearchSection(page, 'Compare');
                const compare = page.getByRole('region', { name: 'Compare stocks' });
                await compare.waitFor();
                assert.equal(await compare.getByLabel('First stock').inputValue(), 'US:COST');
                const peers = await compare.getByLabel('Second stock').locator('option:not([disabled])').evaluateAll(options => options.map(option => option.value).filter(Boolean));
                assert.ok(peers.some(value => value !== 'US:COST'), 'A peer should be available without saving COST');
                await compare.getByLabel('Second stock').selectOption(peers.find(value => value !== 'US:COST'));
                await assertNoOverflow(page, `pr39-compare-${width}`);
                await page.goBack();
                await page.goBack();
                await cost.waitFor();
                assert.equal(await sector.inputValue(), 'Consumer Defensive');
                for (const label of ['No risk warnings', 'Hide saved stocks']) {
                    if (width === 375) await page.getByRole('button', { name: 'Remove ' + label }).waitFor();
                    else assert.equal(await page.getByRole('button', { name: label }).getAttribute('aria-pressed'), 'true');
                }
                assert.equal(await page.getByRole('button', { name: 'Hide contenders' }).count(), 1);
                await page.goForward();
                await page.goForward();
                await compare.waitFor();
                await page.getByRole('link', { name: 'Return to filtered scan' }).click();
                await cost.waitFor();
                assert.equal(await sector.inputValue(), 'Consumer Defensive');
                assert.equal(await page.getByRole('button', { name: 'Hide contenders' }).count(), 1);
                assert.equal(await cost.evaluate(element => document.activeElement === element), true, 'Return focuses the originating listing');
                await assertNoOverflow(page, `pr39-return-${width}`);
                await page.goBack();
                await compare.waitFor();
                await page.goForward();
                await cost.waitFor();
                assert.equal(await sector.inputValue(), 'Consumer Defensive');
                assert.equal(await page.getByRole('button', { name: 'Hide contenders' }).count(), 1);
                assert.equal(await page.evaluate(() => localStorage.getItem('signal.guest-research.v1')), beforeStorage);
                assert.deepEqual(requests.slice(beforeRequests).filter(request => /\/api\/research\/(watchlist|valuation-plan)/.test(request.path) && request.method !== 'GET'), []);
                await page.goto(researchUrl, { waitUntil: 'networkidle' });
                await page.getByRole('link', { name: 'Return to filtered scan' }).waitFor();
            } finally { await ctx.context.close(); }
        });
    }
    await runCheck('PR-39 ETF exploration preserves scope and scan context', async () => {
        const ctx = await setupContext({ width: 1280, theme: 'light', partialScan: true });
        try {
            const { page, requests } = ctx;
            await page.route('**/api/research/symbol/**', route => {
                const url = new URL(route.request().url());
                const symbol = decodeURIComponent(url.pathname.split('/').at(-1));
                const payload = structuredClone(researchSnapshotFixture);
                Object.assign(payload.data, { symbol, market: 'US' });
                const instrumentType = symbol === 'COST' ? 'ETF' : 'EQUITY';
                Object.assign(payload.data.quote, { instrumentType, classification: {
                    instrumentType, sector: 'Technology', industry: 'Devices', source: 'Yahoo Finance', retrievedAt: fixtureTime.toISOString(),
                } });
                payload.data.fundamentals.operatingMarginPercent = 42;
                return route.fulfill({ json: payload });
            });
            await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            const stored = await page.evaluate(() => localStorage.getItem('signal.guest-research.v1'));
            const before = requests.length;
            await page.getByLabel('Filter by sector').selectOption('Consumer Defensive');
            await page.getByRole('button', { name: 'Show 1 matching contender' }).click();
            const cost = page.getByTestId('discover-peek-COST');
            await cost.click();
            await page.getByTestId('discover-quick-peek-drawer').getByRole('button', { name: /Open full research/ }).click();
            await page.getByText('Exchange-traded fund (ETF)', { exact: true }).first().waitFor();
            await chooseResearchSection(page, 'Compare');
            const compare = page.getByRole('region', { name: 'Compare stocks' });
            assert.equal(await compare.getByLabel('First stock').inputValue(), 'US:COST');
            await compare.getByLabel('Second stock').selectOption('US:AAPL');
            const cells = compare.getByRole('row', { name: /^Operating margin/ }).getByRole('cell');
            await cells.nth(0).getByText('Not applicable', { exact: true }).waitFor();
            await cells.nth(1).getByText('42%', { exact: true }).waitFor();
            await page.goBack();
            await page.goBack();
            await cost.waitFor();
            assert.equal(await page.getByLabel('Filter by sector').inputValue(), 'Consumer Defensive');
            assert.equal(await cost.evaluate(element => document.activeElement === element), true);
            assert.equal(await page.evaluate(() => localStorage.getItem('signal.guest-research.v1')), stored);
            assert.deepEqual(requests.slice(before).filter(request => request.method !== 'GET' && request.path !== '/api/research/quotes'), []);
        } finally { await ctx.context.close(); }
    });
    await runCheck('PR-39 Early trends, direct entry and stale origin', async () => {
        const ctx = await setupContext({ width: 1280, theme: 'light' });
        try {
            const { page } = ctx;
            await page.goto(`${base}/v9?view=discover&discover=early`, { waitUntil: 'networkidle' });
            await page.getByTestId('research-early-trends').waitFor();
            await page.getByLabel('Filter by sector').selectOption('Healthcare');
            await page.getByTestId('discover-peek-LLY').click();
            await page.getByTestId('discover-quick-peek-drawer').getByRole('button', { name: /Open full research/ }).click();
            await page.getByRole('link', { name: 'Return to filtered scan' }).click();
            await page.getByTestId('research-early-trends').waitFor();
            assert.equal(await page.getByLabel('Filter by sector').inputValue(), 'Healthcare', 'Early return from research');
            assert.equal(await page.getByTestId('discover-peek-LLY').evaluate(element => document.activeElement === element), true);
            await page.getByRole('tab', { name: 'Trending', exact: true }).click();
            await page.getByTestId('research-trending').waitFor();
            await page.getByRole('tab', { name: 'Early trends', exact: true }).click();
            await page.getByTestId('research-early-trends').waitFor();
            assert.equal(await page.getByTestId('discover-filter-bar').getByLabel('Filter by sector').inputValue(), 'Healthcare', `Early return from Trending tab: ${page.url()}`);
            await page.getByRole('button', { name: /Stock Research/ }).first().click();
            await page.getByRole('button', { name: 'Discover', exact: true }).first().click();
            await page.getByTestId('research-early-trends').waitFor();
            assert.equal(await page.getByLabel('Filter by sector').inputValue(), 'Healthcare', 'Early return from desktop shell');
            await page.goto(`${base}/v9?view=research&market=MY&ticker=LLY&tab=compare&fromScan=early&scanMarket=US&scanRow=LLY`, { waitUntil: 'networkidle' });
            await page.getByRole('region', { name: 'Compare stocks' }).waitFor();
            assert.equal(await page.getByLabel('First stock').inputValue(), 'MY:LLY');
            assert.equal(await page.getByRole('link', { name: 'Return to filtered scan' }).count(), 0);
            await page.goto(`${base}/v9?view=research&market=US&ticker=LLY&tab=compare&fromScan=unknown&scanMarket=US&scanRow=LLY`, { waitUntil: 'networkidle' });
            await page.getByRole('region', { name: 'Compare stocks' }).waitFor();
            assert.equal(await page.getByRole('link', { name: 'Return to filtered scan' }).count(), 0);
            await page.goto(`${base}/v9?view=research&market=US&ticker=LLY&tab=compare`, { waitUntil: 'networkidle' });
            assert.equal(await page.getByLabel('First stock').inputValue(), 'US:LLY');
            assert.equal(await page.getByRole('link', { name: 'Return to filtered scan' }).count(), 0);
        } finally { await ctx.context.close(); }
        const fresh = await setupContext({ width: 1280, theme: 'light', seedGuest: false });
        try {
            const { page } = fresh;
            await page.goto(`${base}/v9?view=research&market=US&ticker=LLY&fromScan=early&scanMarket=US&scanRow=LLY&earlySector=Healthcare`, { waitUntil: 'networkidle' });
            await page.getByRole('link', { name: 'Return to filtered scan' }).click();
            await page.getByTestId('discover-peek-LLY').waitFor();
            assert.equal(await page.getByLabel('Filter by sector').inputValue(), 'Healthcare', 'Early return from fresh shared URL');
        } finally { await fresh.context.close(); }
    });
    await runCheck('PR-39 owner selection survives saved-stock refresh without writes', async () => {
        const ctx = await setupContext({ width: 1280, theme: 'light', owner: true });
        try {
            const { page, requests } = ctx;
            let refreshed = false;
            await page.route('**/api/research/watchlist', route => {
                assert.equal(route.request().method(), 'GET', 'Exploration must not mutate the watchlist');
                return route.fulfill({ json: { success: true, data: refreshed ? [aaplRecord] : [aaplRecord, maybankRecord], archivedSymbols: [] } });
            });
            await page.goto(`${base}/v9?view=research&market=US&ticker=COST&tab=compare`, { waitUntil: 'networkidle' });
            const compare = page.getByRole('region', { name: 'Compare stocks' });
            await compare.getByLabel('Second stock').selectOption('MY:1155');
            refreshed = true;
            await page.reload({ waitUntil: 'networkidle' });
            assert.equal(await compare.getByLabel('First stock').inputValue(), 'US:COST');
            assert.equal(await compare.getByLabel('Second stock').inputValue(), 'MY:1155');
            assert.deepEqual(requests.filter(request => request.method !== 'GET' && request.path !== '/api/research/quotes'), []);
        } finally { await ctx.context.close(); }
    });
    await runCheck('PR-39 mobile shell retains Early trends filters', async () => {
        const ctx = await setupContext({ width: 375, theme: 'light' });
        try {
            const { page } = ctx;
            await page.goto(`${base}/v9?view=discover&discover=early`, { waitUntil: 'networkidle' });
            await page.getByLabel('Filter by sector').selectOption('Healthcare');
            await page.getByRole('button', { name: 'Research', exact: true }).filter({ visible: true }).click();
            await page.getByRole('button', { name: 'Discover', exact: true }).filter({ visible: true }).click();
            await page.getByTestId('research-early-trends').waitFor();
            assert.equal(await page.getByLabel('Filter by sector').inputValue(), 'Healthcare');
        } finally { await ctx.context.close(); }
    });
    await runCheck('PR-39 same symbol across markets resolves both readings', async () => {
        const ctx = await setupContext({ width: 1280, theme: 'light', owner: true, dual: true });
        try {
            const { page, requests } = ctx;
            await page.goto(`${base}/v9?view=research&market=US&ticker=DUAL&tab=compare`, { waitUntil: 'networkidle' });
            const compare = page.getByRole('region', { name: 'Compare stocks' });
            assert.equal(await compare.getByLabel('First stock').inputValue(), 'US:DUAL');
            const myReading = page.waitForResponse(response => response.url().includes('/api/research/symbol/DUAL') && new URL(response.url()).searchParams.get('market') === 'MY');
            await compare.getByLabel('Second stock').selectOption('MY:DUAL');
            await myReading;
            await page.waitForFunction(() => new URL(location.href).searchParams.get('comparePeer') === 'MY:DUAL');
            await compare.getByRole('table', { name: 'Stock comparison' }).waitFor();
            assert.ok(requests.some(request => request.path === '/api/research/symbol/DUAL' && new URLSearchParams(request.query).get('market') === 'US'));
            assert.ok(requests.some(request => request.path === '/api/research/symbol/DUAL' && new URLSearchParams(request.query).get('market') === 'MY'));
        } finally { await ctx.context.close(); }
    });
}

try {
    if (process.argv.includes('--v10')) {
        const { checkV10Discover } = await import('./v10-discover-qa.mjs');
        await checkV10Discover({ base, setupContext, assertNoOverflow, output });
        assert.deepEqual(report.errors, []);
        await browser.close();
        process.exit(0);
    }
    if (process.argv.includes('--icons-only')) {
        await runIconQA({ setupContext, runCheck, assertNoOverflow, base, output });
        await writeFile(output + '/icons-summary.json', JSON.stringify(report, null, 2));
        assert.deepEqual(report.errors, []);
        assert.deepEqual(report.failures, []);
        await browser.close();
        process.exit(0);
    }
    if (process.argv.includes('--events-only') || process.argv.length === 2) {
        await runEventQA({ setupContext, runCheck, assertNoOverflow, base, output, discoveryFixture });
        await writeFile(output + '/events-summary.json', JSON.stringify(report, null, 2));
        if (process.argv.includes('--events-only')) {
            assert.deepEqual(report.errors, []);
            assert.deepEqual(report.failures, []);
            await browser.close();
            process.exit(0);
        }
    }
    if (process.argv.includes('--screens-only') || process.argv.length === 2) {
        await runScreenQA({ setupContext, runCheck, assertNoOverflow, base, output, discoveryFixture });
        await writeFile(output + '/screens-summary.json', JSON.stringify(report, null, 2));
        if (process.argv.includes('--screens-only')) {
            assert.deepEqual(report.errors, []);
            assert.deepEqual(report.failures, []);
            await browser.close();
            process.exit(0);
        }
    }
    if (process.argv.includes('--readability-only') || process.argv.length === 2) {
        await runReadabilityQA({ setupContext, runCheck, assertNoOverflow, assertDiscoverLayout, base, output, discoveryFixture });
        await writeFile(`${output}/readability-summary.json`, JSON.stringify(report, null, 2));
        if (process.argv.includes('--readability-only')) {
            assert.deepEqual(report.errors, []);
            assert.deepEqual(report.failures, []);
            await browser.close();
            process.exit(0);
        }
    }
    if (process.argv.includes('--clarity-only') || process.argv.length === 2) {
        await runCheck('Discover keeps missing risk evidence separate from scored warnings and weekly rank changes', () => {
            const { discoveryTechnicalRiskEvidence } = loadTs('src/lib/research/discovery-score.ts');
            const { tradingRiskSummary, rankMovement } = loadTs('src/components/v9/discovery-evidence-text.ts');
            const row = makeDiscoveryRow({
                flags: ['Low dollar liquidity', 'Abnormal volume spike'], averageDollarVolume: 0,
                volumeSpikeRatio: 5, riskMissingChecks: ['averageDollarVolume'],
            });
            const risk = discoveryTechnicalRiskEvidence(row);
            assert.equal(tradingRiskSummary(risk), '4 of 5 checked · 1 warning');
            assert.equal(tradingRiskSummary(discoveryTechnicalRiskEvidence(makeDiscoveryRow({ riskMissingChecks: ['maxDailyMovePercent'] }))),
                '4 of 5 checked · No warnings found');
            assert.equal(risk.checks[0].countedAsFlag, true);
            assert.equal(tradingRiskSummary(discoveryTechnicalRiskEvidence(makeDiscoveryRow({}))), '5 of 5 checked (estimated) · No warnings');
            assert.equal(rankMovement({ ...row, rankChange1Week: null, scoreChange1Day: 20 }), null);
            assert.match(rankMovement({ ...row, rankChange1Week: -2, scoreChange1Week: 0 }), /down 2 places.*Score unchanged/);
            assert.match(rankMovement({ ...row, rankChange1Week: 1, scoreChange1Week: null }), /up 1 place.*Score change unavailable/);
        });
        await runClarityQA({ setupContext, runCheck, assertNoOverflow, base, output });
    }
    if (process.argv.includes('--clarity-only')) {
        assert.deepEqual(report.errors, []);
        assert.deepEqual(report.failures, []);
        await writeFile(`${output}/clarity-summary.json`, JSON.stringify(report, null, 2));
        await browser.close();
        process.exit(0);
    }
    if (process.argv.includes('--discover-audit-only')) {
        await runCheck('Discover descriptions and macro dates with an empty watchlist', async () => {
            const { page, context, requests } = await setupContext({ width: 1280, theme: 'light', seedGuest: false });
            try {
                await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'domcontentloaded' });
                await page.getByText('How this list is built', { exact: true }).click();
                await page.getByText(/Stocks with unconfirmed quality can still rank/).waitFor();
                await page.getByRole('tab', { name: 'Early trends' }).click();
                await page.getByText('How early trends are found', { exact: true }).click();
                await page.getByText(/^Both stages require .*up to 6% above the 50-day average/).waitFor();
                await page.getByRole('tab', { name: 'Stock Picker' }).click();
                await page.getByText(/of \d+ Trending stocks? selected/).waitFor();
                await page.getByRole('tab', { name: 'Calendar' }).click();
                await page.getByText(/Add stocks to your watchlist/).waitFor();
                await page.getByRole('button', { name: 'Macro', exact: true }).click();
                await page.getByRole('button', { name: /FOMC Rate Decision/ }).waitFor();
                assert.ok(requests.some(request => request.path === '/api/research/calendar' && request.body === '[]'));
            } finally { await context.close(); }
        });
        assert.deepEqual(report.errors, []);
        assert.deepEqual(report.failures, []);
        await browser.close();
        process.exit(0);
    }
    if (process.argv.includes('--picker-basket-only')) {
        await runCheck('Weekend baskets wait for a new session and survive a delayed legacy update', async () => {
            const { addPickerRun, createPickerRun, resolvePickerRuns, resolvePickerSessionRun } = loadTs('src/lib/research/picker.ts');
            const { loadPickerRuns, updatePickerRuns } = loadTs('src/lib/research/picker-client.ts');
            const config = { horizon: '1D', riskProfile: 'balanced', minimumScore: 60, pickCount: 3, maximumPerSector: 2, excludeSavedSymbols: false };
            const pick = { symbol: 'CAT', name: 'Caterpillar', price: 100, discoveryScore: 70, risk: 'low', category: 'momentum only', sector: 'Industrials', policyAdjustment: 0 };
            const legacy = createPickerRun('2026-12-04T17:00:00Z', '2026-12-04T16:00:00Z', config, [pick], { benchmarkEntryPrice: 500 });
            const modern = createPickerRun('2026-12-05T17:00:00Z', '2026-12-04T16:00:00Z', config, [pick],
                { entrySessionDate: '2026-12-04', benchmarkEntryPrice: 500 });
            const series = prices => ({ provenance: { currency: 'USD' }, points: Object.entries(prices).map(([time, close]) => ({ time, close })) });
            const charts = new Map([
                ['CAT', series({ '2026-12-04': 100, '2026-12-07': 110, '2026-12-08': 130 })],
                ['VOO', series({ '2026-12-04': 500, '2026-12-07': 505, '2026-12-08': 510 })],
            ]);
            assert.equal(resolvePickerSessionRun(modern, charts, '2026-12-06T19:00:00Z'), modern);
            const resolved = resolvePickerSessionRun(modern, charts, '2026-12-10T17:00:00Z');
            assert.equal(resolved.benchmark.outcome.price, 505);
            assert.equal(resolved.picks[0].outcome.price, 110);
            assert.match(resolved.picks[0].outcome.observedAt, /^2026-12-07/);

            const descriptors = ['navigator', 'localStorage'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
            let stored = JSON.stringify([legacy]);
            let pendingLock = Promise.resolve();
            Object.defineProperty(globalThis, 'localStorage', { configurable: true,
                value: { getItem: () => stored, setItem: (_key, value) => { stored = value; } } });
            Object.defineProperty(globalThis, 'navigator', { configurable: true,
                value: { locks: { request: (_key, callback) => { pendingLock = pendingLock.then(callback); return pendingLock; } } } });
            try {
                const delayed = Promise.withResolvers();
                const legacyRefresh = delayed.promise.then(() => updatePickerRuns(current =>
                    resolvePickerRuns(current, new Map([['CAT', 150], ['VOO', 520]]), '2026-12-10T17:00:00Z'), () => true));
                await updatePickerRuns(current => addPickerRun(current, resolved), () => true);
                delayed.resolve();
                await legacyRefresh;
                const [savedModern, savedLegacy] = loadPickerRuns();
                assert.deepEqual(savedModern.picks[0].outcome, resolved.picks[0].outcome);
                assert.equal(savedLegacy.picks[0].outcome.price, 150);
            } finally {
                for (const [key, descriptor] of descriptors) {
                    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
                    else delete globalThis[key];
                }
            }
        });
        await runCheck('Picker basket export keeps recorded values and represents absent inputs', () => {
            const { buildPickerBasketExport } = loadTs('src/lib/research/picker-client.ts');
            const run = {
                createdAt: '2026-11-24T02:00:00.000Z',
                discoveryGeneratedAt: '2026-11-24T01:00:00.000Z',
                config: { horizon: '1D', riskProfile: 'balanced', minimumScore: 60, pickCount: 3, maximumPerSector: 10, excludeSavedSymbols: false },
                strategy: null,
                benchmark: { symbol: 'VOO', entryPrice: null, outcome: null },
                picks: [{
                    symbol: 'BRK.B', name: 'Example | Co.\n<test>', sector: 'Industrials', price: 21.375,
                    discoveryScore: 80, risk: 'low', category: 'quality compounder', policyAdjustment: 0,
                    outcome: { price: 21.375, observedAt: '2026-11-25T02:00:00.000Z' },
                }, {
                    symbol: 'CAT', name: '', sector: 'Industrials', price: 34.2,
                    discoveryScore: 71, risk: 'moderate', category: 'unconfirmed', policyAdjustment: -2.5, outcome: null,
                }],
            };
            const { filename, markdown } = buildPickerBasketExport(run, fixtureTime.toISOString());
            assert.equal(filename, 'signal-paper-basket-2026-11-24T02-00-00-000Z.md');
            assert.ok(markdown.includes('Browser-local snapshot exported 2026-11-26T02:00:00.000Z. Prices are in USD.'));
            assert.ok(markdown.includes('- Measure at: 2026-11-25T02:00:00.000Z'));
            assert.ok(markdown.includes('- Per sector: No cap'));
            assert.ok(markdown.includes('- Entry price: Unavailable\n- Horizon price: Unavailable\n- Horizon observation: Unavailable'));
            assert.deepEqual(markdown.split('\n').filter(line => /^\| \d+/.test(line)), [
                '| 1 | BRK.B | Example \\| Co. \\<test\\> | Industrials | 21.375 | 80 | low | quality compounder | 0 | 21.375 | 2026-11-25T02:00:00.000Z |',
                '| 2 | CAT | Unavailable | Industrials | 34.2 | 71 | moderate | unconfirmed | -2.5 | Unavailable | Unavailable |',
            ]);
        });

        for (const [width, theme] of [[1280, 'light'], [375, 'dark']]) {
            await runCheck(`Picker basket download after shortlist changes and reload ${width}px ${theme}`, async () => {
                const { page, context, requests } = await setupContext({ width, theme });
                const storageKey = 'signal-picker-runs-v1';
                const recorded = () => page.evaluate(key => localStorage.getItem(key), storageKey);
                try {
                    await page.goto(`${base}/v9?view=discover&discover=picker`, { waitUntil: 'domcontentloaded', timeout: 60000 });
                    const baskets = page.getByRole('region', { name: 'Paper baskets' });
                    await baskets.getByText('No paper basket yet.').waitFor();
                    assert.equal(await baskets.getByRole('button', { name: 'Download Markdown' }).count(), 0);
                    const shortlist = page.getByRole('region', { name: 'Picker shortlist' });
                    const readButtons = shortlist.getByRole('button', { name: /^Read / });
                    await readButtons.last().waitFor();
                    await page.getByLabel('Measure over').selectOption('1D');
                    await page.getByLabel('Minimum score').selectOption('70');
                    await page.getByLabel('Picks').selectOption('3');
                    assert.equal(await readButtons.count(), 3);
                    await shortlist.getByRole('button', { name: 'Start paper basket' }).click();
                    await shortlist.getByText(/Paper basket started with 3 stocks/).waitFor();
                    const originalStorage = await recorded();
                    const [run] = JSON.parse(originalStorage);
                    assert.deepEqual(run.picks.map(pick => pick.symbol), ['AAPL', 'LLY', 'NVDA']);
                    assert.equal(run.entrySessionDate, dayOffset(-2));
                    assert.deepEqual(run.picks.map(pick => pick.price), [231, 819.5, 430]);

                    await page.reload({ waitUntil: 'networkidle', timeout: 60000 });
                    await shortlist.getByRole('button', { name: /^Read CAT,/ }).waitFor();
                    assert.equal(await page.getByLabel('Minimum score').inputValue(), '60');
                    const basket = baskets.locator('details');
                    await basket.locator('summary').click();
                    await basket.getByText('$231.00', { exact: false }).waitFor();
                    await assertNoOverflow(page, 'paper basket download');
                    const button = basket.getByRole('button', { name: 'Download Markdown' });
                    await button.focus();
                    const requestCount = requests.length;
                    const downloadReady = page.waitForEvent('download');
                    await page.keyboard.press('Enter');
                    const download = await downloadReady;
                    const markdown = await readFile(await download.path(), 'utf8');
                    assert.equal(download.suggestedFilename(), `signal-paper-basket-${run.createdAt.replace(/[:.]/g, '-')}.md`);
                    assert.match(markdown, /Browser-local snapshot exported 2026-11-26T\S+Z\./);
                    assert.ok(markdown.includes(`- Started: ${run.createdAt}\n- Source scan: ${run.discoveryGeneratedAt}`));
                    assert.ok(markdown.includes('- Minimum score: 70\n- Target picks: 3'));
                    assert.ok(markdown.includes('- Entry price: 512.4\n- Horizon price: Unavailable'));
                    const picks = markdown.split('\n').filter(line => /^\| \d+/.test(line)).map(line => line.split(' | '));
                    assert.deepEqual(picks.map(columns => [columns[1], Number(columns[4])]), run.picks.map(pick => [pick.symbol, pick.price]));
                    assert.ok(picks.every(columns => columns[9] === 'Unavailable' && columns[10] === 'Unavailable |'));
                    assert.equal(await recorded(), originalStorage);
                    assert.deepEqual(requests.slice(requestCount), []);
                    assert.deepEqual(requests.filter(request => request.method !== 'GET' && request.path !== '/api/research/quotes'), []);

                    // Reopen after a one-day basket's deadline. Later candles must not set its result.
                    await page.clock.setSystemTime(new Date('2026-12-02T10:00:00.000Z'));
                    await page.reload({ waitUntil: 'domcontentloaded' });
                    await baskets.getByText(/Resolved/).waitFor();
                    const [resolved] = JSON.parse(await recorded());
                    assert.deepEqual(resolved.picks.map(pick => pick.outcome.price), [236, 824.5, 435]);
                    assert.ok([...resolved.picks, resolved.benchmark].every(item => item.outcome.observedAt.slice(0, 10) === dayOffset(-1)));
                } finally { await context.close(); }
            });
        }
        await writeFile(`${output}/picker-basket-summary.json`, JSON.stringify(report, null, 2));
        assert.deepEqual(report.errors, []);
        assert.deepEqual(report.failures, []);
        await browser.close();
        process.exit(0);
    }
    if (process.argv.includes('--picker-audit-only')) {
        for (const width of scanWidths) {
            for (const theme of ['light', 'dark']) {
                await runCheck(`Picker rule audit ${width}px ${theme}`, async () => {
                    const fixture = structuredClone(discoveryFixture);
                    Object.assign(fixture.data.contenders[0], {
                        qualityScore: null,
                        valuation: { guardrail: 'unavailable', gap: 'split-coverage-unavailable', priceEarnings: null, priceSales: null, freeCashFlowYieldPercent: null },
                    });
                    const { page, context, requests } = await setupContext({
                        width, theme, discoveryHandler: route => route.fulfill({ json: fixture }),
                    });
                    try {
                        await page.goto(`${base}/v9?view=discover&discover=picker`, { waitUntil: 'domcontentloaded', timeout: 60000 });
                        const shortlist = page.getByRole('region', { name: 'Picker shortlist' });
                        const readButtons = shortlist.getByRole('button', { name: /^Read / });
                        const selectedSymbols = () => readButtons.evaluateAll(buttons => buttons.map(button => button.getAttribute('aria-label').split(/[ ,]/)[1]));
                        await readButtons.last().waitFor({ timeout: 45000 });
                        assert.deepEqual(await selectedSymbols(), ['AAPL', 'LLY', 'NVDA', 'CAT', 'COST']);
                        assert.doesNotMatch(await shortlist.innerText(), /current setup|Watch setup/i);
                        assert.doesNotMatch(await readButtons.first().innerText(), /Discovery score of at least 60/);
                        const aaplAudit = shortlist.getByText('Why AAPL was picked', { exact: true });
                        await aaplAudit.press('Enter');
                        assert.match(await aaplAudit.locator('..').innerText(), /Discovery score of at least 60.*Passed.*Per-sector limit \(2\)/s);
                        await aaplAudit.press('Enter');

                        await page.getByLabel('Risk profile').selectOption('conservative');
                        await page.getByLabel('Skip saved securities').check();
                        assert.deepEqual(await selectedSymbols(), ['LLY', 'COST']);
                        const cost = readButtons.last();
                        assert.match(await cost.innerText(), /Low risk.*Quality unavailable.*Valuation unavailable.*Split history.*Could not verify · Conservative profile/s);
                        assert.doesNotMatch(await cost.innerText(), /Score 73/);
                        assert.doesNotMatch(await cost.innerText(), /Matched[^\n]*Conservative profile/);
                        assert.match(await shortlist.innerText(), /Outside conservative risk or valuation profile \(2\).*Already in the Research watchlist \(1\)/s);
                        await cost.screenshot({ path: `${output}/picker-match-${width}-${theme}.png` });
                        const selected = shortlist.getByText('Why COST was picked', { exact: true });
                        await selected.focus();
                        await page.keyboard.press('Enter');
                        const selectedDetails = selected.locator('..');
                        await selectedDetails.getByText('Missing input', { exact: true }).waitFor();
                        assert.deepEqual(await selectedDetails.locator('dd').allTextContents(), ['Passed', 'Passed', 'Missing input', 'Passed', 'Passed', 'Passed', 'Passed']);
                        await selectedDetails.getByText('Evidence unavailable for business quality and valuation.').waitFor();
                        await assertNoOverflow(page, 'selected Picker rule audit');
                        await selectedDetails.evaluate(element => element.scrollIntoView({ block: 'center' }));
                        await selectedDetails.screenshot({ path: `${output}/picker-audit-selected-${width}-${theme}.png` });

                        await shortlist.getByText('Why other stocks were left out', { exact: true }).click();
                        const excluded = shortlist.getByText('Rule audit for NVDA', { exact: true });
                        await excluded.click();
                        const excludedDetails = excluded.locator('..');
                        assert.deepEqual(await excludedDetails.locator('dd').allTextContents(), ['Passed', 'Passed', 'Failed', 'Not evaluated', 'Not evaluated', 'Not evaluated', 'Not evaluated']);
                        await assertNoOverflow(page, 'excluded Picker rule audit');
                        await excludedDetails.evaluate(element => element.scrollIntoView({ block: 'center' }));
                        await excludedDetails.screenshot({ path: `${output}/picker-audit-excluded-${width}-${theme}.png` });

                        await page.getByLabel('Minimum score').selectOption('80');
                        assert.deepEqual(await selectedSymbols(), ['LLY']);
                        const llyAudit = shortlist.getByText('Why LLY was picked', { exact: true });
                        await llyAudit.press('Enter');
                        assert.match(await llyAudit.locator('..').innerText(), /Discovery score of at least 80/);
                        const cutoff = shortlist.getByText('Rule audit for COST', { exact: true });
                        await cutoff.click();
                        assert.deepEqual(await cutoff.locator('..').locator('dd').allTextContents(), ['Passed', 'Passed', 'Missing input', 'Failed', 'Not evaluated', 'Not evaluated', 'Not evaluated']);
                        assert.equal(requests.filter(request => request.path === '/api/research/discovery' && request.method === 'GET').length, 1);
                        // The desktop sidebar reads its saved AAPL quote independently of the Picker.
                        const posts = requests.filter(request => request.method !== 'GET');
                        assert.deepEqual(posts.map(({ method, path }) => [method, path]),
                            width >= 861 ? [['POST', '/api/research/quotes']] : []);
                        if (posts.length) assert.deepEqual(JSON.parse(posts[0].body), [{ symbol: 'AAPL', market: 'US' }]);
                    } finally { await context.close(); }
                });
            }
        }
        await runCheck('Picker rule audit distinguishes an unavailable watchlist from an empty watchlist', async () => {
            const { page, context } = await setupContext({ width: 1280, theme: 'light', owner: true });
            const watchlist = Promise.withResolvers();
            try {
                await page.route('**/api/research/watchlist', async route => {
                    await watchlist.promise;
                    await route.fulfill({ json: { success: true, data: [], archivedSymbols: [] } });
                });
                await page.goto(`${base}/v9?view=discover&discover=picker`, { waitUntil: 'domcontentloaded', timeout: 60000 });
                const shortlist = page.getByRole('region', { name: 'Picker shortlist' });
                const audit = shortlist.getByText('Why AAPL was picked', { exact: true });
                await audit.waitFor({ timeout: 45000 });
                await page.getByLabel('Skip saved securities').check();
                await audit.click();
                const savedStatus = audit.locator('..').getByText('Skip saved securities', { exact: true }).locator('..').locator('dd');
                await savedStatus.filter({ hasText: /^Missing input$/ }).waitFor();
                watchlist.resolve();
                await savedStatus.filter({ hasText: /^Passed$/ }).waitFor();
            } finally {
                watchlist.resolve();
                await context.close();
            }
        });
        await writeFile(`${output}/picker-audit-summary.json`, JSON.stringify(report, null, 2));
        assert.deepEqual(report.errors, []);
        assert.deepEqual(report.failures, []);
        await browser.close();
        process.exit(0);
    }
    if (process.argv.includes('--refresh-only')) {
        for (const tab of ['trending', 'early']) {
            await runCheck(`Comparison keeps its scan until reopened (${tab})`, async () => {
                const { page, context } = await setupContext({ width: 1280, theme: 'light' });
                const refresh = Promise.withResolvers();
                try {
                    await page.goto(`${base}/v9?view=discover&discover=${tab}`, { waitUntil: 'networkidle' });
                    const hideSaved = page.getByRole('button', { name: 'Hide saved stocks' });
                    await hideSaved.click();
                    const newer = structuredClone(discoveryFixture);
                    newer.data.generatedAt = '2026-11-27T02:00:00.000Z';
                    const rows = tab === 'trending' ? newer.data.candidates : newer.data.emergingCandidates;
                    rows.find(row => row.symbol === 'LLY').momentum3MonthPercent = 22.2;
                    rows.push(makeDiscoveryRow({ discoveryScore: 75, earlyTrendStage: 'confirmed' }));
                    const ranks = rows => rows.map(({ symbol, sector, risk }, i) => ({ symbol, sector, risk, rank: i + 1 }));
                    newer.data.rankHistory.unshift({ generatedAt: discoveryFixture.data.generatedAt,
                        candidates: ranks(discoveryFixture.data.candidates), earlyCandidates: ranks(discoveryFixture.data.emergingCandidates),
                        checkedCandidates: newer.data.rankHistory[0].checkedCandidates });
                    await page.route('**/api/research/discovery', async route => {
                        await refresh.promise;
                        await route.fulfill({ json: newer });
                    });
                    await page.getByRole('button', { name: 'Check for a newer scan' }).click();
                    await page.getByText('Checking for a newer scan…').waitFor();
                    const open = page.getByRole('button', { name: 'Compare candidates' });
                    await open.click();
                    const dialog = page.getByRole('dialog', { name: 'Compare candidates' });
                    const first = dialog.getByLabel('First candidate');
                    const second = dialog.getByLabel('Second candidate');
                    const trend = dialog.getByRole('row', { name: /^3M trend/ }).getByRole('cell').first();
                    const history = dialog.getByRole('table', { name: 'Rank history' }).locator('tbody tr').first();
                    async function checkReading(date, momentum, earlierRank) {
                        assert.equal(await first.inputValue(), 'LLY');
                        assert.equal(await trend.innerText(), momentum);
                        assert.equal(await history.getByRole('cell').first().innerText(), earlierRank);
                        assert.equal(await dialog.locator('header time').innerText(), date);
                    }
                    await checkReading('26 Nov 2026, 02:00 UTC', '+18.4%', 'Checked but unranked');
                    refresh.resolve();
                    await page.getByText('Showing a newer scan.').waitFor();
                    await checkReading('26 Nov 2026, 02:00 UTC', '+18.4%', 'Checked but unranked');
                    assert.equal(await second.inputValue(), 'NVDA');
                    assert.equal(await first.getByRole('option', { name: /^MSFT/ }).count(), 0);
                    await dialog.getByRole('button', { name: 'Save NVDA' }).click();
                    await dialog.getByRole('button', { name: 'NVDA saved' }).waitFor();
                    await dialog.getByRole('button', { name: 'Return to scan' }).click();
                    assert.equal(await hideSaved.getAttribute('aria-pressed'), 'true');
                    await open.click();
                    await checkReading('27 Nov 2026, 02:00 UTC', '+22.2%', tab === 'trending' ? '#2' : '#1');
                    assert.equal(await first.getByRole('option', { name: /^NVDA/ }).count(), 0);
                    await second.selectOption('MSFT');
                    assert.equal(await second.inputValue(), 'MSFT');
                } finally {
                    refresh.resolve();
                    await context.close();
                }
            });
        }
        for (const width of [1280, 768, 375]) {
            await runCheck(`V9-E65 scan refresh lifecycle ${width}px`, async () => {
                const pending = [];
                const ctx = await setupContext({ width, theme: 'light', delayedDiscoveryJsonAt: 9, discoveryHandler: route => new Promise(resolve => pending.push({ route, resolve })) });
                const { page, requests } = ctx;
                const requestCount = () => requests.filter(r => r.path === '/api/research/discovery').length;
                const waitRequest = async count => {
                    const deadline = Date.now() + 12000;
                    while (pending.length < count && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25));
                    assert.ok(pending.length >= count, `Expected discovery request ${count}`);
                    assert.equal(requestCount(), count);
                };
                const respond = async (index, response) => {
                    const item = pending[index];
                    try { await item.route.fulfill(response); } catch (error) {
                        if (!/closed|handled|aborted/i.test(String(error))) throw error;
                    } finally { item.resolve(); }
                };
                const scan = (date, symbol = 'AAPL') => {
                    const fixture = structuredClone(discoveryFixture);
                    fixture.data.generatedAt = date;
                    fixture.data.candidates[0].symbol = symbol;
                    fixture.data.candidates[0].ownership = null;
                    fixture.data.candidates[0].catalyst = null;
                    fixture.data.candidates[0].nextEarnings = null;
                    return fixture;
                };
                try {
                    await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'domcontentloaded' });
                    await waitRequest(1);
                    await page.getByRole('status').filter({ hasText: /scan/i }).waitFor();
                    assert.equal(await page.getByTestId('research-trending').count(), 0);
                    await respond(0, { status: 503, json: { success: false, error: 'Fixture scan unavailable' } });
                    await page.getByText('No completed scan is available.').waitFor();
                    await page.getByRole('alert').filter({ hasText: /Fixture scan unavailable/ }).waitFor();
                    await page.getByRole('button', { name: /Retry scan/i }).click();
                    await waitRequest(2);
                    await respond(1, { json: scan('2026-11-26T02:00:00.000Z') });
                    const list = page.getByTestId('research-trending');
                    await list.getByTestId('discover-peek-AAPL').waitFor();
                    const initialDate = await page.locator('#discover time[datetime]').first().getAttribute('datetime');
                    assert.equal(initialDate, '2026-11-26T02:00:00.000Z');
                    await list.getByTitle('Latest listed holder report 2026-09-30').first().waitFor();
                    const refresh = page.getByRole('button', { name: 'Check for a newer scan' });
                    await refresh.click();
                    await waitRequest(3);
                    assert.equal(await refresh.isDisabled(), true);
                    await page.getByText('Checking for a newer scan…').waitFor();
                    await list.getByTestId('discover-peek-AAPL').waitFor();
                    await list.getByText('Holder filings unavailable', { exact: true }).first().waitFor();
                    await assertNoOverflow(page, `refresh-pending-${width}`);
                    await respond(2, { json: scan('2026-11-26T02:00:00.000Z') });
                    await page.getByText(/unchanged|no newer scan/i).first().waitFor();
                    assert.equal(await page.locator('#discover time[datetime]').first().getAttribute('datetime'), initialDate);
                    await list.getByTitle('Latest listed holder report 2026-09-30').first().waitFor();
                    await refresh.click();
                    await waitRequest(4);
                    await respond(3, { json: scan('2026-11-25T02:00:00.000Z', 'OLDER') });
                    await page.getByText(/unchanged|no newer scan/i).first().waitFor();
                    assert.equal(await list.getByTestId('discover-peek-OLDER').count(), 0);
                    await refresh.click();
                    await waitRequest(5);
                    await respond(4, { json: scan('2026-11-27T02:00:00.000Z', 'NEWER') });
                    await list.getByTestId('discover-peek-NEWER').waitFor();
                    await page.getByText('Showing a newer scan.').waitFor();
                    const newerDate = await page.locator('#discover time[datetime]').first().getAttribute('datetime');
                    assert.equal(newerDate, '2026-11-27T02:00:00.000Z');
                    await refresh.click();
                    await waitRequest(6);
                    await respond(5, { status: 503, json: { success: false, error: 'Fixture refresh failed' } });
                    await page.getByRole('alert').filter({ hasText: /Fixture refresh failed/ }).waitFor();
                    await list.getByTestId('discover-peek-NEWER').waitFor();
                    assert.equal(await page.locator('#discover time[datetime]').first().getAttribute('datetime'), newerDate);
                    await list.getByTitle('Latest listed holder report 2026-09-30').first().waitFor();
                    await assertNoOverflow(page, `refresh-failed-${width}`);
                    await refresh.click();
                    await waitRequest(7);
                    await page.getByRole('tab', { name: 'Alerts', exact: true }).click();
                    await page.getByRole('tab', { name: 'Trending', exact: true }).click();
                    await waitRequest(8);
                    await list.getByTestId('discover-peek-NEWER').waitFor();
                    await respond(7, { json: scan('2026-11-27T02:00:00.000Z', 'NEWER') });
                    await page.getByText('No newer scan is available.').waitFor();
                    await respond(6, { json: scan('2026-11-28T02:00:00.000Z', 'LATE') });
                    assert.equal(await list.getByTestId('discover-peek-LATE').count(), 0, 'Canceled response cannot replace the retained scan');
                    assert.equal(await page.locator('#discover time[datetime]').first().getAttribute('datetime'), newerDate);
                    await refresh.click();
                    await waitRequest(9);
                    await respond(8, { json: scan('2026-11-29T02:00:00.000Z', 'LATEJSON') });
                    await page.waitForFunction(() => window.__pr38LateJson.received);
                    await page.getByRole('tab', { name: 'Alerts', exact: true }).click();
                    await page.waitForFunction(() => window.__pr38LateJson.aborted);
                    await page.getByRole('tab', { name: 'Trending', exact: true }).click();
                    await waitRequest(10);
                    await respond(9, { json: scan('2026-11-27T02:00:00.000Z', 'NEWER') });
                    await page.getByText('No newer scan is available.').waitFor();
                    await page.evaluate(async () => {
                        window.__pr38LateJson.release();
                        await new Promise(resolve => setTimeout(resolve, 0));
                    });
                    assert.equal(await page.evaluate(() => window.__pr38LateJson.returned), true, 'Delayed JSON actually completed');
                    await list.getByTestId('discover-peek-NEWER').waitFor();
                    assert.equal(await list.getByTestId('discover-peek-LATEJSON').count(), 0, 'Late JSON must not replace the completed scan after abort');
                    assert.equal(await page.locator('#discover time[datetime]').first().getAttribute('datetime'), newerDate);
                    const primaryNav = page.getByRole('navigation', { name: 'Primary navigation' });
                    const nav = await primaryNav.isVisible() ? primaryNav : page.getByRole('navigation', { name: 'Mobile navigation' });
                    await nav.getByRole('button', { name: /^Market/ }).click();
                    await nav.getByRole('button', { name: /^Market/ }).and(page.locator('[aria-current="page"]')).waitFor();
                    await nav.getByRole('button', { name: 'Discover', exact: true }).click();
                    await page.waitForURL(/view=discover/, { waitUntil: 'commit' });
                    await waitRequest(11);
                    await page.getByTestId('research-trending').getByTestId('discover-peek-NEWER').waitFor();
                    assert.equal(await page.locator('#discover time[datetime]').first().getAttribute('datetime'), newerDate);
                    await respond(10, { json: scan('2026-11-27T02:00:00.000Z', 'NEWER') });
                    await page.getByText('No newer scan is available.').waitFor();
                } finally {
                    for (const item of pending) item.resolve();
                    await ctx.context.close();
                }
            });
        }
        assert.deepEqual(report.errors, []);
        assert.deepEqual(report.failures, []);
        await writeFile(`${output}/refresh-summary.json`, JSON.stringify(report, null, 2));
        await browser.close();
        process.exit(0);
    }
    if (process.argv.includes('--comparison-only')) {
        for (const width of [1280, 375]) {
            await runCheck(`Comparison footer visibility ${width}px`, async () => {
                const ctx = await setupContext({ width, theme: 'light' });
                try {
                    const { page } = ctx;
                    await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
                    await page.getByRole('button', { name: 'Compare candidates' }).click();
                    const dialog = page.getByRole('dialog');
                    const back = dialog.getByRole('button', { name: 'Return to scan' });
                    await back.waitFor();
                    const bounds = await back.boundingBox();
                    const frame = await dialog.boundingBox();
                    assert.ok(bounds && frame && bounds.y >= frame.y && bounds.y + bounds.height <= frame.y + frame.height, 'Return action is visible on open');
                    await assertNoOverflow(page, `comparison-footer-${width}`);
                    await page.screenshot({ path: `${output}/comparison-footer-${width}.png` });
                    await dialog.evaluate(element => { element.scrollTop = element.scrollHeight; });
                    const scrolled = await back.boundingBox();
                    assert.ok(scrolled && frame && scrolled.y >= frame.y && scrolled.y + scrolled.height <= frame.y + frame.height, 'Return action remains visible after scrolling');
                    const lastHistory = await dialog.getByRole('table', { name: 'Rank history' }).locator('tbody tr').last().boundingBox();
                    assert.ok(lastHistory && frame && scrolled && lastHistory.y >= frame.y && lastHistory.y + lastHistory.height <= scrolled.y, 'Bottom history is reachable above the footer');
                    await back.click();
                    await dialog.waitFor({ state: 'detached' });
                } finally { await ctx.context.close(); }
            });
        }
        assert.equal(report.errors.length, 0, `Browser errors: ${report.errors.join(' | ')}`);
        assert.equal(report.failures.length, 0, `QA failures: ${report.failures.map(f => f.name).join(', ')}`);
        await writeFile(`${output}/comparison-summary.json`, JSON.stringify(report, null, 2));
        await browser.close();
        process.exit(0);
    }
    if (!process.argv.includes('--quality-only')) {
    if (!process.argv.includes('--continuity-only')) await runCheck('V9-E63 hidden contender matches retain scan rank and visible comparison scope', async () => {
        const ctx = await setupContext({ width: 1280, theme: 'light', partialScan: true });
        try {
            const { page } = ctx;
            await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            const filterBar = page.getByTestId('discover-filter-bar');
            const list = page.getByTestId('research-trending');
            const sector = filterBar.getByLabel('Filter by sector');
            const reveal = page.getByRole('button', { name: 'Show 1 matching contender', exact: true });
            const cost = page.getByRole('button', { name: 'Read COST, Costco Wholesale, rank 5' });
            await sector.selectOption('Consumer Defensive');
            await page.getByText('No leaders match the current view.').waitFor();
            assert.equal(await cost.count(), 0);
            await reveal.click();
            await cost.waitFor();
            assert.equal(await list.locator('li[data-group]').count(), 1);
            assert.equal(await sector.inputValue(), 'Consumer Defensive');
            await page.getByRole('button', { name: 'Hide contenders' }).click();
            await reveal.waitFor();
            await sector.selectOption('all');
            await filterBar.getByRole('button', { name: 'No risk warnings' }).click();
            await reveal.waitFor();
            await list.getByRole('button', { name: /Read AAPL/ }).waitFor();
            await filterBar.getByRole('button', { name: 'Hide saved stocks' }).click();
            const compare = page.getByRole('button', { name: 'Compare candidates' });
            assert.equal(await compare.getAttribute('aria-disabled'), 'true'); // Only LLY is visible.
            await reveal.click();
            await compare.click();
            const dialog = page.getByRole('dialog');
            assert.equal(await dialog.getByLabel('First candidate').inputValue(), 'LLY');
            assert.equal(await dialog.getByLabel('Second candidate').inputValue(), 'COST');
            await dialog.getByRole('button', { name: 'Return to scan' }).click();
            await sector.selectOption('Technology');
            await page.getByText('No candidates in this ranked shortlist match the active filters.').waitFor();
            assert.match(await page.locator('[data-scan-summary]').innerText(), /6\/7\s+Prices scanned/);
            const ring = page.locator('[data-scan-ring="partial"]');
            assert.equal(await ring.getAttribute('aria-hidden'), 'true');
            const arc = await ring.locator('circle').last().getAttribute('stroke-dasharray');
            assert.ok(Math.abs(parseFloat(arc) - 600 / 7) < 0.01, 'The arc tracks scanned prices before filtering');
            await page.getByRole('button', { name: 'Reset filters' }).click();
            assert.equal(await list.locator('li[data-group]').count(), 5);
        } finally { await ctx.context.close(); }
    });
    if (!process.argv.includes('--contenders-only') && !process.argv.includes('--continuity-only')) {
        for (const width of [1280, 768, 375]) {
            await runCheck(`PR-37 rank, universe and stage ordering at ${width}px`, async () => {
                const ctx = await setupContext({ width, theme: 'light', rankUniverseCases: true });
                try {
                    const { page } = ctx;
                    await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
                    if (width === 375) await page.getByRole('button', { name: 'Details', exact: true }).click();
                    const changes = page.getByTestId('discovery-scan-changes');
                    await changes.locator('summary').click();
                    const falling = changes.getByRole('row').filter({ hasText: 'NVDA' });
                    await falling.getByText('Moved down', { exact: true }).waitFor();
                    assert.match(await falling.innerText(), /#2\s+#8/);

                    const coverage = page.locator('details').filter({ has: page.getByText('Scan universe and coverage', { exact: true }) });
                    await coverage.locator('summary').click();
                    const ticker = coverage.getByRole('textbox', { name: 'Check a ticker' });
                    for (const [symbol, expected] of [
                        ['AAPL', /AAPL is ranked #1/i],
                        ['LLY', /LLY is ranked #2.*Early trends #1/i],
                        ['checked', /CHECKED was checked.*Price \$4 is \$1 below the \$5 minimum/i],
                        ['UNAVAILABLE', /Ranking data unavailable for UNAVAILABLE.*Price or trading inputs/i],
                        ['OUTSIDE', /OUTSIDE is outside this scan.s universe/i],
                    ]) {
                        await ticker.fill(symbol);
                        assert.match(await coverage.getByRole('status').innerText(), expected);
                    }
                    const filters = page.getByTestId('discover-filter-bar');
                    await filters.getByLabel('Filter by sector').selectOption('Consumer Defensive');
                    await page.getByText(/0 matching leaders?\s*·\s*1 matching contenders?/i).waitFor();
                    await ticker.fill('COST');
                    assert.match(await coverage.getByRole('status').innerText(), /COST is ranked #9/i);
                    assert.equal(await page.getByRole('button', { name: /Read COST/ }).count(), 0);
                    await page.getByRole('button', { name: 'Show 1 matching contender', exact: true }).click();
                    await page.getByRole('button', { name: /Read COST/ }).waitFor();
                    await filters.getByLabel('Filter by sector').selectOption('Healthcare');
                    await page.getByText(/1 matching leaders?\s*·\s*0 matching contenders?/i).waitFor();
                    if (width === 375) {
                        await filters.getByRole('button', { name: /^Filters/ }).click();
                        await filters.getByRole('checkbox', { name: 'No risk warnings' }).check();
                        await filters.getByRole('button', { name: 'Apply filters' }).click();
                    } else await filters.getByRole('button', { name: 'No risk warnings' }).click();
                    await page.getByText(/0 matching leaders?\s*·\s*0 matching contenders?/i).waitFor();
                    await page.getByText('No candidates in this ranked shortlist match the active filters.').waitFor();
                    await assertNoOverflow(page, `pr37-trending-${width}`);
                    await page.screenshot({ path: `${output}/pr37-trending-${width}.png` });

                    await page.getByRole('tab', { name: 'Early trends', exact: true }).click();
                    if (width === 375) await page.getByRole('button', { name: 'Details', exact: true }).click();
                    await page.getByText(/Early uptrend ranks first, then Uptrend/).waitFor();
                    const early = page.getByTestId('research-early-trends');
                    assert.doesNotMatch(await early.innerText(), /pts below the .* stage limit/);
                    for (const [ticker, margin] of [['LLY', '3.1 pts below the 6% stage limit'], ['NVDA', '3.9 pts below the 12% stage limit']]) {
                        await early.getByTestId('discover-peek-' + ticker).click();
                        await page.getByTestId('discover-quick-peek-drawer').getByText(margin, { exact: true }).waitFor();
                        await page.keyboard.press('Escape');
                    }
                    const symbols = await early.locator('li[data-stage]').evaluateAll(rows => rows.map(row => row.querySelector('[data-testid^="discover-peek-"]')?.getAttribute('data-testid')));
                    assert.deepEqual(symbols, ['discover-peek-LLY', 'discover-peek-NVDA']);
                    assert.match(await early.innerText(), /60[\s\S]*95/);
                    await assertNoOverflow(page, `pr37-early-${width}`);
                    await page.screenshot({ path: `${output}/pr37-early-${width}.png` });
                } finally { await ctx.context.close(); }
            });
        }
    }
    if (!process.argv.includes('--contenders-only')) await checkResearchContinuity();
    if (process.argv.includes('--contenders-only') || process.argv.includes('--continuity-only')) {
        assert.deepEqual(report.failures, []);
        assert.deepEqual(report.errors, []);
        if (process.argv.includes('--continuity-only')) await writeFile(`${output}/continuity-summary.json`, JSON.stringify(report, null, 2));
        await browser.close();
        process.exit(0);
    }
    for (const width of [375, 768, 1280]) for (const theme of ['light', 'dark']) {
        await runCheck(`Daily trading warnings and assessment conditions ${width}px ${theme}`, async () => {
            const fixture = structuredClone(discoveryFixture);
            const { data } = fixture;
            Object.assign(data.candidates[0], { riskMissingChecks: [], momentum3MonthAvailable: true, momentum6MonthAvailable: true });
            data.dailyChanges = {
                date: '2026-11-25', previousDate: '2026-11-24', comparison: data.scanComparison,
                warningHistory: [{ symbol: 'AAPL', warnings: [{ key: 'distanceFromMa50Percent', status: 'resolved', sessions: 2 }] }],
            };
            const { page, context } = await setupContext({ width, theme, discoveryHandler: route => route.fulfill({ json: fixture }) });
            try {
                await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
                if (width === 375) await page.getByRole('button', { name: 'Details', exact: true }).click();
                const daily = page.getByTestId('discovery-daily-changes');
                await daily.locator('summary').press('Enter');
                assert.match(await daily.innerText(), /2026-11-24 to 2026-11-25.*AAPL · Resolved · 2 observed sessions before resolution/s);
                assert.match(await daily.innerText(), /Missing checks or listing history/);
                await assertNoOverflow(page, 'Daily changes');
                await daily.screenshot({ path: `${output}/daily-${width}-${theme}.png` });
                await page.getByTestId('discover-peek-AAPL').press('Enter');
                const drawer = page.getByTestId('discover-quick-peek-drawer');
                const toggle = drawer.getByText('What could change this?', { exact: true });
                await toggle.press('Enter');
                assert.match(await drawer.innerText(), /6M return.*Recovery.*Flag rule/s);
                await assertNoOverflow(page, 'Assessment conditions');
                await toggle.locator('..').screenshot({ path: `${output}/conditions-${width}-${theme}.png` });
                await page.keyboard.press('Escape');
                await drawer.waitFor({ state: 'detached' });
            } finally {
                await context.close();
            }
        });
    }
    await runCheck('V9-E39 dated history and V9-E30 partial evidence on both lists', async () => {
        const ctx = await setupContext({ width: 1280, theme: 'light', partialEvidence: true });
        try {
            const { page } = ctx;
            await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            await page.getByTestId('discover-peek-AAPL').click();
            const drawer = page.getByTestId('discover-quick-peek-drawer');
            const history = drawer.getByRole('table', { name: 'Rank history' });
            assert.equal(await history.locator('tbody tr').count(), 2);
            assert.match(await history.locator('tbody tr').nth(0).innerText(), /#1/);
            assert.match(await history.locator('tbody tr').nth(1).innerText(), /Unknown coverage/);
            await page.keyboard.press('Escape');
            await page.getByRole('button', { name: 'Compare candidates' }).click();
            const dialog = page.getByRole('dialog');
            const rank = dialog.getByRole('table', { name: 'Rank history' });
            assert.match(await rank.locator('tbody tr').nth(0).innerText(), /#1.*Checked but unranked/);
            assert.match(await rank.locator('tbody tr').nth(1).innerText(), /Unknown coverage.*#1/);
            assert.match(await dialog.getByRole('table', { name: 'Candidate comparison' }).getByRole('row', { name: /3M trend/ }).innerText(), /Unavailable.*0\.0%/);
            await dialog.getByLabel('Second candidate').selectOption('NVDA');
            const evidence = dialog.getByRole('table', { name: 'Candidate comparison' });
            for (const label of ['3M trend', '6M trend', 'Quality score']) {
                assert.match(await evidence.locator('tr').filter({ has: page.getByRole('rowheader', { name: `${label} definition`, exact: true }) }).innerText(), /Unavailable/);
            }
            assert.match(await evidence.getByRole('row', { name: /Catalyst/ }).innerText(), /No upcoming earnings date supplied/);
            await dialog.getByRole('button', { name: 'Return to scan' }).click();
            await page.getByRole('tab', { name: 'Early trends', exact: true }).click();
            await page.getByRole('button', { name: 'Compare candidates' }).click();
            await dialog.waitFor();
            const earlyRank = dialog.getByRole('table', { name: 'Rank history' });
            assert.match(await earlyRank.locator('tbody tr').nth(0).innerText(), /Checked but unranked.*#1/);
            assert.match(await earlyRank.locator('tbody tr').nth(1).innerText(), /Unknown coverage/);
            await dialog.getByRole('button', { name: 'Return to scan' }).click();
        } finally { await ctx.context.close(); }
    });
    await runCheck('V9-E39 sparse history is explicit', async () => {
        const ctx = await setupContext({ width: 1280, theme: 'light', sparseHistory: true });
        try {
            await ctx.page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            await ctx.page.getByTestId('discover-peek-AAPL').click();
            await ctx.page.getByTestId('discover-quick-peek-drawer').getByText('No comparable earlier scans.').waitFor();
            await ctx.page.keyboard.press('Escape');
            await ctx.page.getByRole('button', { name: 'Compare candidates' }).click();
            await ctx.page.getByRole('dialog').getByText('No comparable earlier scans.').waitFor();
        } finally { await ctx.context.close(); }
    });
    await runCheck('V9-E30 owner opening is read-only and fewer than two matches disables comparison', async () => {
        const ctx = await setupContext({ width: 1280, theme: 'light', owner: true, ownerSaveFailsOnce: true });
        try {
            const { page, requests } = ctx;
            await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            const before = requests.length;
            await page.getByRole('button', { name: 'Compare candidates' }).click();
            await page.getByRole('dialog').waitFor();
            assert.deepEqual(requests.slice(before).filter(r => r.method !== 'GET' || r.path.includes('/discovery') || r.path.includes('/quote')), []);
            await page.getByRole('dialog').getByRole('button', { name: 'Save LLY' }).click();
            await page.getByRole('dialog').getByRole('alert').waitFor();
            assert.equal(await page.getByRole('dialog').getByLabel('First candidate').inputValue(), 'AAPL');
            assert.equal(await page.getByRole('dialog').getByLabel('Second candidate').inputValue(), 'LLY');
            await page.getByRole('dialog').getByRole('button', { name: 'Save LLY' }).click();
            await page.getByRole('dialog').getByRole('button', { name: 'LLY saved' }).waitFor();
            const writes = requests.slice(before).filter(r => r.method === 'POST' && r.path === '/api/research/watchlist');
            assert.equal(writes.length, 2);
            assert.deepEqual(JSON.parse(writes[0].body), { symbol: 'LLY', market: 'US', companyName: 'Eli Lilly & Co.', saveOnly: true });
            assert.deepEqual(JSON.parse(writes[1].body), JSON.parse(writes[0].body));
            await page.getByRole('dialog').getByRole('button', { name: 'Return to scan' }).click();
            const filters = page.getByTestId('discover-filter-bar');
            await filters.getByRole('button', { name: 'No risk warnings' }).click();
            await filters.getByRole('button', { name: 'Hide saved stocks' }).click();
            assert.equal(await page.getByRole('button', { name: 'Compare candidates' }).getAttribute('aria-disabled'), 'true');
        } finally { await ctx.context.close(); }
    });
    await runCheck('V9-E30/E39 comparison preserves filtered scan and saves only on request', async () => {
        const ctx = await setupContext({ width: 1280, height: 500, theme: 'light' });
        try {
            const { page, requests } = ctx;
            await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            const filters = page.getByTestId('discover-filter-bar');
            await filters.getByRole('button', { name: 'Hide saved stocks' }).click();
            const opener = page.getByRole('button', { name: 'Compare candidates' });
            await opener.scrollIntoViewIfNeeded();
            await opener.evaluate(element => window.scrollTo(0, Math.max(1, element.getBoundingClientRect().top + window.scrollY - 100)));
            const beforeScroll = await page.evaluate(() => window.scrollY);
            assert.ok(beforeScroll > 0, 'Exercise a nonzero scroll position');
            const beforeStorage = await page.evaluate(() => localStorage.getItem('signal.guest-research.v1'));
            const beforeRequests = requests.length;
            await opener.click();
            const dialog = page.getByRole('dialog');
            await dialog.waitFor();
            assert.equal(await page.evaluate(() => localStorage.getItem('signal.guest-research.v1')), beforeStorage, 'Opening comparison must not save');
            assert.deepEqual(requests.slice(beforeRequests).filter(r => r.path.includes('/discovery') || r.path.includes('/quote') || r.method !== 'GET'), [], 'Opening comparison must not fetch or write');
            const first = dialog.getByLabel('First candidate');
            const second = dialog.getByLabel('Second candidate');
            assert.notEqual(await first.inputValue(), await second.inputValue());
            const optionsBefore = await first.locator('option').allTextContents();
            assert.ok(optionsBefore.some(value => value.includes('LLY')) && optionsBefore.some(value => value.includes('NVDA')));
            await dialog.getByRole('button', { name: 'Save LLY' }).click();
            await dialog.getByRole('button', { name: 'LLY saved' }).waitFor();
            const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('signal.guest-research.v1')));
            assert.ok(saved.records.some(row => row.symbol === 'LLY' && row.market === 'US'), 'Explicit save must persist the US listing');
            await dialog.getByRole('button', { name: 'Return to scan' }).click();
            await dialog.waitFor({ state: 'detached' });
            assert.equal(await filters.getByRole('button', { name: 'Hide saved stocks' }).getAttribute('aria-pressed'), 'true');
            assert.equal(await page.getByTestId('research-trending').getByTestId('discover-peek-LLY').count(), 0);
            assert.ok(Math.abs(await page.evaluate(() => window.scrollY) - beforeScroll) <= 2, 'Return must retain scroll position');
            assert.equal(await opener.evaluate(element => document.activeElement === element), true, 'Return restores focus to the opener');
            await opener.click();
            await dialog.waitFor();
            const optionsAfter = await dialog.getByLabel('First candidate').locator('option').allTextContents();
            assert.ok(!optionsAfter.some(value => value.includes('LLY')), 'Saved candidate should leave filtered options after returning');
            await dialog.getByRole('button', { name: 'Return to scan' }).click();
        } finally {
            await ctx.context.close();
        }
    });
    await runCheck('V9-E25 scan changes compare ranked lists, coverage and filters', async () => {
        const ctx = await setupContext({ width: 1280, theme: 'light' });
        try {
            const page = ctx.page;
            await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            const changes = page.getByTestId('discovery-scan-changes');
            await changes.locator('summary').click();
            const row = symbol => changes.getByRole('row').filter({ hasText: symbol });
            await row('AAPL').getByText('Moved up', { exact: true }).waitFor();
            assert.match(await row('AAPL').innerText(), /#3\s+#1/);
            await row('NVDA').getByText('Moved down', { exact: true }).waitFor();
            assert.match(await row('NVDA').innerText(), /#2\s+#3/);
            await row('LLY').getByText('Entered', { exact: true }).waitFor();
            await row('OLD').getByText('Left', { exact: true }).waitFor();
            assert.match(await row('OLD').innerText(), /#1/);
            await row('COST').getByText('Moved up', { exact: true }).waitFor();
            await assertNoOverflow(page, 'scan-changes-1280-light');
            await page.screenshot({ path: `${output}/scan-changes-1280-light.png` });
            assert.equal(await changes.locator('time[datetime="2026-11-25T02:00:00.000Z"]').count(), 1);
            assert.equal(await changes.locator('time[datetime="2026-11-26T02:00:00.000Z"]').count(), 1);
            await page.getByRole('button', { name: /Show .* contenders/ }).click();
            await row('COST').getByText('Moved up', { exact: true }).waitFor();
            await page.getByTestId('discover-filter-bar').getByLabel('Filter by sector').selectOption('Technology');
            await row('LLY').waitFor({ state: 'detached' });
            await row('OLD').waitFor({ state: 'detached' });
            assert.equal(await row('LLY').count(), 0);
            assert.equal(await row('OLD').count(), 0);
            await row('AAPL').waitFor();
            await page.getByTestId('discover-filter-bar').getByRole('button', { name: 'No risk warnings' }).click();
            await row('AAPL').waitFor({ state: 'detached' });
            assert.equal(await row('AAPL').count(), 0);
            await page.getByTestId('discover-filter-bar').getByRole('button', { name: 'Reset' }).click();
            await page.getByTestId('discover-filter-bar').getByRole('button', { name: 'Hide saved stocks' }).click();
            await row('AAPL').waitFor({ state: 'detached' });
            assert.equal(await row('AAPL').count(), 0);
            await page.getByRole('tab', { name: 'Early trends', exact: true }).click();
            await page.getByTestId('research-early-trends').waitFor();
            const earlyChanges = page.getByTestId('discovery-scan-changes');
            await earlyChanges.locator('summary').click();
            await earlyChanges.getByRole('row').filter({ hasText: 'LLY' }).getByText('Entered', { exact: true }).waitFor();
            await earlyChanges.getByRole('row').filter({ hasText: 'OLD' }).getByText('Left', { exact: true }).waitFor();
        } finally { await ctx.context.close(); }
    });

    await runCheck('V9-E25 unknown membership does not claim entry or exit', async () => {
        const ctx = await setupContext({ width: 1280, theme: 'light', unknownMembership: true });
        try {
            await ctx.page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            const changes = ctx.page.getByTestId('discovery-scan-changes');
            await changes.locator('summary').click();
            assert.equal(await changes.getByRole('row').filter({ hasText: 'LLY' }).count(), 0);
            assert.equal(await changes.getByRole('row').filter({ hasText: 'OLD' }).count(), 0);
        } finally { await ctx.context.close(); }
    });

    await runCheck('V9-E25 partial scan does not claim exits', async () => {
        const ctx = await setupContext({ width: 1280, theme: 'light', partialScan: true });
        try {
            await ctx.page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            const changes = ctx.page.getByTestId('discovery-scan-changes');
            await changes.locator('summary').click();
            await changes.getByText('Scan coverage was partial. Exits are hidden.').waitFor();
            assert.equal(await changes.getByRole('row').filter({ hasText: 'Left' }).count(), 0);
            assert.equal(await changes.getByRole('row').filter({ hasText: 'MISSING' }).count(), 0);
        } finally { await ctx.context.close(); }
    });

    await runCheck('V9-E25 first scan does not claim changes', async () => {
        const ctx = await setupContext({ width: 1280, theme: 'light', noScanBaseline: true });
        try {
            await ctx.page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            const changes = ctx.page.getByTestId('discovery-scan-changes');
            await changes.locator('summary').click();
            await changes.getByText('No previous comparable scan is available for this list.').waitFor();
            assert.equal(await changes.getByRole('row').filter({ hasText: /Entered|Moved up|Moved down|Left/ }).count(), 0);
        } finally { await ctx.context.close(); }
    });

    await runCheck('V9-E25 incomplete prior list retains both dates without claims', async () => {
        const ctx = await setupContext({ width: 1280, theme: 'light', incompleteList: true });
        try {
            await ctx.page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            const changes = ctx.page.getByTestId('discovery-scan-changes');
            await changes.locator('summary').click();
            await changes.getByText('The previous scan has incomplete rank or filter data for this list.').waitFor();
            assert.equal(await changes.locator('time[datetime="2026-11-25T02:00:00.000Z"]').count(), 1);
            assert.equal(await changes.locator('time[datetime="2026-11-26T02:00:00.000Z"]').count(), 1);
            assert.equal(await changes.getByRole('row').count(), 0);
        } finally { await ctx.context.close(); }
    });

    // 1. V9-E10 + V9-E11 + V9-E12 Desktop Light (Guest)
    const guestDesktop = await setupContext({ width: 1280, theme: 'light', owner: false });
    await runCheck('V9-E12 Discover header shows the scope of the selected tab', async () => {
        await guestDesktop.page.goto(`${base}/v9?view=discover`, { waitUntil: 'networkidle' });
        const heading = guestDesktop.page.getByRole('heading', { name: 'Discover Ideas', exact: true }).locator('..');
        for (const [tab, scope] of [
            ['Early trends', 'US stock scan'], ['Stock Picker', 'US stocks · Paper baskets'],
            ['Calendar', 'US earnings · Saved reviews and local events'], ['Alerts', 'US and Malaysia watchlists'],
            ['Trending', 'US stock scan'],
        ]) {
            await guestDesktop.page.getByRole('tab', { name: tab, exact: true }).click();
            await heading.getByText(scope, { exact: true }).waitFor();
        }
    });

    await runCheck('V9-E10 Trending filters, Saved badge, rank deltas, and Quick-Peek drawer preserve context & save to watchlist', async () => {
        const page = guestDesktop.page;
        const list = page.getByTestId('research-trending');
        await list.waitFor();

        // Saved badge on AAPL, deltas on AAPL (+4) & LLY (New)
        assert.equal(await list.locator('li[data-group]').first().getByTestId('discover-saved-badge').innerText(), 'Saved');
        const aaplBadges = list.locator('li[data-group]').first().getByTestId('discover-rank-delta');
        await aaplBadges.filter({ hasText: '1W rank ▲ +4' }).waitFor();
        await aaplBadges.filter({ hasText: '1D score ▲ +2 pts' }).waitFor();
        await list.locator('li[data-group]').nth(1).getByTestId('discover-rank-delta').filter({ hasText: 'New' }).waitFor();
        await list.locator('li[data-group]').nth(2).getByTestId('discover-rank-delta').filter({ hasText: '1W rank ▼ -2' }).waitFor();
        assert.equal(await list.locator('li[data-group]').nth(2).getByTestId('discover-rank-delta').filter({ hasText: 'New' }).count(), 0);

        // Filters: Sector, technical flags, Hide saved
        const filterBar = page.getByTestId('discover-filter-bar');
        await filterBar.getByLabel('Filter by sector').selectOption('Technology');
        assert.equal(await list.locator('li[data-group]').count(), 2); // AAPL + NVDA
        await filterBar.getByRole('button', { name: 'No risk warnings' }).click();
        assert.equal(await list.locator('li[data-group]').count(), 1); // AAPL
        await filterBar.getByRole('button', { name: 'Hide saved stocks' }).click();
        await page.getByText('No candidates in this ranked shortlist match the active filters.').waitFor();
        assert.equal(await page.getByRole('button', { name: /Show .*contender/ }).count(), 0);
        await filterBar.getByRole('button', { name: 'Reset' }).click();
        assert.equal(await list.locator('li[data-group]').count(), 4);

        // Quick-Peek Drawer on LLY + Save to watchlist + Escape close preserves filter
        await filterBar.getByRole('button', { name: 'No risk warnings' }).click();
        await page.getByTestId('discover-peek-LLY').click();
        const drawer = page.getByTestId('discover-quick-peek-drawer');
        await drawer.waitFor();
        const drawerText = await drawer.innerText();
        assert.ok(drawerText.includes('$812.00') && drawerText.includes('Earnings') && drawerText.includes('88'), drawerText);
        assert.equal(await drawer.getByTitle(/previous comparable scan/).innerText(), 'New to this list');
        await page.screenshot({ path: `${output}/quick-peek-1280-light.png` });

        await drawer.getByRole('button', { name: 'Save to watchlist' }).click();
        await drawer.getByTestId('quick-peek-saved-badge').waitFor();
        await page.keyboard.press('Escape');
        await drawer.waitFor({ state: 'detached' });

        // Filter still active after closing drawer and LLY now shows Saved badge
        assert.equal(await filterBar.getByRole('button', { name: 'No risk warnings' }).getAttribute('aria-pressed'), 'true');
        assert.equal(await list.locator('li[data-group]').nth(1).getByTestId('discover-saved-badge').innerText(), 'Saved');

        // Open full research from Quick-Peek
        await page.getByTestId('discover-peek-AAPL').click();
        await drawer.waitFor();
        assert.equal(await drawer.getByTitle('1-week rank change').innerText(), '1W rank ▲ +4');
        assert.equal(await drawer.getByTitle('1-day score change').innerText(), '1D score ▲ +2 pts');
        await drawer.getByRole('button', { name: /Open full research/ }).click();
        await page.waitForURL(u => u.searchParams.get('view') === 'research' && u.searchParams.get('ticker') === 'AAPL');
        await page.goto(`${base}/v9?view=discover`, { waitUntil: 'networkidle' });
    });

    await runCheck('V9-E10 Early trends filters, Saved badge, rank delta & Quick-Peek drawer', async () => {
        const page = guestDesktop.page;
        await page.getByRole('tab', { name: 'Early trends', exact: true }).click();
        const early = page.getByTestId('research-early-trends');
        await early.waitFor();
        assert.equal(await early.locator('li[data-stage]').count(), 2);
        await early.locator('li[data-stage]').first().getByTestId('discover-rank-delta').filter({ hasText: 'New' }).waitFor();
        await early.locator('li[data-stage]').nth(1).getByTestId('discover-rank-delta').filter({ hasText: '1W rank ▼ -2' }).waitFor();
        await page.getByTestId('discover-filter-bar').getByRole('button', { name: 'No risk warnings' }).click();
        assert.equal(await early.locator('li[data-stage]').count(), 1);
        assert.equal(await early.locator('li[data-stage]').first().getByTestId('discover-saved-badge').innerText(), 'Saved');
        await page.getByTestId('discover-peek-LLY').click();
        await page.getByTestId('discover-quick-peek-drawer').waitFor();
        await page.keyboard.press('Escape');
        await page.getByTestId('discover-quick-peek-drawer').waitFor({ state: 'detached' });
    });

    await runCheck('V9-E11 Stock Picker shared closing prices, presets & row actions', async () => {
        const page = guestDesktop.page;
        guestDesktop.requests.length = 0;
        await page.getByRole('tab', { name: 'Stock Picker', exact: true }).click();
        const presetsBar = page.getByTestId('picker-presets-bar');
        const toggle = page.getByRole('button', { name: 'Save preset', exact: true }).first();
        await toggle.press('Enter');
        await presetsBar.waitFor();
        assert.equal(await presetsBar.getByLabel('Preset name').evaluate(el => el === document.activeElement), true);
        assert.ok((await presetsBar.innerText()).includes('Saved on this device'));

        // Save preset, change rule, apply preset, reload to confirm persistence, then delete
        await page.getByLabel('Minimum score').selectOption('80');
        await presetsBar.getByLabel('Preset name').fill('High Conviction 80+');
        await presetsBar.getByRole('button', { name: 'Save preset' }).click();
        await page.getByText('Preset saved on this device.').waitFor();
        assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
        assert.equal(await toggle.evaluate(el => el === document.activeElement), true);

        // Save CAT via row action and start a paper basket using daily charts.
        await page.getByLabel('Minimum score').selectOption('70');
        const shortlist = page.getByRole('region', { name: 'Picker shortlist' });
        const catRow = shortlist.locator('ol > li', { hasText: 'CAT' });
        await catRow.getByRole('button', { name: 'Save to Watchlist' }).click();
        await catRow.getByRole('button', { name: 'Saved ✓' }).waitFor();
        const basketStart = guestDesktop.requests.length;
        await shortlist.getByRole('button', { name: 'Start paper basket' }).click();
        await page.getByText(/Paper basket started with/).waitFor();
        const chartCalls = guestDesktop.requests.slice(basketStart).filter(request => request.path.startsWith('/api/research/chart/'));
        assert.ok(chartCalls.some(request => request.path.endsWith('/VOO')));
        assert.ok(chartCalls.some(request => request.path.endsWith('/CAT')));

        // Reload before the measurement deadline without fetching another set of closing prices.
        guestDesktop.requests.length = 0;
        await page.reload({ waitUntil: 'networkidle' });
        await page.getByTestId('picker-presets-bar').getByRole('button', { name: 'High Conviction 80+', exact: true }).click();
        assert.equal(await page.getByLabel('Minimum score').inputValue(), '80');

        // The desktop sidebar hydrates the saved watchlist on reload. The basket must not request its own prices.
        const prices = guestDesktop.requests.filter(r => r.path.startsWith('/api/research/chart/') || r.path.startsWith('/api/research/quote'));
        assert.deepEqual(prices.map(r => [r.method, r.path]), [['POST', '/api/research/quotes']]);
        assert.deepEqual(JSON.parse(prices[0].body), ['AAPL', 'CAT', 'LLY'].map(symbol => ({ symbol, market: 'US' })));

        // Delete preset and test row Open in Research
        await page.getByRole('button', { name: 'Delete preset High Conviction 80+' }).click();
        await page.screenshot({ path: `${output}/picker-1280-light.png` });
        await shortlist.locator('ol > li').first().getByRole('button', { name: 'Open in Research' }).click();
        await page.waitForURL(u => u.searchParams.get('view') === 'research');
        await page.goto(`${base}/v9?view=discover`, { waitUntil: 'networkidle' });
    });

    await runCheck('V9-E12 Calendar filters, session rhythm, weekend shading & local dividend overlay', async () => {
        const page = guestDesktop.page;
        await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
        const grid = page.getByTestId('research-calendar-grid');
        await grid.waitFor();

        const rhythm = await page.getByTestId('calendar-session-rhythm').innerText();
        assert.ok(rhythm.includes('Bursa session · MYT'), `Unexpected session rhythm: ${rhythm}`);
        assert.ok((await grid.locator('[data-weekend="true"]').count()) >= 8, 'Expected weekend headers and day cells');

        // Event-kind filters
        const filters = page.getByTestId('calendar-kind-filters');
        await filters.getByRole('button', { name: 'Macro', exact: true }).click();
        assert.equal(await grid.locator('[data-kind="earnings"]').count(), 0);
        assert.ok((await grid.locator('[data-kind="macro"]').count()) >= 1);
        await filters.getByRole('button', { name: 'All', exact: true }).click();

        // Local dividend overlay (zero extra network requests)
        const reqsBefore = guestDesktop.requests.length;
        await page.getByTestId('calendar-dividend-toggle').click();
        await page.waitForFunction(() => document.querySelectorAll('[data-kind="dividend"]').length >= 1);
        assert.equal(guestDesktop.requests.length, reqsBefore, 'Dividend overlay must not trigger network requests');
        await page.screenshot({ path: `${output}/calendar-1280-light.png` });
    });

    await guestDesktop.context.close();

    // 2. Owner Alerts per-ticker trigger links + Corrupt/Blocked Picker Preset Resilience
    const ownerCtx = await setupContext({ width: 1280, theme: 'light', owner: true, corruptPickerPresets: true, blockPickerPresetWrite: true, seedDividends: 'corrupt' });
    await runCheck('V9-E12 Alerts per-ticker trigger links for US & MY triggers', async () => {
        const page = ownerCtx.page;
        await page.goto(`${base}/v9?view=discover&discover=alerts`, { waitUntil: 'networkidle' });
        await page.getByText(/Your review triggers/).click();
        const aaplLink = page.getByTestId('alert-trigger-link-US-AAPL-aapl-pe');
        const myLink = page.getByTestId('alert-trigger-link-MY-1155-1155-rsi');
        const aaplHref = await aaplLink.getAttribute('href');
        const myHref = await myLink.getAttribute('href');
        const aaplUrl = new URL(aaplHref ?? '', base);
        const myUrl = new URL(myHref ?? '', base);
        assert.equal(aaplUrl.pathname, '/v9');
        assert.equal(aaplUrl.searchParams.get('view'), 'research');
        assert.equal(aaplUrl.searchParams.get('market'), 'US');
        assert.equal(aaplUrl.searchParams.get('ticker'), 'AAPL');
        assert.equal(aaplUrl.searchParams.get('tab'), 'monitoring');
        assert.equal(myUrl.pathname, '/v9');
        assert.equal(myUrl.searchParams.get('view'), 'research');
        assert.equal(myUrl.searchParams.get('market'), 'MY');
        assert.equal(myUrl.searchParams.get('ticker'), '1155');
        assert.equal(myUrl.searchParams.get('tab'), 'monitoring');
        await page.screenshot({ path: `${output}/alerts-1280-light.png` });
    });
    await runCheck('V9-E11 & V9-E12 resilient to corrupt/blocked localStorage', async () => {
        const page = ownerCtx.page;
        await page.getByRole('tab', { name: 'Stock Picker', exact: true }).click();
        await page.getByText(/Saved presets on this device could not be read/).waitFor();
        await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
        await page.getByTestId('calendar-dividend-toggle').click();
        await page.getByText(/Saved dividend and cash-flow data is invalid/).waitFor();
    });
    await ownerCtx.context.close();

    const dualCtx = await setupContext({ width: 1280, theme: 'light', owner: true, dual: true });
    await runCheck('Same-symbol US/MY calendar and alerts preserve listing identity', async () => {
        const { page, requests } = dualCtx;
        const assertBody = path => {
            const request = requests.filter(item => item.path === path && item.method === 'POST').at(-1);
            assert.ok(request, `Missing ${path} POST`);
            const body = JSON.parse(request.body);
            const entries = Array.isArray(body) ? body : body.records;
            assert.ok(Array.isArray(entries), `Unexpected ${path} body: ${request.body}`);
            const us = entries.find(item => item.symbol === 'DUAL' && item.market === 'US');
            const my = entries.find(item => item.symbol === 'DUAL' && item.market === 'MY');
            if (path.endsWith('/calendar')) {
                assert.deepEqual(entries, [{ symbol: 'DUAL', market: 'US', earningsWithinDays: 30,
                    lastReviewedAt: null, reviewAgeDays: null, nextReviewAt: null }]);
            } else {
                assert.ok(us && my, `${path} must contain both listings`);
                assert.equal(us.monitoringRules.structuredTriggers.rules[0].id, 'aapl-pe');
                assert.equal(my.monitoringRules.structuredTriggers.rules[0].id, '1155-rsi');
            }
        };
        await page.goto(`${base}/v9?view=discover`, { waitUntil: 'networkidle' });
        const calendarRequest = page.waitForRequest(req => new URL(req.url()).pathname === '/api/research/calendar' && req.postDataJSON().length > 0);
        await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
        await calendarRequest;
        await page.getByTestId('research-calendar-grid').waitFor();
        assertBody('/api/research/calendar');
        for (const market of ['US', 'MY']) {
            await page.locator(`button:has(time[datetime="${dayOffset(2)}"])`).click();
            const agenda = page.getByRole('region', { name: 'Selected day' });
            await agenda.getByText('Dual US earnings').waitFor();
            await agenda.getByText('Scheduled research review').waitFor();
            await agenda.getByRole('button', { name: `DUAL · ${market}` }).click();
            await page.waitForURL(u => u.searchParams.get('view') === 'research' && u.searchParams.get('ticker') === 'DUAL' && u.searchParams.get('market') === market);
            await chooseResearchSection(page, 'Monitoring rules');
            const rule = market === 'US' ? 'aapl-pe' : '1155-rsi';
            const metric = market === 'US' ? 'price-earnings' : 'rsi14';
            assert.equal(await page.getByLabel(`Metric for rule ${rule}`).inputValue(), metric);
            await page.goto(`${base}/v9?view=discover`, { waitUntil: 'networkidle' });
            await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
        }
        await page.goto(`${base}/v9?view=research&tab=watchlist`, { waitUntil: 'networkidle' });
        await page.getByTestId('watchlist-row').first().waitFor();
        await page.getByTestId('watchlist-triggered-filter').click();
        await page.getByTestId('watchlist-triggered-status').getByText(/Showing stocks/).waitFor();
        assertBody('/api/research/alerts');
        const rows = page.getByTestId('watchlist-row');
        assert.equal(await rows.count(), 1);
        assert.equal(await rows.first().getAttribute('data-market'), 'MY');
        assert.match(await rows.first().innerText(), /Dual MY/);
        await page.getByTestId('attention-trigger').click();
        const popover = page.getByTestId('attention-popover');
        const myAlert = popover.getByRole('link', { name: /Dual MY alert/ });
        const popoverUrl = new URL(await myAlert.getAttribute('href'), base);
        assert.equal(popoverUrl.searchParams.get('market'), 'MY');
        assert.equal(popoverUrl.searchParams.get('tab'), 'monitoring');
        await myAlert.click();
        await page.waitForURL(u => u.searchParams.get('ticker') === 'DUAL' && u.searchParams.get('market') === 'MY');
        await page.getByRole('heading', { name: 'Monitoring rules for DUAL · MY' }).waitFor();
        assert.equal(await page.getByLabel('Metric for rule 1155-rsi').inputValue(), 'rsi14');
        await page.goto(`${base}/v9?view=discover&discover=alerts`, { waitUntil: 'networkidle' });
        assertBody('/api/research/alerts');
        await page.getByText(/Your review triggers/).click();
        const myTrigger = page.getByTestId('alert-trigger-link-MY-DUAL-1155-rsi');
        assert.equal(new URL(await myTrigger.getAttribute('href'), base).searchParams.get('market'), 'MY');
        await myTrigger.click();
        await page.waitForURL(u => u.searchParams.get('ticker') === 'DUAL' && u.searchParams.get('market') === 'MY' && u.searchParams.get('tab') === 'monitoring');
        await page.getByRole('heading', { name: 'Monitoring rules for DUAL · MY' }).waitFor();
        assert.equal(await page.getByLabel('Metric for rule 1155-rsi').inputValue(), 'rsi14');
        await page.goto(`${base}/v9?view=discover&discover=alerts`, { waitUntil: 'networkidle' });
        await page.getByRole('button', { name: 'DUAL (MY)' }).click();
        await page.waitForURL(u => u.searchParams.get('ticker') === 'DUAL' && u.searchParams.get('market') === 'MY');
    });
    await dualCtx.context.close();


    // The expanded sidebar makes 1024px a narrow table container.
    const intermediate = await setupContext({ width: 1024, theme: 'light', owner: false });
    await runCheck('1024px expanded sidebar Trending and Early trends layout', async () => {
        const page = intermediate.page;
        await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
        for (const [name, id] of [['Trending', 'research-trending'], ['Early trends', 'research-early-trends']]) {
            await page.getByRole('tab', { name, exact: true }).click();
            await page.getByTestId(id).waitFor();
            await page.screenshot({ path: `${output}/${id}-1024-light.png` });
            await assertDiscoverLayout(page, id, `${id}-1024-light`);
            await assertNoOverflow(page, `${id}-1024-light`);
        }
    });
    await intermediate.context.close();

    }
    // PR-35: the same evidence is legible in the list, drawer and comparison.
    for (const [width, theme] of [[1280, 'light'], [1280, 'dark'], [768, 'light'], [768, 'dark'], [375, 'light'], [375, 'dark']]) {
        const ctx = await setupContext({ width, theme, screenCases: true });
        await runCheck(`PR-35 screen evidence at ${width}px ${theme}`, async () => {
            const { page } = ctx;
            await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            const list = page.getByTestId('research-trending');
            const aapl = list.getByTestId('discover-peek-AAPL').locator('xpath=ancestor::li[1]');
            assert.match(await aapl.innerText(), /Valuation screen match.*Mixed evidence/i);
            assert.match(await aapl.innerText(), /No warnings\s*5 checks run/i);
            await list.getByTestId('discover-peek-AAPL').click();
            let drawer = page.getByTestId('discover-quick-peek-drawer');
            const valuation = drawer.getByRole('region', { name: 'Valuation context' });
            assert.match(await valuation.innerText(), /Mixed evidence/i);
            assert.match(await valuation.innerText(), /P\/E\s*·\s*17×\s*·\s*Matches/i);
            assert.match(await valuation.innerText(), /P\/S\s*·\s*20×\s*·\s*Conflicts/i);
            assert.match(await valuation.innerText(), /FCF yield\s*·\s*-2%\s*·\s*Conflicts/i);
            assert.match(await valuation.innerText(), /sector.*growth/i);
            const risk = drawer.getByRole('region', { name: 'Trading risk checks' });
            assert.equal(await risk.getByRole('listitem').count(), 5);
            assert.match(await risk.innerText(), /5 of 5 checked · No warnings/i);
            for (const label of ['20-day average volume × latest price', 'Largest one-day move over 60 sessions', '20-day peak volume vs. average', 'Price vs. 50-day average', 'Annualized volatility over 60 sessions']) {
                assert.match(await risk.innerText(), new RegExp(label, 'i'));
            }
            await assertNoOverflow(page, `screen-peek-${width}-${theme}`);
            await page.keyboard.press('Escape');
            await list.getByTestId('discover-peek-LLY').click();
            drawer = page.getByTestId('discover-quick-peek-drawer');
            assert.match(await drawer.getByRole('region', { name: 'Trading risk checks' }).innerText(), /4 of 5 checked · 1 warning.*Missing data/is);
            assert.match(await drawer.getByRole('region', { name: 'Valuation context' }).innerText(), /Partial evidence.*P\/S.*2/is);
            await page.keyboard.press('Escape');
            await list.getByTestId('discover-peek-CAT').click();
            assert.match(await drawer.getByRole('region', { name: 'Score and quality breakdown' }).innerText(), /Total just under 31\.5 → 31 rounded/);
            assert.match(await drawer.getByRole('region', { name: 'Trading risk checks' }).innerText(), /2 warnings/);
            assert.match(await drawer.getByRole('region', { name: 'Valuation context' }).innerText(), /No valuation screen match/);
            await page.keyboard.press('Escape');
            await page.getByRole('button', { name: 'Compare candidates' }).click();
            const dialog = page.getByRole('dialog');
            const table = dialog.getByRole('table', { name: 'Candidate comparison' });
            assert.match(await table.getByRole('row', { name: /^Trading risk checks/ }).innerText(), /No warnings.*4 of 5 checked · 1 warning/is);
            assert.match(await table.getByRole('row', { name: /^Valuation screen/ }).innerText(), /Mixed evidence.*Partial evidence/is);
            await dialog.getByLabel('Second candidate').selectOption('NVDA');
            assert.match(await table.getByRole('row', { name: /^Trading risk checks/ }).getByRole('cell').nth(1).innerText(), /^0 of 5 checks available/i);
            assert.match(await table.getByRole('row', { name: /^Valuation screen/ }).getByRole('cell').nth(1).innerText(), /^Valuation evidence unavailable/i);
            await assertNoOverflow(page, `screens-comparison-${width}-${theme}`);
            await dialog.getByRole('button', { name: 'Return to scan' }).click();
            await page.getByRole('tab', { name: 'Stock Picker', exact: true }).click();
            const picks = page.getByRole('region', { name: 'Picker shortlist' });
            const missing = picks.getByRole('button', { name: /^Read NVDA,/ });
            assert.match(await missing.innerText(), /5 checks missing.*Missing data still added risk points/is);
            assert.doesNotMatch(await missing.innerText(), /Abnormal volume spike/);
            const lly = picks.getByRole('button', { name: /^Read LLY,/ });
            assert.match(await lly.innerText(), /1 warning\s*1 check missing.*Peak volume 5× avg · Flagged above 4×/is);
            assert.doesNotMatch(await lly.innerText(), /4 of 5 checked/);
            const whyLly = picks.getByText('Why LLY was picked', { exact: true });
            await whyLly.press('Enter');
            await whyLly.locator('..').getByText('Largest one-day move over 60 sessions was unavailable.').waitFor();
            const scanDetails = page.getByRole('button', { name: 'Scan details', exact: true });
            assert.equal(await scanDetails.getAttribute('aria-expanded'), 'false');
            await scanDetails.press('Enter');
            await page.getByTestId('discovery-earnings').getByRole('button', { name: 'Refresh earnings' }).waitFor();
            await scanDetails.press('Enter');
            assert.equal(await page.getByTestId('discovery-earnings').count(), 0);
        });
        await ctx.context.close();
    }

    // PR-32: each coverage state remains distinguishable on every Discover surface.
    for (const width of [1280, 768, 375]) {
        const ctx = await setupContext({ width, theme: 'light', qualityCases: true });
        await runCheck(`PR-32 quality coverage on both lists at ${width}px`, async () => {
            const { page } = ctx;
            const cases = [
                ['AAPL', 0, 'Financial data insufficient', null, 52], ['LLY', 2, 'Price-led trend', 38, 65],
                ['NVDA', 1, 'Price-led trend', 0, 52], ['CAT', 7, 'Growth with weak margins', 58, 72],
                ['COST', 7, 'Strong trend and financials', 100, 87],
            ];
            await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            for (const [tab, listId] of [['Trending', 'research-trending'], ['Early trends', 'research-early-trends']]) {
                await page.getByRole('tab', { name: tab, exact: true }).click();
                const list = page.getByTestId(listId);
                await list.waitFor();
                for (const [symbol, count, category, score, total] of cases) {
                    const peek = list.getByTestId(`discover-peek-${symbol}`);
                    const row = peek.locator('xpath=ancestor::li[1]');
                    assert.match(await row.innerText(), new RegExp(`Financial inputs ${count}/7`), `${tab} ${symbol} list coverage`);
                    if (symbol === 'CAT') await row.getByText('Cash EUR vs debt USD · comparison excluded', { exact: true }).waitFor();
                    assert.match(await row.innerText(), new RegExp(`\\b${total}\\b`), `${tab} ${symbol} discovery score`);
                    assert.match(await row.innerText(), new RegExp(`Quality\\s*${score ?? '—'}`), `${tab} ${symbol} quality score`);
                    await peek.click();
                    const drawer = page.getByTestId('discover-quick-peek-drawer');
                    await drawer.waitFor();
                    assert.match(await drawer.innerText(), new RegExp(category, 'i'));
                    const breakdown = drawer.getByRole('region', { name: 'Score and quality breakdown' });
                    assert.match(await breakdown.innerText(), /Trend 80 × 65% = 52 pts/);
                    assert.match(await breakdown.innerText(), score === null ? /Quality unavailable/ : new RegExp(`Quality ${score} × 35% =`));
                    assert.match(await breakdown.innerText(), new RegExp(`→ ${total} rounded`));
                    const usable = symbol === 'CAT' ? 5 : symbol === 'COST' ? 6 : count;
                    const label = `${count}/7 SEC inputs reported · ${usable}/6 checks usable`;
                    await drawer.getByText(label, { exact: true }).click();
                    const details = drawer.locator('details').filter({ hasText: label });
                    assert.match(await details.innerText(), count === 0 ? /revenueGrowthPercent unavailable in fixture/ : /2025-12-31/);
                    if (symbol === 'LLY') assert.match(await details.innerText(), /operatingMarginPercent unavailable in fixture/);
                    if (symbol === 'NVDA') assert.match(await details.innerText(), /0/);
                    if (symbol === 'CAT') assert.match(await details.innerText(), /Cash EUR vs debt USD · comparison excluded/);
                    if (symbol === 'COST') assert.match(await details.innerText(), /EUR 50.*EUR 100/s);
                    await assertNoOverflow(page, `quality-peek-${tab}-${symbol}-${width}`);
                    if (symbol === 'NVDA') await page.screenshot({ path: `${output}/quality-peek-${tab}-${width}.png` });
                    await page.keyboard.press('Escape');
                }
                await page.getByRole('button', { name: 'Compare candidates' }).click();
                const dialog = page.getByRole('dialog');
                for (const [symbol, count, category, score, total] of cases) {
                    await dialog.getByLabel('First candidate').selectOption('AAPL');
                    await dialog.getByLabel('Second candidate').selectOption(symbol === 'CAT' ? 'COST' : 'CAT');
                    await dialog.getByLabel('First candidate').selectOption(symbol);
                    const table = dialog.getByRole('table', { name: 'Candidate comparison' });
                    const quality = table.getByRole('row', { name: /Quality score/ });
                    const cell = quality.getByRole('cell').first();
                    assert.match(await cell.innerText(), new RegExp(category, 'i'));
                    assert.match(await cell.innerText(), new RegExp(`^${score ?? 'Unavailable'}\\b`, 'i'));
                    assert.match(await table.getByRole('row', { name: /^Discovery score/ }).getByRole('cell').first().innerText(), new RegExp(`^${total}\\b`));
                    if (symbol === 'AAPL') assert.match(await cell.innerText(), /Unavailable/i);
                    if (symbol === 'NVDA') assert.match(await cell.innerText(), /\b0\b/);
                    await cell.getByText(`${count}/7 SEC inputs reported`).click();
                    assert.match(await cell.innerText(), count === 0 ? /revenueGrowthPercent unavailable in fixture/ : /2025-12-31/);
                    if (symbol === 'LLY') assert.match(await cell.innerText(), /operatingMarginPercent unavailable in fixture/);
                    if (symbol === 'NVDA') assert.match(await cell.innerText(), /0/);
                    if (symbol === 'CAT') assert.match(await cell.innerText(), /5\/6 checks usable.*Cash EUR vs debt USD/s);
                    if (symbol === 'COST') assert.match(await cell.innerText(), /EUR 50.*EUR 100/s);
                    const coverageFits = await quality.locator('summary').evaluateAll(labels =>
                        labels.length === 2 && labels.every(label => label.scrollWidth <= label.clientWidth + 1));
                    assert.ok(coverageFits, `SEC coverage labels stay within both comparison cells at ${width}px`);
                    if (symbol === 'NVDA') await page.screenshot({ path: `${output}/quality-comparison-${tab}-${width}.png` });
                }
                await assertNoOverflow(page, `quality-comparison-${tab}-${width}`);
                await dialog.getByRole('button', { name: 'Return to scan' }).click();
            }
        });
        await ctx.context.close();
    }

    if (!process.argv.includes('--quality-only')) {
    // 3. Responsive Matrix: 1280, 768, 375 in Light & Dark
    for (const [width, theme] of [
        [1280, 'light'],
        [1280, 'dark'],
        [768, 'light'],
        [768, 'dark'],
        [375, 'light'],
        [375, 'dark'],
    ]) {
        const ctx = await setupContext({ width, theme, owner: false, partialEvidence: true });
        await runCheck(`Responsive ${width}px ${theme} Trending + Quick-Peek + Picker + Calendar`, async () => {
            const page = ctx.page;
            await page.goto(`${base}/v9?view=discover&discover=trending`, { waitUntil: 'networkidle' });
            await page.getByTestId('research-trending').waitFor();
            await assertDiscoverLayout(page, 'research-trending', `trending-${width}-${theme}`);
            const tabs = page.getByRole('tablist', { name: 'Discover views' });
            assert.equal(await tabs.getByRole('tab').count(), 5);
            assert.ok(await tabs.evaluate(list => list.scrollWidth <= list.clientWidth + 1),
                'All five Discover tabs fit without horizontal scrolling');
            if (width === 375) await page.getByRole('button', { name: 'Details', exact: true }).click();
            const disclosures = page.getByRole('tabpanel').locator('details:has(~ [data-testid="discover-filter-bar"]) > summary');
            assert.equal(await disclosures.count(), width === 375 ? 5 : 2);
            assert.ok(await disclosures.evaluateAll(items => items.every(item => {
                const panel = item.closest('[role="tabpanel"]').getBoundingClientRect();
                const box = item.getBoundingClientRect();
                const arrow = getComputedStyle(item, '::before');
                return box.left >= panel.left + 12 && box.right <= panel.right
                    && parseFloat(arrow.left) + parseFloat(arrow.width) < parseFloat(getComputedStyle(item).paddingLeft);
            })), 'Disclosure arrows and labels fit inside the scan panel');
            const meter = page.getByTestId('research-trending').locator('[data-score-meter]').first();
            assert.ok(await meter.evaluate(track => {
                const value = Number(track.previousElementSibling.textContent);
                const fraction = track.firstElementChild.getBoundingClientRect().width / track.getBoundingClientRect().width;
                return getComputedStyle(track).maskImage === 'none' && Math.abs(value / 100 - fraction) < .01;
            }), 'The continuous meter matches its displayed score');
            await page.getByRole('button', { name: 'Compare candidates' }).click();
            await page.getByRole('dialog').waitFor();
            await assertComparisonScores(page, ['90\nTrend 91 × 65% = 59.15 pts\nQuality 87 × 35% = 30.45 pts\nTotal 89.6 → 90 rounded', '87\nTrend 86 × 65% = 55.9 pts\nQuality 88 × 35% = 30.8 pts\nTotal 86.7 → 87 rounded']);
            await page.getByLabel('First candidate').selectOption('NVDA');
            await page.getByLabel('Second candidate').selectOption('CAT');
            await assertComparisonScores(page, ['52\nTrend 80 × 65% = 52 pts\nQuality unavailable · adds 0 points. Trend still counts for 65%.\nTotal 52 → 52 rounded', '52\nTrend 80 × 65% = 52 pts\nQuality 0 × 35% = 0 pts\nTotal 52 → 52 rounded']);
            await assertNoOverflow(page, `comparison-${width}-${theme}`);
            await page.screenshot({ path: `${output}/comparison-${width}-${theme}.png` });
            await page.getByRole('dialog').getByRole('button', { name: 'Return to scan' }).click();
            await page.getByTestId('discovery-scan-changes').locator('summary').click();
            await assertNoOverflow(page, `trending-${width}-${theme}`);
            await page.screenshot({ path: `${output}/scan-changes-${width}-${theme}.png` });
            await page.screenshot({ path: `${output}/trending-${width}-${theme}.png` });

            await page.getByRole('tab', { name: 'Early trends', exact: true }).click();
            await assertDiscoverLayout(page, 'research-early-trends', `early-${width}-${theme}`);
            await page.getByRole('button', { name: 'Compare candidates' }).click();
            await page.getByRole('dialog').waitFor();
            await assertComparisonScores(page, ['87\nTrend 86 × 65% = 55.9 pts\nQuality 88 × 35% = 30.8 pts\nTotal 86.7 → 87 rounded', '52\nTrend 80 × 65% = 52 pts\nQuality unavailable · adds 0 points. Trend still counts for 65%.\nTotal 52 → 52 rounded']);
            await assertNoOverflow(page, `early-comparison-${width}-${theme}`);
            await page.screenshot({ path: `${output}/early-comparison-${width}-${theme}.png` });
            await page.getByRole('dialog').getByRole('button', { name: 'Return to scan' }).click();
            await assertNoOverflow(page, `early-${width}-${theme}`);
            await page.screenshot({ path: `${output}/early-${width}-${theme}.png` });
            await page.getByRole('tab', { name: 'Trending', exact: true }).click();

            await page.getByTestId('discover-peek-AAPL').click();
            const scoreBreakdown = page.getByTestId('discover-quick-peek-drawer').getByRole('region', { name: 'Score and quality breakdown' });
            const scoreText = await scoreBreakdown.innerText();
            assert.match(scoreText, /Trend 91 × 65% = 59\.15 pts/);
            assert.match(scoreText, /Quality 87 × 35% = 30\.45 pts/);
            assert.match(scoreText, /Total 89\.6 → 90 rounded/);
            await page.getByTestId('discover-quick-peek-drawer').getByText(
                'SEC outstanding shares reported 2026-02-01 · dei:EntityCommonStockSharesOutstanding', { exact: true },
            ).waitFor();
            await assertNoOverflow(page, `quick-peek-${width}-${theme}`);
            await page.screenshot({ path: `${output}/quick-peek-${width}-${theme}.png` });
            await page.keyboard.press('Escape');

            await page.getByRole('tab', { name: 'Stock Picker', exact: true }).click();
            await page.getByRole('button', { name: 'Save preset', exact: true }).waitFor();
            assert.equal(await page.getByLabel('Preset name').count(), 0);
            await assertNoOverflow(page, `picker-${width}-${theme}`);
            await page.screenshot({ path: `${output}/picker-${width}-${theme}.png` });

            await page.getByRole('tab', { name: 'Calendar', exact: true }).click();
            await page.getByTestId('research-calendar-grid').waitFor();
            await assertNoOverflow(page, `calendar-${width}-${theme}`);
            await page.screenshot({ path: `${output}/calendar-${width}-${theme}.png` });
        });
        await ctx.context.close();
    }

    }
    assert.equal(report.errors.length, 0, `Browser errors: ${report.errors.join(' | ')}`);
    assert.equal(report.failures.length, 0, `QA failures: ${report.failures.map(f => f.name).join(', ')}`);
    await writeFile(`${output}/summary.json`, JSON.stringify(report, null, 2));
    console.log(`V9 PR-4 Discover QA passed: ${report.checks.length} checks.`);
} catch (error) {
    await writeFile(`${output}/summary.json`, JSON.stringify({ ...report, fatal: String(error) }, null, 2));
    throw error;
} finally {
    await browser.close();
}
