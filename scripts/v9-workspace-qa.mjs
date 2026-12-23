import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { emptyEarningsCalendarFixture, researchSnapshotFixture } from './harness/research-read-fixture.mjs';
import { fulfillEarningsCalendarRead } from './qa-earnings-calendar-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';
import { runShortcuts } from './v9-shortcuts-qa.mjs';
import { runWorkflows } from './v9-workflows-qa.mjs';
import { runBriefAttention } from './v9-brief-attention-qa.mjs';

// Local fixture only: block external requests and unexpected writes.
const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname));
const output = '.tmp/v9-workspace';
const coverageBefore = process.argv.includes('--coverage-before');
const coverageOnly = coverageBefore || process.argv.includes('--coverage-only');
const assessmentOnly = process.argv.includes('--assessment-only');
const shortcutsOnly = process.argv.includes('--shortcuts-only');
const workflowsOnly = process.argv.includes('--workflows-only');
const dailyOnly = process.argv.includes('--daily-brief-only');
await mkdir(output, { recursive: true });
function intradayFixture(url) {
    const day = new Date().toISOString().slice(0, 10);
    const market = url.searchParams.get('market');
    const mode = url.searchParams.get('mode');
    const enableSocial = url.searchParams.get('enableSocial') === 'true';
    const baseline = { id: '100', capturedAt: day + 'T01:00:00.000Z', score: 43, previousScore: null, delta: null,
        tier: 'neutral', status: 'baseline', reason: { code: 'baseline', text: 'First recorded reading.' }, accounting: null };
    const change = { id: '101', capturedAt: day + 'T07:15:00.000Z', score: 30, previousScore: 43, delta: -13,
        tier: 'sell', status: 'changed', reason: { code: 'vix-threshold-entered', text: 'VIX rose from 29.8 to 30.4. Its weight changed from 35% to 85%.' },
        accounting: { componentDelta: 11.6, neutralDelta: -25, roundingResidual: 0.4,
            drivers: [{ key: 'vix', name: 'VIX', delta: 11.6, beforeValue: 29.8, afterValue: 30.4,
                beforeWeight: 0.35, afterWeight: 0.85, scoreEffect: -1.4, weightEffect: 13 }] } };
    const entries = market === 'MY' ? [] : url.searchParams.has('before') ? [baseline] : [change];
    return { success: true, data: { market, mode, enableSocial, day, entries, hasEarlierCaptures: market === 'US' && !url.searchParams.has('before') } };
}
function benchmarkChartFixture(symbol) {
    const isKlci = symbol === 'KLCI';
    const baseVal = isKlci ? 1620 : 510;
    const step = isKlci ? 0.35 : 0.14;
    const points = [];
    for (let d = 0; d < 107; d++) {
        const dt = new Date(Date.UTC(2026, 5, 1 + d));
        const wave = Math.sin(d / 6) * (isKlci ? 8 : 3.2);
        const close = Number((baseVal + d * step + wave).toFixed(2));
        points.push({ time: dt.toISOString().slice(0, 10), open: close, high: close, low: close, close, volume: 1_000_000 });
    }
    return { success: true, data: { symbol, market: isKlci ? 'MY' : 'US', fetchedAt: '2026-09-12T00:00:00.000Z', chart: { interval: '1d', points } } };
}
function internalsFixture(rawMarket) {
    const market = rawMarket === 'MY' ? 'MY' : 'US';
    const makeSeries = (start, delta, baseVal) => Array.from({ length: 20 }, (_, i) => {
        const dt = new Date(Date.UTC(2026, 7, 20 + i));
        return { date: dt.toISOString().slice(0, 10), value: Number((start + i * delta).toFixed(2)), baseline: baseVal };
    });
    const items = market === 'MY'
        ? [
            { id: 'klci_trend', name: 'FBM KLCI Longer Trend', subtitle: 'Index close vs 125-day MA', latestLabel: '1648', baselineLabel: '125DMA: 1605 (+2.7%)', tone: 'up', description: 'FBM KLCI holds above its 125-day baseline.', points: makeSeries(1612, 1.8, 1605) },
            { id: 'myr_fx', name: 'Ringgit Stability (USD/MYR)', subtitle: 'Spot rate vs 50-day MA', latestLabel: '4.420', baselineLabel: '50DMA: 4.390 (+0.7%)', tone: 'neutral', description: 'USD/MYR sits near its 50-day average.', points: makeSeries(4.36, 0.003, 4.39) },
            { id: 'global_credit', name: 'US Credit Check (HYG / LQD)', subtitle: 'Global risk appetite vs 50-day MA', latestLabel: '97.8', baselineLabel: '50DMA: 99.6 (-1.8%)', tone: 'down', description: 'US high-yield credit lags investment grade.', points: makeSeries(100.4, -0.13, 99.6) },
        ]
        : [
            { id: 'credit', name: 'Credit Stress', subtitle: 'HYG / LQD ratio vs 50-day MA', latestLabel: '97.8', baselineLabel: '50DMA: 99.6 (-1.8%)', tone: 'down', description: 'High-yield bonds lagged investment-grade credit.', points: makeSeries(100.4, -0.13, 99.6) },
            { id: 'breadth', name: 'Equal-Weight Breadth', subtitle: 'RSP / SPY ratio vs 50-day MA', latestLabel: '0.295', baselineLabel: '50DMA: 0.299 (-1.3%)', tone: 'neutral', description: 'Equal-weight participation trailed megacaps.', points: makeSeries(0.303, -0.0004, 0.299) },
            { id: 'safe_haven', name: 'Safe-Haven Demand', subtitle: 'SPY vs TLT 20D relative return', latestLabel: '-3.4%', baselineLabel: 'Baseline: 0.0% neutral', tone: 'down', description: 'Treasuries outperformed equities over 20 days.', points: makeSeries(1.4, -0.25, 0) },
        ];
    return { success: true, data: { market, available: true, updatedAt: '2026-09-12T00:00:00.000Z', items } };
}
const modules = new Map();
function load(file) {
    const absolute = path.resolve(file);
    if (modules.has(absolute)) return modules.get(absolute).exports;
    const mod = { exports: {} }; modules.set(absolute, mod);
    const require = id => {
        assert.ok(id.startsWith('.') || id.startsWith('@/'));
        const resolved = id.startsWith('@/') ? path.resolve('src', id.slice(2)) : path.resolve(path.dirname(absolute), id);
        return load(`${resolved}.ts`);
    };
    const code = ts.transpileModule(readFileSync(absolute, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    new Function('require', 'module', 'exports', code)(require, mod, mod.exports);
    return mod.exports;
}
const { reconcileScoreChange } = load('src/lib/signal-change.ts');
const { calculateCompositeScoreV2 } = load('src/lib/sentiment-calculator-v2.ts');
const { createResearchRecord } = load('src/lib/research/records.ts');
const fixture = marketRequestFixture({ providerOverrides: {
    fetchVIX: () => ({ price: 30.4, change: 0, observedAt: new Date('2026-09-11T20:00:00Z') }),
    fetchMarketNews: market => [{
        title: market === 'MY' ? 'Bursa banks steady on OPR hold' : 'Tech leads US pullback as VIX climbs',
        source: market === 'MY' ? 'Google News (MY)' : 'CNBC Finance',
        link: 'https://example.test/headline',
        pubDate: '2026-09-11T22:00:00Z',
    }, {
        title: 'Investors weigh the outlook for interest rates as bond yields rise ahead of the next inflation report',
        source: 'Market Wire',
        link: 'https://example.test/rates',
        pubDate: '2026-09-11T21:00:00Z',
    }, ...(market === 'US' ? Array.from({ length: 12 }, (_, index) => ({
        title: index === 11 ? 'Stocks gain' : `Market update ${index}`,
        source: 'Market Wire', link: `https://example.test/news/${index}`, pubDate: '2026-09-11T20:00:00Z',
    })) : [])],
} });
const seeds = {};
for (const market of ['US', 'MY']) for (const mode of ['standard', 'contrarian']) for (const social of ['true', 'false']) {
    seeds[`${market}:${mode}:${social}`] = await (await fixture.route.GET(fixture.request(`market=${market}&mode=${mode}&enableSocial=${social}`))).json();
}
const us = seeds['US:standard:false'].data, vix = us.components.vix;
const current = [{ key: 'vix', name: vix.display_name, score: vix.score, weight: vix.weight, raw_value: vix.value, last_updated: vix.last_updated, timestamp_basis: 'observed', unit: 'VIX points' }];
const previous = [{ ...current[0], score: 60, weight: .35, raw_value: 20, last_updated: '2026-09-10T20:00:00Z' }];
us.metadata.change_reconciliation = reconcileScoreChange({ current, previous, currentScore: us.composite_score, previousScore: 54, currentModelVersion: 'fixture-v2', previousModelVersion: 'fixture-v2' });
us.metadata.score_delta = { snapshot_date: '2026-09-12', previous_date: '2026-09-11', previous_score: 54, delta: us.composite_score - 54, label: 'Compared with 2026-09-11' };
const report = { base, checks: [], failures: [], errors: [], requests: [] };
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
async function scenario(name, fn) {
    try { await fn(); report.checks.push(name); console.log(`PASS ${name}`); }
    catch (error) { report.failures.push({ name, error: error.stack }); console.error(`FAIL ${name}: ${error.message}`); }
}
async function setup(width, theme, owner = false, freshnessCase = null) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage(); page.setDefaultTimeout(12000);
    page.on('pageerror', error => report.errors.push(`${page.url()}: ${error.message}`));
    page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
    page.on('requestfailed', request => { if (!request.failure()?.errorText.includes('ERR_ABORTED')) report.errors.push(`${request.url()}: ${request.failure()?.errorText}`); });
    await context.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url());
        if (url.origin !== new URL(base).origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (await fulfillEarningsCalendarRead(route)) return;
        if (await fulfillPulseCalendarRead(route)) return;
        report.requests.push(`${req.method()} ${url.pathname}`);
        if (url.pathname === '/api/signals/intraday' && req.method() === 'GET') return route.fulfill({ json: intradayFixture(url) });
        if (url.pathname === '/api/signals/v2' && req.method() === 'GET') {
            const key = `${url.searchParams.get('market') || 'US'}:${url.searchParams.get('mode') || 'standard'}:${url.searchParams.get('enableSocial') || 'true'}`;
            report.requests.push({ signal: key });
            assert.ok(seeds[key], `No signal fixture for ${key}`);
            const payload = structuredClone(seeds[key]);
            if (freshnessCase && url.searchParams.get('market') === freshnessCase.market) {
                const indicator = payload.data.components[freshnessCase.market === 'MY' ? 'news' : 'vix'];
                assert.ok(indicator, `Missing ${freshnessCase.market} freshness fixture`);
                indicator.last_updated = freshnessCase.unknown ? '2026-09-12T00:15:00.000Z' : '2026-09-11T22:00:00.000Z';
                indicator.metadata = { ...indicator.metadata, timestamp_basis: freshnessCase.unknown ? 'retrieved' : 'observed', retrieved_at: '2026-09-12T00:15:00.000Z', evaluated_at: '2026-09-12T00:00:00.000Z' };
            }
            return route.fulfill({ json: payload });
        }
        if (url.pathname === '/api/owner/session' && req.method() === 'GET') return route.fulfill({ json: { success: true, data: { configured: owner, unlocked: owner } } });
        if (url.pathname === '/api/research/watchlist' && req.method() === 'GET') return route.fulfill({ json: { success: true, data: owner ? [createResearchRecord({ symbol: 'AAPL', market: 'US', companyName: 'Fixture Apple' })] : [], archivedSymbols: [] } });
        if (url.pathname === '/api/research/discovery') return route.fulfill({ json: { success: true, data: { generatedAt: '2026-10-25T00:00:00.000Z', universeSize: 0, scannedCount: 0, candidates: [], contenders: [], emergingCandidates: [], performance: [], historySnapshotCount: 0, warnings: [] } } });
        if (url.pathname.startsWith('/api/research/filings/')) return route.fulfill({ json: { success: true, data: { symbol: 'AAPL', cik: '0000320193', issuer: 'Fixture Apple', filings: [{ accessionNumber: '0000320193-26-000105', form: '10-K', sourceKind: 'annual-report', filingDate: '2026-10-20', reportingPeriod: '2026-09-30', title: 'Fixture annual report (10-K)', sourceUrl: 'https://www.sec.gov/Archives/edgar/data/320193/fixture-10k.htm', providerLabel: 'SEC EDGAR' }] } } });
        if (url.pathname.startsWith('/api/learn/trading-replay/')) return route.fulfill({ json: { success: false, error: 'Replay omitted from this navigation fixture.' } });
        if (owner && url.pathname === '/api/research/watchlist/AAPL' && req.method() === 'PATCH') {
            const { mode, ...record } = req.postDataJSON();
            report.requests.push({ ownerWrite: { mode, symbol: record.symbol, market: record.market } });
            return route.fulfill({ json: { success: true, data: record } });
        }
        if (url.pathname.startsWith('/api/research/symbol/') && req.method() === 'GET') return route.fulfill({ json: researchSnapshotFixture });
        if (url.pathname === '/api/research/quotes' && req.method() === 'POST') {
            const { quote, fetchedAt } = researchSnapshotFixture.data;
            const items = req.postDataJSON().map(({ symbol, market }) => symbol === 'AAPL' && market === 'US'
                ? { success: true, data: { symbol, market, providerSymbol: symbol, fetchedAt, quote: { ...quote, recentCloses: [96, 99, 100, 98, quote.price] } } }
                : { success: false, symbol, market, error: 'No fixture quote' });
            return route.fulfill({ json: { success: true, data: { fetchedAt, items } } });
        }
        if (url.pathname === '/api/research/calendar' && req.method() === 'POST') {
            if (url.search === '?range=30' && !owner) {
                // The empty guest calendar reads the whole list, without a ticker.
                assert.deepEqual(req.postDataJSON(), []);
                return route.fulfill({ json: { success: true, data: {
                    generatedAt: new Date().toISOString(), rangeDays: 30, timezone: 'UTC', events: [], macroEvents: [], warnings: [],
                } } });
            }
            return route.fulfill({ json: emptyEarningsCalendarFixture(req, url) });
        }
        if (url.pathname === '/api/signals/fear-greed' && req.method() === 'GET') return route.fulfill({ json: { success: true, data: { available: true, score: 31, rating: 'fear', previousClose: 35, oneWeekAgo: 44, oneMonthAgo: 56, updatedAt: '2026-09-12T00:00:00.000Z' } } });
        if (url.pathname === '/api/signals/internals' && req.method() === 'GET') return route.fulfill({ json: internalsFixture(url.searchParams.get('market')) });
        if ((url.pathname === '/api/research/chart/VOO' || url.pathname === '/api/research/chart/KLCI') && req.method() === 'GET') return route.fulfill({ json: benchmarkChartFixture(url.pathname.split('/').pop()) });
        if (url.pathname === '/api/signals/replay' && req.method() === 'GET') return route.fulfill({ json: { success: true, data: { market: url.searchParams.get('market') || 'US', mode: url.searchParams.get('mode') || 'standard', enableSocial: url.searchParams.get('enableSocial') === 'true', summaries: [] } } });
        if (req.method() !== 'GET') report.failures.push({ name: 'unexpected mutation blocked', error: `${req.method()} ${url.pathname}` });
        return route.fulfill({ status: 404, json: { success: false, error: 'Not included in QA fixture.' } });
    });
    return { context, page };
}

