import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { marketRequestFixture } from './harness/market-request-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const origin = new URL(process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3274').origin;
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname));
const signals = {};
const fixture = marketRequestFixture();
const archivedDate = '2026-09-10';
const liveDate = '2026-09-12';
const days = [
    ['2026-09-04', 70], ['2026-09-05', 70], ['2026-09-06', 50], ['2026-09-07', 10, 'reconstructed'],
    ['2026-09-08', 30], ['2026-09-09', 30], [archivedDate, 63], [liveDate, 50],
];
const summaries = days.map(([date, score, origin = 'observed']) => ({
    date, score, origin, tier: 'neutral', coverageNote: null, hasFullEvidence: origin === 'observed', updatedAt: `${date}T20:00:00Z`,
}));
for (const key of ['US:standard:false', 'US:contrarian:true', 'MY:standard:false', 'MY:contrarian:true']) {
    const [market, mode, enableSocial] = key.split(':');
    const payload = await (await fixture.route.GET(fixture.request(`market=${market}&mode=${mode}&enableSocial=${enableSocial}`))).json();
    const { data } = payload;
    if (key === 'US:standard:false') {
        data.components.vix.last_updated = '2026-09-11T20:00:00.000Z';
        data.components.vix.metadata.timestamp_basis = 'observed';
        data.metadata.data_freshness.vix = data.components.vix.last_updated;
        data.metadata.score_drivers[0].last_updated = data.components.vix.last_updated;
        data.metadata.snapshot_persistence = { status: 'persisted', snapshot_date: liveDate, updated_at: `${liveDate}T21:00:00.000Z` };
        data.metadata.score_history = summaries.map(row => ({
            date: row.date, score: row.score, tier: row.date === liveDate ? data.tier : row.tier, origin: row.origin,
        }));
    }
    signals[key] = payload;
}
const archivedSnapshot = {
    summary: { ...summaries.find(row => row.date === archivedDate), coverageNote: 'Archived coverage note.' },
    confidenceLevel: 'unknown', agreementPercent: 0, majoritySignal: 'unknown',
    components: [{
        key: 'put_call', displayName: 'Archived Put/Call', rawValue: 0.84, score: 65,
        weight: 0.25, signal: 'neutral', lastUpdated: '2026-09-09', timestampBasis: 'observed',
        retrievedAt: '2026-09-10T17:00:00Z', unit: 'ratio',
    }],
    scoreDrivers: [{ key: 'put_call', name: 'Archived Put/Call', contribution: 16.25 }, { key: 'aaii', name: 'Archived AAII' }],
    indexTrend: [], signalQuality: {}, interpretationContext: {}, metadata: {},
};
const cnnHistory = [
    ['2026-09-04', 50], ['2026-09-05', 50.1], ['2026-09-07', 90], ['2026-09-08', 49.9],
    ['2026-09-09', 50], ['2026-09-11', 95],
];

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
const errors = [];
const title = 'Copy Market Brief (Markdown)';
async function setup(width, options = {}) {
    const context = await browser.newContext({
        viewport: { width, height: 900 }, colorScheme: options.dark ? 'dark' : 'light',
        reducedMotion: 'reduce', serviceWorkers: 'block',
    });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('requestfailed', request => { if (!request.failure()?.errorText.includes('ERR_ABORTED')) errors.push(request.failure()?.errorText); });
    const requests = [];
    const calendarReads = [];
    const release = {
        id: 'scheduled-cpi', market: 'US', indicator: 'cpi', category: 'inflation', title: 'Consumer prices',
        date: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10), timeLabel: '08:30 ET',
        detail: 'CPI', source: 'U.S. Bureau of Labor Statistics', sourceUrl: 'https://www.bls.gov/schedule/', trackedSymbols: [],
    };
    const market = options.market ?? 'US';
    const mode = options.mode ?? 'standard';
    const social = mode === 'contrarian';
    await context.route('**/*', async route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (!url.pathname.startsWith('/api/')) return route.continue();
        if (await fulfillPulseCalendarRead(route, [release])) { calendarReads.push(url.search); return; }
        assert.equal(route.request().method(), 'GET');
        const q = url.searchParams;
        const key = `${q.get('market')}:${q.get('mode')}:${q.get('enableSocial')}`;
        const reply = data => route.fulfill({ json: { success: true, data } });
        if (url.pathname === '/api/signals/v2') {
            if (options.holdSignal) await options.holdSignal;
            if (options.holdRefresh) await options.holdRefresh;
            if (options.transient) {
                const payload = structuredClone(signals[key]);
                delete payload.data.metadata.score_delta;
                delete payload.data.metadata.score_history;
                payload.data.metadata.snapshot_persistence = { status: 'unavailable', snapshot_date: null };
                return route.fulfill({ json: payload });
            }
            return route.fulfill({ json: signals[key] });
        }
        if (url.pathname === '/api/signals/replay') {
            requests.push({ key, date: q.get('date') });
            if (!q.has('date')) return reply({
                market: q.get('market'), mode: q.get('mode'), enableSocial: q.get('enableSocial') === 'true',
                summaries: key === 'US:standard:false' ? summaries : [],
            });
            if (q.get('date') === archivedDate) {
                if (options.holdArchive) await options.holdArchive;
                return reply(archivedSnapshot);
            }
            // Other observed days have score-only evidence in this fixture.
            return reply({ ...archivedSnapshot, summary: { ...summaries.find(row => row.date === q.get('date')), hasFullEvidence: false }, components: [] });
        }
        if (url.pathname === '/api/signals/internals') return reply({
            market: q.get('market'), available: true, updatedAt: `${liveDate}T22:00:00Z`,
            items: [
                { id: 'breadth', name: 'Live breadth', latestLabel: '73%', baselineLabel: '60%', tone: 'up', points: [{ date: liveDate, value: 73, baseline: 60 }] },
                { id: 'undated', name: 'Undated breadth', latestLabel: '99%', baselineLabel: '60%', tone: 'up', points: [] },
            ],
        });
        if (url.pathname === '/api/signals/fear-greed') return reply({
            available: true, score: 1, rating: 'fear', updatedAt: `${archivedDate}T20:00:00Z`,
            previousClose: null, oneWeekAgo: null, oneMonthAgo: null,
            history: (options.noOverlap ? [['2026-09-11', 95]] : cnnHistory).map(([date, score]) => ({ date, score, rating: 'neutral' })),
        });
        if (url.pathname === '/api/owner/session') return reply({ configured: false, unlocked: false });
        if (url.pathname === '/api/research/watchlist') return route.fulfill({ json: { success: true, data: [], archivedSymbols: [] } });
        return route.fulfill({ json: { success: false, error: 'Not included in fixture.' } });
    });
    await page.goto(`${origin}/v9?view=market&market=${market}&mode=${mode}&enableSocial=${social}`);
    await page.getByRole('region', { name: 'Market score and history' }).waitFor();
    return { context, page, requests, calendarReads };
}

