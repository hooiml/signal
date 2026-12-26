import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import ts from 'typescript';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(base).hostname));
const density = process.argv.includes('--density');
const before = process.argv.includes('--before');
const output = density ? `.tmp/pr51-market-density/${before ? 'before' : 'after'}` : '.tmp/v9-pr8-qa';
await mkdir(output, { recursive: true });
const modules = new Map();
function load(file) {
    const absolute = path.resolve(file);
    if (modules.has(absolute)) return modules.get(absolute).exports;
    const mod = { exports: {} }; modules.set(absolute, mod);
    const require = id => load(`${id.startsWith('@/') ? path.resolve('src', id.slice(2)) : path.resolve(path.dirname(absolute), id)}.ts`);
    const code = ts.transpileModule(readFileSync(absolute, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    new Function('require', 'module', 'exports', code)(require, mod, mod.exports);
    return mod.exports;
}
const { calculateMarketCalibration, selectSimilarScoreOutcomes } = load('src/lib/market-calibration.ts');
const benchmarkFor = market => market === 'MY' ? 'FBM KLCI' : 'VOO';
const rateGapLabel = (similar, baseline) => {
    const gap = Math.round(similar) - Math.round(baseline);
    return `${gap > 0 ? '+' : gap < 0 ? '−' : ''}${Math.abs(gap)} percentage ${Math.abs(gap) === 1 ? 'point' : 'points'} vs all scores`;
};
const snapshots = Array.from({ length: 7 }, (_, i) => ({ date: `2026-07-0${i + 1}`, score: i === 6 ? 75 : 50, tier: 'neutral', origin: i % 2 ? 'reconstructed' : 'observed' }));
const prices = Array.from({ length: 70 }, (_, i) => ({ date: new Date(Date.UTC(2026, 6, i + 1)).toISOString().slice(0, 10), close: 100 + Math.sin(i / 3) * 5 + i / 10 }));
const calibrate = (snapshots, benchmarkPrices = prices, market = 'US') => calculateMarketCalibration({
    snapshots, prices: benchmarkPrices, mode: 'standard',
    benchmarkSymbol: benchmarkFor(market), benchmarkName: benchmarkFor(market),
    generatedAt: '2026-09-12T20:00:00Z',
});
const calibration = calibrate(snapshots);
const partialCalibration = calibrate(snapshots.slice(0, 2), prices.slice(0, 30));
const reconstructionHeavyCalibration = calibrate(Array.from({ length: 21 }, (_, index) => ({
    date: prices[index].date,
    score: index === 20 ? 75 : 50,
    tier: 'neutral',
    origin: index < 5 || index === 20 ? 'observed' : 'reconstructed',
})));
assert.ok(reconstructionHeavyCalibration.horizons.every(({ cohorts }) => cohorts.find(({ zone }) => zone === 'mixed').evidence_level === 'established'));
const fixture = marketRequestFixture();
const seeds = {};
for (const market of ['US', 'MY']) for (const mode of ['standard', 'contrarian']) for (const social of ['true', 'false']) {
    seeds[`${market}:${mode}:${social}`] = await (await fixture.route.GET(fixture.request(`market=${market}&mode=${mode}&enableSocial=${social}`))).json();
}
const history = [
    ['2026-09-08', 45, 'reconstructed'],
    ['2026-09-09', 40, 'observed'],
    ['2026-09-10', 60, 'observed'],
    ['2026-09-11', 48, 'observed'],
    ['2026-09-12', 50, 'observed'],
];
const signal = seeds['US:standard:false'].data;
if (density) {
    // Two dated inputs keep the context visible without an intervening single-category warning.
    const { calculateCompositeScoreV2 } = load('src/lib/sentiment-calculator-v2.ts');
    for (const market of ['US', 'MY']) {
        const seed = seeds[`${market}:standard:true`].data;
        const observed = { enabled: true, score: 50, last_updated: '2026-09-11', metadata: { timestamp_basis: 'observed' } };
        const reading = calculateCompositeScoreV2([
            { ...seed.components.vix, ...observed, metadata: { ...seed.components.vix.metadata, ...observed.metadata } },
            market === 'US'
                ? { ...observed, name: 'put_call', display_name: 'Put/call ratio', value: .8 }
                : { ...observed, name: 'klci_trend', display_name: 'KLCI 52w Trend', value: 50 },
        ], { market, mode: 'standard' });
        Object.assign(seed, reading, { metadata: { ...seed.metadata, ...reading.metadata } });
    }
}
signal.composite_score = 50;
signal.metadata.historical_validation = calibration;
signal.metadata.score_history = history.map(([date, score, origin]) => ({ date, score, origin, model_version: '2.2.0', tier: 'neutral' }));
signal.metadata.score_delta = { snapshot_date: '2026-09-12', previous_date: '2026-09-11', previous_score: 48, delta: 2, label: 'Previous day' };
const densityArchive = Object.fromEntries(['US', 'MY'].map(market => {
    const value = seeds[`${market}:standard:true`].data.composite_score;
    return [market, history.map(([date, score, origin], index) => [date, index === history.length - 1 ? value : score, origin])];
}));
const densityCalibration = Object.fromEntries(['US', 'MY'].map(market => {
    const score = seeds[`${market}:standard:true`].data.composite_score;
    return [market, calibrate(snapshots.map((entry, index) => ({ ...entry, score: index === 6 ? (score >= 65 ? 35 : 85) : score })), prices, market)];
}));
const summary = ([date, score, origin]) => ({ date, score, tier: 'neutral', origin, coverageNote: null, hasFullEvidence: origin === 'observed', updatedAt: `${date}T20:00:00Z` });
const detail = row => ({ summary: summary(row), confidenceLevel: 'normal', agreementPercent: 60, majoritySignal: 'NEUTRAL', components: [{ key: 'vix', displayName: 'VIX', rawValue: row[1], score: row[1], weight: 1, signal: 'neutral', lastUpdated: `${row[0]}T19:00:00Z`, timestampBasis: 'observed', unit: 'points' }], scoreDrivers: [], indexTrend: [], signalQuality: {}, interpretationContext: {}, metadata: { scoring_model_version: '2.2.0' } });
// Independent same-score archive: weighted contributions sum to 60 on each complete date.
const comparisonHistory = history.map(([date, , origin]) => [date, 60, origin]);
function comparisonDetail(row, options) {
    const result = detail(row);
    const values = row[0] === '2026-09-10' ? [70, 50, 52]
        : row[0] === '2026-09-12' ? [50, 75, 64] : [60, 60, 60];
    result.components = [['vix', 'VIX', .4 / .85, 20, 'points'], ['put_call', 'Put/Call', .2 / .85, .8, 'ratio'], ['aaii', 'AAII', .25 / .85, 50, 'percent']].map(([key, displayName, weight, rawValue, unit], index) => ({
        key, displayName, rawValue, score: values[index], weight,
        signal: 'neutral', lastUpdated: `${row[0]}T19:00:00Z`, timestampBasis: 'observed', unit,
    }));
    result.metadata.weight_distribution = Object.fromEntries(result.components.map(component => [component.key, component.weight]));
    result.signalQuality = { freshness: 'fresh', source_coverage: 'moderate', noise_level: 'low', market_regime: 'fixture', warnings: [] };
    if (row[0] === options.incompleteDate) {
        // The missing AAII weight contributes the scorer's neutral 50 on this date.
        result.components[0].score = 66.25;
        result.components.pop();
        delete result.metadata.weight_distribution.aaii;
        result.signalQuality.source_coverage = 'limited';
    }
    if (row[0] === options.versionMismatchDate) result.metadata.scoring_model_version = '2.1.0';
    return result;
}
const report = { base, checks: [], failures: [], errors: [], requests: [] };
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
async function scenario(name, fn) {
    try { await fn(); report.checks.push(name); console.log(`PASS ${name}`); }
    catch (error) { report.failures.push({ name, error: error.stack }); console.error(`FAIL ${name}: ${error.message}`); }
}
async function setup(width, theme, options = {}) {
    const context = await browser.newContext({ viewport: { width, height: density && width <= 390 ? 844 : 900 }, colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' });
    const page = await context.newPage(); page.setDefaultTimeout(12000);
    const market = options.market ?? 'US';
    page.on('pageerror', error => report.errors.push(error.message));
    page.on('console', message => {
        if (message.type() !== 'error') return;
        const location = message.location().url;
        const expectedFailure = location.includes('/api/signals/replay') && (
            (options.failDate && location.includes(`date=${options.failDate}`) && message.text().includes('404'))
            || (options.outage && location.includes('date=') && message.text().includes('503'))
        );
        if (!expectedFailure) report.errors.push(`${message.text()} ${location}`);
    });
    page.on('requestfailed', request => { if (!request.failure()?.errorText.includes('ERR_ABORTED')) report.errors.push(`${request.url()}: ${request.failure()?.errorText}`); });
    await context.route('**/*', async route => {
        const req = route.request(), url = new URL(req.url());
        if (url.origin !== new URL(base).origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (await fulfillPulseCalendarRead(route)) return;
        if (url.pathname === '/api/signals/v2') {
            const key = `${url.searchParams.get('market') || 'US'}:${url.searchParams.get('mode') || 'standard'}:${url.searchParams.get('enableSocial') || 'true'}`;
            report.requests.push({ signal: Object.fromEntries(url.searchParams) });
            if (options.delayedSignalKey === key) await options.delay;
            const payload = structuredClone(seeds[key]);
            if (density && key === `${market}:standard:true`) {
                payload.data.metadata.score_history = densityArchive[market].map(([date, score, origin]) => ({ date, score, origin, model_version: '2.2.0', tier: 'neutral' }));
                payload.data.metadata.historical_validation = densityCalibration[market];
            }
            if (options.modeFixture && (key === 'US:standard:false' || key === 'US:contrarian:false')) {
                const weight = .4 / .85;
                const timestamp = '2026-09-11T20:00:00.000Z';
                const contrarian = key === 'US:contrarian:false';
                payload.data.composite_score = Math.round(50 + 50 * weight);
                payload.data.tier = contrarian ? 'sell' : 'buy';
                payload.data.components = { vix: { name: 'vix', display_name: 'VIX', value: 18, score: 100, weight, enabled: true, signal: contrarian ? 'strong-sell' : 'strong-buy', last_updated: timestamp } };
                Object.assign(payload.data.metadata, {
                    market: 'US', source_included: false, scoring_model_version: '2.2.0',
                    data_freshness: { vix: timestamp }, weight_distribution: { vix: weight },
                    coverage_adjustment: { active_weight: weight, missing_weight: 1 - weight, neutral_baseline: 50, active_points: 100 * weight, neutral_points: 50 * (1 - weight) },
                    score_delta: { snapshot_date: '2026-09-12', previous_date: '2026-09-11', previous_score: 70, delta: 4, label: 'Previous day' },
                    score_history: [
                        { date: '2026-09-11', score: 70, tier: payload.data.tier, origin: 'observed', model_version: '2.2.0' },
                        { date: '2026-09-12', score: 74, tier: payload.data.tier, origin: 'observed', model_version: '2.2.0' },
                    ],
                });
                if (options.modeFixture === 'changed-component') payload.data.components.vix.score = 99;
                if (options.modeFixture === 'changed-date') payload.data.metadata.data_freshness.vix = '2026-09-10T20:00:00.000Z';
                if (options.modeFixture === 'changed-weight') payload.data.metadata.weight_distribution.vix = .2;
                if (options.modeFixture === 'partial') delete payload.data.metadata.coverage_adjustment;
            }
            if (options.basisHistory && key === 'US:standard:false') {
                payload.data.composite_score = 70;
                payload.data.metadata.score_delta = { snapshot_date: '2026-09-12', previous_date: '2026-09-11', previous_score: 65, delta: 5, label: 'Previous day' };
                payload.data.metadata.score_history = [
                    { date: '2026-08-01', score: 20, tier: 'neutral', origin: 'reconstructed', model_version: '2.2.0', recalculated_v220: { score: 60, missing_inputs: [] } },
                    { date: '2026-09-09', score: 30, tier: 'neutral', origin: 'observed', model_version: '2.2.0', recalculated_v220: { score: 62, missing_inputs: [] } },
                    { date: '2026-09-11', score: 65, tier: 'neutral', origin: 'observed', model_version: '2.2.0', recalculated_v220: { score: 65, missing_inputs: [] } },
                    { date: '2026-09-12', score: 70, tier: 'neutral', origin: 'observed', model_version: '2.2.0', recalculated_v220: { score: 70, missing_inputs: [] } },
                ];
                if (options.basisHistory === 'sparse') {
                    delete payload.data.metadata.score_history[0].recalculated_v220;
                    payload.data.metadata.score_history[0].model_version = '2.1.0';
                }
            }
            if (options.comparison && key === 'US:standard:false') {
                payload.data.composite_score = 60;
                payload.data.metadata.score_history = comparisonHistory.map(([date, score, origin]) => ({ date, score, origin, model_version: '2.2.0', tier: 'neutral' }));
                payload.data.metadata.score_delta = { ...signal.metadata.score_delta, previous_score: 60, delta: 0 };
            }
            if (options.noScoreBaseline && key === 'US:standard:false') payload.data.metadata.score_history = [];
            if (options.calibration && key === 'US:standard:false') payload.data.metadata.historical_validation = options.calibration;
            if (options.mismatch && key === 'US:standard:false') payload.data.metadata.historical_validation.horizons[0].observations[0].score = 75;
            if (options.missingBaseline && key === 'US:standard:false') payload.data.metadata.historical_validation.horizons[1].baseline.positive_return_rate_pct = null;
            try { return await route.fulfill({ json: payload }); }
            finally { if (options.delayedSignalKey === key) options.onDelayedSignalFinished?.(); }
        }
        if (url.pathname === '/api/signals/replay') {
            const params = url.searchParams;
            report.requests.push({ replay: Object.fromEntries(params) });
            const date = params.get('date');
            const archive = options.archive ?? (density ? densityArchive[market] : options.comparison ? comparisonHistory : history);
            if (!date) return route.fulfill({ json: { success: true, data: { market: params.get('market'), mode: options.wrongIndexMode ? 'contrarian' : params.get('mode'), enableSocial: params.get('enableSocial') === 'true', summaries: archive.map(summary) } } });
            const row = archive.find(item => item[0] === date);
            if (date === options.delayedDate) await options.delay;
            if (options.outage?.active) return route.fulfill({ status: 503, json: { success: false, error: 'Fixture archive outage.' } });
            if (!row || row[2] !== 'observed' || date === options.failDate) return route.fulfill({ status: 404, json: { success: false, error: 'Fixture snapshot unavailable.' } });
            const result = options.comparison ? comparisonDetail(row, options) : detail(row);
            if (date === options.wrongDate) result.summary.date = '2026-09-01';
            if (density && market === 'MY') result.metadata.my_news_eligibility_version = 2;
            return route.fulfill({ json: { success: true, data: result } });
        }
        if (url.pathname === '/api/owner/session') return route.fulfill({ json: { success: true, data: { configured: false, unlocked: false } } });
        if (url.pathname === '/api/research/watchlist') return route.fulfill({ json: { success: true, data: [], archivedSymbols: [] } });
        if (url.pathname === '/api/signals/internals') return route.fulfill({ json: { success: true, data: { market: url.searchParams.get('market'), available: false, updatedAt: null, items: [] } } });
        if (req.method() !== 'GET') report.failures.push({ name: 'unexpected mutation', error: `${req.method()} ${url.pathname}` });
        return route.fulfill({ status: 200, json: { success: false, error: 'Not included in fixture.' } });
    });
    await page.goto(`${base}/v9?view=market&market=${market}&mode=standard&enableSocial=${density}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.getByRole('region', { name: 'Market score and history' }).waitFor();
    return { context, page };
}

async function openComparison(page) {
    const score = page.getByRole('region', { name: 'Market score and history' });
    await score.locator('summary[aria-label="Score model details"]').click();
    await score.getByRole('button', { name: 'As recorded', exact: true }).click();
    const slider = score.getByRole('slider', { name: 'Market condition score' });
    await slider.press('Home');
    await slider.press('ArrowRight');
    await slider.press('ArrowRight');
    await slider.press('Enter');
    await page.getByRole('heading', { name: /Reading on 10 Sept? 2026/ }).waitFor();
    const region = page.getByRole('region', { name: 'Same score, different drivers' });
    await region.waitFor();
    return region;
}

async function openHistoricalOutcomes(page) {
    const outcomes = page.getByTestId('similar-score-outcomes');
    const disclosure = page.getByRole('button', { name: /^Historical outcomes/ });
    // The score panel is already present while the live assessment is pending.
    await outcomes.or(disclosure).filter({ visible: true }).first().waitFor();
    if (!await outcomes.isVisible()) await disclosure.press('Enter');
    await outcomes.getByText(new RegExp(`^Score ${signal.composite_score} · .*Not forward-validated$`)).waitFor();
    assert.doesNotMatch(await outcomes.innerText(), /\bestablished\b|\bpreliminary evidence\b/i);
    return outcomes;
}

const fmtReturn = value => `${value < 0 ? '−' : value > 0 ? '+' : ''}${Math.abs(value).toFixed(1)}%`;
async function measureDensity(page) {
    return page.evaluate(() => {
        const rect = element => {
            const { x, y, width, height, bottom } = element.getBoundingClientRect();
            return { x, y, width, height, bottom };
        };
        const chart = document.querySelector('[aria-label="Market score and history"]');
        const svg = rect(chart.querySelector('svg[role="slider"]'));
        const card = rect(chart);
        const turns = chart.querySelector('[data-testid="score-history-turning-points"]');
        const details = chart.querySelector(':scope > details');
        const historySummary = rect(details.querySelector(':scope > summary'));
        // A closed <details> can retain a layout box for an unpainted child.
        // Measure the visible space beneath the summary on the disclosure itself.
        const historyContentHeight = rect(details).bottom - historySummary.bottom;
        const turning = rect(turns);
        const toolbar = document.querySelector('#market-settings');
        const toolbarRows = [...toolbar.querySelectorAll('[role="group"], label, summary, button')]
            .filter(element => element.getClientRects().length && !element.closest('[role="group"], details > div')?.contains(element.parentElement))
            .map(rect);
        const assessment = document.querySelector('[aria-label="Market assessment"]');
        const hero = rect(assessment);
        const context = assessment.querySelector('[data-testid="pulse-regime"]');
        const evidence = assessment.querySelector('button[aria-label^="Review indicator evidence"]');
        const evidenceGap = context && evidence && rect(context).height && rect(evidence).height
            ? rect(evidence).y - rect(context).bottom : null;
        const readout = rect(chart.querySelector('output'));
        const activeReading = [...chart.querySelectorAll('output > span:has(time) > *')].map(rect);
        return {
            card, svg, turning, historySummary, historyContentHeight, toolbar: rect(toolbar), toolbarRows, hero, evidenceGap, readout, activeReading,
            plotShare: svg.height / card.height,
            preChartHeight: svg.y - card.y,
            scrollWidth: document.documentElement.scrollWidth,
            width: innerWidth,
            fold: innerHeight,
            theme: document.documentElement.getAttribute('data-v8-theme'),
            reading: chart.querySelector('output time').getAttribute('datetime'),
        };
    });
}

if (density) {
    try {
        report.geometry = [];
        const beforeReport = '.tmp/pr51-market-density/before/report.json';
        const baseline = !before && existsSync(beforeReport) ? JSON.parse(readFileSync(beforeReport, 'utf8')).geometry : [];
        for (const market of ['US', 'MY']) for (const width of [1669, 1440, 1280, 768, 390, 375]) for (const theme of ['light', 'dark']) {
            const { context, page } = await setup(width, theme, { market });
            await scenario(`Market Pulse density ${market} ${width} ${theme}`, async () => {
                const turns = page.getByTestId('score-history-turning-points');
                await turns.waitFor({ state: 'attached' });
                if (!before) {
                    assert.equal(await turns.evaluate(node => node.closest('details')?.open), false, 'history starts collapsed');
                    await turns.waitFor({ state: 'hidden' });
                }
                await page.evaluate(async () => { window.scrollTo(0, 0); await document.fonts.ready; });
                const geometry = await measureDensity(page);
                await page.screenshot({ path: `${output}/${market}-${width}-${theme}.png` });
                if (!before) {
                    const regime = page.getByTestId('pulse-regime');
                    const checkGap = (gap, state) => {
                        assert.ok(Number.isFinite(gap), `${state}: score context and evidence must both be visible`);
                        assert.ok(gap >= 0 && gap <= 32, `${state}: expected 0–32px between context and evidence, got ${gap}px`);
                    };
                    checkGap(geometry.evidenceGap, 'collapsed');
                    assert.equal(await regime.getAttribute('open'), null);
                    await regime.locator('summary').press('Enter');
                    assert.equal(await regime.evaluate(node => node.open), true);
                    geometry.expandedEvidenceGap = (await measureDensity(page)).evidenceGap;
                    checkGap(geometry.expandedEvidenceGap, 'expanded');
                    await regime.locator('summary').press('Enter');
                    const historyToggle = page.getByText('History and comparison details', { exact: true });
                    await historyToggle.press('Enter');
                    await turns.waitFor({ state: 'visible' });
                    const opened = await measureDensity(page);
                    assert.ok(opened.turning.height > 0 && opened.historyContentHeight >= opened.turning.height,
                        'expanded details show the turning points');
                    geometry.historyOpenGap = opened.evidenceGap;
                    checkGap(geometry.historyOpenGap, 'history open');
                    await historyToggle.press('Enter');
                    await turns.waitFor({ state: 'hidden' });
                    assert.equal((await measureDensity(page)).historyContentHeight, 0, 'history folds again after Enter');
                }
                report.geometry.push({ market, width, theme, ...geometry });
                const outcomes = page.getByTestId('similar-score-outcomes');
                if (!await outcomes.isVisible()) await page.getByRole('button', { name: /^Historical outcomes/ }).press('Enter');
                await outcomes.screenshot({ path: `${output}/${market}-outcomes-${width}-${theme}.png` });
                if (before) return;
                assert.equal(geometry.theme, theme);
                assert.ok(geometry.scrollWidth <= width + 1, 'document fits viewport');
                assert.ok(geometry.readout.bottom <= geometry.svg.y, 'plot begins below the reading');
                const readingCenters = geometry.activeReading.map(({ y, height }) => y + height / 2);
                assert.equal(readingCenters.length, 3, 'reading carries date, daily score and trend');
                assert.ok(Math.max(...readingCenters) - Math.min(...readingCenters) <= 2, 'active date and both readings use one line');
                assert.equal(geometry.historyContentHeight, 0, 'turning points start folded into history details');
                if (width >= 1280) {
                    const centers = geometry.toolbarRows.map(({ y, height }) => y + height / 2);
                    assert.ok(Math.max(...centers) - Math.min(...centers) <= 2, `toolbar has one row (${centers.join(', ')})`);
                    assert.ok(geometry.historySummary.bottom <= geometry.fold && geometry.hero.bottom <= geometry.fold, 'hero and history disclosure fit above desktop fold');
                }
                const previous = baseline.find(row => row.market === market && row.width === width && row.theme === theme);
                if (previous) {
                    assert.ok(geometry.plotShare > previous.plotShare, 'plot uses more of the chart card than before');
                    assert.ok(geometry.preChartHeight < previous.preChartHeight, 'less chrome before the plot');
                }
                const score = seeds[`${market}:standard:true`].data.composite_score;
                assert.equal(await page.getByTestId('connected-score').innerText(), String(score));
                const benchmark = benchmarkFor(market);
                assert.equal((await outcomes.innerText()).match(new RegExp(benchmark, 'g')).length, 1);
                for (const { days, cohort, baseline } of selectSimilarScoreOutcomes(score, densityCalibration[market])) {
                    const article = outcomes.getByTestId(`similar-score-outcome-${days}`);
                    await article.getByText(`${cohort.sample_count} comparable periods · ${cohort.observed_count} observed · ${cohort.reconstructed_count} reconstructed`, { exact: true }).waitFor();
                    await article.getByText(`${cohort.positive_return_rate_pct}% went up`, { exact: true }).waitFor();
                    await article.getByText(`All-score baseline · ${baseline.sample_count} periods · ${baseline.positive_return_rate_pct}% up`, { exact: true }).waitFor();
                    assert.equal(await article.getByTestId(`outcome-rate-gap-${days}`).innerText(), rateGapLabel(cohort.positive_return_rate_pct, baseline.positive_return_rate_pct));
                    const medians = article.getByRole('group', { name: 'Median return comparison' });
                    await medians.getByText('Median return', { exact: true }).waitFor();
                    assert.deepEqual(await medians.locator('span').allTextContents(), [
                        'Periods', 'Return', 'Similar scores', String(cohort.sample_count), fmtReturn(cohort.median_forward_return_pct),
                        'All scores', String(baseline.sample_count), fmtReturn(baseline.median_forward_return_pct),
                    ]);
                }
                await outcomes.getByText(new RegExp(`^Score ${score} · .*Not forward-validated$`)).waitFor();
                const method = outcomes.getByText('Return methodology', { exact: true });
                assert.equal(await method.locator('..').getAttribute('open'), null);
                await method.press('Enter');
                await outcomes.getByText(/Periods can overlap and returns exclude transaction costs/).waitFor();
                const slider = page.getByRole('slider', { name: 'Market condition score' });
                await slider.press('Home');
                assert.match(await slider.getAttribute('aria-valuetext'), /Reconstructed/);
                await page.getByRole('region', { name: 'Market score and history' }).locator('output').getByText('Reconstructed', { exact: true }).waitFor();
                await slider.press('End');
                assert.match(await slider.getAttribute('aria-valuetext'), /Observed/);
                const model = page.getByRole('region', { name: 'Market score and history' }).locator('summary[aria-label="Score model details"]');
                await model.press('Enter');
                await page.getByText(/Daily scores stay visible.*average smooths short swings and can lag/).waitFor();
                await page.getByText(/Solid score lines use observed data.*reconstructed inputs/).waitFor();
                await model.press('Enter');
                const settings = page.locator('#market-settings summary', { hasText: 'About these settings' });
                await settings.press('Enter');
                if (market === 'US') await settings.locator('..').getByText(/neutral fallback of 50\/100/).waitFor();
                if (market === 'MY') await settings.locator('..').getByText(/no usable news evidence/i).waitFor();
                await settings.press('Enter');
                await page.getByRole('complementary', { name: 'Market headlines' }).getByText('Unscored', { exact: true }).waitFor();
                if (market === 'US' && width === 1280 && theme === 'light') {
                    await page.getByRole('tab', { name: 'What changed', exact: true }).press('Enter');
                    const changed = page.getByTestId('market-v8-connected-what-changed');
                    const explanation = changed.getByText(/Since last visit/);
                    assert.equal(await explanation.isVisible(), false);
                    await changed.locator('summary', { hasText: 'Complete accounting' }).press('Enter');
                    await explanation.waitFor();
                }
            });
            await context.close();
        }
    } finally {
        await browser.close();
        await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2));
    }
    process.exit(report.failures.length || report.errors.length ? 1 : 0);
}

try {
    for (const width of [1280, 375]) {
        const basis = await setup(width, 'light', { basisHistory: true });
        await scenario(`longer-term change follows selected history basis ${width}`, async () => {
            const score = basis.page.getByRole('region', { name: 'Market score and history' });
            await score.locator('summary[aria-label="Score model details"]').click();
            const disclosure = score.locator('details').filter({ has: basis.page.getByText('History and comparison details', { exact: true }) });
            await disclosure.locator('summary').click();
            const longer = disclosure.getByText('Longer-term change', { exact: false });
            await longer.waitFor();
            assert.match(await longer.innerText(), /\+10 pts.*1 Aug(?:ust)? 2026/i);
            await score.getByRole('button', { name: 'As recorded', exact: true }).click();
            assert.match(await longer.innerText(), /\+50 pts.*1 Aug(?:ust)? 2026/i);
            await score.getByRole('button', { name: '1M', exact: true }).click();
            assert.match(await longer.innerText(), /\+40 pts.*9 Sep(?:tember|t)? 2026/i);
            await score.getByRole('button', { name: 'Recalculated with v2.2.0', exact: true }).click();
            assert.match(await longer.innerText(), /\+8 pts.*9 Sep(?:tember|t)? 2026/i);
            assert.ok(await basis.page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'document overflow');
        });
        await basis.context.close();
    }
    const sparseBasis = await setup(1280, 'light', { basisHistory: 'sparse' });
    await scenario('sparse recalculated history uses its actual baseline and rejects incompatible recorded models', async () => {
        const score = sparseBasis.page.getByRole('region', { name: 'Market score and history' });
        await score.locator('summary[aria-label="Score model details"]').click();
        const disclosure = score.locator('details').filter({ has: sparseBasis.page.getByText('History and comparison details', { exact: true }) });
        await disclosure.locator('summary').click();
        const longer = disclosure.getByText('Longer-term change', { exact: false });
        await longer.waitFor();
        assert.match(await longer.innerText(), /\+8 pts.*9 Sep(?:tember|t)? 2026/i);
        await score.getByRole('button', { name: 'As recorded', exact: true }).click();
        assert.equal(await longer.count(), 0);
    });
    await sparseBasis.context.close();
    for (const kind of ['matching', 'changed-component', 'changed-date', 'changed-weight', 'partial']) {
        const mode = await setup(1280, 'light', { modeFixture: kind });
        await scenario(`mode comparison ${kind}`, async () => {
            await mode.page.getByRole('button', { name: 'Compare', exact: true }).click();
            const compare = mode.page.getByTestId('v9-market-compare');
            await compare.getByRole('heading', { name: 'Malaysia · Bursa', exact: true }).waitFor();
            const before = report.requests.length;
            await compare.getByRole('button', { name: 'Momentum vs. Contrarian' }).click();
            const status = compare.getByTestId('v9-market-mode-comparison-status');
            await status.waitFor();
            if (kind === 'matching') {
                assert.match(await status.innerText(), /same US observations and weights/i);
                const drivers = compare.getByTestId('v9-market-mode-drivers');
                await drivers.waitFor();
                assert.match(await drivers.innerText(), /VIX/);
                assert.match(await drivers.innerText(), /\+23\.5 pts/);
            } else {
                assert.match(await status.innerText(), /comparison unavailable/i);
                assert.equal(await compare.getByTestId('v9-market-mode-drivers').count(), 0);
            }
            assert.equal(report.requests.slice(before).filter(item => item.signal?.mode === 'contrarian').length, 0, 'mode comparison derives from the active response');
            if (kind === 'matching') {
                await compare.getByRole('button', { name: /Use Contrarian/ }).click();
                await mode.page.waitForURL(url => url.searchParams.get('mode') === 'contrarian');
                await compare.getByTestId('v9-market-mode-drivers').waitFor();
                await compare.locator('article[data-active="true"]').getByRole('heading', { name: 'Contrarian lens' }).waitFor();
                assert.match(await compare.getByTestId('v9-market-mode-drivers').innerText(), /\+23\.5 pts/);
            }
        });
        await mode.context.close();
    }
    let releaseMode;
    const delayedMode = new Promise(resolve => { releaseMode = resolve; });
    let finishMode;
    const delayedModeFinished = new Promise(resolve => { finishMode = resolve; });
    const changingMode = await setup(1280, 'light', { modeFixture: 'matching', delayedSignalKey: 'US:standard:true', delay: delayedMode, onDelayedSignalFinished: finishMode });
    await scenario('late mode response cannot replace the selected source setting', async () => {
        await changingMode.page.getByRole('button', { name: 'Compare', exact: true }).click();
        const compare = changingMode.page.getByTestId('v9-market-compare');
        await compare.getByRole('button', { name: 'Momentum vs. Contrarian' }).click();
        await compare.getByTestId('v9-market-mode-drivers').waitFor();
        const social = changingMode.page.getByRole('checkbox', { name: 'Include social in score' });
        const pending = changingMode.page.waitForRequest(request => request.url().includes('/api/signals/v2') && new URL(request.url()).searchParams.get('enableSocial') === 'true');
        await social.check();
        await pending;
        await changingMode.page.waitForURL(url => url.searchParams.get('enableSocial') === 'true');
        await social.uncheck();
        await changingMode.page.waitForURL(url => url.searchParams.get('enableSocial') === 'false');
        releaseMode();
        await delayedModeFinished;
        await compare.getByTestId('v9-market-mode-drivers').waitFor();
        assert.equal(await social.isChecked(), false);
        assert.match(await compare.getByTestId('v9-market-mode-comparison-status').innerText(), /same US observations and weights/i);
        assert.match(await compare.getByTestId('v9-market-mode-drivers').innerText(), /\+23\.5 pts/);
        assert.match(await compare.innerText(), /74\s*\/100/);
    });
    releaseMode();
    await changingMode.context.close();
    for (const width of [1280, 768, 375]) {
        const comparison = await setup(width, 'light', { comparison: true });
        await scenario(`same-score contribution comparison ${width}`, async () => {
            const region = await openComparison(comparison.page);
            const select = region.getByLabel('Compare with archived date');
            await select.waitFor();
            assert.equal(await select.inputValue(), '2026-09-12');
            const changes = region.getByRole('list', { name: 'Largest contribution changes' }).getByRole('listitem');
            await changes.first().waitFor();
            assert.equal(await changes.count(), 3);
            assert.match(await changes.nth(0).innerText(), /VIX[\s\S]*[−-]9\.41 pts/);
            assert.match(await changes.nth(1).innerText(), /Put\/Call[\s\S]*\+5\.88 pts/);
            assert.match(await changes.nth(2).innerText(), /AAII[\s\S]*\+3\.53 pts/);
            assert.match(await region.innerText(), /100%/);
            await select.selectOption('2026-09-09');
            await changes.first().waitFor();
            assert.match(await changes.first().innerText(), /VIX[\s\S]*\+4\.71 pts/);
            assert.ok(await comparison.page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'document overflow');
            await region.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
            assert.ok(await changes.last().evaluate(row => {
                const box = row.getBoundingClientRect();
                return row.contains(document.elementFromPoint(box.left + box.width / 2, box.bottom - 2));
            }), 'last contribution row can be scrolled clear of fixed navigation');
            await region.screenshot({ path: `${output}/same-score-${width}.png` });
        });
        await comparison.context.close();
    }
    for (const [name, options, date, explanation] of [
        ['score-only date', {}, '2026-09-08', /no recorded indicator components/i],
        ['unavailable archive', { failDate: '2026-09-11' }, '2026-09-11', /unavailable/i],
        ['mismatched scoring version', { versionMismatchDate: '2026-09-11' }, '2026-09-11', /(?:version|configuration|model)/i],
        ['incomplete component coverage', { incompleteDate: '2026-09-11' }, '2026-09-11', /(?:coverage|component)/i],
    ]) {
        const comparison = await setup(1280, 'light', { comparison: true, ...options });
        await scenario(`same-score comparison with ${name} withholds attribution`, async () => {
            const region = await openComparison(comparison.page);
            await region.getByLabel('Compare with archived date').selectOption(date);
            await region.getByText(explanation).first().waitFor();
            if (options.incompleteDate) {
                await region.getByText(/70\.6%/).waitFor();
                await region.getByText(/missing.*AAII/i).waitFor();
                await region.getByText(/moderate.*limited/i).waitFor();
            }
            assert.equal(await region.getByRole('list', { name: 'Largest contribution changes' }).count(), 0);
        });
        await comparison.context.close();
    }
    const wrongConfig = await setup(1280, 'light', { comparison: true, wrongIndexMode: true });
    await scenario('same-score comparison rejects an archive index for another lens', async () => {
        const region = await openComparison(wrongConfig.page);
        await region.getByText('The archive returned a different configuration.').waitFor();
        assert.equal(await region.getByRole('combobox').count(), 0);
        assert.equal(await region.getByRole('list').count(), 0);
    });
    await wrongConfig.context.close();
    // This date is in the archive index, outside the 12 details prefetched for the inspector.
    const olderDate = '2026-08-01';
    const olderRows = Array.from({ length: 8 }, (_, i) => [`2026-08-${20 + i}`, 41, 'observed']);
    let releaseOlder;
    const olderDelay = new Promise(resolve => { releaseOlder = resolve; });
    const older = await setup(1280, 'light', { comparison: true, archive: [...comparisonHistory, ...olderRows, [olderDate, 60, 'observed']], delayedDate: olderDate, delay: olderDelay });
    await scenario('older comparison detail stays scoped to the selected date', async () => {
        const region = await openComparison(older.page);
        const select = region.getByLabel('Compare with archived date');
        const list = region.getByRole('list', { name: 'Largest contribution changes' });
        await list.waitFor();
        const requested = older.page.waitForRequest(req => new URL(req.url()).searchParams.get('date') === olderDate);
        await select.selectOption(olderDate);
        const query = new URL((await requested).url()).searchParams;
        assert.deepEqual(Object.fromEntries(query), { market: 'US', mode: 'standard', enableSocial: 'false', date: olderDate });
        await region.getByText('Loading the comparison reading…').waitFor();
        assert.equal(await list.count(), 0);
        await select.selectOption('2026-09-12');
        releaseOlder();
        await list.waitFor();
        assert.match(await list.innerText(), /[−-]9\.41 pts/);
        await select.selectOption(olderDate);
        await region.getByText(/1 Aug 2026 to 10 Sept? 2026/).waitFor();
        assert.match(await list.innerText(), /\+4\.71 pts/);
    });
    releaseOlder();
    await older.context.close();
    const outcomeLayouts = [[1280, 'light'], [1280, 'dark'], [375, 'light'], [375, 'dark']];
    for (const [width, theme] of [...outcomeLayouts, [768, 'dark']]) {
        const { context, page } = await setup(width, theme);
        await scenario(`gauge and longer-term comparison ${width} ${theme}`, async () => {
            const assessment = page.getByRole('region', { name: 'Market assessment' });
            const delta = assessment.getByRole('button', { name: /\+2(?:\.0)? pts/ });
            await delta.waitFor();
            assert.equal(await delta.count(), 1);
            assert.doesNotMatch(await delta.innerText(), /2026.*2026|Longer-term change/);
            const score = page.getByRole('region', { name: 'Market score and history' });
            await score.locator('summary[aria-label="Score model details"]').click();
            await score.getByRole('button', { name: 'As recorded', exact: true }).click();
            const disclosure = score.locator('details').filter({ has: page.getByText('History and comparison details', { exact: true }) });
            const longer = disclosure.getByText('Longer-term change', { exact: false });
            assert.equal(await longer.isVisible(), false);
            if (!await disclosure.locator('summary').isVisible()) await score.locator('summary[aria-label="Score model details"]').click();
            await disclosure.locator('summary').click();
            await longer.waitFor();
            assert.match(await longer.innerText(), /Longer-term change.*\+5 pts.*since.*8 Sep(?:tember|t)? 2026/i);
            await disclosure.screenshot({ path: `${output}/comparison-${width}-${theme}.png` });
            await disclosure.locator('summary').click();
            assert.equal(await longer.isVisible(), false);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'document overflow');
            await assessment.screenshot({ path: `${output}/gauge-${width}-${theme}.png` });
        });
        await scenario(`distribution and history ${width} ${theme}`, async () => {
            const outcomes = await openHistoricalOutcomes(page);
            for (const days of [7, 30]) {
                const article = page.getByTestId(`similar-score-outcome-${days}`);
                const bar = article.getByTestId(`outcome-direction-${days}`);
                const rows = calibration.horizons.find(horizon => horizon.days === days).observations.filter(row => row.score === 50);
                const up = Math.round(100 * rows.filter(row => row.forward_return_pct > 0).length / rows.length);
                await article.getByText('6 comparable periods · 3 observed · 3 reconstructed', { exact: true }).waitFor();
                await bar.getByText(`${up}% went up`, { exact: true }).waitFor();
                await bar.getByText(`${100 - up}% flat or down`, { exact: true }).waitFor();
                const baseline = calibration.horizons.find(horizon => horizon.days === days).baseline;
                const all = Math.round(baseline.positive_return_rate_pct);
                const comparison = article.getByTestId(`outcome-comparison-${days}`);
                const frequency = up === all ? 'equally often' : up > all ? 'more often' : 'less often';
                await article.getByTestId(`outcome-baseline-${days}`).getByText('All-score baseline', { exact: true }).waitFor();
                assert.match(await article.getByTestId(`outcome-baseline-${days}`).innerText(), new RegExp(`7 periods · ${all}% up`));
                assert.equal(await article.getByTestId(`outcome-rate-gap-${days}`).innerText(), rateGapLabel(up, all));
                const track = bar.locator('[aria-hidden="true"]');
                const trackBox = await track.boundingBox();
                const fill = await track.locator('span').evaluate(el => ({ width: el.getBoundingClientRect().width, image: getComputedStyle(el).backgroundImage, colour: getComputedStyle(el).backgroundColor }));
                const fillWidth = fill.width;
                assert.ok(trackBox.width > 100 && Math.abs(fillWidth - trackBox.width * up / 100) < 1);
                assert.equal(fill.image, 'none', 'outcome fill uses a solid colour');
                assert.equal(fill.colour, theme === 'dark' ? 'rgb(119, 135, 202)' : 'rgb(99, 114, 171)', 'outcome fill uses muted indigo');
                const marker = article.getByTestId(`outcome-baseline-marker-${days}`);
                const mark = await marker.evaluate(el => {
                    const box = el.getBoundingClientRect();
                    const expected = document.createElement('span');
                    expected.style.color = 'var(--ink)';
                    el.append(expected);
                    const highContrast = getComputedStyle(el).backgroundColor === getComputedStyle(expected).color;
                    expected.remove();
                    return { middle: box.x + box.width / 2, highContrast };
                });
                assert.ok(mark.highContrast, 'baseline marker uses the theme ink');
                assert.ok(Math.abs(mark.middle - (trackBox.x + trackBox.width * all / 100)) < 1, 'baseline marker stays at the reported rate');
                const summary = article.locator('summary');
                await summary.press('Enter');
                assert.match(await comparison.innerText(), new RegExp(`The benchmark rose ${frequency}`));
                assert.match(await comparison.innerText(), new RegExp(`${up}%`));
                assert.match(await comparison.innerText(), new RegExp(`${all}%`));
                const returns = rows.map(row => row.forward_return_pct).sort((a, b) => a - b);
                const percentile = fraction => {
                    const index = (returns.length - 1) * fraction, lower = Math.floor(index), upper = Math.ceil(index);
                    return returns[lower] + (returns[upper] - returns[lower]) * (index - lower);
                };
                const formatted = value => `${value > 0 ? '+' : ''}${new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(value)}%`;
                assert.equal(await article.getByTestId(`outcome-middle-range-${days}`).innerText(), `Middle 50% of returns ranged from ${formatted(percentile(.25))} to ${formatted(percentile(.75))} (25th to 75th percentile).`);
                const periods = article.getByRole('list', { name: 'Individual past periods' }).getByRole('listitem');
                assert.equal(await periods.count(), rows.length);
                assert.match(await periods.first().innerText(), /2026.*%.*(Observed|Reconstructed)/s);
                await summary.press('Enter');
            }
            const score = page.getByRole('region', { name: 'Market score and history' });
            const recorded = score.getByRole('button', { name: 'As recorded', exact: true });
            if (await recorded.count() === 0) await score.locator('summary[aria-label="Score model details"]').click();
            await recorded.click();
            const turns = score.getByTestId('score-history-turning-points');
            await turns.waitFor({ state: 'attached' });
            assert.equal(await turns.isVisible(), false, 'driver cards stay hidden until details are opened');
            const historySummary = score.getByText('History and comparison details', { exact: true });
            const assessment = page.getByRole('region', { name: 'Market assessment' });
            const closedHeight = (await assessment.boundingBox()).height;
            await historySummary.press('Enter');
            await turns.waitFor();
            assert.ok((await assessment.boundingBox()).height <= closedHeight + 1, 'expanding chart details does not stretch the score panel');
            assert.equal(await page.getByTestId('score-history-turning-point').count(), 2);
            await score.getByRole('button', { name: '6M', exact: true }).click();
            assert.equal(await page.getByTestId('score-history-turning-point').count(), 0);
            await score.getByRole('button', { name: '1M', exact: true }).click();
            await page.getByTestId('score-history-turning-points').waitFor();
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'document overflow');
            await score.screenshot({ path: `${output}/history-${width}-${theme}.png` });
            await historySummary.press('Enter');
            assert.equal(await turns.isVisible(), false);
            for (const days of [7, 30]) await page.getByTestId(`similar-score-outcome-${days}`).locator('summary').click();
            await outcomes.screenshot({ path: `${output}/outcomes-${width}-${theme}.png` });
            if (width === 375) for (const days of [7, 30]) {
                const article = page.getByTestId(`similar-score-outcome-${days}`);
                await article.evaluate(element => element.scrollIntoView({ block: 'center' }));
                await article.screenshot({ path: `${output}/outcome-${days}-${width}-${theme}.png` });
            }
        });
        await context.close();
    }
    for (const [width, theme] of outcomeLayouts) {
        const { context, page } = await setup(width, theme, { calibration: reconstructionHeavyCalibration });
        await scenario(`reconstruction-heavy historical sample ${width} ${theme}`, async () => {
            const disclosure = page.getByRole('button', { name: /^Historical outcomes/ });
            if (width === 375) {
                await disclosure.getByText('VOO · Up after one week in 55% of past periods · 20 comparable periods · Not forward-validated', { exact: true }).waitFor();
                assert.equal(await disclosure.getAttribute('aria-expanded'), 'false');
            }
            const outcomes = await openHistoricalOutcomes(page);
            if (width === 375) assert.doesNotMatch(await disclosure.innerText(), /Not forward-validated/);
            for (const { days, observations } of reconstructionHeavyCalibration.horizons) {
                const article = outcomes.getByTestId(`similar-score-outcome-${days}`);
                await article.getByText('20 comparable periods · 5 observed · 15 reconstructed', { exact: true }).waitFor();
                assert.equal(await article.locator('details').getAttribute('open'), null);
                const up = Math.round(100 * observations.filter(row => row.score === 50 && row.forward_return_pct > 0).length / 20);
                const all = Math.round(100 * observations.filter(row => row.forward_return_pct > 0).length / 21);
                await article.getByTestId(`outcome-direction-${days}`).getByText(`${up}% went up`, { exact: true }).waitFor();
                assert.match(await article.getByTestId(`outcome-baseline-${days}`).innerText(), new RegExp(`21 periods · ${all}% up`));
                assert.equal(await article.getByTestId(`outcome-rate-gap-${days}`).innerText(), rateGapLabel(up, all));
            }
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'document overflow');
            await outcomes.screenshot({ path: `${output}/outcomes-reconstructed-${width}-${theme}.png` });
        });
        if (theme === 'light') await scenario(`linked historical calibration ${width}`, async () => {
            await page.getByTestId('similar-score-outcomes').getByRole('button', { name: /Full historical calibration/ }).click();
            const history = page.getByRole('region', { name: 'Historical calibration' });
            await history.getByRole('tab', { name: 'Forward outcomes' }).click();
            await history.getByText(/Historical frequencies describe past returns.*Periods can overlap.*lack forward validation/).waitFor();
            const forward = history.getByTestId('calibration-forward-view');
            await forward.getByText(/20 comparable \/ 21 total samples/).waitFor();
            await forward.getByText('5 observed · 15 reconstructed', { exact: true }).waitFor();
            assert.doesNotMatch(await forward.innerText(), /\bestablished\b|\bpreliminary evidence\b/i);
            await history.getByRole('checkbox', { name: 'Observed-origin scores only' }).check();
            await forward.getByText(/5 comparable \/ 6 total samples/).waitFor();
            await forward.getByText('5 observed · 0 reconstructed', { exact: true }).waitFor();
        });
        await context.close();
    }
    const partial = await setup(375, 'light', { calibration: partialCalibration });
    await scenario('partial historical sample shows provenance without a return summary', async () => {
        const outcomes = await openHistoricalOutcomes(partial.page);
        await outcomes.getByTestId('outcome-coverage-7').getByText('2 comparable periods', { exact: true }).waitFor();
        await outcomes.getByText('2 comparable periods · 1 observed · 1 reconstructed', { exact: true }).waitFor();
        await outcomes.getByText('0 comparable periods · 0 observed · 0 reconstructed', { exact: true }).waitFor();
        assert.equal(await outcomes.getByText('At least 5 comparable periods are needed to summarise returns.', { exact: true }).count(), 2);
        assert.equal(await outcomes.getByTestId('outcome-direction-7').count(), 0);
        assert.equal(await outcomes.getByTestId('outcome-direction-30').count(), 0);
    });
    await partial.context.close();
    const noBaseline = await setup(1280, 'light', { noScoreBaseline: true });
    await scenario('no longer-term comparison without a score baseline', async () => {
        const score = noBaseline.page.getByRole('region', { name: 'Market score and history' });
        const disclosure = score.locator('details').filter({ has: noBaseline.page.getByText('History and comparison details', { exact: true }) });
        if (!await disclosure.locator('summary').isVisible()) await score.locator('summary[aria-label="Score model details"]').click();
        await disclosure.locator('summary').click();
        assert.equal(await disclosure.getByText('Longer-term change', { exact: false }).count(), 0);
    });
    await noBaseline.context.close();
    const { context, page } = await setup(1280, 'light', { failDate: '2026-09-11' });
    await scenario('keyboard rewind and score-only fallback', async () => {
        const score = page.getByRole('region', { name: 'Market score and history' });
        await score.locator('summary[aria-label="Score model details"]').click();
        await score.getByRole('button', { name: 'As recorded', exact: true }).click();
        const slider = score.getByRole('slider', { name: 'Market condition score' });
        await slider.press('End');
        await slider.press('ArrowLeft');
        await slider.press('Enter');
        await page.getByRole('region', { name: 'Historical snapshot' }).waitFor();
        await page.getByText('Historical indicator records unavailable').waitFor();
        assert.equal(await page.getByRole('region', { name: 'Explore indicators' }).count(), 0);
        await page.getByRole('button', { name: /Return to latest/ }).click();
        await page.getByRole('region', { name: 'Explore indicators' }).waitFor();
    });
    await context.close();
    const happy = await setup(1280, 'light');
    await scenario('one-click rewind shows the matching archived component', async () => {
        const score = happy.page.getByRole('region', { name: 'Market score and history' });
        const compare = happy.page.getByRole('button', { name: 'Compare', exact: true });
        const comparisonHeading = happy.page.getByRole('heading', { name: 'Compare readings' });
        await compare.click();
        await comparisonHeading.waitFor();
        await score.locator('summary[aria-label="Score model details"]').click();
        await score.getByRole('button', { name: 'As recorded', exact: true }).click();
        const slider = score.getByRole('slider', { name: 'Market condition score' });
        const box = await slider.boundingBox();
        await slider.click({ position: { x: box.width * 0.5, y: box.height * 0.5 } });
        await happy.page.getByRole('heading', { name: /Reading on 10 Sept? 2026/ }).waitFor();
        assert.equal(await happy.page.getByText('Longer-term change', { exact: false }).count(), 0);
        const evidence = happy.page.getByRole('region', { name: 'Archived indicator evidence' });
        await evidence.getByText('Raw 60 points').waitFor();
        await happy.page.getByText('No other date in this archive has a rounded score of 60.').waitFor();
        assert.equal(await compare.count(), 0);
        assert.equal(await comparisonHeading.count(), 0);
        await score.getByRole('button', { name: '1M', exact: true }).click();
        await happy.page.getByRole('heading', { name: /Reading on 10 Sept? 2026/ }).waitFor();
        await evidence.getByText('Raw 60 points').waitFor();
        assert.equal(await happy.page.getByRole('region', { name: 'Explore indicators' }).count(), 0);
        assert.ok(report.requests.some(item => item.replay?.date === '2026-09-10' && item.replay.market === 'US' && item.replay.mode === 'standard' && item.replay.enableSocial === 'false'));
        await happy.page.getByRole('button', { name: /Return to latest/ }).click();
        await compare.waitFor();
        await comparisonHeading.waitFor();
        await happy.page.getByRole('region', { name: 'Explore indicators' }).waitFor();
        await score.getByText('History and comparison details', { exact: true }).click();
        await happy.page.getByTestId('score-history-turning-point').first().click();
        await happy.page.getByRole('region', { name: 'Historical snapshot' }).waitFor();
        await happy.page.getByRole('button', { name: /Return to latest/ }).click();
        await slider.press('Home');
        await slider.press('Enter');
        await happy.page.getByRole('heading', { name: /Reading on 8 Sept? 2026/ }).waitFor();
        await happy.page.getByText('Historical indicator records unavailable').waitFor();
        assert.equal(report.requests.filter(item => item.replay?.date === '2026-09-08').length, 0);
    });
    await happy.context.close();
    let release;
    const delay = new Promise(resolve => { release = resolve; });
    const slow = await setup(1280, 'light', { delayedDate: '2026-09-10', delay });
    await scenario('configuration change discards a delayed snapshot', async () => {
        const score = slow.page.getByRole('region', { name: 'Market score and history' });
        await score.locator('summary[aria-label="Score model details"]').click();
        await score.getByRole('button', { name: 'As recorded', exact: true }).click();
        const slider = score.getByRole('slider', { name: 'Market condition score' });
        await slider.press('Home');
        await slider.press('ArrowRight');
        await slider.press('ArrowRight');
        await slider.press('Enter');
        await slow.page.getByRole('heading', { name: /Reading on 10 Sept? 2026/ }).waitFor();
        await slow.page.getByRole('button', { name: 'Malaysia · Bursa', exact: true }).click();
        await slow.page.waitForURL(url => url.searchParams.get('market') === 'MY');
        release();
        await slow.page.getByRole('region', { name: 'Explore indicators' }).waitFor();
        assert.equal(await slow.page.getByRole('heading', { name: /Reading on 10 Sept? 2026/ }).count(), 0);
        assert.equal(await slow.page.getByText('Raw 60 points').count(), 0);
    });
    release();
    await slow.context.close();
    const wrong = await setup(1280, 'light', { wrongDate: '2026-09-10' });
    await scenario('wrong-date archive is rejected', async () => {
        const score = wrong.page.getByRole('region', { name: 'Market score and history' });
        await score.locator('summary[aria-label="Score model details"]').click();
        await score.getByRole('button', { name: 'As recorded', exact: true }).click();
        const slider = score.getByRole('slider', { name: 'Market condition score' });
        await slider.press('Home');
        await slider.press('ArrowRight');
        await slider.press('ArrowRight');
        await slider.press('Enter');
        await wrong.page.getByRole('heading', { name: /Reading on 10 Sept? 2026/ }).waitFor();
        await wrong.page.getByText('Historical indicator records unavailable').waitFor();
        assert.equal(await wrong.page.getByText('Raw 60 points').count(), 0);
    });
    await wrong.context.close();
    const outage = { active: true };
    const retry = await setup(1280, 'light', { outage });
    await scenario('turning-point archive outage can be retried', async () => {
        const score = retry.page.getByRole('region', { name: 'Market score and history' });
        await score.locator('summary[aria-label="Score model details"]').click();
        await score.getByRole('button', { name: 'As recorded', exact: true }).click();
        await score.getByText('History and comparison details', { exact: true }).click();
        await retry.page.getByTestId('score-history-turning-points-status').waitFor();
        assert.equal(await retry.page.getByTestId('score-history-turning-point').count(), 0);
        outage.active = false;
        await retry.page.getByTestId('score-history-turning-points-retry').click();
        await retry.page.getByTestId('score-history-turning-point').first().waitFor();
        assert.equal(await retry.page.getByTestId('score-history-turning-points-status').count(), 0);
    });
    await retry.context.close();
    const mismatch = await setup(1280, 'light', { mismatch: true });
    await scenario('inconsistent individual returns leave valid aggregate bars visible', async () => {
        for (const days of [7, 30]) {
            const article = mismatch.page.getByTestId(`similar-score-outcome-${days}`);
            await article.getByTestId(`outcome-direction-${days}`).waitFor();
            await article.locator('summary').click();
            if (days === 7) await article.getByText('Individual returns unavailable.').waitFor();
            else assert.equal(await article.getByRole('listitem').count(), 6);
            assert.equal(await article.getByTestId(`outcome-middle-range-${days}`).count(), days === 7 ? 0 : 1);
        }
    });
    await mismatch.context.close();
    const mixedHorizons = await setup(375, 'dark', { calibration: {
        ...calibration,
        horizons: [partialCalibration.horizons[0], calibration.horizons[1]],
    } });
    await scenario('collapsed mobile outcomes keep the caveat when only the monthly cohort is usable', async () => {
        const disclosure = mixedHorizons.page.getByRole('button', { name: /^Historical outcomes/ });
        await disclosure.getByText('VOO · One-week outcomes · 2 of 5 required periods · Not forward-validated', { exact: true }).waitFor();
        assert.equal(await disclosure.getAttribute('aria-expanded'), 'false');
        const outcomes = await openHistoricalOutcomes(mixedHorizons.page);
        await outcomes.getByTestId('similar-score-outcome-7').getByText(/At least 5 comparable periods/).waitFor();
        await outcomes.getByTestId('outcome-direction-30').waitFor();
        await outcomes.getByTestId('outcome-baseline-30').getByText('All-score baseline', { exact: true }).waitFor();
    });
    await mixedHorizons.context.close();
    const missingBaseline = await setup(1280, 'light', { missingBaseline: true });
    await scenario('missing monthly baseline rate keeps bar and sample coverage without rate comparison', async () => {
        const article = missingBaseline.page.getByTestId('similar-score-outcome-30');
        await article.getByTestId('outcome-direction-30').waitFor();
        await article.getByTestId('outcome-coverage-30').waitFor();
        await article.getByText('All-score baseline unavailable.', { exact: true }).waitFor();
        assert.equal(await article.getByTestId('outcome-rate-gap-30').innerText(), 'Percentage-point gap unavailable');
        assert.equal(await article.getByTestId('outcome-baseline-marker-30').count(), 0);
        assert.equal(await article.getByTestId('outcome-comparison-30').count(), 0);
    });
    await missingBaseline.context.close();
    const fractionalCalibration = structuredClone(calibration);
    const week = fractionalCalibration.horizons.find(horizon => horizon.days === 7);
    week.cohorts.find(cohort => cohort.zone === 'mixed').positive_return_rate_pct = 44.51;
    week.baseline.positive_return_rate_pct = 45.49;
    const roundedRates = await setup(1280, 'light', { calibration: fractionalCalibration });
    await scenario('equal displayed rates show a zero percentage-point gap', async () => {
        const outcomes = await openHistoricalOutcomes(roundedRates.page);
        const article = outcomes.getByTestId('similar-score-outcome-7');
        await article.getByText('45% went up', { exact: true }).waitFor();
        await article.getByTestId('outcome-baseline-7').getByText(/45% up/).waitFor();
        assert.equal(await article.getByTestId('outcome-rate-gap-7').innerText(), '0 percentage points vs all scores');
    });
    await roundedRates.context.close();
} finally {
    await browser.close();
    await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2));
}
if (report.failures.length || report.errors.length) process.exitCode = 1;