const coverageInputs = {
    vix: { display_name: 'VIX Index', value: 20, weight: .4, last_updated: '2026-09-11T20:00:00Z' },
    put_call: { display_name: 'Put/call ratio', value: .8, weight: .2, last_updated: '2026-09-11' },
    aaii: { display_name: 'AAII Sentiment', value: 30, weight: .25, last_updated: '2026-09-10' },
    social: { display_name: 'Social Sentiment', value: 0, weight: .15, last_updated: '2026-09-11T22:00:00Z' },
};
const coverageCases = [
    { name: 'missing aggregate', inputs: { vix: {} }, weight: 'Weight unavailable', legacySegments: [100] },
    { name: 'invalid aggregate', inputs: { vix: {} }, totals: [.4, .5], weight: 'Weight unavailable' },
    { name: 'malformed aggregate', inputs: { vix: {} }, totals: [null, 1], rejected: true },
    { name: 'undated input', inputs: { vix: { metadata: { timestamp_basis: 'retrieved' } } }, totals: [.4, .6], weight: 'Scored weight · 40%', legacySegments: [40, 60] },
    { name: 'mismatched component weights', inputs: { vix: { last_updated: '2026-09-07' }, put_call: {} }, weightOverrides: { vix: .35, put_call: .25 }, totals: [.6, .4], weight: 'Weight unavailable' },
    { name: 'zero observed weight', inputs: {}, totals: [0, 1] },
    { name: 'zero aggregate with mismatched component', inputs: { vix: {} }, totals: [0, 1], weight: 'Weight unavailable' },
    { name: 'verified full', inputs: { vix: {}, put_call: {}, aaii: {}, social: {} }, totals: [1, 0], weight: 'Scored weight · 100%', partition: [100, 0, 0] },
    { name: 'four days old', inputs: { vix: { last_updated: '2026-09-08' }, put_call: { last_updated: '2026-09-08' } }, totals: [.6, .4], weight: 'Scored weight · 60%', partition: [60, 0, 40] },
    { name: 'verified partial', inputs: { vix: {}, put_call: { last_updated: '2026-09-07' } }, totals: [.6, .4], weight: 'Scored weight · 60%', partition: [40, 20, 40] },
];

function coverageResponse({ inputs, totals, weightOverrides = {} }) {
    const indicators = Object.entries(inputs).map(([name, overrides]) => ({
        name, score: 70, enabled: true, ...coverageInputs[name],
        metadata: {
            timestamp_basis: 'observed',
            ...(name === 'social' && { evaluated_at: '2026-09-12T00:00:00Z', retrieved_at: '2026-09-12T00:00:00Z' }),
        },
        ...overrides,
    }));
    const data = calculateCompositeScoreV2(indicators, { market: 'US', mode: 'standard' });
    data.metadata.snapshot_persistence = seeds['US:standard:true'].data.metadata.snapshot_persistence;
    for (const [name, weight] of Object.entries(weightOverrides)) {
        data.components[name].weight = weight;
        data.metadata.weight_distribution[name] = weight;
    }
    if (totals) {
        const [active_weight, missing_weight] = totals;
        data.metadata.coverage_adjustment = { ...data.metadata.coverage_adjustment, active_weight, missing_weight };
    } else delete data.metadata.coverage_adjustment;
    return { success: true, data };
}

async function assertCoverageSegments(segments, expected) {
    const widths = await segments.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().width));
    const total = widths.reduce((sum, width) => sum + width, 0);
    assert.ok(total > 0, 'coverage bar has no visible width');
    assert.deepEqual(widths.map(width => Math.round(width / total * 100)), expected, 'visible coverage segment shares');
}

async function runCoverage() {
    for (const evidence of coverageCases) {
        if (coverageBefore && !evidence.legacySegments) continue;
        const widths = !coverageBefore && evidence.partition ? [1280, 768, 375] : [1280];
        for (const width of widths) {
            const { context, page } = await setup(width, 'light');
            try {
                await scenario(`Market evidence coverage ${coverageBefore ? 'baseline ' : ''}${evidence.name} ${width}`, async () => {
                    const payload = coverageResponse(evidence);
                    let served = false;
                    await context.route('**/api/signals/v2?*', route => {
                        const request = route.request(), { searchParams } = new URL(request.url());
                        if (request.method() !== 'GET' || searchParams.get('market') !== 'US'
                            || searchParams.get('mode') !== 'standard' || searchParams.get('enableSocial') !== 'true') return route.fallback();
                        served = true;
                        return route.fulfill({ json: payload });
                    });
                    const documentResponse = await page.goto(`${base}/v9?market=US&mode=standard&enableSocial=true`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
                    assert.ok(documentResponse?.ok(), `Market Pulse document returned ${documentResponse?.status()}`);
                    const summary = page.getByRole('region', { name: 'Market assessment' });
                    const count = Object.keys(evidence.inputs).length;
                    if (evidence.rejected) {
                        await page.getByRole('alert').getByText('The signal response has invalid or mismatched score data.').waitFor();
                        assert.equal(await summary.count(), 0, 'a malformed score response cannot supply a summary');
                    } else if (count === 0) {
                        await page.getByRole('heading', { name: 'No observations. No market call.' }).waitFor();
                        assert.equal(await summary.count(), 0, 'no score rail for a response with zero active components');
                    } else {
                        const heading = summary.getByText('Evidence coverage', { exact: true });
                        const box = heading.locator('../..');
                        await heading.waitFor();
                        assert.equal(await summary.getByTestId('connected-score').innerText(), String(Math.round(payload.data.composite_score)));
                        await box.getByText(new RegExp(`^${count} of 4 inputs(?: ·|$)`)).waitFor();
                        const legacySegments = box.locator('div[aria-hidden="true"] > span');
                        if (coverageBefore) {
                            const weight = `${evidence.legacySegments[0]}% of weight`;
                            await box.getByText(weight, { exact: true }).waitFor();
                            await assertCoverageSegments(legacySegments, evidence.legacySegments);
                        } else {
                            await box.getByText(evidence.weight, { exact: true }).waitFor();
                            if (evidence.weight === 'Weight unavailable') {
                                assert.doesNotMatch(await box.innerText(), /\d+%/, 'unverified totals must not supply a percentage');
                            }
                            const bar = box.getByRole('img', { name: /^Evidence weight:/ });
                            if (evidence.partition) {
                                const [fresh, stale, fallback] = evidence.partition;
                                await bar.waitFor();
                                assert.equal(await bar.getAttribute('aria-label'), `Evidence weight: ${fresh}% fresh, ${stale}% stale, ${fallback}% fallback`);
                                await assertCoverageSegments(bar.locator(':scope > span'), evidence.partition.filter(share => share > 0));
                            } else {
                                assert.equal(await bar.count(), 0, 'no partition bar without verified weights and dates');
                                assert.equal(await legacySegments.count(), 0, 'no unlabelled partition bar');
                                if (evidence.totals && !evidence.weight.includes('unavailable')) {
                                    await box.getByText(`${Math.round(evidence.totals[1] * 100)}% fallback · Freshness breakdown unavailable`, { exact: true }).waitFor();
                                }
                            }
                            if (evidence.name === 'mismatched component weights') {
                                const note = summary.getByRole('note');
                                assert.match(await note.innerText(), /Stale input included/);
                                assert.doesNotMatch(await note.innerText(), /% wt|Main driver/);
                            }
                        }
                        if (coverageBefore || evidence.partition || evidence.name === 'undated input' || evidence.name === 'missing aggregate') {
                            await box.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
                            const countVisible = await box.locator('small').last().evaluate(node => {
                                const rect = node.getBoundingClientRect();
                                return node.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
                            });
                            assert.ok(countVisible, 'input count is visible above fixed navigation');
                            await box.screenshot({ path: `${output}/coverage-${coverageBefore ? 'before-' : ''}${evidence.name.replaceAll(' ', '-')}-${width}.png` });
                        }
                    }
                    assert.ok(served, 'Market Pulse requested the intended US Momentum score with social included');
                    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'document overflow');
                });
            } finally { await context.close(); }
        }
    }
}