async function copy(page) {
    await page.getByRole('button', { name: title }).press('Enter');
    await page.getByText('Market brief copied.', { exact: true }).waitFor();
    return (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, '\n');
}
function liveBrief(text) {
    assert.match(text, /Snapshot: 2026-09-12 · Current\n- Market: United States \(US\)\n- Mode: Momentum\n- Social: Off\n- Score: 50\/100\n- Assessment: Limited evidence\n- Coverage: 47% of weight · 1 of 3 inputs · 47% fresh, 0% stale, 53% fallback/);
    assert.match(text, /VIX Index · 23.53 points · Observed 2026-09-11T20:00:00.000Z · Retrieved 2026-09-12T00:00:00.000Z/);
    assert.match(text, /Cross-Market Internals \(unscored\)\n\n- Live breadth · 73% · 2026-09-12/);
    assert.doesNotMatch(text, /Archived|Undated breadth/);
}
async function divergence(page) {
    const fear = page.getByRole('region', { name: 'CNN Fear & Greed' });
    await fear.getByText('Unscored', { exact: true }).waitFor();
    const toggle = fear.locator('summary', { hasText: 'Signal vs CNN divergence' });
    await toggle.press('Enter');
    await fear.getByText(/US Momentum · Social off · As recorded/).waitFor();
    return fear;
}
async function fits(page, width) {
    assert.ok(await page.evaluate(width => document.documentElement.scrollWidth <= width + 1, width));
}

async function checkContextOrder(page, width) {
    const fear = page.getByRole('region', { name: 'CNN Fear & Greed' });
    await fear.getByText('Unscored', { exact: true }).waitFor();
    const layout = await page.evaluate(() => {
        const indicators = document.querySelector('[aria-label="Explore indicators"]');
        const checks = document.querySelector('[aria-label="Cross-Market Check"]');
        const cnn = document.querySelector('[aria-label="CNN Fear & Greed"]');
        const investigation = document.getElementById('investigation');
        const brief = document.querySelector('[aria-label="Market brief"]');
        const outcomes = document.querySelector('[aria-label="Historical outcomes"]');
        const headlines = document.querySelector('aside[aria-label="Market headlines"]');
        const context = document.querySelector('[aria-label="Market context"]');
        const ordered = [indicators, context, headlines, checks, cnn, investigation, ...(outcomes ? [outcomes] : [])];
        const orderMatches = ordered.every((item, index) => item && (index === 0
            || Boolean(ordered[index - 1].compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING)));
        const first = checks?.getBoundingClientRect();
        const second = cnn?.getBoundingClientRect();
        return { orderMatches, hasBrief: !!brief, sameRow: first && second && Math.abs(first.top - second.top) < 2 && second.left >= first.right,
            stacked: first && second && second.top >= first.bottom && Math.abs(first.left - second.left) < 2 };
    });
    assert.equal(layout.hasBrief, false, 'Market Pulse does not repeat the daily brief inline');
    assert.ok(layout.orderMatches, 'Indicators precede context and headlines, then external checks, investigation and outcomes');
    assert.ok(width > 680 ? layout.sameRow : layout.stacked, 'External context follows the desktop row and phone stack');
}

