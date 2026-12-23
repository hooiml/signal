import assert from 'node:assert/strict';

export async function runEventQA({ setupContext, runCheck, assertNoOverflow, base, output, discoveryFixture }) {
    const now = new Date();
    const day = n => new Date(now.getTime() + n * 86400000).toISOString().slice(0, 10);
    const event = { id: 'jobs', market: 'US', indicator: 'jobs', date: day(2), previousDate: day(-29), timeLabel: '08:30 ET',
        category: 'employment', title: 'Employment Situation', detail: 'US job growth', source: 'U.S. Bureau of Labor Statistics',
        sourceUrl: 'https://www.bls.gov/schedule/', trackedSymbols: [] };
    const macroEvents = [event, { ...event, id: 'prices', indicator: 'cpi', category: 'inflation', title: 'CPI' },
        { ...event, id: 'pending', indicator: undefined, date: day(8), title: 'Later release', timeLabel: null },
        { ...event, id: 'my', market: 'MY', indicator: undefined, title: 'Malaysia labour force', source: 'OpenDOSM',
            sourceUrl: 'https://open.dosm.gov.my/', timeLabel: '12:00 MYT' }];
    const fixture = structuredClone(discoveryFixture);
    const scan = fixture.data;
    scan.generatedAt = now.toISOString();
    scan.warnings = ['Upcoming earnings coverage is partial. Some dates could not be checked.'];
    for (const row of [...scan.candidates, ...scan.contenders, ...scan.emergingCandidates]) row.catalyst = row.nextEarnings = null;
    const estimates = ['AAPL', 'LLY', 'TXN'].map(symbol => ({
        id: symbol, symbol, market: 'US', type: 'earnings', title: 'Earnings announcement', detail: 'After market close',
        displayDate: day(44), sourceDate: day(44), earningsTiming: 'after-hours', source: 'Fizland earnings calendar',
        timezone: 'UTC', freshness: 'scheduled', urgency: 'upcoming', targetHref: `/research?ticker=${symbol}&market=US&tab=events`,
    }));
    scan.recoveryCandidates = [{ ...scan.candidates[0], symbol: 'TXN', name: 'Texas Instruments', momentum6MonthPercent: -6 }];
    scan.scannedCount = 7;
    scan.universeSize = 8;
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
        const label = `events-${width}-${theme}`;
        await runCheck(label, async () => {
            const { context, page, requests } = await setupContext({ width, theme, seedGuest: false,
                discoveryHandler: route => route.fulfill({ json: fixture }) });
            page.setDefaultTimeout(7000);
            try {
                await page.clock.setSystemTime(now);
                const reads = [];
                let malformed = width === 375;
                await page.route('**/api/research/calendar?*', route => {
                    const req = route.request();
                    const url = new URL(req.url());
                    reads.push({ symbols: url.searchParams.get('discoverySymbols'), body: req.postData(), range: url.searchParams.get('range') });
                    if (url.searchParams.has('discoverySymbols')) {
                        assert.deepEqual(reads.at(-1), { symbols: 'AAPL,CAT,COST,LLY,NVDA,TXN', body: '[]', range: '90' });
                        assert.equal(url.searchParams.get('type'), 'earnings');
                        const failed = reads.filter(r => r.symbols).length === 2;
                        return route.fulfill({ json: { success: true, data: {
                            generatedAt: now.toISOString(), rangeDays: 90, timezone: 'UTC', events: [], macroEvents: [],
                            discoveryEarnings: failed ? [] : estimates, warnings: failed ? ['Upcoming earnings coverage is temporarily unavailable.'] : [],
                        } } });
                    }
                    return route.fulfill({ json: malformed ? { success: false } : { success: true, data: {
                        generatedAt: now.toISOString(), rangeDays: Number(url.searchParams.get('range')), timezone: 'UTC',
                        events: [], discoveryEarnings: [], macroEvents, warnings: ['Partial date coverage'],
                    } } });
                });
                await page.route('**/api/signals/event-history?*', route => route.fulfill({ json: {
                    market: 'US', indicator: 'jobs', points: [{ time: day(-30), close: 100 }, { time: day(-29), close: 101 }],
                    observations: [{ period: '2026-09', change: 7 }, { period: '2026-10', change: 12 }],
                } }));
                await page.goto(base + '/v9?market=US&mode=standard&enableSocial=false', { waitUntil: 'domcontentloaded' });
                await page.getByTestId('v9-top-stage').waitFor();
                const panel = page.getByRole('region', { name: 'Next big events' });
                if (malformed) {
                    await panel.getByText(/Calendar unavailable/).waitFor();
                    malformed = false;
                    await panel.getByRole('button', { name: 'Retry' }).click();
                }
                const next = panel.locator('summary').filter({ hasText: 'US jobs report' });
                await next.waitFor();
                assert.match(await next.innerText(), /US jobs report \+ Consumer prices \(CPI\)[\s\S]*2[01]:30 MYT/);
                assert.ok(await next.evaluate(node => {
                    const box = node.getBoundingClientRect();
                    return node.closest('[aria-label="Market assessment"]') && box.top > 0 && box.bottom < innerHeight - 64;
                }), 'Next release visible above mobile navigation on entry');
                await page.screenshot({ path: `${output}/${label}-entry.png` });
                await next.press('Enter');
                const jobs = panel.locator('button').filter({ hasText: 'US jobs report' });
                await jobs.waitFor();
                await jobs.locator('..').getByRole('button', { name: /Consumer prices/ }).waitFor();
                await panel.getByText(/Time pending/).waitFor();
                assert.equal(await panel.getByText('Malaysia labour force').count(), 0);
                assert.deepEqual(reads.at(-1), { symbols: null, body: '[]', range: '90' });
                await jobs.press('Enter');
                await panel.getByText(/S&P 500 \+1.00%/).waitFor();
                await panel.getByText(/Latest .*12k jobs/).waitFor();
                await panel.getByRole('link', { name: /BLS/ }).waitFor();
                assert.equal(reads.length, width === 375 ? 2 : 1, 'one macro read plus explicit retry only');
                const notes = panel.getByText(/Calendar coverage notes/);
                await notes.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
                await notes.click();
                await panel.getByText('Partial date coverage').waitFor();
                await notes.click();
                await panel.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
                await assertNoOverflow(page, label);
                const geometry = await panel.evaluate(el => {
                    const outer = el.getBoundingClientRect();
                    const boxes = [...el.querySelectorAll('button, header a, h2')].map(n => n.getBoundingClientRect());
                    return boxes.every((a, i) => a.width > 0 && a.left >= outer.left && a.right <= outer.right &&
                        boxes.slice(i + 1).every(b => b.left >= a.right || b.right <= a.left || b.top >= a.bottom || b.bottom <= a.top));
                });
                assert.ok(geometry, label + ' controls must fit without overlapping');
                await panel.screenshot({ path: `${output}/${label}.png` });
                const calendarWithScan = page.waitForResponse(response => {
                    const url = new URL(response.url());
                    return url.pathname === '/api/research/calendar' && url.searchParams.get('discoverySymbols')?.includes('TXN');
                });
                await panel.getByRole('link', { name: /Full calendar/ }).click();
                await calendarWithScan;
                await page.locator('button[aria-pressed="true"]').filter({ hasText: '90 days' }).waitFor();
                await page.getByTestId('research-calendar-grid').waitFor();
                assert.ok(reads.some(r => r.range === '90' && r.symbols?.split(',').includes('TXN')));
                await page.getByRole('tab', { name: 'Trending', exact: true }).click();
                const dateLabel = new Date(day(44)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
                const dated = `Earnings · ${dateLabel} · After close\nUnconfirmed estimate · Fizland`;
                const earnings = page.getByTestId('discovery-earnings');
                const list = page.getByTestId('research-trending');
                await list.getByText(dated, { exact: true }).first().waitFor();
                if (width === 375) {
                    await page.getByRole('button', { name: 'Details', exact: true }).click();
                    await page.getByRole('note', { name: 'Visible list coverage' }).locator('summary').click();
                }
                await page.getByRole('note', { name: 'Visible list coverage' }).getByText(/No earnings date supplied within 90 days/).waitFor();
                assert.equal(reads.filter(r => r.symbols).length, 1);
                await earnings.getByRole('button', { name: 'Refresh earnings' }).click();
                await earnings.getByText(/temporarily unavailable/).waitFor();
                assert.match(await earnings.innerText(), /3 of 6 stocks with estimates/);
                await earnings.getByText(/earlier estimates may be stale/).click();
                await earnings.getByText(/AAPL · Last checked/).waitFor();
                assert.ok((await list.innerText()).includes(`${dated} · May be stale`), 'A failed refresh labels the retained estimate');
                await list.getByTestId('discover-peek-AAPL').click();
                const preview = page.getByTestId('discover-quick-peek-drawer');
                assert.match(await preview.getByRole('region', { name: 'Earnings' }).innerText(), /Older earnings estimate · may be stale/i);
                await page.keyboard.press('Escape');
                await preview.waitFor({ state: 'detached' });
                await earnings.getByRole('button', { name: 'Retry Discovery earnings' }).click();
                await earnings.getByRole('button', { name: 'Refresh earnings' }).waitFor();
                await earnings.getByText(/3 of 6 stocks with estimates/).waitFor();
                assert.doesNotMatch(await list.innerText(), /May be stale/);
                await page.getByText(/Partial scan · 1 missing/).waitFor();
                await page.locator('summary').filter({ hasText: /^Recovery · 1 stock$/ }).click();
                await page.getByRole('button', { name: /TXN.*Texas Instruments/ }).waitFor();
                await assertNoOverflow(page, label + '-recovery');
                await page.getByRole('button', { name: /TXN.*Texas Instruments/ }).locator('..').screenshot({ path: `${output}/${label}-recovery.png` });
                await page.getByRole('tab', { name: 'Early trends' }).click();
                await page.getByTestId('research-early-trends').getByText(dated, { exact: true }).first().waitFor();
                await assertNoOverflow(page, label + '-early');
                await page.getByRole('tab', { name: 'Stock Picker' }).click();
                await page.getByRole('region', { name: 'Picker shortlist' }).getByText(dated, { exact: true }).first().waitFor();
                await assertNoOverflow(page, label + '-picker');
                await page.getByRole('tab', { name: 'Trending', exact: true }).click();
                await page.getByTestId('discover-peek-AAPL').click();
                await page.getByRole('link', { name: /View in Calendar/ }).click();
                await page.waitForURL(url => url.searchParams.get('ticker') === 'AAPL' && url.searchParams.has('calendarDate'));
                await page.getByRole('region', { name: 'Selected day' }).getByText(/after close · Estimated \(unconfirmed\) · Fizland/).waitFor();
                assert.equal(reads.filter(r => r.symbols).length, 3, 'One recovery, one failed refresh and one retry');
                assert.equal(reads.filter(r => r.body !== '[]').length, 0, 'Peek reuses the same public estimate');
                assert.equal(requests.filter(r => r.path === '/api/research/discovery').length, 1, 'No rescan across earnings refresh and tab changes');
            } finally { await context.close(); }
        });
    }
}
