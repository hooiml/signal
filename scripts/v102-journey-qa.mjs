import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { discoveryFixture, makeDiscoveryRow } from './harness/discover-rankings-fixture.mjs';
import { researchSnapshotFixture } from './harness/research-read-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000';
const label = process.env.QA_LABEL || 'candidate';
const url = new URL(base);
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || url.protocol !== 'http:' || url.origin !== base) throw Error('Use a loopback origin');
if (!/^[a-zA-Z0-9_-]+$/.test(label)) throw Error('Invalid QA_LABEL');
const output = `${process.env.QA_OUTPUT_DIR || '.tmp/v102-journey'}/${label}-journey`;
await mkdir(output, { recursive: true });
const report = [];
const browser = await chromium.launch();
const quoteObservedAt = '2026-11-25T20:55:00.000Z';

for (const width of process.env.QA_WIDTH ? [Number(process.env.QA_WIDTH)] : [1280, 768, 375]) {
    for (const theme of process.env.QA_THEME ? [process.env.QA_THEME] : ['light', 'dark']) {
        const context = await browser.newContext({
            viewport: { width, height: width === 375 ? 812 : 900 },
            colorScheme: theme, serviceWorkers: 'block', hasTouch: width === 375,
        });
        const page = await context.newPage();
        page.setDefaultTimeout(5000);
        const row = { width, theme, checks: [], failures: [], errors: [] };
        const listings = [];
        let price = 200;
        let laterScan = false;
        let failRefresh = false;
        await context.addInitScript(() => {
            if (!sessionStorage.getItem('v102-qa-seeded')) {
                sessionStorage.setItem('v102-qa-seeded', '1');
                localStorage.setItem('signal-dashboard-config', JSON.stringify({ market: 'MY', mode: 'standard', enableSocial: false }));
                localStorage.setItem('signal.guest-research.v1', JSON.stringify({ version: 1,
                    guestId: '11111111-1111-4111-8111-111111111111',
                    records: [{ symbol: 'AAPL', market: 'US', companyName: 'Apple Inc.', notes: 'Review revenue growth.' }],
                }));
            }
        });
        const fixture = v9PlatformReadFixture(base);
        page.on('pageerror', error => row.errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') row.errors.push(message.text()); });
        page.on('response', response => { if (response.status() >= 400) row.errors.push(`${response.status()} ${response.url()}`); });
        page.on('requestfailed', request => {
            if (!request.failure()?.errorText.includes('ERR_ABORTED')) row.errors.push(`${request.url()} ${request.failure()?.errorText}`);
        });
        await context.route('**/*', async route => {
            const url = new URL(route.request().url());
            if (url.origin !== base) return route.abort();
            if (url.pathname.startsWith('/api/research/symbol/')) {
                listings.push([url.pathname.split('/').at(-1), url.searchParams.get('market')]);
                if (url.pathname.endsWith('/1155')) return route.fulfill({ json: { success: false, error: 'Fixture snapshot unavailable' } });
            }
            if (await fulfillPulseCalendarRead(route)) return;
            if (url.pathname === '/api/research/calendar' && !url.searchParams.has('ticker')) {
                return route.fulfill({ json: { success: true, data: {
                    generatedAt: new Date().toISOString(), rangeDays: 90, timezone: 'UTC',
                    events: [], macroEvents: [], warnings: [],
                } } });
            }
            if (url.pathname === '/api/research/discovery') {
                if (failRefresh) return route.fulfill({ json: { success: false, error: 'Fixture scan unavailable' } });
                const response = structuredClone(discoveryFixture);
                const apple = response.data.candidates.find(item => item.symbol === 'AAPL');
                response.data.scanComparison.candidates.find(item => item.symbol === 'AAPL').discoveryScore = 85;
                apple.priceObservedAt = quoteObservedAt;
                apple.qualityCoverage = {
                    availableCount: 5,
                    checks: [
                        { key: 'revenueGrowthPercent', value: 8 },
                        { key: 'grossMarginPercent', value: null, missingReason: 'Requires annual gross profit and nonzero revenue for the same period.' },
                        { key: 'operatingMarginPercent', value: 21 },
                        { key: 'freeCashFlow', value: null, missingReason: 'Requires operating cash flow and capital spending for the same annual period and currency.' },
                        { key: 'debt', value: 100, currency: 'USD' },
                        { key: 'cash', value: 300, currency: 'USD' },
                        { key: 'shareChangePercent', value: 0 },
                    ].map(check => ({ reportingPeriods: ['2026-09-30'], missingReason: null, ...check })),
                };
                const symbols = [...new Set([...response.data.candidates, ...response.data.contenders,
                    ...response.data.emergingCandidates, ...(response.data.recoveryCandidates || [])]
                    .map(item => item.symbol).concat('ORCL'))];
                response.data.universeSize = symbols.length;
                response.data.scannedCount = symbols.length;
                response.data.rankingVersion = 'fixture-v1';
                response.data.scanCoverage = { universe: symbols, checkedSymbols: symbols };
                response.data.rankTimeline = { market: 'US', universe: symbols, rankingVersion: 'fixture-v1',
                    days: [1, 8, 34].map(offset => ({
                        generatedAt: new Date(Date.parse(response.data.generatedAt) - offset * 86400000).toISOString(),
                        candidates: [{ symbol: 'AAPL', sector: 'Technology', rank: 1, price: 100, discoveryScore: 85,
                            priceObservedAt: offset === 1 ? undefined : new Date(Date.parse(quoteObservedAt) - offset * 86400000).toISOString() }],
                        earlyCandidates: [], checkedCandidates: symbols.map(symbol => ({ symbol })),
                    })),
                };
                if (laterScan) {
                    response.data.generatedAt = new Date(Date.parse(response.data.generatedAt) + 86400000).toISOString();
                    response.data.candidates.unshift(makeDiscoveryRow({ symbol: 'ORCL', name: 'Oracle', sector: 'Technology' }));
                }
                return route.fulfill({ json: response });
            }
            if (url.pathname === '/api/research/quotes' && route.request().method() === 'POST') {
                const fetchedAt = new Date().toISOString();
                const items = route.request().postDataJSON().map(({ symbol, market }) => ({ success: true,
                    data: { symbol, market, providerSymbol: symbol, fetchedAt,
                        quote: { ...researchSnapshotFixture.data.quote, price: 200, currency: market === 'MY' ? 'MYR' : 'USD' } },
                }));
                return route.fulfill({ json: { success: true, data: { fetchedAt, items } } });
            }
            if (['/api/research/symbol/AAPL', '/api/research/symbol/LLY'].includes(url.pathname)) {
                if (failRefresh) return route.fulfill({ json: { success: false, error: 'Fixture snapshot unavailable' } });
                const response = structuredClone(researchSnapshotFixture);
                if (url.pathname.endsWith('/LLY')) {
                    response.data.symbol = response.data.providerSymbol = 'LLY';
                    response.data.quote.name = 'Eli Lilly & Co.';
                }
                response.data.fetchedAt = new Date(Date.now() - (price === 200 ? 60000 : 0)).toISOString();
                response.data.quote.price = price;
                response.data.quote.instrumentType = 'EQUITY';
                response.data.quote.classification = { source: 'Yahoo Finance', instrumentType: 'EQUITY',
                    sector: 'Technology', industry: 'Hardware', retrievedAt: response.data.fetchedAt };
                response.data.quote.observedAt = response.data.fetchedAt;
                response.data.chart.provenance = { source: 'Yahoo Finance', currency: 'USD', splits: {
                    dates: [], coverage: { startDate: '2020-01-01', endDate: '2099-12-31' },
                } };
                return route.fulfill({ json: response });
            }
            return fixture(route);
        });
        async function check(name, action) {
            try { await action(); row.checks.push(name); }
            catch (error) {
                row.failures.push({ name, error: error.message });
                await page.screenshot({ path: `${output}/${width}-${theme}-failure-${name.replaceAll(' ', '-')}.png`, fullPage: true }).catch(() => {});
            }
        }
        async function visible(locator) { await locator.first().waitFor({ state: 'visible', timeout: 12000 }); }
        async function screenshot(name) {
            await page.screenshot({ path: `${output}/${width}-${theme}-${name}.png`, fullPage: true });
        }
        try {
            await check('saved research market', async () => {
                await page.goto(`${base}/v10?view=research`, { waitUntil: 'domcontentloaded' });
                await visible(page.getByText('Could not load 1155 (MY)', { exact: true }));
                assert.deepEqual(listings, [['1155', 'MY']]);
            });
            await page.goto(`${base}/v10?view=research&ticker=AAPL&market=US`, { waitUntil: 'domcontentloaded' });
            await check('research summary', async () => {
                const summary = page.getByTestId('v9-research-evidence');
                await visible(summary.getByText('Research summary', { exact: true }));
                assert.deepEqual(listings, [['1155', 'MY'], ['AAPL', 'US']]);
                await page.evaluate(() => localStorage.removeItem('signal-dashboard-config'));
                for (const label of ['Business quality', 'Valuation', 'Momentum', 'Financial health', 'Risks']) {
                    await visible(summary.getByRole('link', { name: label, exact: true }));
                }
                await visible(page.locator('#v10-listing-changes'));
                await screenshot('research');
            });
            await check('retained research and retry', async () => {
                await page.locator('summary').filter({ hasText: /^Details$/ }).first().click();
                failRefresh = true;
                try {
                    await page.getByRole('button', { name: 'Refresh snapshot' }).click();
                    await visible(page.getByText('Could not refresh. Showing the previous snapshot.'));
                    await visible(page.getByTestId('v9-research-evidence'));
                } finally {
                    failRefresh = false;
                }
                const retry = page.getByRole('button', { name: 'Retry refresh' });
                await retry.click();
                await retry.waitFor({ state: 'hidden' });
                assert.equal(await page.locator('details[open] > summary').filter({ hasText: /^Details$/ }).count(), 0);
            });
            await check('statements link', async () => {
                await page.getByRole('link', { name: /Statements and calculations/ }).click();
                await visible(page.locator('#v10-financial-evidence'));
            });
            await check('valuation sensitivity', async () => {
                await page.goto(`${base}/v10?view=research&ticker=AAPL&market=US&tab=valuation`, { waitUntil: 'domcontentloaded' });
                const panel = page.getByTestId('valuation-reasoning-v9');
                const sensitivity = panel.getByRole('region', { name: 'Valuation sensitivity' });
                await visible(sensitivity);
                await panel.getByLabel('Current EPS').fill('6.5');
                await panel.getByLabel('EPS reporting basis').selectOption('annual');
                await panel.getByLabel('EPS period or forecast horizon').fill('FY 2025');
                await panel.getByLabel('EPS currency').fill('USD');
                await sensitivity.getByLabel('Sensitivity case').selectOption({ index: 0 });
                await visible(sensitivity.locator('caption').filter({ hasText: 'case' }));
                await sensitivity.getByLabel('Compare with').selectOption('price');
                await visible(sensitivity.locator('caption').filter({ hasText: 'Difference vs market price' }));
                assert.equal(await sensitivity.locator('tbody td').count(), 9);
                await sensitivity.getByText('View calculation', { exact: true }).click();
                await visible(sensitivity.getByText(/Projected EPS/));
                await sensitivity.scrollIntoViewIfNeeded();
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
                await page.screenshot({ path: `${output}/${width}-${theme}-sensitivity.png` });
                await panel.getByLabel('EPS currency').fill('MYR');
                await sensitivity.getByLabel('Compare with').waitFor({ state: 'hidden' });
            });
            await check('developments', async () => {
                await page.goto(`${base}/v10?view=research&ticker=AAPL&market=US&tab=overview`, { waitUntil: 'domcontentloaded' });
                await visible(page.getByText('Developments to review', { exact: true }));
            });
            await check('revisit price change', async () => {
                price = 240;
                await page.goto(`${base}/v10?view=research&ticker=AAPL&market=US`, { waitUntil: 'domcontentloaded' });
                await visible(page.locator('#v10-listing-changes').getByText(/Price [+-]/));
            });
            await page.goto(`${base}/v10?view=discover&discover=trending`, { waitUntil: 'domcontentloaded' });
            const ranks = page.locator('[data-scan-row]');
            await visible(ranks);
            await check('retained scan and retry', async () => {
                failRefresh = true;
                try {
                    await page.getByRole('button', { name: 'Refresh scan' }).click();
                    await visible(page.getByText('Showing the last completed scan'));
                    await visible(ranks);
                } finally {
                    failRefresh = false;
                }
                const retry = page.getByRole('button', { name: 'Retry scan' });
                await retry.click();
                await retry.waitFor({ state: 'hidden' });
                await visible(ranks);
            });
            await check('quick preview evidence', async () => {
                await page.getByRole('button', { name: /^Recent rank changes/ }).click();
                const changes = page.getByTestId('discovery-scan-changes');
                await visible(changes.getByText('Score and rank movement'));
                assert.match(await changes.innerText(), /AAPL #3 → #1 · Score 85 → 90 \(\+5\)\. Passed 1 stock\./);
                const timeline = page.getByTestId('discovery-rank-timeline');
                await timeline.locator('summary').click();
                for (const [days, dates] of [[7, 2], [30, 3], [90, 4]]) {
                    await timeline.getByLabel('History window').selectOption(String(days));
                    const status = await timeline.getByRole('status').innerText();
                    assert.ok(status.includes('AAPL · ' + dates + ' of ' + days + ' UTC dates'));
                    assert.ok(status.includes('No comparable scan on ' + (days - dates)));
                    assert.equal(await timeline.locator('tbody tr').count(), dates);
                    if (days === 7) assert.match(await timeline.innerText(), /Needs dated prices/);
                    else {
                        assert.match(await timeline.innerText(), /Quotes from .* to 2026-11-25 20:55:00 UTC/);
                        assert.match(await timeline.innerText(), /\+129\.40%/);
                    }
                }
                await timeline.scrollIntoViewIfNeeded();
                await screenshot('timeline');
                await timeline.locator('summary').click();
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
                await page.keyboard.press('Escape');
                await ranks.first().getByRole('button', { name: /^Preview / }).click();
                await visible(page.getByTestId('discover-rank-context').getByText(/Now ahead of NVDA/));
                await visible(page.getByTestId('discover-catalyst-risk'));
                await screenshot('preview');
                await page.keyboard.press('Escape');
            });
            await check('Discover observation date and statement links', async () => {
                const scanSummary = page.getByRole('region', { name: 'US stock scan' });
                await visible(scanSummary.locator('[data-scan-age="stale"]:visible'));
                const preview = page.getByRole('button', { name: 'Preview AAPL' });
                const drawer = page.getByTestId('discover-quick-peek-drawer');
                await preview.click();
                await visible(drawer.locator(`time[datetime="${quoteObservedAt}"]`));
                await drawer.getByText(/5\/7 SEC inputs reported/).click();
                await visible(drawer.getByText('Requires annual gross profit and nonzero revenue for the same period.'));
                await visible(drawer.getByText(/SEC periods checked · 2026-09-30/));
                await drawer.getByRole('link', { name: 'Annual margins' }).click();
                const margins = page.getByRole('heading', { name: 'Annual margins' });
                await visible(margins);
                await page.waitForFunction(() => document.activeElement?.id === 'v10-annual-margins');
                assert.equal(new URL(page.url()).searchParams.get('ticker'), 'AAPL');
                assert.equal(new URL(page.url()).hash, '#v10-annual-margins');
                await page.getByRole('link', { name: 'Return to filtered scan' }).click();
                await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Preview AAPL');
                await preview.click();
                const origin = drawer.getByTestId('discover-research-origin');
                await visible(origin);
                assert.match(await origin.innerText(), /Trending · #1 · Score 90/);
                assert.match(await origin.innerText(), /This visit only/);
                const keep = origin.getByText('Keep a copy of this scan');
                await keep.click();
                const rationale = 'Check margins again\nwhen the next filing arrives.';
                await origin.getByLabel('My rationale').fill(rationale);
                await origin.getByLabel('My thesis assessment').selectOption({ label: 'Needs review' });
                const review = origin.getByRole('button', { name: 'Review download' });
                await review.click();
                await origin.getByRole('button', { name: 'Back to edit' }).click();
                assert.equal(await origin.getByLabel('My rationale').inputValue(), rationale);
                await review.click();
                const contents = await origin.getByLabel('Download preview').textContent();
                assert.ok(contents.includes(rationale) && contents.includes('Needs review') && contents.includes('Trending · #1'));
                const pending = page.waitForEvent('download');
                await origin.getByRole('button', { name: 'Confirm download' }).click();
                const copy = await pending;
                assert.match(copy.suggestedFilename(), /^signal-discovery-US-AAPL-.*\.txt$/);
                assert.equal(await readFile(await copy.path(), 'utf8'), contents);
                await copy.delete();
                await keep.click();
                await drawer.getByText(/5\/7 SEC inputs reported/).click();
                await drawer.getByRole('link', { name: 'Cash-flow statement and calculation' }).click();
                await visible(page.getByRole('heading', { name: 'Profit and free cash flow' }));
                await page.waitForFunction(() => document.activeElement?.id === 'v9-profit-title');
                await page.goBack();
                await visible(preview);
                await page.getByRole('button', { name: 'Preview LLY' }).click();
                await visible(drawer.getByText('Price observation date unavailable'));
                assert.equal(await drawer.getByTestId('discover-research-origin').count(), 0);
                await page.keyboard.press('Escape');
            });
            await check('shortlist comparison', async () => {
                await ranks.nth(0).getByRole('checkbox', { name: /^Compare / }).check();
                await ranks.nth(1).getByRole('checkbox', { name: /^Compare / }).check();
                await page.getByRole('group', { name: 'Comparison shortlist' }).getByRole('button', { name: 'Compare shortlist' }).click();
                await visible(page.getByRole('table', { name: 'Shortlist at a glance' }));
                await screenshot('shortlist');
                await page.keyboard.press('Escape');
            });
            await check('comparison return', async () => {
                await page.getByRole('link', { name: /Compare in Research/ }).click();
                const pair = page.locator('[data-research-panel="compare"]');
                await visible(pair.getByText('AAPL · US', { exact: true }));
                await visible(pair.getByText('LLY · US', { exact: true }));
                await page.goBack();
                await visible(page.getByRole('button', { name: 'Remove AAPL' }));
                await visible(page.getByRole('button', { name: 'Remove LLY' }));
                await page.getByRole('link', { name: /Compare in Research/ }).click();
                await visible(pair.getByText('AAPL · US', { exact: true }));
                await page.getByRole('link', { name: 'Return to filtered scan' }).click();
                await visible(page.getByRole('button', { name: 'Remove AAPL' }));
                await visible(page.getByRole('button', { name: 'Remove LLY' }));
            });
            await check('filtered research return', async () => {
                const sector = page.getByLabel('Filter by sector');
                await sector.selectOption('Technology');
                const origin = page.locator('[data-scan-row="AAPL"]');
                await origin.scrollIntoViewIfNeeded();
                const anchor = origin.getByRole('button', { name: 'Preview AAPL' });
                const before = (await anchor.boundingBox()).y;
                await origin.getByRole('button', { name: 'Open AAPL research' }).click();
                await page.getByRole('link', { name: 'Return to filtered scan' }).click();
                await visible(origin);
                await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Preview AAPL');
                const after = (await anchor.boundingBox()).y;
                assert.ok(Math.abs(after - before) <= 2, `Returned row moved from ${before} to ${after}`);
                await page.locator('[data-discover-scan-status="checking"]').waitFor({ state: 'hidden' });
                const settled = (await anchor.boundingBox()).y;
                assert.ok(Math.abs(settled - before) <= 2, `Completed scan moved row from ${before} to ${settled}`);
                assert.equal(await sector.inputValue(), 'Technology');
                await visible(page.getByRole('group', { name: 'Comparison shortlist' }));
                await screenshot('return');
            });
            await check('new ranked entry', async () => {
                laterScan = true;
                await page.goto(`${base}/v10?view=discover&discover=trending`, { waitUntil: 'domcontentloaded' });
                await visible(page.locator('[data-scan-row="ORCL"] [data-scan-new-since-visit]'));
                await screenshot('new-entry');
            });
            await check('viewport overflow', async () => {
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
            });
        } catch (error) { row.failures.push({ name: 'scenario setup', error: error.message }); }
        report.push(row);
        await writeFile(`${output}/report.json`, JSON.stringify(report, null, 2));
        console.log(width, theme, row.checks.length, 'passed,', row.failures.length, 'failed');
        await context.close();
    }
}
await browser.close();
if (report.some(row => row.failures.length || row.errors.length)) process.exitCode = 1;