try {
    for (const width of [1280, 390]) {
        let releaseArchive;
        const holdArchive = new Promise(resolve => { releaseArchive = resolve; });
        const { context, page } = await setup(width, { holdArchive, dark: width === 390 });
        try {
            await page.getByText('Live breadth', { exact: true }).first().waitFor();
            await checkContextOrder(page, width);
            liveBrief(await copy(page));
            const history = page.getByRole('region', { name: 'Market score and history' });
            await page.getByRole('region', { name: 'Next big events' }).locator('summary').filter({ hasText: 'Consumer prices' }).waitFor();
            await history.locator('summary[aria-label="Score model details"]').press('Enter');
            await history.getByRole('button', { name: 'As recorded', exact: true }).press('Enter');
            const slider = history.getByRole('slider', { name: 'Market condition score' });
            await slider.press('End');
            await slider.press('ArrowLeft');
            await slider.press('Enter');
            const rewind = page.getByRole('region', { name: 'Historical snapshot' });
            await rewind.getByRole('heading', { name: /Reading on 10 Sept? 2026/ }).waitFor();
            assert.equal(await page.getByRole('region', { name: 'Next big events' }).count(), 0);
            assert.equal(await rewind.getByTestId('connected-score').innerText(), '63');
            assert.ok(await rewind.getByRole('button', { name: title }).isDisabled());
            releaseArchive();
            await page.getByText('Archived coverage note.', { exact: true }).waitFor();
            const archived = await copy(page);
            assert.match(archived, /Snapshot: 2026-09-10 · Archived\n- Market: United States \(US\)\n- Mode: Momentum\n- Social: Off\n- Score: 63\/100\n- Assessment: Unavailable\n- Coverage: Archived coverage note\./);
            assert.match(archived, /Archived Put\/Call · 16.25 points · Observed 2026-09-09 · Retrieved 2026-09-10T17:00:00.000Z/);
            assert.match(archived, /Archived AAII · Observation time unavailable/);
            assert.doesNotMatch(archived, /2026-09-12|VIX Index|Cross-Market Internals|Live breadth|47%/);
            await fits(page, width);
            await rewind.getByRole('button', { name: 'Return to latest' }).press('Enter');
            liveBrief(await copy(page));
            await slider.press('Home');
            for (let step = 0; step < 3; step++) await slider.press('ArrowRight');
            await slider.press('Enter');
            await rewind.getByRole('heading', { name: /Reading on 7 Sept? 2026/ }).waitFor();
            await page.getByText('Historical indicator records unavailable').waitFor();
            assert.match(await copy(page), /Snapshot: 2026-09-07 · Archived[\s\S]*- Score: 10\/100\n- Assessment: Unavailable\n- Coverage: Unavailable\n\n## Top score drivers\n\nUnavailable$/);
            console.log(`PASS ${width}px: live B, archived A with missing fields, and return to live B`);
        } finally {
            releaseArchive();
            await context.close();
        }
    }

    let releaseSignal;
    const holdSignal = new Promise(resolve => { releaseSignal = resolve; });
    const savedOptions = { holdSignal };
    const saved = await setup(375, savedOptions);
    try {
        await saved.page.getByText('Saved reading', { exact: true }).waitFor();
        assert.equal(await saved.page.getByTestId('connected-score').innerText(), '30');
        const next = saved.page.getByRole('region', { name: 'Next big events' }).locator('summary');
        await next.waitFor();
        assert.match(await next.innerText(), /Consumer prices[\s\S]*MYT/);
        assert.ok(await next.evaluate(node => node.getBoundingClientRect().bottom < innerHeight - 64));
        const savedPlot = saved.page.getByRole('region', { name: 'Market score and history' });
        await savedPlot.getByRole('slider').waitFor();
        const pendingInputs = saved.page.getByRole('region', { name: 'Explore indicators' });
        assert.equal(await pendingInputs.getAttribute('aria-busy'), 'true');
        assert.doesNotMatch(await pendingInputs.innerText(), /unavailable/i);
        const text = await copy(saved.page);
        assert.match(text, /Snapshot: 2026-09-09 · Saved\n- Market: United States \(US\)\n- Mode: Momentum\n- Social: Off\n- Score: 30\/100\n- Assessment: Unavailable\n- Coverage: Saved coverage note\.\n\n## Top score drivers\n\nUnavailable$/);
        assert.doesNotMatch(text, /Cross-Market Internals|2026-09-12|VIX Index/);
        releaseSignal();
        await saved.page.getByText('Live breadth', { exact: true }).first().waitFor();
        await next.waitFor();
        assert.deepEqual(saved.calendarReads, ['?range=90'], 'live replacement reuses the saved card calendar');
        liveBrief(await copy(saved.page));
        let releaseRefresh;
        savedOptions.holdRefresh = new Promise(resolve => { releaseRefresh = resolve; });
        try {
            const current = saved.page.getByTestId('connected-score');
            const plot = saved.page.getByRole('region', { name: 'Market score and history' }).getByRole('slider');
            const priorReadout = await plot.getAttribute('aria-valuetext');
            await saved.page.getByRole('button', { name: 'Reload data' }).click();
            await saved.page.getByRole('status').filter({ hasText: 'The previous reading remains visible with its original date.' }).waitFor();
            assert.equal(await current.innerText(), '50');
            assert.equal(await plot.getAttribute('aria-valuetext'), priorReadout);
            assert.equal(await saved.page.getByTestId('v9-pulse-loading').count(), 0);
            await saved.page.getByRole('region', { name: 'Explore indicators' }).locator('button[data-indicator="vix"]').waitFor();
        } finally { releaseRefresh(); }
        console.log('PASS saved score-only brief, live replacement and cached refresh');
    } finally {
        releaseSignal();
        await saved.context.close();
    }

    for (const [width, dark] of [[1280, false], [390, true]]) {
        let releaseCold;
        const cold = new Promise(resolve => { releaseCold = resolve; });
        const us = await setup(width, { mode: 'contrarian', dark, holdSignal: cold });
        try {
            const loading = us.page.getByTestId('v9-pulse-loading');
            await loading.getByRole('status').filter({ hasText: 'Loading current scores' }).waitFor();
            assert.equal(await loading.getByRole('slider').count(), 0);
            assert.equal(await us.page.getByTestId('connected-score').count(), 0);
            const waitingIndicators = us.page.getByRole('region', { name: 'Explore indicators' });
            await waitingIndicators.waitFor();
            assert.equal(await waitingIndicators.getAttribute('aria-busy'), 'true');
            await fits(us.page, width);
            releaseCold();
            await loading.waitFor({ state: 'hidden' });
            const fear = await divergence(us.page);
            const table = fear.getByRole('table');
            await table.waitFor();
            assert.deepEqual(await table.getByRole('row').allTextContents(), [
                'UTC dateSignalCNNGap', '2026-09-093050-20Notable', '2026-09-083049.9-19.9',
                'No paired readings between these dates', '2026-09-057050.1+19.9', '2026-09-047050+20Notable',
            ]);
            assert.ok(us.requests.some(({ key, date }) => key === 'US:standard:false' && date === null));
            await fits(us.page, width);
            console.log(`PASS ${width}px: fixed recorded US basis, sparse UTC gap, and signed threshold both ways`);
        } finally { releaseCold(); await us.context.close(); }
    }
    const empty = await setup(1280, { noOverlap: true });
    try {
        const fear = await divergence(empty.page);
        await fear.getByText('No comparable observations on matching UTC dates.', { exact: true }).waitFor();
        assert.equal(await fear.getByRole('table').count(), 0);
        console.log('PASS no overlap');
    } finally { await empty.context.close(); }
    const transient = await setup(1280, { mode: 'contrarian', transient: true });
    try {
        await transient.page.getByTestId('v9-top-stage').getByText('Assessment unavailable', { exact: true }).waitFor();
        assert.equal(await transient.page.getByTestId('connected-score').count(), 0);
        assert.match(await copy(transient.page), /Snapshot: Unavailable · Current[\s\S]*- Score: Unavailable\n- Assessment: Unavailable/);
        console.log('PASS undocumented live score and date stay unavailable in the brief');
    } finally { await transient.context.close(); }
    const my = await setup(390, { market: 'MY', mode: 'contrarian' });
    try {
        const fear = my.page.getByRole('region', { name: 'CNN Fear & Greed' });
        await fear.getByText('US context', { exact: true }).waitFor();
        assert.equal(await fear.getByText('Signal vs CNN divergence', { exact: true }).count(), 0);
        assert.ok(my.requests.every(({ key }) => key.startsWith('MY:')));
        console.log('PASS Malaysia keeps CNN as unscored US context');
    } finally { await my.context.close(); }
    assert.deepEqual(errors, []);
    console.log('PASS no browser console errors or unexpected failed requests');
} finally {
    await browser.close();
}