async function runAssessment() {
    const fullInputs = { vix: {}, put_call: {}, aaii: {}, social: {} };
    const internals = internalsFixture('US');
    Object.assign(internals.data.items[0], {
        latestLabel: '101.3', baselineLabel: '50DMA: 99.6 (+1.7%)', tone: 'up',
        description: 'High-yield bonds led investment-grade credit.',
        points: internals.data.items[0].points.map(point => ({ ...point, value: Number((2 * point.baseline - point.value).toFixed(2)) })),
    });
    Object.assign(internals.data.items[1], {
        latestLabel: '0.303', baselineLabel: '50DMA: 0.299 (+1.3%)', tone: 'up',
        description: 'Equal-weight participation led megacaps.',
        points: internals.data.items[1].points.map(point => ({ ...point, value: Number((2 * point.baseline - point.value).toFixed(3)) })),
    });
    const cases = [
        { name: 'available', inputs: fullInputs, totals: [1, 0], status: 'available' },
        { name: 'limited', inputs: { vix: {}, put_call: {} }, totals: [.6, .4], status: 'limited' },
        { name: 'all-stale', inputs: Object.fromEntries(Object.keys(fullInputs).map(key => [key, { last_updated: '2026-08-01' }])), totals: [1, 0], status: 'unavailable' },
        { name: 'undated', inputs: Object.fromEntries(Object.keys(fullInputs).map(key => [key, { metadata: { timestamp_basis: 'retrieved' } }])), totals: [1, 0], status: 'unavailable' },
        { name: 'mismatch', inputs: fullInputs, totals: [1, 0], weightOverrides: { vix: .35, put_call: .25 }, status: 'unavailable' },
    ];
    for (const evidence of cases) {
        const { context, page } = await setup(1280, 'light');
        try {
            await scenario(`assessment ${evidence.name}`, async () => {
                const payload = coverageResponse(evidence);
                payload.data.metadata.score_delta = { snapshot_date: '2026-09-12', previous_date: '2026-09-11', previous_score: 60, delta: payload.data.composite_score - 60, label: 'Compared with 2026-09-11' };
                await context.route('**/api/signals/v2?*', route => route.fulfill({ json: payload }));
                await context.route('**/api/signals/internals?market=US', route => route.fulfill({ json: internals }));
                await page.goto(`${base}/v9?market=US&mode=standard&enableSocial=true`, { waitUntil: 'domcontentloaded' });
                const hero = page.getByRole('region', { name: 'Market assessment' });
                const crossCheck = page.getByRole('region', { name: 'Cross-Market Check' });
                await hero.waitFor();
                await crossCheck.getByText('Credit Stress', { exact: true }).waitFor();
                if (evidence.status === 'unavailable') {
                    await hero.getByText('Assessment unavailable', { exact: true }).waitFor();
                    assert.equal(await hero.getAttribute('data-tone'), 'neutral');
                    const contextBadge = crossCheck.getByText('3 checks', { exact: true });
                    await crossCheck.getByText('Unscored', { exact: true }).waitFor();
                    assert.equal(await contextBadge.count(), 1, 'unavailable assessment keeps bullish internals as context');
                    assert.equal(await contextBadge.getAttribute('data-tone'), 'neutral');
                    assert.doesNotMatch(await crossCheck.innerText(), /Confirms|Diverge/);
                    await hero.getByRole('button', { name: /Review indicator evidence/ }).waitFor();
                    assert.equal(await hero.getByRole('img', { name: /out of 100/ }).count(), 0, 'unavailable evidence has no directional gauge');
                    if (evidence.name === 'all-stale') {
                        assert.equal(payload.data.composite_score, 70);
                        await hero.getByText(/No scored input has a verified, fresh observation/).waitFor();
                        await hero.getByText(/Calculated daily score/).waitFor();
                        await hero.getByText(/70/).first().waitFor();
                        assert.ok(await hero.locator('time[datetime="2026-09-12"]').count(), 'calculated score identifies its date');
                        assert.doesNotMatch(await hero.innerText(), /\+10(?:\.0)? pts/, 'unverified change withheld');
                        await hero.getByText(/Score comparison/).first().waitFor();
                        await crossCheck.getByText('101.3', { exact: true }).waitFor();
                        await page.setViewportSize({ width: 375, height: 900 });
                        await contextBadge.waitFor();
                        await crossCheck.getByRole('button', { name: /Inspect 3 baseline charts/ }).click();
                        const detail = page.getByRole('region', { name: 'Cross-Market Internals' });
                        await detail.getByLabel('Credit Stress trend chart').waitFor();
                        assert.equal(await detail.getByText('Constructive', { exact: true }).count(), 2);
                        assert.equal(await detail.getByText('Cautious', { exact: true }).count(), 1);
                        assert.doesNotMatch(await detail.innerText(), /Confirms|Diverge/);
                    }
                    await hero.getByRole('button', { name: /Review indicator evidence/ }).click();
                    const indicators = page.getByRole('region', { name: 'Explore indicators' });
                    await indicators.waitFor();
                    assert.ok(await indicators.evaluate(node => node.closest('[tabindex="-1"]') === document.activeElement), 'evidence action focuses the evidence wrapper');
                } else {
                    if (evidence.status === 'limited') await hero.getByText(/Limited evidence ·/).waitFor();
                    else assert.equal(await hero.getByText(/Limited evidence ·|Assessment unavailable/).count(), 0);
                    assert.equal(await hero.getByRole('img', { name: /out of 100/ }).count(), 1, 'eligible evidence displays the gauge');
                    assert.equal(await hero.getByTestId('connected-score').innerText(), String(payload.data.composite_score));
                    if (evidence.status === 'limited') {
                        await crossCheck.getByText('Constructive · 2/3', { exact: true }).waitFor();
                        assert.equal(await crossCheck.getByText('Supportive', { exact: true }).count(), 2);
                    } else await crossCheck.getByText('Confirms strength · 2/3', { exact: true }).waitFor();
                }
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'document overflow');
            });
        } finally { await context.close(); }
    }
    {
        const { context, page } = await setup(1280, 'light');
        try {
            await scenario('daily, rolling and external readings retain separate values and dates', async () => {
                const payload = coverageResponse({ inputs: fullInputs, totals: [1, 0] });
                payload.data.metadata.score_delta = { snapshot_date: '2026-09-12', previous_date: '2026-09-11', previous_score: 50, delta: 20, label: 'Compared with 2026-09-11' };
                payload.data.metadata.score_history = [
                    { date: '2026-09-11', score: 50, tier: 'neutral', origin: 'observed', model_version: '2.2.0', recalculated_v220: { score: 50, missing_inputs: [] } },
                    { date: '2026-09-12', score: 70, tier: 'neutral', origin: 'observed', model_version: '2.2.0', recalculated_v220: { score: 70, missing_inputs: [] } },
                ];
                await context.route('**/api/signals/v2?*', route => route.fulfill({ json: payload }));
                await context.route('**/api/signals/fear-greed**', route => route.fulfill({ json: { success: true, data: { available: true, score: 31, rating: 'fear', previousClose: 35, oneWeekAgo: 44, oneMonthAgo: 56, updatedAt: '2026-09-10T00:00:00.000Z' } } }));
                await page.goto(`${base}/v9?market=US&mode=standard&enableSocial=true`, { waitUntil: 'domcontentloaded' });
                const chart = page.getByRole('region', { name: 'Market score and history' });
                const reading = chart.locator('output');
                await reading.waitFor();
                assert.match(await reading.innerText(), /12 Sep(?:t)? 2026/);
                assert.match(await reading.innerText(), /Daily\s*70\s*\/100/);
                assert.match(await reading.innerText(), /14d avg\s*60\.0\s*\/100/);
                const external = page.getByRole('region', { name: 'CNN Fear & Greed' });
                await external.getByText('Unscored', { exact: true }).waitFor();
                assert.match(await external.innerText(), /31\s*\/\s*100/);
                assert.equal(await external.locator('time').getAttribute('datetime'), '2026-09-10');
            });
        } finally { await context.close(); }
    }
    {
        const { context, page } = await setup(1280, 'light');
        try {
            await scenario('assessment no observations', async () => {
                const payload = coverageResponse({ inputs: {}, totals: [0, 1] });
                await context.route('**/api/signals/v2?*', route => route.fulfill({ json: payload }));
                await page.goto(`${base}/v9?market=US&mode=standard&enableSocial=true`, { waitUntil: 'domcontentloaded' });
                await page.getByRole('heading', { name: 'No observations. No market call.' }).waitFor();
                await page.getByRole('button', { name: /Reload data/ }).waitFor();
            });
        } finally { await context.close(); }
    }
    for (const width of [1280, 768, 390, 375]) for (const theme of ['light', 'dark']) {
        const { context, page } = await setup(width, theme);
        try {
            await scenario(`assessment layout ${width} ${theme}`, async () => {
                await page.goto(`${base}/v9?market=US&mode=standard&enableSocial=false`, { waitUntil: 'domcontentloaded' });
                const hero = page.getByRole('region', { name: 'Market assessment' });
                const chart = page.getByRole('region', { name: 'Market score and history' });
                const evidence = page.getByRole('region', { name: 'Explore indicators' });
                const external = page.getByRole('region', { name: 'CNN Fear & Greed' });
                await Promise.all([hero.waitFor(), chart.waitFor(), evidence.waitFor(), external.waitFor()]);
                const toolbar = page.locator('#market-settings');
                await Promise.all([
                    toolbar.getByRole('button', { name: 'US Market', exact: true }).waitFor(),
                    toolbar.getByRole('button', { name: 'Momentum', exact: true }).waitFor(),
                    toolbar.getByRole('checkbox', { name: 'Include social in score' }).waitFor(),
                ]);
                const stage = page.getByTestId('v9-top-stage');
                const [settingsBox, stageBox] = await Promise.all([toolbar.boundingBox(), stage.boundingBox()]);
                assert.ok(settingsBox && stageBox, 'market settings and score stage are visible');
                const settingsFirst = width > 960;
                assert.ok(settingsFirst
                    ? settingsBox.y + settingsBox.height <= stageBox.y
                    : stageBox.y + stageBox.height <= settingsBox.y, `market controls and score are in the expected visual order at ${width}px`);
                const settingsBeforeStage = await stage.evaluate(node =>
                    Boolean(node.compareDocumentPosition(document.getElementById('market-settings')) & Node.DOCUMENT_POSITION_PRECEDING));
                assert.equal(settingsBeforeStage, settingsFirst, 'DOM order matches visual order');
                await external.getByText('Unscored', { exact: true }).waitFor();
                assert.ok(await external.locator('time').count(), 'external source has its own date');
                if (width <= 390) {
                    const settings = hero.getByRole('link', { name: 'Market settings' });
                    await settings.focus();
                    await page.keyboard.press('Enter');
                    assert.equal(await page.evaluate(() => document.activeElement?.id), 'market-settings', 'settings link moves keyboard focus to controls');
                    const gauge = hero.getByRole('img', { name: /out of 100/ });
                    const scale = gauge.locator('[class*="v9RadialScaleLabels"] > span');
                    assert.deepEqual(await scale.allTextContents(), ['0', 'Neutral 40–64', '100']);
                    assert.equal(await gauge.locator('svg path').count(), 3, 'segmented gauge has three ranges');
                    const score = await gauge.getByTestId('connected-score').boundingBox();
                    const labelBounds = await scale.evaluateAll(nodes => nodes.map(node => {
                        const rect = node.getBoundingClientRect();
                        const range = document.createRange();
                        range.selectNodeContents(node);
                        return { left: rect.left, right: rect.right, top: rect.top, lines: new Set([...range.getClientRects()].map(part => Math.round(part.top))).size };
                    }));
                    assert.ok(score && labelBounds.every((box, index) => box.lines === 1 && box.top >= score.y + score.height
                        && box.left >= 0 && box.right <= width && (!index || box.left >= labelBounds[index - 1].right)),
                    'gauge scale stays on one line below the score, without overlapping labels');
                    const order = await page.evaluate(() => {
                        const nodes = ['Market assessment', 'Market score and history', 'Explore indicators', 'CNN Fear & Greed'].map(label => document.querySelector(`[aria-label="${label}"]`));
                        return nodes.map((node, index) => ({ y: node.getBoundingClientRect().top, beforeNext: !nodes[index + 1] || !!(node.compareDocumentPosition(nodes[index + 1]) & Node.DOCUMENT_POSITION_FOLLOWING) }));
                    });
                    assert.ok(order.every(item => item.beforeNext), 'DOM order follows assessment, chart, evidence, external context');
                    assert.ok(order.every((item, index) => !index || item.y > order[index - 1].y), 'visual order follows DOM order');
                }
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'document overflow');
                const average = chart.getByRole('checkbox', { name: /Show \d+-day average/ });
                assert.equal(await chart.getByLabel('Chart legend').count(), 0, 'series labels are part of the readout');
                await chart.getByText('Defensive < 40', { exact: true }).waitFor();
                await chart.getByText('Constructive ≥ 65', { exact: true }).waitFor();
                const model = chart.locator('summary[aria-label="Score model details"]');
                await model.press('Enter');
                await chart.getByText(/Daily scores stay visible/).waitFor();
                await model.press('Enter');
                const readingOutput = chart.locator('output');
                assert.match(await readingOutput.innerText(), /Daily\s*\d+\s*\/100/);
                assert.match(await readingOutput.innerText(), /\d+d avg\s*\d+(?:\.\d+)?\s*\/100/);
                await average.press('Space');
                assert.equal(await average.isChecked(), false, 'average overlay supports keyboard');
                assert.doesNotMatch(await readingOutput.innerText(), /\dd avg/);
                await page.reload();
                await average.waitFor();
                assert.equal(await average.isChecked(), false, 'daily preference survives reload');
                await average.check();
                await page.evaluate(() => window.scrollTo(0, 0));
                await page.screenshot({ path: `${output}/assessment-viewport-${width}-${theme}.png` });
                await page.screenshot({ path: `${output}/assessment-${width}-${theme}.png`, fullPage: true });
            });
        } finally { await context.close(); }
    }
    {
        const { context, page } = await setup(390, 'light');
        try {
            await scenario('Malaysia external sentiment stays US context', async () => {
                await page.goto(`${base}/v9?market=MY&mode=standard&enableSocial=false`, { waitUntil: 'domcontentloaded' });
                const external = page.getByRole('region', { name: 'CNN Fear & Greed' });
                await external.getByText('Unscored', { exact: true }).waitFor();
                await external.getByText('US context', { exact: true }).waitFor();
                await external.locator('time').waitFor();
            });
        } finally { await context.close(); }
    }
}

