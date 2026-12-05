import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { researchReadFixture } from '../harness/research-read-fixture.mjs';

const observedAt = '2026-09-12T12:00:00.000Z';
const summary = { date: '2026-09-12', score: 63, tier: 'buy', origin: 'observed', coverageNote: null, hasFullEvidence: true, updatedAt: observedAt };
const evidence = {
    id: 'frozen-revenue', label: 'Annual revenue', value: '100', source: 'Yahoo Finance',
    sourceUrl: 'https://finance.yahoo.com/quote/AAPL/', reportingPeriod: '2026-09-01',
};

const { researchDocumentContentDigest } = researchReadFixture().load('src/lib/research/document-evidence.ts');
const withDigest = citation => ({ ...citation, contentDigest: researchDocumentContentDigest(citation) });

function assertV9StockLink(href, base, ticker, market, tab) {
    const url = new URL(href, base);
    assert.equal(url.pathname, '/v9');
    for (const [key, value] of Object.entries({ ticker, market, tab, view: 'research' })) assert.equal(url.searchParams.get(key), value);
}

async function checkBlindEntry(page, mySymbol, chartRequests, chartsBeforeEntry, requests) {
    const entry = page.getByRole('button', { name: 'Blind replay' });
    const dialog = page.getByRole('dialog', { name: 'Decision replay' });
    const choice = dialog.getByLabel('Replay decision');
    const answer = dialog.getByLabel('What would you decide, and why?');
    const reveal = dialog.getByRole('button', { name: 'Reveal outcome' });
    const outcomes = page.getByRole('region', { name: 'Decision outcome analytics', includeHidden: true });
    const forbidden = /Recent assessments|Linked review|Later outcome note|Recorded assessment|Later edit:|Updated margins|Poisoned future|Pending review|Comparison dates|Prior completed session|2026-09-15|\+12\.00%|\+6\.00%/i;
    const storage = () => page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
    await entry.waitFor();
    const initialStorage = await storage();
    const writes = requests.filter(request => request.method !== 'GET').length;
    async function assertBlind() {
        assert.equal(await outcomes.count(), 0);
        assert.doesNotMatch(await page.getByTestId('v9-watchlist-insights').innerHTML(), forbidden);
        assert.doesNotMatch(await page.locator('body').ariaSnapshot(), forbidden);
    }
    await assertBlind();
    await page.getByRole('link', { name: 'Decision Outcomes' }).focus();
    await page.keyboard.press('Tab');
    assert.equal(await entry.evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('Enter');
    await dialog.waitFor();
    assert.equal(await dialog.getByRole('button', { name: 'Close replay' }).evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('Tab');
    assert.equal(await choice.evaluate(el => el === document.activeElement), true);
    assert.equal(await choice.inputValue(), '', 'Blind entry does not preselect the most recently reviewed decision');
    const labels = await choice.locator('option').allTextContents();
    assert.deepEqual(labels, ['Choose a decision', ...[mySymbol, mySymbol, 'AAPL', 'AAPL', 'MSFT', 'NVDA']
        .map((symbol, i) => `${symbol} · ${symbol === mySymbol ? 'MY' : 'US'} · Decision ${i + 1}`)]);
    await page.keyboard.press('ArrowDown');
    await dialog.getByText('Original reasoning: stable earnings.', { exact: true }).waitFor();
    await assertBlind();
    await page.keyboard.press('Tab');
    assert.equal(await answer.evaluate(el => el === document.activeElement), true);
    await page.keyboard.type('Wait for stronger evidence.');
    await page.keyboard.press('Tab');
    assert.equal(await reveal.evaluate(el => el === document.activeElement), true);
    assert.equal(chartRequests.length, chartsBeforeEntry, 'No price comparison from entry through answer');
    await page.keyboard.press('Enter');
    const heading = dialog.getByRole('heading', { name: 'Your answer' });
    await heading.waitFor();
    assert.equal(await heading.evaluate(el => el === document.activeElement), true);
    await dialog.getByText('Later outcome note.', { exact: true }).waitFor();
    await dialog.getByText(/FBM KLCI.*\+6\.00%/).waitFor();
    await choice.press('End');
    await dialog.getByText('Saved reasoning unavailable.', { exact: true }).waitFor();
    assert.equal(await answer.inputValue(), '');
    assert.equal(await reveal.isDisabled(), true);
    await assertBlind();
    // Switching before reveal also discards the draft.
    await answer.fill('Temporary draft');
    await choice.press('ArrowUp');
    assert.equal(await answer.inputValue(), '');
    await answer.fill('Discard this on close');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await entry.evaluate(el => el === document.activeElement), true);
    await assertBlind();
    await entry.press('Space');
    await choice.waitFor();
    assert.equal(await choice.inputValue(), '');
    await choice.press('ArrowDown');
    assert.equal(await answer.inputValue(), '');
    assert.equal(await reveal.isDisabled(), true);
    await dialog.getByRole('button', { name: 'Close replay' }).press('Enter');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await storage(), initialStorage);
    assert.equal(requests.filter(request => request.method !== 'GET').length, writes);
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
    prior.acceptedEvidence = [
        { id: 'original-finding', title: 'Original finding', summary: 'Original evidence summary.', target: 'whyInterested', tone: 'positive', mode: 'evidence', acceptedAt: '2026-08-30T00:00:00Z', sources: [evidence] },
        { id: 'future-finding', title: 'Poisoned future finding', summary: 'Future finding must stay hidden.', target: 'whyInterested', tone: 'positive', mode: 'evidence', acceptedAt: '2026-09-15T00:00:00Z', sources: [evidence] },
        { id: 'future-period', title: 'Poisoned future reporting period', summary: 'Future reporting period must stay hidden.', target: 'whyInterested', tone: 'positive', mode: 'evidence', acceptedAt: '2026-08-30T00:00:00Z', sources: [{ ...evidence, reportingPeriod: '2026-09-15' }] },
    ];
    const citation = { id: 'original-citation', market: 'MY', symbol: my.symbol, sourceKind: '10-Q', publicationDate: '2026-08-20', reportingPeriod: '2026-06-30', title: 'Original citation', sourceUrl: 'https://www.sec.gov/Archives/original', providerLabel: 'SEC', location: 'Item 1', excerpt: 'Original citation excerpt.', capturedAt: '2026-08-30T00:00:00Z', captureMethod: 'manual-unverified' };
    prior.documentEvidence = { version: 1, migrationState: 'current', citations: [
        withDigest(citation),
        withDigest({ ...citation, id: 'future-citation', title: 'Poisoned future citation',
            excerpt: 'Future citation must stay hidden.', capturedAt: '2026-09-15T00:00:00Z' }),
        withDigest({ ...citation, id: 'future-publication', title: 'Poisoned future publication', publicationDate: '2026-09-15' }),
    ] };
    const later = { ...prior, id: 'later', reviewedAt: '2026-09-15T00:00:00Z',
        whyInterested: 'Later edit: earnings improved.', notes: 'Review evidence: margins improved.',
        acceptedEvidence: [{ id: 'review-evidence', title: 'Updated margins', summary: 'Margins improved.',
            target: 'whyInterested', tone: 'positive', mode: 'evidence', acceptedAt: '2026-09-15T00:00:00Z', sources: [evidence] }],
        decisionJournal: { ...prior.decisionJournal, priorReviewId: 'earlier', priorOutcome: 'correct', outcomeNote: 'Later outcome note.', observedPrice: 112 } };
    // An additional assessment of the same original must not add or reorder a blind choice.
    const reassessment = { ...later, id: 'another-assessment', reviewedAt: '2026-09-12T00:00:00Z',
        decisionJournal: { ...later.decisionJournal, decision: 'Not recorded', priorOutcome: 'unresolved' } };
    my.reviewHistory = [later, reassessment, { ...reassessment, id: 'first-assessment', reviewedAt: '2026-09-09T00:00:00Z',
        decisionJournal: { ...reassessment.decisionJournal, priorOutcome: 'incorrect', observedPrice: 95 } }, prior];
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
    let failStockChart = false;
    let providerClose = null;
    let releaseStockChart;
    const heldStockChart = new Promise(resolve => { releaseStockChart = resolve; });
    const point = (time, close) => ({ time, open: close, high: close, low: close, close, volume: 10000,
        ma50: null, ma200: null, ema20: null, ema50: null, sma200: null, averageVolume20: null, rsi14: null,
        macd: null, macdSignal: null, macdHistogram: null, atr14: null, atrPercent14: null, anchoredVwap: null,
        adx14: null, plusDi14: null, minusDi14: null, supertrend: null, supertrendDirection: null });
    await page.route('**/api/research/chart/**', async route => {
        const url = new URL(route.request().url());
        const symbol = decodeURIComponent(url.pathname.split('/').at(-1));
        const market = url.searchParams.get('market');
        chartRequests.push({ symbol, market });
        if (symbol === 'AAPL' && failStockChart) {
            await heldStockChart;
            return route.fulfill({ json: { success: false, error: 'Chart unavailable' } });
        }
        const end = symbol === 'KLCI' ? 106 : 112;
        const points = [point('2026-08-28', 100), point('2026-09-01', 100), point('2026-09-14', symbol === 'KLCI' ? 103 : 108)];
        const currentMySession = providerClose && market === 'MY';
        if (symbol !== 'AAPL' && !currentMySession) points.push(point('2026-09-15', end));
        const provenance = currentMySession ? {
            source: 'Yahoo Finance', currency: 'MYR', exchangeTimezone: 'Asia/Kuala_Lumpur',
            regularSession: { date: '2026-09-14', startsAt: '2026-09-14T01:00:00.000Z', endsAt: '2026-09-14T09:00:00.000Z',
                confirmedAt: providerClose === 'confirmed' || symbol === 'KLCI' ? '2026-09-14T09:00:00.000Z' : null },
            splits: { dates: [], coverage: null },
        } : undefined;
        return route.fulfill({ json: { success: true, data: { symbol, market, fetchedAt: '2026-09-16T12:00:00.000Z', chart: { interval: '1d', points, provenance } } } });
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
    const chartsBeforeEntry = chartRequests.length;
    await page.getByRole('link', { name: 'Decision Outcomes' }).press('Enter');
    await checkBlindEntry(page, my.symbol, chartRequests, chartsBeforeEntry, requests);
    await page.getByRole('button', { name: 'View timeline and outcomes' }).press('Enter');
    const outcomes = page.getByRole('region', { name: 'Decision outcome analytics' });
    const timeline = page.getByRole('region', { name: 'Saved decision timeline' });
    const selection = timeline.getByLabel('Saved decision');
    await selection.waitFor();
    const stat = name => outcomes.locator('dl > div').filter({ has: page.getByText(name, { exact: true }) }).locator('dd');
    for (const [label, value] of [['Recorded decisions', '6'], ['Reviewed decisions', '2'], ['Pending decisions', '4'],
        ['Assessment records', '5'], ['Correct / mixed / incorrect', '1 / 1 / 0']]) {
        assert.equal(await stat(label).textContent(), value, label);
    }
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
    const convention = timeline.getByLabel('Comparison dates');
    assert.equal(await convention.inputValue(), 'exact-utc');
    const beforePolicy = chartRequests.length;
    await convention.focus();
    await convention.press('End');
    await timeline.getByText('Decision close · 2026-08-28 (4 calendar days earlier)', { exact: true }).waitFor();
    await timeline.getByText('Review close · 2026-09-14 (1 calendar day earlier)', { exact: true }).waitFor();
    await timeline.getByText(`${my.symbol} +8.00%`, { exact: true }).waitFor();
    await timeline.getByText('FBM KLCI +3.00%', { exact: true }).waitFor();
    assert.equal(chartRequests.length, beforePolicy, 'Both conventions use the same loaded charts');
    const pricePanel = timeline.getByRole('heading', { name: 'Price returns' }).locator('..');
    await pricePanel.evaluate(panel => panel.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const pricedDates = await pricePanel.getByText(/^(Decision|Review) close · /).all();
    assert.equal(pricedDates.length, 2);
    for (const row of pricedDates) {
        assert.ok(await row.evaluate(element => {
            const box = element.getBoundingClientRect();
            return element.contains(document.elementFromPoint(box.left + 6, box.top + box.height / 2));
        }), 'Priced date and shift are visible above the navigation');
    }
    if (output) await pricePanel.screenshot({ path: `${output}/comparison-${width}.png` });
    await convention.press('Home');
    assert.ok(chartRequests.some(request => request.symbol === my.symbol && request.market === 'MY'));
    assert.ok(chartRequests.some(request => request.symbol === 'KLCI' && request.market === 'MY'));
    const timelineGeometry = await timeline.evaluate(element => ({ width: element.clientWidth, scroll: element.scrollWidth,
        clipped: [...element.querySelectorAll('select, button')].some(child => child.getBoundingClientRect().right > element.getBoundingClientRect().right + 1) }));
    assert.ok(timelineGeometry.scroll <= timelineGeometry.width + 1 && !timelineGeometry.clipped, 'Timeline controls fit within the panel');
    if (output) {
        await timeline.evaluate(element => window.scrollTo(0, window.scrollY + element.getBoundingClientRect().top - 100));
        await timeline.screenshot({ path: `${output}/timeline-${width}.png` });
    }
    const storageBeforeReplay = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }));
    const writesBeforeReplay = requests.filter(request => request.method !== 'GET').length;
    const chartsBeforeReplay = chartRequests.length;
    const opener = timeline.getByRole('button', { name: 'Replay decision' });
    await opener.click();
    const dialog = page.getByRole('dialog', { name: 'Decision replay' });
    await dialog.waitFor();
    const replayChoice = dialog.getByLabel('Replay decision');
    const answer = dialog.getByLabel('What would you decide, and why?');
    const reveal = dialog.getByRole('button', { name: 'Reveal outcome' });
    await dialog.getByText('Original reasoning: stable earnings.', { exact: true }).waitFor();
    await dialog.getByText('Original finding', { exact: true }).waitFor();
    await dialog.getByText('Original citation', { exact: true }).waitFor();
    assert.equal(await reveal.isDisabled(), true);
    const cdp = await page.context().newCDPSession(page);
    const accessibility = await cdp.send('Accessibility.getFullAXTree');
    const beforeReveal = JSON.stringify(accessibility.nodes.filter(node => !node.ignored));
    await cdp.detach();
    assert.match(beforeReveal, /Original reasoning: stable earnings\./);
    assert.match(beforeReveal, /What would you decide, and why\?/);
    assert.doesNotMatch(beforeReveal, /Recent assessments/);
    const replayMarkup = await dialog.innerHTML();
    for (const secret of ['Later edit: earnings improved.', 'Review evidence: margins improved.', 'Later outcome note.', 'Updated margins', 'Poisoned future finding', 'Poisoned future reporting period', 'Poisoned future citation', 'Poisoned future publication', 'Mutable current thesis', '2026-09-15', '+12.00%', '+6.00%', 'correct']) {
        assert.ok(!beforeReveal.includes(secret), `Accessible replay leaks ${secret}`);
        assert.ok(!replayMarkup.includes(secret), `Replay markup leaks ${secret}`);
    }
    const optionContents = await replayChoice.locator('option').evaluateAll(options => options.map(option => ({ text: option.textContent, value: option.value, title: option.title, label: option.label })));
    assert.ok(optionContents.every(option => !/2026-09-15|reviewed|pending|correct|mixed|orphan/i.test(JSON.stringify(option))), 'Replay choices do not expose later outcomes');
    assert.equal(optionContents.filter(option => /MSFT/.test(option.text)).length, 1, 'Only MSFT’s own saved snapshot is selectable, not its missing original');
    await answer.fill('   ');
    assert.equal(await reveal.isDisabled(), true);
    await answer.fill('I would wait for more evidence.');
    assert.equal(chartRequests.length, chartsBeforeReplay, 'Opening and answering replay makes no outcome chart requests');
    await reveal.click();
    await dialog.getByText('I would wait for more evidence.', { exact: true }).waitFor();
    await dialog.getByText('Later edit: earnings improved.', { exact: true }).waitFor();
    await dialog.getByText('Later outcome note.', { exact: true }).waitFor();
    await dialog.getByText(new RegExp(`${my.symbol}.*\\+12\\.00%`)).waitFor();
    await dialog.getByText(/FBM KLCI.*\+6\.00%/).waitFor();
    const nvdaOption = replayChoice.locator('option').filter({ hasText: /NVDA/ }).first();
    await replayChoice.selectOption(await nvdaOption.getAttribute('value'));
    assert.equal(await answer.inputValue(), '');
    assert.equal(await reveal.isDisabled(), true);
    await dialog.getByText('Saved reasoning unavailable.', { exact: true }).waitFor();
    await answer.fill('Pending review answer');
    await reveal.click();
    await dialog.getByText('No later review links to this decision yet.', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Close replay' }).click();
    assert.equal(await opener.evaluate(element => document.activeElement === element), true, 'Closing restores focus');
    await opener.click();
    await dialog.waitFor();
    assert.equal(await answer.inputValue(), '');
    assert.equal(await reveal.isDisabled(), true);
    if (output) await page.screenshot({ path: `${output}/replay-${width}.png` });
    const replayGeometry = await dialog.evaluate(element => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right, viewport: innerWidth, width: element.clientWidth, scroll: element.scrollWidth,
            backdrop: getComputedStyle(element, '::backdrop').backgroundColor };
    });
    assert.ok(replayGeometry.left >= 0 && replayGeometry.right <= replayGeometry.viewport + 1 && replayGeometry.scroll <= replayGeometry.width + 1, 'Replay fits viewport');
    assert.match(replayGeometry.backdrop, /^rgb\(/, 'Replay backdrop is opaque');
    for (let index = 0; index < 8; index++) {
        await page.keyboard.press('Tab');
        assert.equal(await dialog.evaluate(element => element.contains(document.activeElement) || document.activeElement === document.body), true, 'Keyboard focus does not enter background controls');
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await opener.evaluate(element => document.activeElement === element), true, 'Escape restores focus');
    assert.equal(await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } })), storageBeforeReplay, 'Replay leaves browser storage unchanged');
    assert.equal(requests.filter(request => request.method !== 'GET').length, writesBeforeReplay, 'Replay makes no write requests');
    await choose(/MSFT.*US.*Original unavailable.*2026-09-15/);
    await timeline.getByText('Original decision and reasoning unavailable in saved history.', { exact: true }).waitFor();
    await opener.click();
    await dialog.waitFor();
    assert.match(await replayChoice.locator('option:checked').textContent(), /Choose a decision/);
    await dialog.getByText(/original.*unavailable/i).waitFor();
    assert.equal(await answer.count(), 0, 'Orphan has no answer field');
    await replayChoice.selectOption(await replayChoice.locator('option').filter({ hasText: /NVDA/ }).first().getAttribute('value'));
    await answer.waitFor();
    await dialog.getByRole('button', { name: 'Close replay' }).click();
    await choose(/NVDA.*US.*Watch.*2026-09-01/);
    await timeline.getByText('No later review links to this decision yet.', { exact: true }).waitFor();
    await timeline.getByText('Saved reasoning unavailable.', { exact: true }).waitFor();
    const pendingEvidence = timeline.locator('details').filter({ hasText: 'Evidence saved since this decision' });
    if (!await pendingEvidence.evaluate(element => element.open)) await pendingEvidence.locator('summary').click();
    await timeline.getByText(/Later filing/).waitFor();
    failStockChart = true;
    const pendingStockRequest = page.waitForRequest(request => request.url().includes('/api/research/chart/AAPL'));
    await choose(/AAPL.*US.*Watch.*2026-09-01/);
    await timeline.getByText('Loading closing prices…').waitFor();
    await pendingStockRequest;
    releaseStockChart();
    await timeline.getByRole('button', { name: 'Retry' }).waitFor();
    failStockChart = false;
    await timeline.getByRole('button', { name: 'Retry' }).click();
    await timeline.getByText('AAPL closing price missing for 2026-09-15.', { exact: true }).waitFor();
    await opener.click();
    await answer.fill('Missing price answer');
    await reveal.click();
    await dialog.getByText('AAPL closing price missing for 2026-09-15.', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Close replay' }).click();
    assert.ok(chartRequests.some(request => request.symbol === 'AAPL' && request.market === 'US'));
    assert.ok(chartRequests.some(request => request.symbol === 'VOO' && request.market === 'US'));
    const malaysiaDecision = new RegExp(`${my.symbol}.*MY.*Watch.*2026-09-01.*2026-09-15`);
    providerClose = 'confirmed';
    await choose(malaysiaDecision);
    await convention.selectOption('prior-session');
    await timeline.getByText('Review close · 2026-09-14 (1 calendar day earlier)', { exact: true }).waitFor();
    await timeline.getByText(`${my.symbol} +8.00%`, { exact: true }).waitFor();
    const stockChartSource = timeline.getByText(`${my.symbol} chart data source`, { exact: true });
    await stockChartSource.press('Enter');
    await stockChartSource.locator('..').getByText(/Regular-session close for 2026-09-14 confirmed/).waitFor();
    providerClose = 'unconfirmed';
    await choose(/NVDA.*US.*Watch.*2026-09-01/);
    await choose(malaysiaDecision);
    await convention.selectOption('prior-session');
    await timeline.getByText('Review close · Session completion unconfirmed for 2026-09-14.', { exact: true }).waitFor();
    const recent = page.getByRole('region', { name: 'Recent assessments' });
    await recent.getByText('+12.00%', { exact: true }).waitFor();
    assertV9StockLink(await recent.getByRole('link', { name: `${my.symbol} · MY` }).first().getAttribute('href'), base, my.symbol, 'MY', 'review');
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

    for (const record of records) record.reviewHistory = [];
    await page.goto(`${base}/v9?view=research&tab=watchlist&health=outcomes&market=US`);
    await page.getByText('No original decisions are available to replay.').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Blind replay' }).count(), 0);
    await page.getByRole('button', { name: 'View timeline and outcomes' }).click();
    await timeline.getByText('No original decision snapshot is available for a timeline.').waitFor();
}

