import assert from 'node:assert/strict';
import { researchSnapshotFixture } from '../harness/research-read-fixture.mjs';
import { isolatedSnapshot } from '../harness/research-improvements-regression.mjs';

const { appendResearchReview } = isolatedSnapshot().load('src/lib/research/records.ts');

export async function checkSinceReview({ page, base, records, owner, requests, output, width }) {
    if (!owner) await page.addInitScript(() => {
        if (!localStorage.getItem('signal.guest-research.v1')) localStorage.setItem('signal.guest-research.v1', JSON.stringify({
            version: 1, guestId: '11111111-1111-4111-8111-111111111111',
            records: [{ symbol: 'AAPL', market: 'US', companyName: 'Browser-local fixture', notes: 'Saved synthetic guest note.' }],
        }));
    });
    const now = Date.now();
    const reviewedAt = new Date(now - 5 * 86400000).toISOString();
    const observedAt = new Date(now - 86400000).toISOString();
    const reviewDate = reviewedAt.slice(0, 10), quoteDate = observedAt.slice(0, 10);
    const period = new Date(now - 60 * 86400000).toISOString().slice(0, 10);
    const record = records.find(item => item.symbol === 'AAPL' && item.market === 'US');
    const rule = { id: 'fixture-price', enabled: true, purpose: 'thesis-invalidation', metric: 'price', operator: 'above', threshold: 110 };
    const factor = { factor: 'interest-rates', direction: 'harmed-when-rises', materiality: 'high', evidenceNote: 'Rates affect valuation.', evidenceDate: period, evidenceId: null };
    const draft = { ...structuredClone(record),
        whyInterested: 'Frozen thesis: durable revenue growth.',
        decisionJournal: { ...record.decisionJournal, observedPrice: 100, observedCurrency: 'USD' },
        monitoringRules: { ...record.monitoringRules, structuredTriggers: { version: 1, migrationState: 'current', rules: [rule] } },
        acceptedEvidence: [{ id: 'fixture-growth', title: 'Revenue growth', summary: 'Growth was recorded.', target: 'whyInterested', tone: 'positive', mode: 'evidence', acceptedAt: new Date(now - 6 * 86400000).toISOString(), sources: [{ id: 'revenue-growth', label: 'Annual revenue growth', value: '+8.0%', source: 'SEC EDGAR', sourceUrl: 'https://www.sec.gov/edgar/search/#/q=AAPL', reportingPeriod: period }] }],
        factorAssumptions: { version: 1, migrationState: 'current', assumptions: [factor] },
    };
    Object.assign(record, appendResearchReview(draft, reviewedAt), { updatedAt: observedAt,
        factorAssumptions: { version: 1, migrationState: 'current', assumptions: [{ ...factor, direction: 'benefits-when-rises' }] } });
    let currency = 'USD', coverage = true;
    const points = [reviewDate, quoteDate].map((time, index) => ({ time, open: index ? 125 : 100, high: index ? 125 : 100, low: index ? 125 : 100, close: index ? 125 : 100, volume: 10000, ma50: null, ma200: null, ema20: null, ema50: null, sma200: null, averageVolume20: null, rsi14: null, macd: null, macdSignal: null, macdHistogram: null, atr14: null, atrPercent14: null, anchoredVwap: null, adx14: null, plusDi14: null, minusDi14: null, supertrend: null, supertrendDirection: null }));
    const chart = () => ({ interval: '1d', points, provenance: { source: 'Yahoo Finance', currency: 'USD', exchangeTimezone: 'America/New_York', regularSession: null, splits: { dates: [], coverage: coverage ? { startDate: reviewDate, endDate: quoteDate } : null } } });
    await page.route('**/api/research/symbol/**', route => {
        const url = new URL(route.request().url()), symbol = decodeURIComponent(url.pathname.split('/').at(-1));
        const data = structuredClone(researchSnapshotFixture.data);
        Object.assign(data, { symbol, market: 'US', fetchedAt: observedAt, chart: chart() });
        Object.assign(data.quote, { name: `Fixture ${symbol}`, price: 125, currency, observedAt, instrumentType: 'EQUITY', classification: { source: 'Yahoo Finance', instrumentType: 'EQUITY', sector: null, industry: null, retrievedAt: observedAt } });
        Object.assign(data.fundamentals, { source: 'SEC EDGAR', reportingPeriod: period, revenueGrowthPercent: 10 });
        return route.fulfill({ json: { success: true, data } });
    });
    await page.route('**/api/research/chart/**', route => route.fulfill({ json: { success: true, data: { symbol: decodeURIComponent(new URL(route.request().url()).pathname.split('/').at(-1)), market: 'US', fetchedAt: observedAt, chart: chart() } } }));
    const target = `${base}/v9?view=research&ticker=AAPL&market=US&tab=overview`;
    for (const theme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto(target);
        await page.waitForFunction(expected => document.documentElement.getAttribute('data-v8-theme') === expected, theme);
        const section = page.getByRole('region', { name: 'Since your review' });
        if (!owner) {
            await page.getByRole('textbox', { name: 'Research note' }).waitFor();
            const storage = await page.evaluate(() => localStorage.getItem('signal.guest-research.v1'));
            assert.equal(await page.getByRole('textbox', { name: 'Research note' }).inputValue(), 'Saved synthetic guest note.');
            assert.equal(await section.count(), 0, 'Guest has no owner review section');
            await page.reload();
            await page.getByRole('textbox', { name: 'Research note' }).waitFor();
            assert.equal(await page.getByRole('textbox', { name: 'Research note' }).inputValue(), 'Saved synthetic guest note.');
            assert.equal(await section.count(), 0);
            assert.equal(await page.evaluate(() => localStorage.getItem('signal.guest-research.v1')), storage, 'Guest storage unchanged');
        } else {
            await section.getByRole('heading', { name: 'Since your review' }).waitFor();
            await section.getByText('+25.00%', { exact: true }).waitFor();
            await section.getByText('100.00 USD', { exact: true }).waitFor();
            await section.getByText('125.00 USD', { exact: true }).waitFor();
            const summary = section.locator('summary').filter({ hasText: 'Review evidence' });
            await summary.focus();
            await page.keyboard.press('Enter');
            await section.getByText('Frozen thesis: durable revenue growth.', { exact: true }).waitFor();
            await section.getByText('+2.0 pp', { exact: true }).waitFor();
            await section.getByText('Newly met', { exact: true }).waitFor();
            await section.getByText('Assumption edited', { exact: true }).waitFor();
            assert.equal(await section.getByRole('link', { name: /SEC EDGAR/ }).getAttribute('href'), 'https://www.sec.gov/edgar/search/#/q=AAPL');
            for (const edge of [section.getByRole('heading', { name: 'Since your review' }), section.getByText('Assumption edited', { exact: true })]) {
                await edge.evaluate(el => el.scrollIntoView({ block: 'center' }));
                const bounds = await edge.boundingBox();
                assert.ok(bounds && bounds.y >= 80 && bounds.y + bounds.height <= 820, 'Section content can be scrolled clear of sticky controls');
            }
            await page.setViewportSize({ width, height: 1350 });
            await section.evaluate(el => el.scrollIntoView({ block: 'center' }));
            await section.screenshot({ path: `${output}/since-review-${theme}-${width}.png` });
            await page.setViewportSize({ width, height: 900 });
            assert.ok(await section.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Section has no horizontal overflow');
            const clipped = await section.evaluate(root => [...root.querySelectorAll('*')].filter(el => {
                const rect = el.getBoundingClientRect(), style = getComputedStyle(el);
                if (!rect.width || !rect.height || style.visibility === 'hidden') return false;
                for (let parent = el.parentElement; parent && root.contains(parent); parent = parent.parentElement) {
                    const bounds = parent.getBoundingClientRect();
                    if (rect.left < bounds.left - 1 || rect.right > bounds.right + 1) return true;
                }
                return false;
            }).map(el => `${el.tagName}: ${el.textContent?.trim().slice(0, 80)}`));
            assert.deepEqual(clipped, [], 'Nested section elements stay within their containers');
            const overlaps = await section.evaluate(root => [...root.querySelectorAll('[class*="prices"], [class*="row"]')].flatMap(group => {
                const children = [...group.children].map(el => el.getBoundingClientRect()).filter(rect => rect.width && rect.height);
                return children.flatMap((a, i) => children.slice(i + 1).filter(b => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1).map(() => group.className));
            }));
            assert.deepEqual(overlaps, [], 'Price cells and evidence row children do not overlap');
            await page.goto(`${base}/v9?view=research&ticker=NVDA&market=US&tab=overview`);
            await section.getByText(/No completed review/i).waitFor();
            currency = 'MYR';
            await page.goto(target);
            await section.getByText('Different currencies.', { exact: true }).waitFor();
            assert.equal(await section.getByText('+25.00%', { exact: true }).count(), 0);
            currency = 'USD'; coverage = false;
            await page.reload();
            await section.getByText('Split coverage incomplete.', { exact: true }).waitFor();
            assert.equal(await section.getByText('+25.00%', { exact: true }).count(), 0);
            coverage = true;
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Document overflow');
    }
    const readPosts = new Set(['/api/research/calendar', '/api/research/quotes', '/api/analytics/events']);
    assert.deepEqual(requests.filter(request => request.method !== 'GET' && !(request.method === 'POST' && readPosts.has(request.path))), [], 'Research comparison makes no mutations');
}
