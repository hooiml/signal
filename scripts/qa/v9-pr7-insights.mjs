import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const observedAt = '2026-09-12T12:00:00.000Z';
const summary = { date: '2026-09-12', score: 63, tier: 'buy', origin: 'observed', coverageNote: null, hasFullEvidence: true, updatedAt: observedAt };
const evidence = {
    id: 'frozen-revenue', label: 'Annual revenue', value: '100', source: 'Yahoo Finance',
    sourceUrl: 'https://finance.yahoo.com/quote/AAPL/', reportingPeriod: '2026-09-01',
};

function assertV9StockLink(href, base, ticker, market, tab) {
    const url = new URL(href, base);
    assert.equal(url.pathname, '/v9');
    for (const [key, value] of Object.entries({ ticker, market, tab, view: 'research' })) assert.equal(url.searchParams.get(key), value);
}

export async function checkInsights({ page, base, records, requests, output, width }) {
    await page.clock.setFixedTime(new Date('2026-09-16T12:00:00Z'));
    const us = records.find(record => record.symbol === 'AAPL');
    const my = records.find(record => record.market === 'MY');
    const pending = records.find(record => record.symbol === 'NVDA');
    const missing = records.find(record => record.symbol === 'MSFT');
    my.whyInterested = 'Mutable current thesis must not replace the original.';
    us.acceptedEvidence = [{ id: 'accepted-old-revenue', title: 'Previously accepted revenue', summary: 'Frozen source', target: 'whyInterested',
        tone: 'positive', mode: 'evidence', acceptedAt: observedAt, sources: [evidence] }];
    const prior = { ...my, id: 'earlier', reviewedAt: '2026-09-01T00:00:00Z', whyInterested: 'Original reasoning: stable earnings.',
        decisionJournal: { ...my.decisionJournal, decision: 'Watch', confidence: 'medium', observedPrice: 100, observedCurrency: 'MYR' } };
    const later = { ...prior, id: 'later', reviewedAt: '2026-09-15T00:00:00Z',
        whyInterested: 'Later edit: earnings improved.', notes: 'Review evidence: margins improved.',
        acceptedEvidence: [{ id: 'review-evidence', title: 'Updated margins', summary: 'Margins improved.',
            target: 'whyInterested', tone: 'positive', mode: 'evidence', acceptedAt: '2026-09-15T00:00:00Z', sources: [evidence] }],
        decisionJournal: { ...prior.decisionJournal, priorReviewId: 'earlier', priorOutcome: 'correct', observedPrice: 112 } };
    my.reviewHistory = [later, prior];
    us.reviewHistory = [
        { ...prior, id: 'us-later', reviewedAt: '2026-09-15T00:00:00Z', decisionJournal: { ...prior.decisionJournal, priorReviewId: 'us-earlier', priorOutcome: 'mixed', observedCurrency: 'USD' } },
        { ...prior, id: 'us-earlier', decisionJournal: { ...prior.decisionJournal, observedCurrency: 'USD' } },
    ];
    pending.reviewHistory = [{ ...prior, id: 'pending', whyInterested: '', bullCase: '', bearCase: '',
        buyTrigger: '', sellTrigger: '', thesisBreak: '', notes: '',
        decisionJournal: { ...prior.decisionJournal, observedCurrency: 'USD' } }];
    pending.documentEvidence = { version: 1, migrationState: 'current', citations: [{
        id: 'pending-citation', market: 'US', symbol: 'NVDA', sourceKind: '10-Q',
        publicationDate: '2026-09-10', reportingPeriod: '2026-06-30', title: 'Later filing',
        sourceUrl: 'https://www.sec.gov/Archives/example', providerLabel: 'SEC', location: 'Item 1',
        excerpt: 'New filing evidence.', capturedAt: '2026-09-11T00:00:00Z',
        contentDigest: 'fnv1a32:275d1bf8', captureMethod: 'manual-unverified',
    }] };
    missing.reviewHistory = [{ ...later, id: 'orphan', decisionJournal: { ...later.decisionJournal, priorReviewId: 'missing-original', observedCurrency: 'USD' } }];

    const chartRequests = [];
    const point = (time, close) => ({ time, open: close, high: close, low: close, close, volume: 10000,
        ma50: null, ma200: null, ema20: null, ema50: null, sma200: null, averageVolume20: null, rsi14: null,
        macd: null, macdSignal: null, macdHistogram: null, atr14: null, atrPercent14: null, anchoredVwap: null,
        adx14: null, plusDi14: null, minusDi14: null, supertrend: null, supertrendDirection: null });
    await page.route('**/api/research/chart/**', route => {
        const url = new URL(route.request().url());
        const symbol = decodeURIComponent(url.pathname.split('/').at(-1));
        const market = url.searchParams.get('market');
        chartRequests.push({ symbol, market });
        const end = symbol === 'KLCI' ? 106 : 112;
        const points = [point('2026-09-01', 100)];
        if (symbol !== 'AAPL') points.push(point('2026-09-15', end));
        return route.fulfill({ json: { success: true, data: { symbol, market, fetchedAt: '2026-09-16T12:00:00.000Z', chart: { interval: '1d', points } } } });
    });

    await page.addInitScript(({ ticker, at }) => {
        if (localStorage.getItem('signal-paper-decisions-v1')) return;
        localStorage.setItem('signal-paper-decisions-v1', JSON.stringify(Array.from({ length: 5 }, (_, index) => ({
            id: `paper-${index}`, symbol: ticker, market: 'MY', action: 'pass', decisionPrice: 100, note: `Decision ${index + 1}`,
            recordedAt: '2026-08-01T00:00:00Z', horizon: '1M', researchDecision: 'Watch', confidence: 'medium',
            benchmark: { symbol: 'KLCI', entryPrice: 100, outcomePrice: 106, observedAt: at },
            outcomePrice: 112, resolvedAt: at, maxDrawdownPercent: -2, maxFavorableMovePercent: 12,
        }))));
    }, { ticker: my.symbol, at: observedAt });

    let activeReads = 0;
    let maxReads = 0;
    const scanRequests = [];
    await page.route('**/api/research/assist/**', async route => {
        const request = route.request();
        const url = new URL(request.url());
        const symbol = url.pathname.split('/').at(-1);
        const market = url.searchParams.get('market');
        scanRequests.push({ symbol, market });
        activeReads += 1;
        maxReads = Math.max(maxReads, activeReads);
        await new Promise(resolve => setTimeout(resolve, 100));
        activeReads -= 1;
        if (symbol === 'MSFT') return route.fulfill({ status: 502, json: { success: false, error: 'Fixture quote unavailable' } });
        return route.fulfill({ json: { success: true, data: {
            symbol, market, generatedAt: observedAt, mode: 'evidence', warnings: [],
            evidence: symbol === 'AAPL' ? [{ ...evidence, value: '120' }] : [],
            findings: symbol === 'AAPL' ? [{ id: 'revenue', title: 'Confirmed revenue change', summary: 'Annual revenue rose to 120.',
                target: 'whyInterested', tone: 'positive', evidenceIds: [evidence.id] }] : [],
        } } });
    });

    const replayRequests = [];
    await page.route(url => url.pathname === '/api/signals/replay', route => {
        const params = new URL(route.request().url()).searchParams;
        const market = params.get('market');
        const mode = params.get('mode');
        const enableSocial = params.get('enableSocial') === 'true';
        const date = params.get('date');
        replayRequests.push({ market, mode, enableSocial, date });
        const data = date ? { summary, confidenceLevel: 'medium', agreementPercent: 61, majoritySignal: 'buy', components: [], scoreDrivers: [], indexTrend: [],
            signalQuality: {}, interpretationContext: {}, metadata: { scoring_model_version: 'qa' } }
            : { market, mode, enableSocial, summaries: market === 'MY' ? [] : [{ ...summary, date: '2026-09-14', origin: 'reconstructed', hasFullEvidence: false }, summary] };
        return route.fulfill({ json: { success: true, data } });
    });

    await page.goto(`${base}/v9?view=research&tab=watchlist&market=US&mode=contrarian&enableSocial=false`);
    await page.getByRole('link', { name: 'Insights', exact: true }).click();
    const changes = page.getByTestId('thesis-change-inbox');
    await changes.getByText('Confirmed revenue change').waitFor();
    await changes.getByText(/Evidence was unavailable for MSFT · US/).waitFor();
    assert.equal(maxReads, 2);
    assert.deepEqual(scanRequests.map(({ symbol, market }) => `${market}:${symbol}`).sort(), records.map(record => `${record.market}:${record.symbol}`).sort());
    assertV9StockLink(await changes.getByRole('link', { name: 'AAPL · US' }).getAttribute('href'), base, 'AAPL', 'US', 'review');
    await changes.getByRole('button', { name: 'Stage evidence' }).click();
    await page.getByText(/Staged evidence is attached to this draft/).waitFor();
    assertV9StockLink(page.url(), base, 'AAPL', 'US', 'review');
    assert.equal(await page.getByLabel('Why interested').inputValue(), us.whyInterested);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.getByText(/Staged evidence is attached to this draft/).waitFor({ state: 'hidden' });

    await page.goto(`${base}/v9?view=research&tab=watchlist&health=evidence&market=US`);
    const quality = page.getByTestId('evidence-coverage-dashboard');
    await quality.getByLabel('Ticker').selectOption('US:AAPL');
    await quality.getByText('14% currently supported').waitFor();
    assert.equal(await quality.getByRole('listitem').count(), 7);
    await quality.getByLabel('Ticker').selectOption(`MY:${my.symbol}`);
    assertV9StockLink(await quality.getByRole('link', { name: 'Open cited evidence' }).getAttribute('href'), base, my.symbol, 'MY', 'evidence');
    await page.getByRole('link', { name: 'Decision Outcomes' }).click();
    const outcomes = page.getByRole('region', { name: 'Decision outcome analytics' });
    const timeline = page.getByRole('region', { name: 'Saved decision timeline' });
    const selection = timeline.getByLabel('Saved decision');
    await selection.waitFor();
    const options = selection.locator('option');
    const choose = async pattern => {
        const matching = options.filter({ hasText: pattern });
        assert.equal(await matching.count(), 1, `Expected one decision matching ${pattern}`);
        await selection.selectOption(await matching.getAttribute('value'));
    };
    await choose(new RegExp(`${my.symbol}.*MY.*Watch.*2026-09-01.*2026-09-15`));
    await timeline.getByText('Original reasoning: stable earnings.', { exact: true }).waitFor();
    assert.equal(await timeline.getByText('Mutable current thesis must not replace the original.').count(), 0);
    await timeline.getByText('Later edit: earnings improved.', { exact: true }).waitFor();
    await timeline.getByText('Review evidence: margins improved.', { exact: true }).waitFor();
    await timeline.getByText(/Evidence saved with this review/).click();
    await timeline.getByText(/Updated margins/).waitFor();
    await timeline.getByText(new RegExp(`${my.symbol}.*\\+12\\.00%`)).waitFor();
    await timeline.getByText(/FBM KLCI.*\+6\.00%/).waitFor();
    assert.ok(chartRequests.some(request => request.symbol === my.symbol && request.market === 'MY'));
    assert.ok(chartRequests.some(request => request.symbol === 'KLCI' && request.market === 'MY'));
    const timelineGeometry = await timeline.evaluate(element => ({ width: element.clientWidth, scroll: element.scrollWidth,
        clipped: [...element.querySelectorAll('select, button')].some(child => child.getBoundingClientRect().right > element.getBoundingClientRect().right + 1) }));
    assert.ok(timelineGeometry.scroll <= timelineGeometry.width + 1 && !timelineGeometry.clipped, 'Timeline controls fit within the panel');
    if (output) {
        await timeline.evaluate(element => window.scrollTo(0, window.scrollY + element.getBoundingClientRect().top - 100));
        await timeline.screenshot({ path: `${output}/timeline-${width}.png` });
    }
    await choose(/MSFT.*US.*Original unavailable.*2026-09-15/);
    await timeline.getByText('Original decision and reasoning unavailable in saved history.', { exact: true }).waitFor();
    await choose(/NVDA.*US.*Watch.*2026-09-01/);
    await timeline.getByText('No later review links to this decision yet.', { exact: true }).waitFor();
    await timeline.getByText('Saved reasoning unavailable.', { exact: true }).waitFor();
    const pendingEvidence = timeline.locator('details').filter({ hasText: 'Evidence saved since this decision' });
    if (!await pendingEvidence.evaluate(element => element.open)) await pendingEvidence.locator('summary').click();
    await timeline.getByText(/Later filing/).waitFor();
    await choose(/AAPL.*US.*Watch.*2026-09-01/);
    await timeline.getByText('AAPL closing price missing for 2026-09-15.', { exact: true }).waitFor();
    assert.ok(chartRequests.some(request => request.symbol === 'AAPL' && request.market === 'US'));
    assert.ok(chartRequests.some(request => request.symbol === 'VOO' && request.market === 'US'));
    const recent = page.getByRole('region', { name: 'Recent assessments' });
    await recent.getByText('+12.00%', { exact: true }).waitFor();
    assertV9StockLink(await recent.getByRole('link', { name: `${my.symbol} · MY` }).getAttribute('href'), base, my.symbol, 'MY', 'review');
    await outcomes.getByRole('button', { name: 'By market' }).click();
    const lab = page.getByRole('region', { name: 'Decision Review Lab' });
    assert.deepEqual(await lab.getByLabel('Paper decision horizon').locator('option').allTextContents(), ['1M', '3M', '6M', '1Y']);
    await lab.getByRole('heading', { name: 'Evidence-gated cohorts' }).waitFor();
    await lab.getByText('Security +12.00% · vs FBM KLCI +6.00%', { exact: true }).first().waitFor();
    const geometry = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
    assert.ok(geometry.document <= geometry.viewport + 1, `Insights document overflow at ${geometry.viewport}px (${geometry.document}px content)`);
    if (geometry.viewport >= 768) {
        const cohorts = lab.getByRole('region', { name: 'Evidence-gated cohorts' });
        const clipped = await cohorts.getByRole('table').evaluateAll(tables => tables.flatMap(table =>
            table.parentElement.scrollWidth > table.parentElement.clientWidth + 1 ? [table.caption.textContent] : []));
        assert.deepEqual(clipped, [], 'Full cohort statistics are visible on larger layouts.');
    }
    if (output) await page.screenshot({ path: `${output}/insights-${width}.png`, fullPage: true });

    await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&mode=contrarian&enableSocial=false`);
    await page.getByRole('button', { name: 'Export decision packet' }).click();
    await page.getByTestId('decision-packet-preview').waitFor();
    const markdown = await page.getByTestId('decision-packet-preview').textContent();
    assert.match(markdown, /Snapshot date: 2026-09-12/);
    assert.match(markdown, /Scoring mode: contrarian/);
    assert.match(markdown, /Social data: Excluded/);
    assert.match(markdown, /Fixture saved thesis/);
    assert.match(markdown, /Frozen point-in-time research record generated \d{4}-\d{2}-\d{2}T/);
    assert.deepEqual(replayRequests, [
        { market: 'US', mode: 'contrarian', enableSocial: false, date: null },
        { market: 'US', mode: 'contrarian', enableSocial: false, date: '2026-09-12' },
    ]);
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download Markdown' }).click()]);
    assert.match(download.suggestedFilename(), /^aapl-decision-packet-\d{4}-\d{2}-\d{2}\.md$/);
    assert.equal(await readFile(await download.path(), 'utf8'), markdown);
    const [printView] = await Promise.all([page.context().waitForEvent('page'), page.getByRole('button', { name: 'Open print / PDF view' }).click()]);
    await printView.getByRole('button', { name: 'Print / Save as PDF' }).waitFor();
    assert.equal(await printView.locator('pre').textContent(), markdown);
    await printView.close();

    await page.goto(`${base}/v9?view=research&ticker=${my.symbol}&market=MY`);
    await page.getByRole('button', { name: 'Export decision packet' }).click();
    await page.getByTestId('decision-packet-preview').waitFor();
    assert.match(await page.getByTestId('decision-packet-preview').textContent(), /No full observed market snapshot was available/);
    await page.goto(`${base}/v9?view=research&ticker=TSLA&market=US`);
    await page.getByRole('heading', { name: 'Fixture TSLA' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Export decision packet' }).count(), 0);
    if (requests) assert.equal(requests.filter(request => request.path.startsWith('/api/research/watchlist') && request.method !== 'GET').length, 0);
}

export async function checkGuestPacket({ page, base, requests }) {
    const saved = { symbol: 'AAPL', market: 'US', companyName: 'Browser-local fixture', notes: 'First saved line.\nSecond saved line.' };
    await page.addInitScript(record => {
        localStorage.setItem('signal.guest-research.v1', JSON.stringify({
            version: 1, guestId: '11111111-1111-4111-8111-111111111111', records: [record],
        }));
    }, saved);
    await page.route(url => url.pathname === '/api/signals/replay', route => {
        const params = new URL(route.request().url()).searchParams;
        assert.equal(params.get('market'), saved.market);
        return route.fulfill({ json: { success: true, data: {
            market: saved.market, mode: params.get('mode'), enableSocial: params.get('enableSocial') === 'true', summaries: [],
        } } });
    });

    await page.goto(`${base}/v9?view=research&ticker=${saved.symbol}&market=${saved.market}`);
    await page.getByRole('textbox', { name: 'Research note' }).fill('Draft text is still unsaved.');
    await page.getByText('The packet uses your saved note. Save the draft to include your edits.').waitFor();
    await page.getByRole('button', { name: 'Export decision packet' }).click();
    const packet = page.getByRole('region', { name: 'AAPL guest decision packet' });
    const markdown = await packet.getByTestId('decision-packet-preview').textContent();
    const status = await packet.getByRole('status').textContent();
    assert.match(status, /Browser-local guest record/);
    assert.doesNotMatch(status, /revision|last saved|updated/i);
    assert.match(markdown, /Browser-local guest research generated \d{4}-\d{2}-\d{2}T/);
    assert.match(markdown, /Company: Browser-local fixture\n- Market: US/);
    assert.match(markdown, /First saved line\.\n    Second saved line\./);
    assert.match(markdown, /No full observed market snapshot was available/);
    assert.doesNotMatch(markdown, /Draft text|revision|last reviewed|saved record updated|confidence|buy zone|position|checklist|review history/i);
    const [download] = await Promise.all([page.waitForEvent('download'), packet.getByRole('button', { name: 'Download Markdown' }).click()]);
    assert.match(download.suggestedFilename(), /^aapl-guest-decision-packet-\d{4}-\d{2}-\d{2}\.md$/);
    assert.equal(await readFile(await download.path(), 'utf8'), markdown);
    if (requests) assert.equal(requests.filter(request => request.path.startsWith('/api/research/watchlist')).length, 0);
    await page.getByRole('button', { name: 'Update note' }).click();
    await packet.getByRole('alert').filter({ hasText: 'Saved research changed after this packet was frozen.' }).waitFor();
    assert.equal(await packet.getByTestId('decision-packet-preview').textContent(), markdown);
}