async function runWorkspace() {
    const empty = await setup(375, 'light');
    try {
        await scenario('US news sentiment distinguishes missing evidence and legacy responses from neutral', async () => {
            const payload = structuredClone(seeds['US:standard:false']);
            payload.data.metadata.articles = [];
            payload.data.metadata.news_evidence = {
                count: 0, dated_count: 0, unknown_date_count: 0, within_24h_count: 0, headline_sentiment_score: null,
                evaluated_at: '2026-09-12T00:00:00Z', oldest_published_at: null, newest_published_at: null,
            };
            await empty.context.route('**/api/signals/v2?*', route => route.fulfill({ json: payload }));
            await empty.page.goto(`${base}/v9?market=US&mode=standard&enableSocial=false`, { waitUntil: 'domcontentloaded' });
            const rail = empty.page.getByRole('complementary', { name: 'Market headlines' });
            await rail.getByText(/News sentiment unavailable/).waitFor();
            assert.doesNotMatch(await rail.innerText(), /50\/100/);
            delete payload.data.metadata.news_evidence.headline_sentiment_score;
            await empty.page.reload({ waitUntil: 'domcontentloaded' });
            await rail.getByText(/No recent market headlines/).waitFor();
            assert.doesNotMatch(await rail.innerText(), /News sentiment/);
        });
    } finally { await empty.context.close(); }
    for (const market of ['US', 'MY']) for (const width of [1280, 375]) for (const unknown of [false, true]) {
        const { context, page } = await setup(width, 'light', false, { market, unknown });
        await scenario(`V9 ${market} freshness ${unknown ? 'unknown' : 'observed'} ${width}`, async () => {
            await page.goto(`${base}/v9?market=${market}&mode=standard&enableSocial=true`, { waitUntil: 'domcontentloaded' });
            const evidence = page.getByRole('region', { name: 'Explore indicators' });
            await evidence.waitFor();
            const row = evidence.locator(`button[data-indicator="${market === 'MY' ? 'news' : 'vix'}"]`);
            await row.waitFor();
            const text = await row.innerText();
            assert.equal(await row.getAttribute('title'), market === 'US' ? 'Next expected: Cboe trading session' : 'Next update: on refresh');
            assert.doesNotMatch(text, /Next expected|Next update/);
            if (unknown) {
                assert.match(text, /Observation time unknown/);
                assert.equal(await row.getByRole('meter', { name: 'Age against freshness limit' }).count(), 0);
            } else {
                assert.match(text, /Observed/);
                assert.match(text, /Fresh · Observed/);
                await row.getByRole('meter', { name: 'Age against freshness limit' }).waitFor();
            }
            await row.click();
            const detail = page.getByRole(width <= 900 ? 'dialog' : 'complementary', { name: width <= 900 ? 'Indicator detail' : 'Selected indicator' });
            await detail.waitFor();
            const detailText = await detail.innerText();
            assert.match(detailText, /Retrieved/);
            assert.match(detailText, /12 Sept? 2026, 00:15:00 UTC/);
            if (unknown) assert.equal(await detail.locator('dt', { hasText: /^Observed$/ }).locator('..').locator('dd').innerText(), 'Observation time unknown');
            else {
                assert.match(detailText, /Observed/);
                assert.match(detailText, /11 Sept? 2026, 22:00:00 UTC/);
            }
            if (market === 'MY') assert.match(detailText, /Evaluated/);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'document overflow');
        });
        await context.close();
    }
    if (process.env.SIGNAL_QA_PALETTE_REFERENCE) {
        const referenceContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
        const referencePage = await referenceContext.newPage();
        await referencePage.goto(pathToFileURL(path.resolve(process.env.SIGNAL_QA_PALETTE_REFERENCE)).href);
        await referencePage.getByText('Graphite & sky').waitFor();
        await referencePage.screenshot({ path: `${output}/reference.png` });
        await referenceContext.close();
    } else report.checks.push('Palette reference screenshot skipped: SIGNAL_QA_PALETTE_REFERENCE not set.');
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
        const { context, page } = await setup(width, theme);
        await scenario(`market landing ${width} ${theme}`, async () => {
            await page.goto(`${base}/v9`, { waitUntil: 'domcontentloaded' });
            await page.getByTestId('v9-workspace').filter({ visible: true }).waitFor();
            await page.getByRole('heading', { level: 1 }).waitFor();
            await page.getByRole('group', { name: 'Select market' }).waitFor();
            await page.getByRole('region', { name: 'Market assessment' }).waitFor();
            const crossCheck = page.getByRole('region', { name: 'Cross-Market Check' });
            await crossCheck.waitFor();
            await crossCheck.getByText('Credit Stress').waitFor();
            await crossCheck.getByText('Equal-Weight Breadth').waitFor();
            await crossCheck.getByText('Safe-Haven Demand').waitFor();
            const fngCard = page.getByRole('region', { name: 'CNN Fear & Greed' });
            await fngCard.waitFor();
            assert.match(await fngCard.innerText(), /31\s*\/\s*100/);
            await page.getByRole('heading', { name: 'Score history', exact: true }).waitFor();
            const scoreChart = page.getByRole('region', { name: 'Market score and history' });
            const plot = scoreChart.getByRole('slider', { name: /market condition score/i });
            await plot.waitFor();
            await page.getByTestId('benchmark-overlay-path').waitFor();
            const scoreCaption = scoreChart.getByTestId('score-axis-caption');
            const benchmarkCaption = scoreChart.getByTestId('benchmark-axis-caption');
            assert.equal(await scoreCaption.innerText(), 'Score');
            assert.equal(await benchmarkCaption.innerText(), 'VOO change (%)');
            const [plotBox, scoreCaptionBox, benchmarkCaptionBox] = await Promise.all([
                plot.boundingBox(), scoreCaption.boundingBox(), benchmarkCaption.boundingBox(),
            ]);
            assert.ok(plotBox && scoreCaptionBox && benchmarkCaptionBox);
            assert.ok(scoreCaptionBox.x < plotBox.x && benchmarkCaptionBox.x + benchmarkCaptionBox.width > plotBox.x + plotBox.width,
                'axis captions flank the chart on their corresponding sides');
            assert.equal(await scoreChart.getByTestId('score-history-axis').evaluate(axis => getComputedStyle(axis).fontSize), width === 375 ? '12px' : '13px');
            assert.equal(await scoreChart.locator('output').evaluate(readout => getComputedStyle(readout).fontSize), width === 375 ? '13px' : '14px');
            const plotDates = scoreChart.getByTestId('score-history-dates').locator('span:visible');
            assert.equal(await plotDates.count(), width === 375 ? 2 : 3, 'phone dates keep the plotted endpoints');
            assert.match(await scoreChart.locator('output time').innerText(), /^\d{1,2} [A-Z][a-z]+ \d{4}$/, 'the readout keeps the selected point’s full date');
            if (width === 1280) {
                const legendBox = await scoreChart.getByLabel('Score ranges').boundingBox();
                const historyBox = await scoreChart.getByText('History and comparison details', { exact: true }).boundingBox();
                assert.ok(legendBox && historyBox && plotBox.height <= 282 && (plotBox.height >= 281
                    || historyBox.y - legendBox.y - legendBox.height < 24), 'desktop plot uses the available space up to 282px');
            }
            if (width === 375) {
                assert.equal(plotBox.height, 168, 'phone plot stays compact');
                const range = scoreChart.getByRole('group', { name: 'Chart range' });
                assert.equal(await range.getByRole('button').count(), 7);
                assert.ok(await range.evaluate(group => {
                    const bounds = group.getBoundingClientRect();
                    return [...group.querySelectorAll('button')].every(button => {
                        const rect = button.getBoundingClientRect();
                        return rect.width >= 44 && rect.height >= 44 && rect.right <= bounds.right && rect.bottom <= bounds.bottom;
                    });
                }), 'phone range controls retain their tap targets within the group');
            }
            const benchmarkColour = theme === 'dark' ? 'rgb(128, 175, 240)' : 'rgb(56, 107, 176)';
            const benchmarkAppearance = await page.evaluate(() => {
                const line = document.querySelector('[data-testid="benchmark-overlay-path"]');
                const daily = document.querySelector('svg[role="slider"] g[data-origin] path');
                assertNotNull(daily, 'daily score line');
                const marker = document.querySelector('[data-testid="benchmark-overlay-marker"]');
                const legend = document.querySelector('[data-testid="benchmark-overlay-legend"]');
                const axis = document.querySelector('[data-testid="benchmark-overlay-axis"]');
                const scoreAxis = document.querySelector('[data-testid="score-history-axis"]');
                const zero = document.querySelector('[data-testid="benchmark-overlay-zero"]');
                assertNotNull(line, 'benchmark line');
                assertNotNull(marker, 'benchmark marker');
                assertNotNull(legend, 'benchmark legend');
                assertNotNull(axis, 'benchmark percentage axis');
                assertNotNull(scoreAxis, 'daily score axis');
                assertNotNull(zero, 'benchmark zero guide');
                const fill = line.previousElementSibling;
                const outline = line.nextElementSibling?.querySelector('path');
                assertNotNull(outline, 'daily score outline');
                return {
                    dailyColour: getComputedStyle(daily).stroke,
                    lineColour: getComputedStyle(line).stroke,
                    lineDash: getComputedStyle(line).strokeDasharray,
                    markerColour: marker.tagName.toLowerCase() === 'circle' ? getComputedStyle(marker).stroke : getComputedStyle(marker).borderTopColor,
                    legendColour: getComputedStyle(legend).borderTopColor,
                    legendStyle: getComputedStyle(legend).borderTopStyle,
                    axes: [getComputedStyle(scoreAxis).color, getComputedStyle(axis).color],
                    aboveFill: fill?.getAttribute('fill')?.startsWith('url('),
                    outlineColour: getComputedStyle(outline).stroke,
                    outlineMatches: outline.getAttribute('d') === daily.getAttribute('d')
                        && outline.getAttribute('stroke-dasharray') === daily.getAttribute('stroke-dasharray'),
                    outlineExtraWidth: parseFloat(getComputedStyle(outline).strokeWidth) - parseFloat(getComputedStyle(daily).strokeWidth),
                    zeroColour: getComputedStyle(zero).stroke,
                    zeroOpacity: Number(getComputedStyle(zero).strokeOpacity),
                    zeroStart: Number(zero.getAttribute('y1')),
                    zeroEnd: Number(zero.getAttribute('y2')),
                    benchmarkStart: Number(line.getAttribute('d').match(/^M[^,]+,(-?[\d.]+)/)?.[1]),
                };
                function assertNotNull(element, label) {
                    if (!element) throw new Error(`${label} is missing`);
                }
            });
            assert.notEqual(benchmarkAppearance.dailyColour, benchmarkColour, 'daily score stays distinct from the benchmark');
            assert.equal(benchmarkAppearance.lineColour, benchmarkColour, 'benchmark uses blue');
            assert.ok(['none', ''].includes(benchmarkAppearance.lineDash), 'benchmark line is solid');
            assert.equal(benchmarkAppearance.markerColour, benchmarkColour, 'benchmark selected marker matches');
            assert.equal(benchmarkAppearance.legendColour, benchmarkColour, 'benchmark legend colour matches');
            assert.equal(benchmarkAppearance.legendStyle, 'solid', 'benchmark legend is solid');
            const axisColour = theme === 'dark' ? 'rgb(148, 163, 184)' : 'rgb(82, 99, 120)';
            assert.deepEqual(benchmarkAppearance.axes, [axisColour, axisColour], 'both axes use neutral slate');
            assert.ok(benchmarkAppearance.aboveFill, 'VOO is painted above the score fill');
            assert.equal(benchmarkAppearance.outlineColour, theme === 'dark' ? 'rgb(22, 28, 34)' : 'rgb(255, 255, 255)');
            assert.ok(benchmarkAppearance.outlineMatches, 'the outline follows the same daily path and dash pattern');
            assert.ok(Math.abs(benchmarkAppearance.outlineExtraWidth - 2) < .01, 'one pixel outline on either side');
            assert.equal(benchmarkAppearance.zeroColour, benchmarkColour, 'zero guide uses the benchmark hue');
            assert.ok(benchmarkAppearance.zeroOpacity > 0 && benchmarkAppearance.zeroOpacity < .5, 'zero guide stays subtle');
            assert.ok(benchmarkAppearance.zeroStart >= 0 && benchmarkAppearance.zeroStart <= 226, 'zero guide lies inside the plot');
            assert.equal(benchmarkAppearance.zeroStart, benchmarkAppearance.zeroEnd, 'benchmark zero guide is horizontal');
            assert.equal(benchmarkAppearance.zeroStart, benchmarkAppearance.benchmarkStart, 'guide meets the rebased benchmark at 0%');
            if (width === 1280) {
                const collapseBtn = page.getByRole('button', { name: 'Collapse sidebar' });
                const beforeRect = await collapseBtn.boundingBox();
                await collapseBtn.click();
                const expandBtn = page.getByRole('button', { name: 'Expand sidebar' });
                await expandBtn.waitFor();
                const afterRect = await expandBtn.boundingBox();
                assert.ok(beforeRect && afterRect && Math.abs(beforeRect.x - afterRect.x) <= 1 && Math.abs(beforeRect.y - afterRect.y) <= 1, 'sidebar toggle stays stationary');
                await expandBtn.click();
                await page.getByRole('button', { name: 'Collapse sidebar' }).waitFor();

                const overlayToggle = page.getByRole('checkbox', { name: /Overlay VOO \(S&P 500\)/i });
                await overlayToggle.waitFor();
                assert.equal(await overlayToggle.isChecked(), true, 'overlay checked by default');
                await overlayToggle.uncheck();
                assert.equal(await page.getByTestId('benchmark-overlay-path').count(), 0, 'overlay hidden when unchecked');
                assert.equal(await page.getByTestId('benchmark-overlay-zero').count(), 0, 'zero guide follows the benchmark toggle');
                assert.equal(await benchmarkCaption.count(), 0, 'benchmark caption follows its overlay');
                const [scoreOnlyPlot, scoreOnlyCaption, scoreOnlyAxis] = await Promise.all([
                    plot.boundingBox(), scoreCaption.boundingBox(), scoreChart.getByTestId('score-history-axis').boundingBox(),
                ]);
                assert.ok(scoreOnlyPlot && scoreOnlyCaption && scoreOnlyAxis && scoreOnlyAxis.x > scoreOnlyPlot.x
                    && Math.abs(scoreOnlyCaption.x + scoreOnlyCaption.width - scoreOnlyAxis.x - scoreOnlyAxis.width) < 1,
                    'the score caption follows the score-only right axis');
                await overlayToggle.check();
                await page.getByTestId('benchmark-overlay-path').waitFor();
                await page.getByTestId('benchmark-overlay-zero').waitFor({ state: 'attached' });
            }
            await page.getByRole('region', { name: 'Explore indicators' }).waitFor();
            const headlines = page.getByRole('complementary', { name: 'Market headlines' });
            await headlines.getByRole('heading', { name: 'What is moving US markets' }).waitFor();
            assert.match(await headlines.innerText(), /News sentiment \d+\/100 · 14 headlines in 24h · 50 is neutral\. Excluded from the market score\./);
            assert.equal(await headlines.getByRole('article').count(), 2);
            assert.equal(await page.locator('[aria-label="Market brief"]').count(), 0);
            await headlines.getByRole('article').nth(1).waitFor();
            assert.ok(await headlines.evaluate(panel => {
                const bounds = panel.getBoundingClientRect();
                const reading = panel.querySelector('p').getBoundingClientRect();
                if (reading.top < panel.querySelector('button').getBoundingClientRect().bottom || reading.right > bounds.right) return false;
                let bottom = reading.bottom;
                return [...panel.querySelectorAll('article')].every(row => {
                    const rect = row.getBoundingClientRect();
                    const title = row.firstElementChild.getBoundingClientRect();
                    const meta = row.lastElementChild.getBoundingClientRect();
                    const fits = rect.top >= bottom && rect.left >= bounds.left && rect.right <= bounds.right
                        && title.bottom <= meta.top && meta.bottom <= bounds.bottom && row.scrollWidth <= row.clientWidth;
                    bottom = rect.bottom;
                    return fits && getComputedStyle(row).borderRadius === '0px';
                });
            }), 'headlines are flat, separated and contained');
            await headlines.screenshot({ path: `${output}/headlines-${width}-${theme}.png` });
            await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'document overflow');
            const mainWidth = await page.locator('main:visible').first().evaluate(node => node.getBoundingClientRect().width);
            if (width === 375 && theme === 'light') {
                const geometry = await page.evaluate(() => {
                    const shell = [...document.querySelectorAll('[data-testid="v9-workspace"]')].find(el => el.getBoundingClientRect().width > 0);
                    const main = shell?.querySelector('main');
                    return [shell, main?.parentElement, main, ...Array.from(main?.children || []).slice(0, 4)].filter(Boolean).map(el => {
                        const rect = el.getBoundingClientRect(), css = getComputedStyle(el);
                        return { className: el.className, left: rect.left, right: rect.right, width: rect.width, display: css.display, grid: css.gridTemplateColumns };
                    });
                });
                report.checks.push({ name: 'mobile geometry', viewport: await page.evaluate(() => ({ innerWidth, clientWidth: document.documentElement.clientWidth })), geometry });
            }
            assert.ok(width > 768 || mainWidth >= width * .88, `market main uses only ${mainWidth}px of ${width}px viewport`);
            const dark = theme === 'dark';
            const palette = dark ? {
                '--canvas': '#080a0d', '--surface': '#121619', '--surface-muted': '#20272c', '--surface-subtle': '#181d21', '--line': '#2a3036',
                '--brand': '#9cbad4', '--brand-soft': '#202d39', '--ink': '#f4f7fb', '--muted': '#b2bdc9',
                '--cta': '#ddf9ef', '--on-cta': '#101820', '--secondary-hover': '#2e3944',
                '--up': '#58dfb4', '--down': '#ff8387', '--caution': '#ffc06a', '--benchmark-line': '#abbaff',
            } : {
                '--canvas': '#f3f5f8', '--surface': '#fff', '--surface-muted': '#edf1f5', '--surface-subtle': '#f7f9fb', '--line': '#dce2e9',
                '--brand': '#365f84', '--brand-soft': '#e8eff6', '--ink': '#151e2c', '--muted': '#485769',
                '--cta': '#365f84', '--on-cta': '#fff', '--secondary-hover': '#e2e9ee',
                '--up': '#08734f', '--down': '#bb343f', '--caution': '#884700', '--benchmark-line': '#4c5db3',
            };
            // Check each token once per theme. Verify rendered controls at every breakpoint.
            if (width === 1280) {
                const actual = await page.getByTestId('v9-workspace').filter({ visible: true }).evaluate((node, keys) => {
                    const css = getComputedStyle(node);
                    return Object.fromEntries(keys.map(key => [key, css.getPropertyValue(key).trim().toLowerCase()]));
                }, Object.keys(palette));
                report.checks.push({ name: `palette ${theme}`, palette: actual });
                assert.deepEqual(actual, palette);
            }
            const hexToRgb = hex => `rgb(${hex.slice(1).match(/../g).map(value => Number.parseInt(value, 16)).join(', ')})`;
            const shellBackground = await page.getByTestId('v9-workspace').filter({ visible: true }).evaluate(node => getComputedStyle(node).backgroundColor);
            assert.equal(shellBackground, hexToRgb(palette['--canvas']), 'canvas uses the resolved V9 theme');
            const nav = page.getByRole('navigation', { name: width <= 860 ? 'Mobile navigation' : 'Primary navigation', exact: true });
            const currentNav = nav.locator('[aria-current="page"]');
            const navAppearance = await currentNav.evaluate(node => {
                const css = getComputedStyle(node);
                return { background: css.backgroundColor, text: css.color };
            });
            assert.equal(navAppearance.background, hexToRgb(dark ? '#e9f2ef' : '#18312f'), 'active navigation inverts the workspace surface');
            assert.equal(navAppearance.text, hexToRgb(dark ? '#0e1a19' : '#ffffff'), 'active navigation uses contrasting neutral text');
            assert.notEqual(navAppearance.text, hexToRgb(palette['--up']), 'navigation is distinct from positive returns');
            if (width > 960) {
                const market = page.getByRole('group', { name: 'Select market', exact: true });
                const selected = market.locator('button[aria-pressed=true]');
                const slider = market.locator('span[aria-hidden=true]');
                await slider.waitFor();
                assert.equal(await slider.evaluate(node => getComputedStyle(node).backgroundColor),
                    navAppearance.background, 'selected market uses the active workspace fill');
                assert.equal(await selected.evaluate(node => getComputedStyle(node).color), navAppearance.text);
            }
            const secondary = page.getByRole('button', { name: 'Advanced Market', exact: true });
            await page.mouse.move(0, 0);
            const secondaryAppearance = await secondary.evaluate(node => {
                const css = getComputedStyle(node);
                return { background: css.backgroundColor, text: css.color };
            });
            assert.equal(secondaryAppearance.background, hexToRgb(palette['--surface-subtle']), 'secondary action uses the subtle surface');
            assert.equal(secondaryAppearance.text, hexToRgb(palette['--ink']), 'secondary action uses readable neutral text');
            await page.screenshot({ path: `${output}/market-${width}-${theme}.png` });

            await page.getByRole('region', { name: 'Market assessment' }).getByRole('button', { name: /What changed today\?/i }).click();
            const timeline = page.getByRole('region', { name: 'Intraday market timeline' });
            await timeline.getByText(/VIX rose from 29.8 to 30.4/).waitFor();
            await timeline.evaluate(node => window.scrollBy(0, node.getBoundingClientRect().top - 80));
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'timeline document overflow');
            await page.screenshot({ path: `${output}/today-${width}-${theme}.png` });
            const older = timeline.getByRole('button', { name: 'Load older captures' });
            await older.scrollIntoViewIfNeeded();
            if (width <= 768) {
                await older.evaluate(node => window.scrollBy(0, node.getBoundingClientRect().bottom - (window.innerHeight - 110)));
                const box = await older.boundingBox(), nav = await page.getByRole('navigation', { name: 'Mobile navigation' }).boundingBox();
                assert.ok(box && nav && box.y + box.height <= nav.y, 'Load older captures obscured by mobile navigation');
            }
        });
        await context.close();
    }
    const { context, page } = await setup(1280, 'dark');
    await scenario('Market summary opens the intraday timeline and preserves configuration', async () => {
        await page.goto(`${base}/v9?mode=contrarian&enableSocial=false`, { waitUntil: 'domcontentloaded' });
        const summary = page.getByRole('region', { name: 'Market assessment' });
        await summary.getByRole('button', { name: /What changed today\?/i }).click();
        await page.waitForURL(url => url.searchParams.get('tab') === 'today' && url.searchParams.get('mode') === 'contrarian' && url.searchParams.get('enableSocial') === 'false');
        const timeline = page.getByRole('tabpanel', { name: 'Today', exact: true });
        await timeline.getByText(/VIX rose from 29.8 to 30.4/).waitFor();
        await timeline.getByRole('button', { name: /earlier|older/i }).click();
        await timeline.getByText('First recorded reading.', { exact: true }).waitFor();
        await page.reload();
        await timeline.getByText(/VIX rose from 29.8 to 30.4/).waitFor();
        await page.getByRole('button', { name: 'Malaysia · Bursa', exact: true }).click();
        await page.waitForURL(url => url.searchParams.get('market') === 'MY' && url.searchParams.get('tab') === 'today');
        await timeline.waitFor();
        const myHeadlines = page.getByRole('complementary', { name: 'Market headlines' });
        await myHeadlines.getByRole('heading', { name: /Malaysia/ }).waitFor();
        assert.doesNotMatch(await myHeadlines.innerText(), /News sentiment/);
        assert.equal(await timeline.getByText(/VIX rose/).count(), 0);
    });
    await scenario('Today configuration switch preserves selection', async () => {
        await page.goto(`${base}/v9?market=US&mode=standard&enableSocial=false&view=market&tab=today`, { waitUntil: 'domcontentloaded' });
        const timeline = page.getByRole('tabpanel', { name: 'Today' });
        await timeline.getByText(/VIX rose/).waitFor();
        await page.getByRole('button', { name: 'Contrarian', exact: true }).click();
        await page.waitForURL(url => url.searchParams.get('mode') === 'contrarian');
        await timeline.getByText(/VIX rose/).waitFor();
        await page.getByRole('button', { name: 'Malaysia · Bursa', exact: true }).click();
        await page.waitForURL(url => url.searchParams.get('market') === 'MY');
        await timeline.getByText(/No captures for this market/).waitFor();
    });
    await scenario('market actions remain in V9', async () => {
        await page.goto(`${base}/v9?market=US&view=market`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('heading', { name: 'Score history', exact: true }).waitFor();
        await page.getByText(/VIX is above 25/).first().waitFor();
        const body = await page.locator('main:visible').innerText();
        assert.match(body, /47%|52%/); assert.match(body, /40%|47%/);
        for (const name of [/change details/i, /review source coverage/i, /explore market context/i]) {
            const control = page.getByRole('button', { name }).or(page.getByRole('link', { name })).first();
            if (await control.isVisible()) {
                await control.click();
                assert.equal(new URL(page.url()).pathname, '/v9', `${name} left V9`);
                await page.goto(`${base}/v9?market=US&view=market`, { waitUntil: 'domcontentloaded' });
            }
        }
        const advanced = page.getByRole('button', { name: 'Advanced Market' });
        await advanced.click();
        await page.getByRole('button', { name: 'Advanced Market', pressed: true }).waitFor();
        assert.equal(await advanced.getAttribute('aria-pressed'), 'true');
        assert.equal(new URL(page.url()).pathname, '/v9');
    });
    for (const width of [1280, 375]) {
        const { context, page: historyPage } = await setup(width, 'light');
        await scenario(`V9 US score history views are distinct at ${width}px`, async () => {
            const history = structuredClone(seeds['US:standard:false']);
            const rows = [
                ['2026-04-01', 31, 'reconstructed', '2.1.0', 38, []],
                ['2026-08-01', 46, 'observed', '2.1.0', 58, ['aaii']],
                ['2026-09-09', 51, 'observed', '2.1.0', 49, []],
                ['2026-09-10', 55, 'observed', '2.1.0'],
                ['2026-09-11', 54, 'observed', '2.1.0', 42, []],
                ['2026-09-12', us.composite_score, 'observed', '2.2.0', us.composite_score, []],
            ];
            history.data.metadata.score_history = rows.map(([date, score, origin, model_version, recalculated, missing_inputs]) => ({
                date, score, origin, model_version, tier: 'neutral',
                ...(recalculated === undefined ? {} : { recalculated_v220: { score: recalculated, missing_inputs } }),
            }));
            history.data.metadata.trend_context = { score_trend: 'Fixture mixed-model live trend', last_signal_change: 'Fixture mixed-model comparison', note: 'Fixture only' };
            const summary = { date: '2026-09-11', score: 54, tier: 'neutral', origin: 'observed', coverageNote: null, hasFullEvidence: true, updatedAt: '2026-09-11T20:00:00Z' };
            await context.route('**/api/signals/v2?*', route => {
                const params = new URL(route.request().url()).searchParams;
                return params.get('market') === 'US' && params.get('mode') === 'standard' && params.get('enableSocial') === 'false'
                    ? route.fulfill({ json: history }) : route.fallback();
            });
            await context.route('**/api/signals/replay?*', route => {
                const params = new URL(route.request().url()).searchParams;
                return route.fulfill({ json: { success: true, data: params.has('date')
                    ? { summary, confidenceLevel: 'normal', agreementPercent: 50, majoritySignal: 'NEUTRAL', components: [], scoreDrivers: [], indexTrend: [], signalQuality: {}, interpretationContext: {}, metadata: {} }
                    : { market: params.get('market'), mode: params.get('mode'), enableSocial: params.get('enableSocial') === 'true', summaries: [summary] } } });
            });
            await historyPage.goto(`${base}/v9?view=market&market=US&mode=standard&enableSocial=false&advanced=1`, { waitUntil: 'domcontentloaded' });
            const score = historyPage.getByRole('region', { name: 'Market score and history' });
            const hero = historyPage.getByRole('region', { name: 'Market assessment' });
            const slider = score.getByRole('slider', { name: 'Market condition score' });
            const modelInfo = score.locator('summary[aria-label="Score model details"]');
            const recorded = score.getByRole('button', { name: 'As recorded', exact: true });
            const calculated = score.getByRole('button', { name: 'Recalculated with v2.2.0', exact: true });
            const replay = score.getByRole('button', { name: 'Open historical snapshot' });
            const groups = slider.locator('g[data-origin]');
            await modelInfo.waitFor();
            await modelInfo.click();
            await calculated.waitFor();
            assert.equal(await calculated.getAttribute('aria-pressed'), 'true');
            const [modelBox, plotBox] = await Promise.all([calculated.locator('../..').boundingBox(), slider.boundingBox()]);
            assert.ok(modelBox && plotBox && modelBox.y + modelBox.height <= plotBox.y, 'open model details leave the chart accessible');
            const average = score.getByRole('checkbox', { name: 'Show 14-day average' });
            await average.waitFor();
            assert.equal(await average.isChecked(), true, 'V9 defaults to showing the trailing average');
            await score.getByTitle('14-day trailing average').waitFor();
            await score.getByText(/Daily scores stay visible/).waitFor();
            const chartOutput = score.locator('output');
            assert.match(await chartOutput.innerText(), new RegExp(`Daily\\s*${us.composite_score}\\s*/100`));
            assert.match(await chartOutput.innerText(), new RegExp(`14d avg\\s*${((42 + us.composite_score) / 2).toFixed(1)}\\s*/100`));
            assert.ok(await score.getByTestId('v9-score-trend-path').count() > 0, 'trend is drawn for contiguous readings');
            await average.uncheck();
            assert.equal(await average.isChecked(), false, 'exact daily view is available');
            assert.doesNotMatch(await chartOutput.innerText(), /\dd avg/, 'daily view omits smoothed value');
            await historyPage.reload();
            await average.waitFor();
            assert.equal(await average.isChecked(), false, 'saved daily view survives reload');
            await modelInfo.click();
            assert.equal(await score.getByTestId('v9-score-trend-path').count(), 0, 'daily view has no smoothed overlay');
            await average.check();
            assert.ok(await score.getByTestId('v9-score-trend-path').count() > 0, 'smooth trend can be restored');
            await recorded.click();
            assert.equal(await recorded.getAttribute('aria-pressed'), 'true');
            assert.equal(await groups.count(), 5, '3M only shows dates inside its recorded window');
            await hero.getByText('Scoring model changed from v2.1.0 to v2.2.0. Score comparison unavailable.').waitFor();
            assert.equal(await hero.getByRole('button', { name: /points vs prior snapshot/ }).count(), 0);
            await historyPage.getByText('How to read this assessment · methodology and limits').click();
            await historyPage.getByText('No earlier comparable score supplied. A change cannot be established.').waitFor();
            assert.equal(await groups.last().locator('path').count(), 0, 'recorded line breaks between models');
            assert.equal(await score.getByText(/^(High|Low) \d+$/).count(), 0, 'recorded extrema never compare different models');
            await score.getByText('History and comparison details').click();
            assert.equal(await score.getByText('Fixture mixed-model live trend').count(), 0);
            await slider.press('ArrowLeft');
            assert.match(await slider.getAttribute('aria-valuetext'), /11 Sept? 2026, score 54\. Observed\./);
            const sourceDetails = score.getByText('Source details', { exact: true });
            await sourceDetails.press('Enter');
            await sourceDetails.locator('..').getByText(/Observed · Model v2\.1\.0/).waitFor();
            await sourceDetails.press('Enter');
            await replay.waitFor();
            await calculated.click();
            assert.match(await slider.getAttribute('aria-valuetext'), /11 Sept? 2026, score 42\. Recalculated · Observed\./);
            assert.doesNotMatch(await chartOutput.innerText(), /Recalculated|Observed|v2\.2\.0/, 'model metadata stays in source details');
            await sourceDetails.press('Enter');
            await sourceDetails.locator('..').getByText(/Observed · Recalculated with v2\.2\.0/).waitFor();
            await sourceDetails.press('Enter');
            assert.equal(await groups.nth(2).locator('path').count(), 0, 'recalculated line leaves a gap on 10 September');
            assert.equal(await replay.count(), 0, 'recalculated scores cannot open recorded replay');
            assert.equal(await hero.getByTestId('connected-score').innerText(), String(us.composite_score));
            await slider.press('Home');
            assert.match(await slider.getAttribute('aria-valuetext'), /1 Aug 2026, score 58.*Partial · Neutral fallback for AAII Sentiment/);
            await score.getByRole('button', { name: '1M', exact: true }).click();
            assert.equal(await groups.count(), 3, '1M uses the same cutoff in both views');
            await score.getByRole('button', { name: '6M', exact: true }).click();
            await score.getByTitle('28-day trailing average').waitFor();
            assert.equal(await groups.count(), 5, '6M includes 1 Apr 2026 in recalculated view');
            await score.getByRole('button', { name: '1Y', exact: true }).click();
            await score.getByRole('button', { name: '3Y', exact: true }).click();
            await score.getByRole('button', { name: '5Y', exact: true }).click();
            await score.getByRole('button', { name: 'All', exact: true }).click();
            await slider.press('Home');
            assert.match(await slider.getAttribute('aria-valuetext'), /1 Apr 2026, score 38\. Recalculated · Reconstructed\./);
            await recorded.click();
            assert.match(await slider.getAttribute('aria-valuetext'), /1 Apr 2026, score 31\. Reconstructed\./);
            await chartOutput.getByText('Reconstructed', { exact: true }).waitFor();
            assert.doesNotMatch(await chartOutput.innerText(), /Backfilled|Model v/);
            await sourceDetails.press('Enter');
            await sourceDetails.locator('..').getByText(/Reconstructed · Model v2\.1\.0/).waitFor();
            await sourceDetails.press('Enter');
            await slider.press('End');
            await slider.press('ArrowLeft');
            await slider.press('ArrowLeft');
            await calculated.click();
            await score.getByText(/No recalculated score on 10 Sept? 2026/).waitFor();
            assert.ok(await historyPage.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'document overflow');
            await score.screenshot({ path: `${output}/market-history-${width}.png` });
            await recorded.click();
            await slider.press('ArrowRight');
            await replay.click();
            await historyPage.getByRole('heading', { name: /Reading on 11 Sept? 2026/ }).waitFor();
            assert.equal(await historyPage.getByTestId('connected-score').innerText(), '54');
            await score.getByRole('button', { name: 'As recorded', exact: true }).waitFor({ state: 'hidden' });
            await historyPage.getByRole('button', { name: /Return to latest/ }).click();
            await historyPage.getByRole('checkbox', { name: 'Include social in score', exact: true }).check();
            await historyPage.waitForURL(url => url.searchParams.get('enableSocial') === 'true');
            await slider.waitFor({ state: 'visible' });
            assert.equal(await recorded.count(), 0, 'social-on view has no history toggle');
            if (width === 1280) {
                await historyPage.goto(`${base}/v9?view=market&market=MY&mode=standard&enableSocial=false`, { waitUntil: 'domcontentloaded' });
                await score.waitFor();
                assert.equal(await recorded.count(), 0, 'MY view has no history toggle');
                await historyPage.goto(`${base}/v9?view=market&market=US&mode=contrarian&enableSocial=false`, { waitUntil: 'domcontentloaded' });
                await score.waitFor();
                assert.equal(await recorded.count(), 0, 'Contrarian view has no history toggle');
                history.data.metadata.score_history.slice(1).forEach(row => delete row.recalculated_v220);
                await historyPage.goto(`${base}/v9?view=market&market=US&mode=standard&enableSocial=false`, { waitUntil: 'domcontentloaded' });
                await score.getByText('No recalculated scores are available in this range.').waitFor();
                assert.equal(await slider.count(), 0, 'an empty range has no synthetic score or selected point');
                await score.getByRole('button', { name: 'All', exact: true }).click();
                await slider.waitFor();
                assert.match(await slider.getAttribute('aria-valuetext'), /1 Apr 2026, score 38/);

                // Recalculated historical scores are comparable across observed/backfilled
                // provenance; recorded history still keeps source/model breaks.
                const syntheticRows = [
                    ['2026-08-01', 58, 'reconstructed'],
                    ['2026-09-08', 39, 'reconstructed'],
                    ['2026-09-09', 40, 'observed'],
                    ['2026-09-10', 64, 'reconstructed'],
                    ['2026-09-11', 65, 'observed'],
                    ['2026-09-12', 60, 'observed'],
                ];
                history.data.metadata.score_history = syntheticRows.map(([date, value, origin]) => ({
                    date, score: value, origin, model_version: origin === 'observed' ? '2.2.0' : '2.1.0',
                    tier: 'neutral', recalculated_v220: { score: value, missing_inputs: [] },
                }));
                await historyPage.goto(`${base}/v9?view=market&market=US&mode=standard&enableSocial=false&advanced=1`, { waitUntil: 'domcontentloaded' });
                await average.waitFor();
                const smoothGroups = slider.locator('g[data-origin]');
                assert.equal(await smoothGroups.count(), 6, 'historical observations remain individually inspectable');
                assert.equal(await smoothGroups.nth(1).locator('path').count(), 0, '38-day historical gap is not connected');
                assert.equal(await smoothGroups.nth(2).locator('path').count(), 1, 'adjacent recalculated observed/backfilled inputs connect');
                assert.equal(await smoothGroups.nth(3).locator('path').count(), 1, 'source-switching inputs stay connected');
                assert.equal(await score.getByTestId('v9-score-trend-path').count(), 1, 'single continuous recalculated trend after the genuine gap');
                assert.match(await slider.getAttribute('aria-valuetext'), /score 60/, 'inspection keeps actual scores');
                const tierColours = await score.getByLabel('Score ranges').locator('span').evaluateAll(nodes =>
                    nodes.map(node => getComputedStyle(node, '::before').backgroundColor));
                assert.equal(new Set(tierColours).size, 3, 'all three score bands have distinct colours');
                const stops = await slider.locator('linearGradient[id$="-tiers"] stop').evaluateAll(nodes =>
                    nodes.map(node => [node.offset.baseVal, getComputedStyle(node).stopColor]));
                assert.deepEqual(stops.map(([, colour]) => colour), [tierColours[0], tierColours[1], tierColours[1], tierColours[2]]);
                // These values yield a 30–70 score axis. The transition offsets use that scale.
                assert.deepEqual(stops.map(([offset]) => offset), [.25, .25, .875, .875]);
                assert.match(await smoothGroups.nth(2).locator('path').getAttribute('stroke'), /-tiers\)/, 'the 39–40 segment crosses into amber');
                assert.equal(await smoothGroups.nth(3).locator('path').evaluate(path => getComputedStyle(path).stroke), tierColours[1]);
                for (const [value, tier] of [[65, 2], [64, 1], [40, 1], [39, 0]]) {
                    await slider.press('ArrowLeft');
                    assert.match(await slider.getAttribute('aria-valuetext'), new RegExp(`score ${value}\\b`));
                    assert.equal(await chartOutput.locator('i').first().evaluate(node => getComputedStyle(node).backgroundColor),
                        tierColours[tier], `the selected ${value} reading matches the score key`);
                }
                await slider.press('End');
                await average.uncheck();
                assert.equal(await score.getByTestId('v9-score-trend-path').count(), 0, 'daily view hides the average');
                assert.equal(await smoothGroups.nth(2).locator('path').count(), 1, 'daily view still connects comparable recalculated inputs');
                await modelInfo.click();
                await recorded.click();
                assert.equal(await smoothGroups.nth(2).locator('path').count(), 0, 'as-recorded mode retains origin/model breaks');
                await calculated.click();
                await average.check();

                // A missing recalculated day is still a break, even when nearby scores exist.
                delete history.data.metadata.score_history[3].recalculated_v220;
                await historyPage.reload();
                await average.waitFor();
                assert.equal(await slider.locator('g[data-origin]').count(), 5, 'missing recalculated input is omitted');
                assert.equal(await slider.locator('g[data-origin]').nth(3).locator('path').count(), 0, 'missing day is not bridged');
            }
        });
        await context.close();
    }
    await scenario('market and ticker deep links survive reload', async () => {
        await page.goto(`${base}/v9?market=US&view=market&tab=history`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('tab', { name: 'History', exact: true }).waitFor();
        assert.equal(await page.getByRole('tab', { name: 'History', exact: true }).getAttribute('aria-selected'), 'true');
        await page.reload();
        await page.getByRole('tab', { name: 'History', exact: true }).waitFor();
        assert.equal(await page.getByRole('tab', { name: 'History', exact: true }).getAttribute('aria-selected'), 'true');
        await page.goto(`${base}/v9?market=US&view=research&ticker=AAPL&tab=filings`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('link', { name: 'Filings', exact: true }).waitFor();
        await page.reload();
        assert.equal(new URL(page.url()).searchParams.get('ticker'), 'AAPL');
        assert.equal(new URL(page.url()).searchParams.get('tab'), 'filings');
    });
    await scenario('collapsed sidebar retains focus and state across workspace navigation', async () => {
        const start = `${base}/v9?view=market&market=MY&mode=contrarian&enableSocial=false`;
        await page.goto(start, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Collapse sidebar' }).click();
        const expand = page.getByRole('button', { name: 'Expand sidebar' });
        await page.locator('aside').getByRole('link', { name: 'Learn & Glossary' }).waitFor();
        const primary = page.getByRole('navigation', { name: 'Primary navigation' });
        const portfolio = primary.getByRole('button').filter({ hasText: 'Portfolio' });
        await portfolio.press('Enter');
        await page.getByRole('heading', { name: 'Portfolio', exact: true }).waitFor();
        assert.deepEqual(Object.fromEntries(new URL(page.url()).searchParams),
            { view: 'portfolio', market: 'MY', mode: 'contrarian', enableSocial: 'false' });
        assert.equal(await expand.getAttribute('aria-expanded'), 'false');
        assert.equal(await portfolio.getAttribute('aria-current'), 'page');
        assert.ok(await portfolio.evaluate(button => button === document.activeElement));
        await page.goBack();
        await page.waitForURL(start);
        await primary.locator('button[aria-current="page"]').filter({ hasText: 'Market Pulse' }).waitFor();
        assert.equal(await expand.getAttribute('aria-expanded'), 'false');
        await page.reload();
        assert.equal(await page.getByRole('button', { name: 'Collapse sidebar' }).getAttribute('aria-expanded'), 'true');
    });
    await scenario('Market tabs support browser Back and Forward', async () => {
        await page.goto(`${base}/v9?market=US&view=market&tab=evidence`, { waitUntil: 'domcontentloaded' });
        const evidence = page.getByRole('tab', { name: 'Evidence', exact: true });
        await evidence.waitFor();
        await page.getByRole('tab', { name: 'History', exact: true }).click();
        await page.waitForURL(url => url.searchParams.get('tab') === 'history');
        await page.goBack();
        await page.waitForURL(url => url.searchParams.get('tab') === 'evidence');
        await page.waitForFunction(() => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim() === 'Evidence');
        await page.goForward();
        await page.waitForURL(url => url.searchParams.get('tab') === 'history');
        await page.waitForFunction(() => document.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim() === 'History');
    });
    await scenario('MY source and lens controls request matching fixtures', async () => {
        await page.goto(`${base}/v9?market=MY&view=market&mode=standard&enableSocial=false`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('button', { name: 'Contrarian', exact: true }).click();
        await page.waitForURL(url => url.searchParams.get('mode') === 'contrarian');
        await Promise.all([
            page.waitForResponse(response => response.url().includes('/api/signals/v2?') && new URL(response.url()).searchParams.get('market') === 'MY' && new URL(response.url()).searchParams.get('mode') === 'contrarian' && new URL(response.url()).searchParams.get('enableSocial') === 'true'),
            page.getByLabel('Include news in score').check(),
        ]);
        await page.waitForURL(url => url.searchParams.get('enableSocial') === 'true');
        assert.ok(report.requests.some(item => item.signal === 'MY:contrarian:true'));
        assert.equal(await page.getByRole('button', { name: 'Contrarian', exact: true }).getAttribute('aria-pressed'), 'true');
        assert.equal(await page.getByLabel('Include news in score').isChecked(), true);
    });
    await scenario('Market Pulse landing respects market selection and preserves URL', async () => {
        await page.goto(`${base}/v9?market=MY`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('heading', { level: 1, name: /Malaysia · Bursa/i }).waitFor();
        await page.getByTestId('benchmark-axis-caption').filter({ hasText: /^KLCI change \(%\)$/ }).waitFor();
        assert.equal(new URL(page.url()).searchParams.get('market'), 'MY');
        await page.getByRole('button', { name: 'US Market', exact: true }).click();
        await page.waitForURL(url => url.searchParams.get('market') === 'US');
        await page.getByRole('heading', { level: 1, name: /^United States$/i }).waitFor();
    });
    await scenario('quick jump to Discover and ticker stays in V9', async () => {
        const hydrated = page.waitForResponse(response => new URL(response.url()).pathname === '/api/owner/session');
        await page.goto(`${base}/v9?market=US`, { waitUntil: 'domcontentloaded' });
        await hydrated;
        await page.getByRole('heading', { level: 1 }).waitFor();
        await page.getByLabel('Search stocks or pages (Ctrl+K)').click();
        await page.getByRole('dialog').waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('dialog').waitFor({ state: 'hidden' });
        await page.getByLabel('Search stocks or pages (Ctrl+K)').focus();
        await page.keyboard.press('Control+k');
        await page.locator('dialog:modal').waitFor();
        await page.getByRole('link', { name: /Discover · Stock Picker/i }).click();
        assert.equal(new URL(page.url()).pathname, '/v9');
        assert.equal(new URL(page.url()).searchParams.get('view'), 'discover');
        await page.getByLabel('Search stocks or pages (Ctrl+K)').click();
        await page.getByRole('dialog', { name: /Search stocks or pages/ }).getByRole('textbox').fill('MSFT');
        await page.getByRole('link', { name: /MSFT/i }).first().click();
        assert.equal(new URL(page.url()).pathname, '/v9');
        assert.equal(new URL(page.url()).searchParams.get('ticker'), 'MSFT');
    });
    await scenario('research filings, peers and ticker stay in V9', async () => {
        await page.goto(`${base}/v9?market=US&view=research&ticker=AAPL`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('navigation').filter({ has: page.getByRole('link', { name: 'Filings', exact: true }) }).waitFor();
        for (const name of ['Filings', 'Peers']) {
            await page.getByRole('link', { name, exact: true }).click();
            await page.waitForURL(url => url.searchParams.get('tab') === name.toLowerCase());
            assert.equal(new URL(page.url()).pathname, '/v9');
            assert.equal(new URL(page.url()).searchParams.get('tab'), name.toLowerCase());
        }
        await page.getByRole('searchbox', { name: 'Company or ticker' }).fill('MSFT');
        await page.getByRole('button', { name: 'Read ticker directly' }).click();
        assert.equal(new URL(page.url()).pathname, '/v9');
        assert.equal(new URL(page.url()).searchParams.get('ticker'), 'MSFT');
    });
    await scenario('guest owner boundary stays in V9', async () => {
        await page.goto(`${base}/v9?market=US&view=research&ticker=AAPL&tab=monitoring`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('heading', { name: 'Monitoring rules', exact: true }).waitFor();
        const unlock = page.getByRole('link', { name: 'Unlock Signal' });
        const returnUrl = new URL(new URL(await unlock.getAttribute('href'), base).searchParams.get('next'), base);
        assert.equal(returnUrl.searchParams.get('ticker'), 'AAPL');
        assert.equal(returnUrl.searchParams.get('market'), 'US');
        assert.equal(returnUrl.searchParams.get('tab'), 'monitoring');
        assert.equal(new URL(page.url()).pathname, '/v9');
    });
    await scenario('portfolio, discover and learn navigation', async () => {
        for (const view of ['home', 'market', 'portfolio', 'discover', 'research', 'learn']) {
            await page.goto(`${base}/v9?market=US&view=${view}`, { waitUntil: 'domcontentloaded' });
            await page.getByTestId('v9-workspace').filter({ visible: true }).waitFor();
            assert.equal(new URL(page.url()).pathname, '/v9');
            assert.equal(new URL(page.url()).searchParams.get('view'), view);
            const legacy = await page.locator('header:visible a, aside:visible a, nav[aria-label="Mobile navigation"]:visible a').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')).filter(href => /^\/(?:main-v8|research-v8|research)(?:[?#/]|$)/.test(href || '')));
            assert.deepEqual(legacy, [], `${view} global navigation contains legacy destinations`);
        }
        await page.goto(`${base}/v9?market=US&view=portfolio`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('heading', { name: 'No holdings yet', exact: true }).waitFor();
        assert.equal(await page.getByRole('link', { name: 'Import holdings', exact: true }).count(), 1, 'empty portfolio view renders a single import CTA');
        await page.screenshot({ path: `${output}/portfolio-1280-dark.png` });
        await page.getByRole('link', { name: 'Manage', exact: true }).click();
        await page.waitForURL(url => url.searchParams.get('tab') === 'manage');
        assert.equal(new URL(page.url()).pathname, '/v9');
        await page.getByRole('link', { name: 'Holdings', exact: true }).click();
        await page.waitForURL(url => !url.searchParams.has('tab'));
        const discoveryRequestsBeforeAlerts = report.requests.filter(r => r === 'GET /api/research/discovery').length;
        await page.goto(`${base}/v9?market=US&view=discover&discover=alerts`, { waitUntil: 'networkidle' });
        await page.getByRole('tab', { name: 'Alerts', exact: true }).waitFor();
        assert.equal(report.requests.filter(r => r === 'GET /api/research/discovery').length, discoveryRequestsBeforeAlerts, 'Discover Alerts skips US trend discovery scan');
        await page.goto(`${base}/v9?market=US&view=discover&discover=calendar`, { waitUntil: 'domcontentloaded' });
        await page.getByRole('region', { name: 'Empty calendar' }).waitFor();
        await page.screenshot({ path: `${output}/discover-calendar-1280-dark.png` });
        await page.getByRole('button', { name: 'Show full calendar grid' }).click();
        await page.getByTestId('research-calendar-grid').waitFor();
        await page.goto(`${base}/v9?market=US&view=learn`, { waitUntil: 'domcontentloaded' });
        const trackSelect = page.getByLabel('Learn track').filter({ visible: true });
        await trackSelect.waitFor();
        await page.getByRole('heading', { level: 1 }).filter({ visible: true }).waitFor();
        await page.evaluate(() => new Promise(requestAnimationFrame));
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'learn view horizontal overflow');
        await page.screenshot({ path: `${output}/learn-1280-dark.png` });
        await trackSelect.selectOption('v0.1');
        await page.getByTestId('learn-v0-1').waitFor();
    });
    await scenario('shared command palette retains V8 fallback', async () => {
        await page.goto(`${base}/main-v8?market=US`, { waitUntil: 'domcontentloaded' });
        assert.equal(await page.getByRole('checkbox', { name: /Show \d+-day average/ }).count(), 0, 'V8 chart does not expose V9 smoothing');
        await page.getByLabel('Quick jump (Ctrl+K)').click();
        const link = page.getByRole('link', { name: /US Market Pulse/i });
        assert.match(await link.getAttribute('href'), /^\/main-v8\?/);
    });
    await context.close();
    const states = await setup(1280, 'light');
    let stateMode = 'baseline'; let attempts = 0; let releaseLoading;
    const loadingGate = new Promise(resolve => { releaseLoading = resolve; });
    await states.context.route('**/api/signals/intraday?*', async route => {
        const url = new URL(route.request().url());
        if (stateMode === 'loading') await loadingGate;
        if (stateMode === 'retry' && attempts++ === 0) return route.fulfill({ json: { success: false, error: 'Fixture failure' } });
        if (stateMode === 'older-retry' && url.searchParams.has('before') && attempts++ === 0) return route.fulfill({ json: { success: false, error: 'Fixture older failure' } });
        const data = intradayFixture(url);
        if (stateMode === 'baseline') {
            data.data.entries = [{ id: '100', capturedAt: `${data.data.day}T01:00:00.000Z`, score: 43, previousScore: null, delta: null, tier: 'neutral', status: 'baseline', reason: { code: 'baseline', text: 'First recorded reading.' }, accounting: null }];
            data.data.hasEarlierCaptures = false;
        }
        if (stateMode === 'equal') {
            data.data.entries[0].score = data.data.entries[0].previousScore;
            data.data.entries[0].delta = 0;
            data.data.entries[0].reason.text = 'Inputs changed while the score stayed equal.';
        }
        return route.fulfill({ json: data });
    });
    try {
        await scenario('Market Today baseline and equal-score changed input', async () => {
            await states.page.goto(`${base}/v9?market=US&tab=today`, { waitUntil: 'domcontentloaded' });
            const panel = states.page.getByRole('region', { name: 'Intraday market timeline' });
            await panel.getByText('First recorded reading.').waitFor();
            stateMode = 'equal';
            await states.page.goto(`${base}/v9?market=US&view=market&tab=today`, { waitUntil: 'domcontentloaded' });
            await panel.getByText('Inputs changed while the score stayed equal.').waitFor();
            await panel.getByText('Input or score changed').waitFor();
            await panel.getByText('43 → 43/100').waitFor();
        });
        await scenario('Today loading and retry after failed capture read', async () => {
            stateMode = 'loading';
            await states.page.goto(`${base}/v9?market=US&view=market&tab=today`, { waitUntil: 'domcontentloaded' });
            const panel = states.page.getByRole('region', { name: 'Intraday market timeline' });
            await panel.getByText('Loading today’s captures…').waitFor();
            stateMode = 'retry'; attempts = 0; releaseLoading();
            await panel.getByRole('alert').waitFor();
            await panel.getByRole('button', { name: 'Retry today’s captures' }).click();
            await panel.getByText(/VIX rose/).waitFor();
        });
        await scenario('Older capture failure can be retried', async () => {
            stateMode = 'older-retry'; attempts = 0;
            await states.page.goto(`${base}/v9?market=US&view=market&tab=today`, { waitUntil: 'domcontentloaded' });
            const panel = states.page.getByRole('region', { name: 'Intraday market timeline' });
            await panel.getByRole('button', { name: 'Load older captures' }).click();
            await panel.getByText('Older captures could not be loaded.').waitFor();
            await panel.getByRole('button', { name: 'Retry older captures' }).click();
            await panel.getByText('First recorded reading.').waitFor();
        });
    } finally { releaseLoading(); await states.context.close(); }
    const failedLive = await setup(1280, 'dark');
    await failedLive.context.route('**/api/signals/v2?*', route => route.fulfill({ json: { success: false, error: 'Fixture live failure' } }));
    await scenario('Today captures remain usable when live score fails', async () => {
        await failedLive.page.goto(`${base}/v9?market=US&view=market&tab=today`, { waitUntil: 'domcontentloaded' });
        const panel = failedLive.page.getByRole('region', { name: 'Intraday market timeline' });
        await panel.getByText(/VIX rose/).waitFor();
        await panel.getByRole('button', { name: 'Load older captures' }).click();
        await panel.getByText('First recorded reading.').waitFor();
    });
    await failedLive.context.close();
    const deferred = await setup(1280, 'dark');
    let releaseSignals;
    const signalGate = new Promise(resolve => { releaseSignals = resolve; });
    await deferred.context.route('**/api/signals/v2?*', async route => {
        const url = new URL(route.request().url());
        await signalGate;
        const key = `${url.searchParams.get('market') || 'US'}:${url.searchParams.get('mode') || 'standard'}:${url.searchParams.get('enableSocial') || 'true'}`;
        await route.fulfill({ json: seeds[key] });
    });
    try {
        await scenario('Market summary action opens Scenarios', async () => {
            await deferred.page.goto(`${base}/v9?market=US`, { waitUntil: 'domcontentloaded' });
            releaseSignals();
            await deferred.page.getByRole('button', { name: 'Scenarios', exact: true }).click();
            await deferred.page.waitForURL(url => url.searchParams.get('tab') === 'scenarios');
            await deferred.page.goto(`${base}/v9?market=US`, { waitUntil: 'domcontentloaded' });
            await deferred.page.getByRole('button', { name: 'Simulate VIX', exact: true }).click();
            const simulation = deferred.page.getByRole('dialog', { name: 'Simulate VIX' });
            await simulation.getByRole('button', { name: /Explore normalized score scenarios/i }).click();
            await simulation.waitFor({ state: 'hidden' });
            await deferred.page.waitForURL(url => url.searchParams.get('tab') === 'scenarios');
            const tab = deferred.page.getByRole('tab', { name: 'Scenarios', exact: true });
            await tab.waitFor();
            assert.equal(await tab.getAttribute('aria-selected'), 'true');
        });
    } finally { releaseSignals(); await deferred.context.close(); }
    const owned = await setup(1280, 'dark', true);
    await owned.context.addInitScript(() => localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify({ version: 1, updatedAt: '2026-07-26T10:00:00.000Z', holdings: [{ accountLabel: 'Fixture', symbol: 'AAPL', market: 'US', quantity: 10, averageCost: 120, currency: 'USD', importedAt: '2026-07-26T10:00:00.000Z', provenanceLabel: 'QA fixture' }], cashBalances: [] })));
    await scenario('owner monitoring write uses fixture and stays in V9', async () => {
        await owned.page.goto(`${base}/v9?market=US&view=research&ticker=AAPL&tab=monitoring`, { waitUntil: 'domcontentloaded' });
        const editor = owned.page.getByTestId('structured-trigger-editor');
        await editor.waitFor();
        await editor.getByRole('button', { name: 'Add rule' }).click();
        await editor.getByRole('button', { name: 'Save structured rules' }).click();
        await editor.getByText('Structured monitoring rules saved.').waitFor();
        assert.ok(report.requests.some(item => item.ownerWrite?.mode === 'settings' && item.ownerWrite?.symbol === 'AAPL'));
        assert.equal(new URL(owned.page.url()).pathname, '/v9');
    });
    await scenario('watchlist sparkline follows the closing window despite flat daily change', async () => {
        const trend = owned.page.getByRole('img', { name: /^Last 5 closing prices: 96\.00, 99\.00, 100\.00, 98\.00, 200\.00$/ });
        await trend.waitFor();
        assert.equal(await trend.getAttribute('data-tone'), 'up');
        assert.equal(await trend.evaluate(svg => {
            const line = svg.querySelector('polyline');
            const end = line.points.getItem(line.points.numberOfItems - 1);
            const marker = svg.querySelector('circle');
            return marker.cx.baseVal.value === end.x && marker.cy.baseVal.value === end.y;
        }), true);
    });
    await scenario('portfolio manage exact match preserves ticker and market', async () => {
        await owned.page.goto(`${base}/v9?view=portfolio&market=MY&tab=manage`, { waitUntil: 'domcontentloaded' });
        const region = owned.page.getByRole('region', { name: 'Import holdings' });
        await region.getByRole('button', { name: 'Exact match' }).click();
        await owned.page.waitForURL(url => url.searchParams.get('view') === 'research');
        const url = new URL(owned.page.url());
        assert.equal(url.pathname, '/v9');
        assert.equal(url.searchParams.get('ticker'), 'AAPL');
        assert.equal(url.searchParams.get('market'), 'US');
    });
    await owned.context.close();
}
async function runDailyBrief() {
    const { page, context } = await setup(390, 'dark');
    try {
        await scenario('daily brief follows Malaysian days, keeps market settings and separates older news', async () => {
            const fixture = structuredClone(seeds['US:standard:false']);
            const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format();
            fixture.data.metadata.index_trend = [
                { symbol: '^IXIC', price: 20000, changePercent: 1.09, trend: 'positive' },
                { symbol: '^DJI', price: 40000, changePercent: -0.31, trend: 'negative' },
            ];
            const start = Date.parse(day + 'T00:00:00+08:00');
            const next = start + 86_400_000;
            fixture.data.metadata.articles = [
                { title: 'Today in Kuala Lumpur', source: 'Wire', url: 'https://example.test/today', pubDate: new Date(start).toISOString() },
                { title: 'Older story', source: 'Wire', pubDate: new Date(start - 60_000).toISOString() },
                { title: 'Undated story', source: 'Wire' },
                { title: 'Next edition', source: 'Wire', pubDate: new Date(next).toISOString() },
            ];
            const malaysia = structuredClone(seeds['MY:standard:false']);
            malaysia.data.metadata.articles = [];
            await context.route('**/api/signals/v2?*', route => route.fulfill({
                json: new URL(route.request().url()).searchParams.get('market') === 'US' ? fixture : malaysia,
            }));
            await page.clock.install();
            await page.goto(`${base}/v9?market=US&mode=standard&enableSocial=false`, { waitUntil: 'domcontentloaded' });
            const drawer = page.getByRole('dialog', { name: 'Daily market brief' });
            const trigger = page.getByRole('button', { name: 'Open daily market brief' });
            await page.getByRole('complementary', { name: 'Market headlines' }).getByText('Today in Kuala Lumpur').waitFor();
            assert.equal(await drawer.count(), 0, 'current news never opens the brief automatically');
            await trigger.press('Enter');
            await drawer.getByText('Today in Kuala Lumpur').waitFor();
            const box = await drawer.boundingBox();
            const viewport = page.viewportSize();
            assert.ok(Math.abs(box.x + box.width / 2 - viewport.width / 2) <= 1, 'Brief centered horizontally');
            assert.ok(Math.abs(box.y + box.height / 2 - viewport.height / 2) <= 1, 'Brief centered vertically');
            const content = await drawer.innerText();
            assert.match(content, /Nasdaq Composite rose 1\.09%, while Dow Jones fell 0\.31%/);
            assert.ok(content.includes(`${fixture.data.composite_score}/100`));
            assert.doesNotMatch(content, /configured evidence meets the assessment checks/i);
            assert.match(content, /Today in Kuala Lumpur[\s\S]*Earlier or undated[\s\S]*Older story[\s\S]*Undated story/i);
            assert.doesNotMatch(content, /Next edition/);
            await drawer.getByRole('button', { name: 'Malaysia · Bursa' }).click();
            await drawer.getByText('No headlines dated today for this market.').waitFor();
            assert.equal(new URL(page.url()).searchParams.get('market'), 'US');
            await page.keyboard.press('Escape');
            await drawer.waitFor({ state: 'hidden' });
            assert.ok(await trigger.evaluate(node => document.activeElement === node), 'Escape returns focus to Brief');
            await page.reload({ waitUntil: 'domcontentloaded' });
            const headlines = page.getByRole('complementary', { name: 'Market headlines' });
            await headlines.getByText('Today in Kuala Lumpur').waitFor();
            assert.equal(await page.locator('[aria-label="Market brief"]').count(), 0);
            assert.equal(await headlines.getByRole('article').count(), 2);
            assert.equal(await drawer.count(), 0);
            await headlines.getByRole('button', { name: /All headlines/ }).click();
            await drawer.getByText('Undated story').waitFor();
            await page.keyboard.press('Escape');
            await page.locator('#daily-brief-title').waitFor({ state: 'detached' });
            await trigger.click();
            await drawer.getByText('Today in Kuala Lumpur').waitFor();
            await drawer.getByRole('button', { name: 'Close daily market brief' }).click();
            await drawer.waitFor({ state: 'hidden' });
            // Native close hides the dialog before React handles onClose and removes its content.
            await page.locator('#daily-brief-title').waitFor({ state: 'detached' });
            await page.evaluate(() => document.activeElement?.blur());
            await page.clock.fastForward(next - Date.now() + 60_000);
            await headlines.getByText('Next edition').waitFor();
            assert.equal(await drawer.count(), 0, 'MYT midnight leaves the destination in place');
            await trigger.press('Space');
            await drawer.getByText('Next edition').waitFor();
            assert.match(await drawer.innerText(), /Next edition[\s\S]*Earlier or undated[\s\S]*Today in Kuala Lumpur/);
        });
        await scenario('direct Portfolio visit with blocked brief storage waits for explicit open', async () => {
            await context.addInitScript(() => {
                const get = Storage.prototype.getItem;
                Storage.prototype.getItem = function (key) {
                    if (key === 'signal-v9-daily-brief-day') throw new DOMException('Blocked', 'SecurityError');
                    return get.call(this, key);
                };
            });
            const signals = [];
            page.on('request', request => { if (new URL(request.url()).pathname === '/api/signals/v2') signals.push(request); });
            await page.goto(`${base}/v9?view=portfolio&market=US&mode=standard&enableSocial=false`);
            const trigger = page.getByRole('button', { name: 'Open daily market brief' });
            await trigger.waitFor();
            assert.equal((await trigger.innerText()).trim(), '');
            assert.equal(await trigger.getAttribute('title'), null);
            assert.equal(signals.length, 0);
            const more = page.getByRole('button', { name: 'More workspace options' });
            await more.press('Enter');
            await page.getByRole('button', { name: 'Daily market brief', exact: true }).press('Enter');
            const briefDialog = page.getByRole('dialog', { name: 'Daily market brief' });
            await briefDialog.getByRole('heading', { name: 'What changed' }).waitFor();
            await page.keyboard.press('Escape');
            await briefDialog.waitFor({ state: 'hidden' });
            assert.ok(await more.evaluate(node => node === document.activeElement));
            await trigger.press('Enter');
            await briefDialog.getByRole('heading', { name: 'What changed' }).waitFor();
            await briefDialog.getByRole('button', { name: 'Close', exact: true }).click();
            await briefDialog.waitFor({ state: 'hidden' });
            signals.length = 0;
            await page.reload({ waitUntil: 'domcontentloaded' });
            await trigger.waitFor();
            assert.equal(await page.getByRole('dialog', { name: 'Daily market brief' }).count(), 0);
            assert.equal(signals.length, 0);
            await trigger.press('Enter');
            await page.getByRole('dialog', { name: 'Daily market brief' }).getByRole('heading', { name: 'What changed' }).waitFor();
            assert.equal(signals.length, 1);
            assert.equal(new URL(page.url()).searchParams.get('view'), 'portfolio');
        });
    } finally { await context.close(); }
}

try {
    if (dailyOnly) { await runDailyBrief(); await runBriefAttention({ setup, scenario, base, output, load, createResearchRecord }); }
    else if (shortcutsOnly) await runShortcuts({ setup, scenario, base, output });
    else if (workflowsOnly) await runWorkflows({ setup, scenario, base, output });
    else if (assessmentOnly) await runAssessment();
    else {
        await runCoverage();
        if (!coverageOnly) {
            await runWorkspace();
            await runDailyBrief();
        }
    }
} finally {
    await browser.close();
    const reportName = dailyOnly ? 'daily-brief-report' : workflowsOnly ? 'workflows-report' : shortcutsOnly ? 'shortcuts-report' : assessmentOnly ? 'assessment-report' : coverageBefore ? 'coverage-before-report' : coverageOnly ? 'coverage-report' : 'report';
    await writeFile(`${output}/${reportName}.json`, JSON.stringify(report, null, 2));
}
if (report.failures.length || report.errors.length) process.exitCode = 1;
