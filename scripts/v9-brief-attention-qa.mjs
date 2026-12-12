import assert from 'node:assert/strict';

// Fixture-only checks; all provider and personal data reads stay inside this context.
export async function runBriefAttention({ setup, scenario, base, output, load, createResearchRecord }) {
    const { appendResearchReview } = load('src/lib/research/records.ts');
    const now = new Date();
    const date = offset => new Date(now.getTime() + offset * 86400000).toISOString().slice(0, 10);
    const reviewed = appendResearchReview(createResearchRecord({ symbol: 'AAPL', market: 'US', companyName: 'Fixture Apple', saveOnly: true }), `${date(-10)}T10:00:00.000Z`);
    const rule = { id: 'fixture-rsi', enabled: true, purpose: 'thesis-invalidation', metric: 'rsi14', operator: 'below', threshold: 35 };
    const microsoft = createResearchRecord({ symbol: 'MSFT', market: 'US', companyName: 'Fixture Microsoft', saveOnly: true });
    const malaysia = createResearchRecord({ symbol: 'AAPL', market: 'MY', companyName: 'Fixture Malaysia', saveOnly: true });
    const saved = [reviewed, { ...microsoft, monitoringRules: { ...microsoft.monitoringRules,
        structuredTriggers: { ...microsoft.monitoringRules.structuredTriggers, rules: [rule] } } },
    { ...malaysia, decisionJournal: { ...malaysia.decisionJournal, nextReviewAt: date(-1) } }];
    const holding = (symbol, market) => ({ symbol, market, accountLabel: 'Fixture', quantity: 2, averageCost: 5,
        currency: market === 'US' ? 'USD' : 'MYR', importedAt: now.toISOString(), provenanceLabel: 'Synthetic fixture' });
    const holdings = { version: 1, updatedAt: now.toISOString(), cashBalances: [], holdings: [holding('AAPL', 'US'), holding('FREE', 'US')] };
    const filing = { accessionNumber: '0000320193-26-000105', form: '10-Q', sourceKind: 'quarterly-report', filingDate: date(-1),
        reportingPeriod: date(-30), title: 'Fixture quarterly report (10-Q)', sourceUrl: 'https://www.sec.gov/Archives/edgar/data/320193/000032019326000105/fixture.htm', providerLabel: 'SEC EDGAR' };
    const event = { id: 'US:MSFT:earnings', symbol: 'MSFT', market: 'US', type: 'earnings', title: 'MSFT earnings',
        detail: 'Estimated earnings date', source: 'Nasdaq earnings calendar', sourceDate: date(3), displayDate: date(3),
        timezone: 'UTC', freshness: 'scheduled', urgency: 'upcoming', targetHref: `/research?ticker=MSFT&market=US&tab=events` };

    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
        const { context, page } = await setup(width, theme, true);
        const reads = [];
        try {
            await context.addInitScript(({ holdings, theme }) => {
                localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify(holdings));
                localStorage.setItem('signal-v8-theme-v1', theme);
                localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format());
            }, { holdings, theme });
            await context.route('**/api/research/**', async route => {
                const request = route.request(), url = new URL(request.url());
                if (url.pathname === '/api/research/search') return route.fulfill({ json: { success: true, data: [] } });
                if (url.pathname === '/api/research/watchlist' && request.method() === 'GET')
                    return route.fulfill({ json: { success: true, data: saved, archivedSymbols: [] } });
                if (url.pathname.startsWith('/api/research/filings/')) {
                    reads.push({ path: url.pathname, method: request.method() });
                    return route.fulfill({ json: { success: true, data: { symbol: 'AAPL', cik: '0000320193', issuer: 'Fixture Apple', filings: [filing] } } });
                }
                if (url.pathname === '/api/research/calendar' && request.method() === 'POST') {
                    reads.push({ path: url.pathname, search: url.search, body: request.postDataJSON() });
                    return route.fulfill({ json: { success: true, data: { generatedAt: now.toISOString(), rangeDays: 30, timezone: 'UTC', events: [event], macroEvents: [], warnings: [] } } });
                }
                if (url.pathname === '/api/research/alerts') {
                    reads.push({ path: url.pathname, body: request.postDataJSON() });
                    return route.fulfill({ json: { success: true, data: { generatedAt: now.toISOString(), monitoredCount: 3, warnings: [], triggerCoverage: [{
                        symbol: 'MSFT', market: 'US', status: 'matched', severity: 'risk', title: 'Fixture structured trigger', detail: 'Fixture threshold met',
                        observed: { value: 30, label: 'RSI 30', observedAt: now.toISOString(), source: 'Fixture chart', freshness: 'current' }, rule,
                    }], alerts: [{
                        id: 'US:AAPL:risk', symbol: 'AAPL', market: 'US', kind: 'market-condition', severity: 'risk',
                        title: 'Fixture risk condition', detail: 'Fixture market risk', structuredTrigger: null,
                    }] } } });
                }
                return route.fallback();
            });
            await scenario(`Daily Brief attention ${width} ${theme}`, async () => {
                await page.goto(`${base}/v9?market=US&mode=standard&enableSocial=false`, { waitUntil: 'domcontentloaded' });
                const dialog = page.getByRole('dialog', { name: 'Daily market brief' });
                await page.locator('button[aria-label="Open daily market brief"]').waitFor({ state: 'attached' });
                assert.equal(reads.length, 0, 'closed brief makes no evidence reads');
                if (!await dialog.isVisible()) await page.getByRole('button', { name: 'Open daily market brief' }).click();
                const section = dialog.getByRole('region', { name: 'Needs your attention' });
                await section.waitFor();
                await section.getByText(/10-Q/).first().waitFor();
                await section.getByText(/MSFT/).first().waitFor();
                const text = await section.innerText();
                assert.match(text, /SEC/i);
                assert.match(text, /Nasdaq/i);
                assert.match(text, /Held/i);
                assert.ok(text.includes(date(-1)) && text.includes(date(3)), 'filing and earnings dates shown');
                assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme, 'requested theme applied');
                if (width >= 768) {
                    const heldLines = await section.locator('em').first().evaluate(node => {
                        const range = document.createRange(); range.selectNodeContents(node);
                        return new Set(Array.from(range.getClientRects(), rect => Math.round(rect.top))).size;
                    });
                    assert.equal(heldLines, 1, 'held portfolio date stays on one line');
                }
                const links = await section.locator('a').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
                assert.ok(links.some(href => href?.includes('ticker=AAPL') && href.includes('market=US') && href.includes('tab=filings')));
                assert.ok(links.some(href => href?.includes('ticker=MSFT') && href.includes('market=US') && href.includes('discover=calendar') && href.includes(`calendarDate=${date(3)}`)));
                const calendar = reads.filter(item => item.path === '/api/research/calendar');
                assert.equal(calendar.length, 1, 'one earnings calendar read');
                const query = new URLSearchParams(calendar[0].search);
                assert.equal(query.get('range'), '30'); assert.equal(query.get('type'), 'earnings'); assert.equal(query.get('market'), 'US');
                assert.deepEqual(calendar[0].body.map(({ symbol, market }) => `${market}:${symbol}`).sort(), ['US:AAPL', 'US:MSFT']);
                for (const item of calendar[0].body) assert.deepEqual(item, { symbol: item.symbol, market: 'US',
                    nextReviewAt: null, lastReviewedAt: null, reviewAgeDays: null, earningsWithinDays: 30 });
                assert.deepEqual(reads.filter(item => item.path.startsWith('/api/research/filings/')).map(item => item.path), ['/api/research/filings/AAPL']);
                assert.ok(reads.filter(item => item.path.startsWith('/api/research/filings/')).length <= 3);
                assert.equal(reads.filter(item => item.path === '/api/research/alerts').length, 0, 'no unsolicited alert scan');
                const bounds = await dialog.boundingBox(), viewport = page.viewportSize();
                assert.ok(bounds && Math.abs(bounds.x + bounds.width / 2 - viewport.width / 2) <= 1);
                assert.ok(Math.abs(bounds.y + bounds.height / 2 - viewport.height / 2) <= 1);
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
                const boxes = await section.locator('a').evaluateAll(nodes => nodes.map(node => {
                    const r = node.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
                }));
                assert.ok(boxes.every(box => box.left >= -1 && box.right <= viewport.width + 1));
                for (let i = 1; i < boxes.length; i++) assert.ok(boxes[i].top >= boxes[i - 1].bottom - 1, 'attention links overlap');
                await dialog.screenshot({ path: `${output}/brief-attention-${width}-${theme}.png` });
                await section.getByRole('button', { name: /Check alerts/i }).click();
                await section.getByText('Fixture risk condition').waitFor();
                assert.equal(reads.filter(item => item.path === '/api/research/alerts').length, 1);
                const alertHref = await section.getByRole('link', { name: /Fixture risk condition/i }).getAttribute('href');
                assert.ok(alertHref.includes('ticker=AAPL') && alertHref.includes('market=US') && alertHref.includes('tab=overview'));
                const trigger = section.getByRole('link', { name: /Fixture structured trigger/i });
                await trigger.waitFor();
                const triggerHref = await trigger.getAttribute('href');
                assert.ok(triggerHref.includes('ticker=MSFT') && triggerHref.includes('market=US') && triggerHref.includes('tab=monitoring'));
                const scannedLinks = section.getByRole('link');
                assert.equal(await scannedLinks.count(), 3, 'attention list is capped at three');
                assert.match(await scannedLinks.first().innerText(), /AAPL[\s\S]*Held[\s\S]*Fixture risk condition/i, 'held listing wins equal-priority tie');
                const count = reads.length;
                await dialog.getByRole('button', { name: 'Close daily market brief' }).click();
                await page.getByRole('button', { name: 'Open daily market brief' }).click();
                await section.waitFor();
                assert.equal(reads.length, count, 'reopening does not refetch');
                if (width === 1280 && theme === 'light') {
                    await page.keyboard.press('Escape');
                    await dialog.waitFor({ state: 'hidden' });
                    await page.getByRole('button', { name: 'Open daily market brief' }).click();
                    await section.waitFor();
                }
                await dialog.getByRole('button', { name: 'Malaysia · Bursa' }).click();
                assert.equal(new URL(page.url()).searchParams.get('market'), 'US', 'brief market switch preserves settings');
                assert.equal(await section.getByText(/10-Q/).count(), 0, 'US filing is absent in MY');
                const review = section.getByRole('link', { name: /AAPL/i });
                await review.waitFor();
                const reviewHref = await review.getAttribute('href');
                assert.ok(reviewHref.includes('market=MY') && reviewHref.includes('tab=review'));
                if (width === 1280 && theme === 'light') {
                    await review.focus(); await page.keyboard.press('Enter');
                    await page.waitForURL(url => url.searchParams.get('market') === 'MY' && url.searchParams.get('tab') === 'review');
                    await dialog.waitFor({ state: 'hidden' });
                }
            });
        } finally { await context.close(); }
    }
    for (const kind of ['guest-empty', 'guest-populated', 'stale']) {
        const { context, page } = await setup(1280, 'light', kind === 'stale');
        const reads = [];
        try {
            await context.addInitScript(() => localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
            }).format()));
            if (kind === 'guest-populated') await context.addInitScript(() => localStorage.setItem('signal.guest-research.v1', JSON.stringify({
                version: 1, guestId: '12345678-1234-1234-1234-123456789abc', records: [{ symbol: 'MSFT', market: 'US', companyName: 'Fixture Microsoft', notes: 'Private fixture note' }],
            })));
            await context.route('**/api/research/**', async route => {
                const request = route.request(), url = new URL(request.url());
                if (url.pathname === '/api/research/search') return route.fulfill({ json: { success: true, data: [] } });
                if (kind === 'guest-populated' && url.pathname === '/api/research/watchlist') reads.push(url.pathname);
                if (url.pathname === '/api/research/watchlist' && kind === 'stale')
                    return route.fulfill({ json: { success: true, data: saved, archivedSymbols: [] } });
                if (url.pathname.startsWith('/api/research/filings/')) {
                    reads.push(url.pathname);
                    return route.fulfill({ json: { success: false, error: 'Fixture unavailable' } });
                }
                if (url.pathname === '/api/research/calendar' && request.method() === 'POST') {
                    reads.push(url.pathname);
                    return route.fulfill({ json: { success: true, data: { generatedAt: kind === 'stale' ? '2001-01-01T00:00:00.000Z' : now.toISOString(), rangeDays: 30,
                        timezone: 'UTC', events: [event], macroEvents: [], warnings: [] } } });
                }
                if (url.pathname === '/api/research/alerts') reads.push(url.pathname);
                return route.fallback();
            });
            await scenario(`Daily Brief attention ${kind}`, async () => {
                await page.goto(`${base}/v9?market=US&mode=standard&enableSocial=false`, { waitUntil: 'domcontentloaded' });
                const dialog = page.getByRole('dialog', { name: 'Daily market brief' });
                await page.locator('button[aria-label="Open daily market brief"]').waitFor({ state: 'attached' });
                if (!await dialog.isVisible()) await page.getByRole('button', { name: 'Open daily market brief' }).click();
                const section = dialog.getByRole('region', { name: 'Needs your attention' });
                await section.waitFor();
                if (kind === 'guest-empty') {
                    await section.getByText(/No saved US listings/i).waitFor();
                    assert.equal(reads.length, 0, 'empty guest performs no personal evidence reads');
                } else if (kind === 'guest-populated') {
                    await section.getByText(/MSFT/).first().waitFor();
                    assert.equal(reads.filter(path => path.startsWith('/api/research/filings/')).length, 0, 'guest has no owner review filing reads');
                    assert.equal(reads.filter(path => path === '/api/research/alerts').length, 0);
                    assert.equal(reads.filter(path => path === '/api/research/watchlist').length, 0, 'guest performs no owner watchlist reads');
                    assert.equal(await section.getByText('Private fixture note').count(), 0);
                    const workspace = JSON.parse(await page.evaluate(() => localStorage.getItem('signal.guest-research.v1')));
                    assert.deepEqual(workspace.records, [{ symbol: 'MSFT', market: 'US', companyName: 'Fixture Microsoft', notes: 'Private fixture note' }]);
                } else {
                    await section.getByText(/unavailable|out of date/i).first().waitFor();
                    assert.equal(await section.getByRole('link', { name: /MSFT/i }).count(), 0, 'stale earnings withheld');
                    assert.equal(reads.filter(path => path === '/api/research/alerts').length, 0);
                }
            });
        } finally { await context.close(); }
    }
    {
        const { context, page } = await setup(1280, 'light', true);
        const many = Array.from({ length: 51 }, (_, index) => {
            const record = createResearchRecord({ symbol: `S${String(index).padStart(2, '0')}`, market: 'US', companyName: `Fixture ${index}`, saveOnly: true });
            return index < 4 ? appendResearchReview(record, `${date(-1)}T10:00:00.000Z`) : record;
        });
        const requests = [];
        try {
            await context.addInitScript(() => localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
                timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
            }).format()));
            await context.route('**/api/research/**', async route => {
                const request = route.request(), url = new URL(request.url());
                if (url.pathname === '/api/research/search') return route.fulfill({ json: { success: true, data: [] } });
                if (url.pathname === '/api/research/watchlist') return route.fulfill({ json: { success: true, data: many, archivedSymbols: [] } });
                if (url.pathname.startsWith('/api/research/filings/')) {
                    requests.push({ path: url.pathname });
                    return route.fulfill({ json: { success: true, data: { symbol: url.pathname.split('/').pop(), cik: '0000320193', issuer: 'Fixture',
                        filings: [{ ...filing, filingDate: date(-1) }, { ...filing, filingDate: date(1) }] } } });
                }
                if (url.pathname === '/api/research/calendar') {
                    requests.push({ path: url.pathname, body: request.postDataJSON() });
                    return route.fulfill({ json: { success: true, data: { generatedAt: now.toISOString(), rangeDays: 30, timezone: 'UTC', events: [], macroEvents: [], warnings: [] } } });
                }
                if (url.pathname === '/api/research/alerts') requests.push({ path: url.pathname });
                return route.fallback();
            });
            await scenario('Daily Brief attention request and date boundaries', async () => {
                await page.goto(`${base}/v9?market=US&mode=standard&enableSocial=false`, { waitUntil: 'domcontentloaded' });
                await page.getByRole('button', { name: 'Open daily market brief' }).click();
                const section = page.getByRole('region', { name: 'Needs your attention' });
                await section.getByText(/first 3 reviewed US listings/i).waitFor();
                await section.getByText(/first 50 saved listings/i).waitFor();
                await section.getByText(/Alerts haven’t been checked yet/i).waitFor();
                const calendar = requests.filter(item => item.path === '/api/research/calendar');
                assert.equal(calendar.length, 1); assert.equal(calendar[0].body.length, 50);
                assert.equal(requests.filter(item => item.path.startsWith('/api/research/filings/')).length, 3);
                assert.equal(requests.filter(item => item.path === '/api/research/alerts').length, 0);
                assert.equal(await section.getByRole('link', { name: /10-Q/i }).count(), 0, 'same-day and future filings excluded');
            });
        } finally { await context.close(); }
    }
}