export async function checkJournal({ page, base, owner, records, requests }) {
    const [record] = records;
    const prior = { ...record, id: 'original', reviewedAt: '2026-01-01T00:00:00Z',
        checklist: Object.fromEntries(Object.keys(record.checklist).map(key => [key, true])),
        documentEvidence: { version: 1, migrationState: 'current', citations: [] },
        decisionJournal: { ...record.decisionJournal, decision: 'Watch', priorReviewId: null, priorOutcome: 'unresolved' } };
    const assessment = { ...prior, id: 'later', reviewedAt: '2026-02-01T00:00:00Z',
        decisionJournal: { ...prior.decisionJournal, priorReviewId: prior.id, decision: 'Not recorded', priorOutcome: 'correct' } };
    for (const item of records) item.reviewHistory = [];
    record.reviewHistory = [assessment, prior, { ...prior, id: 'legacy', checklist: undefined, documentEvidence: undefined }];
    await page.goto(`${base}/v9?view=research&tab=watchlist&health=evidence&market=US`);
    await page.getByRole('link', { name: 'Decision Outcomes' }).click();
    const toggle = page.getByText('Decision journal breakdown', { exact: true });
    if (!owner) {
        await page.getByText(/Unlock the owner workspace to check changes/).waitFor();
        assert.equal(await toggle.count(), 0);
        assert.equal(requests.filter(r => r.path.startsWith('/api/research/watchlist')).length, 0);
        return;
    }
    await page.getByRole('button', { name: 'View timeline and outcomes' }).click();
    const checklist = page.getByRole('table', { name: 'Checklist at decision' });
    assert.equal(await checklist.isVisible(), false);
    await toggle.press('Enter');
    const cells = (table, label) => table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: label, exact: true }) }).getByRole('cell').allTextContents();
    assert.deepEqual(await cells(checklist, 'Complete'), ['1', '1', '0', '0', '1 / 0 / 0', '—']);
    assert.deepEqual(await cells(checklist, 'Unknown'), ['1', '0', '1', '0', '0 / 0 / 0', '—']);
    const citations = page.getByRole('table', { name: 'SEC filing citations at decision' });
    assert.deepEqual(await cells(citations, 'None'), ['1', '1', '0', '0', '1 / 0 / 0', '—']);
    assert.deepEqual(await cells(citations, 'Unknown'), ['1', '0', '1', '0', '0 / 0 / 0', '—']);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Open journal fits viewport');
    await toggle.press('Enter');
    assert.equal(await checklist.isVisible(), false);
    assert.equal(requests.filter(r => r.path.startsWith('/api/research/watchlist') && r.method !== 'GET').length, 0);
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
    await page.getByRole('button', { name: 'Export decision packet' }).click();
    const comparison = packet.getByRole('region', { name: 'Changes since previous packet' });
    await comparison.getByText('Saved note', { exact: true }).press('Enter');
    await comparison.getByText('First saved line.', { exact: false }).waitFor();
    await comparison.getByText('Draft text is still unsaved.', { exact: false }).waitFor();
    assert.equal(requests.filter(request => request.path.startsWith('/api/research/valuation-plan')).length, 0);
}
