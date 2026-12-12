import assert from 'node:assert/strict';
import { researchSnapshotFixture } from '../harness/research-read-fixture.mjs';
import { isolatedSnapshot } from '../harness/research-improvements-regression.mjs';

// All amounts, dates and identities here are synthetic. No provider or user data is written.
export function depthSnapshotFixture() {
    const data = structuredClone(researchSnapshotFixture.data);
    const shareCounts = [910_000, 900_000, 880_000, 870_000, 860_000, 850_000];
    const history = [2025, 2024, 2023, 2022, 2021].map((year, index) => ({
        reportingPeriod: `${year}-12-31`, comparisonPeriod: `${year - 1}-12-31`,
        comparisonRevenue: 9_000_000 - index * 1_000_000, comparisonShares: shareCounts[index + 1],
        comparableAnnual: true, shareBasis: 'diluted average', currency: 'MYR', source: 'Yahoo Finance',
        annualRevenue: 10_000_000 - index * 1_000_000, revenueGrowthPercent: 10,
        grossMarginPercent: 40, operatingMarginPercent: 20 - index, annualNetIncome: 1_000_000 - index * 100_000,
        freeCashFlow: 800_000 - index * 50_000, debt: 500_000 - index * 20_000,
        cash: 200_000 - index * 10_000, shares: shareCounts[index],
        shareChangePercent: 100 * (shareCounts[index] / shareCounts[index + 1] - 1),
    }));
    const fetchedAt = new Date(Date.now() - 60_000).toISOString();
    Object.assign(data, { symbol: '1155', market: 'MY', fetchedAt });
    Object.assign(data.quote, { name: 'Fixture 1155', currency: 'MYR', price: 10, observedAt: fetchedAt, instrumentType: 'EQUITY', classification: { source: 'Yahoo Finance', instrumentType: 'EQUITY', sector: null, industry: null, retrievedAt: fetchedAt } });
    Object.assign(data.fundamentals, history[0], { history });
    Object.assign(data.valuation, { priceEarnings: 10, reportingPeriod: history[0].reportingPeriod, source: 'Yahoo Finance', shareCount: 1_000_000, shareBasis: 'Yahoo dated ordinary shares', shareSource: 'Yahoo Finance', shareDate: fetchedAt.slice(0, 10) });
    data.chart = { interval: '1d', points: [], provenance: { source: 'Yahoo Finance', currency: 'MYR', exchangeTimezone: 'Asia/Kuala_Lumpur', regularSession: null, splits: { dates: [], coverage: { startDate: '2020-01-01', endDate: fetchedAt.slice(0, 10) } } } };
    return data;
}

export async function checkResearchDepth({ page, base, records, owner, requests, output, width }) {
    const data = depthSnapshotFixture();
    const { load } = isolatedSnapshot();
    const { parseResearchUpdateInput, parseResearchRecord } = load('src/lib/research/input.ts');
    const { prepareStoredResearchRecord, appendResearchReview } = load('src/lib/research/records.ts');
    const { freezeReviewFinancials } = load('src/lib/research/review-financials.ts');
    const writes = [];
    if (owner) {
        const previous = structuredClone(data);
        const oldTime = new Date(Date.now() - 2 * 86400000).toISOString();
        const reviewedAt = new Date(Date.now() - 86400000).toISOString();
        previous.fetchedAt = oldTime;
        Object.assign(previous.quote, { price: 8.1, observedAt: oldTime, classification: { ...previous.quote.classification, retrievedAt: oldTime } });
        Object.assign(previous.fundamentals, previous.fundamentals.history[1], { history: previous.fundamentals.history.slice(1) });
        Object.assign(previous.valuation, { priceEarnings: 9, reportingPeriod: '2024-12-31', shareDate: oldTime.slice(0, 10) });
        const financials = freezeReviewFinancials(previous, Date.parse(reviewedAt));
        assert.ok(financials && financials.flow !== null && financials.shares && financials.valuation, 'Frozen fixture carries comparable evidence');
        const record = records.find(item => item.symbol === '1155' && item.market === 'MY');
        Object.assign(record, appendResearchReview(record, reviewedAt, financials));
    }
    if (!owner) await page.addInitScript(() => { if (!localStorage.getItem('signal.guest-research.v1')) localStorage.setItem('signal.guest-research.v1', JSON.stringify({
        version: 1, guestId: '11111111-1111-4111-8111-111111111111',
        records: [{ symbol: '1155', market: 'MY', companyName: 'Fixture 1155', notes: 'Saved synthetic guest note.' }],
    })); });
    await page.route('**/api/research/symbol/**', route => route.fulfill({ json: { success: true, data } }));
    await page.route('**/api/research/chart/**', route => route.fulfill({ json: { success: true, data: { symbol: '1155', market: 'MY', fetchedAt: data.fetchedAt, chart: data.chart } } }));
    await page.route('**/api/research/watchlist/**', async route => {
        const request = route.request();
        if (!owner || request.method() !== 'PATCH') return route.fallback();
        const body = request.postDataJSON();
        writes.push(body);
        const index = records.findIndex(record => record.symbol === '1155' && record.market === 'MY');
        assert.notEqual(index, -1);
        const saved = parseResearchRecord(prepareStoredResearchRecord(records[index], parseResearchUpdateInput(body), body.mode));
        records[index] = saved;
        await route.fulfill({ json: { success: true, data: saved } });
    });
    const target = `${base}/v9?view=research&ticker=1155&market=MY&tab=overview`;
    for (const theme of ['light', 'dark']) {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto(target);
        await page.waitForFunction(expected => document.documentElement.getAttribute('data-v8-theme') === expected, theme);
        const quality = page.getByRole('region', { name: 'Business quality' });
        const progress = page.getByRole('region', { name: 'Research progress' });
        await quality.waitFor();
        for (const label of ['Revenue', 'Operating margin', 'Free cash flow', 'Share change', 'Net debt']) await quality.getByText(label, { exact: true }).first().waitFor();
        for (const year of ['2025', '2024', '2023', '2022', '2021']) assert.ok(await quality.getByText(new RegExp(year)).count(), `Annual period ${year}`);
        assert.equal(await quality.getByRole('row', { name: /Net debt/ }).getByRole('cell').last().innerText(), '300K');
        assert.equal(await quality.getByRole('row', { name: /Share change/ }).getByRole('cell').last().innerText(), '1.1%');
        if (width === 1280) {
            const q = await quality.boundingBox(), p = await progress.boundingBox();
            assert.ok(q && p && Math.abs(q.y - p.y) <= 1 && q.x + q.width <= p.x + 1, 'Desktop quality and progress cards align side by side');
        }
        await quality.locator('summary').filter({ hasText: 'Calculation and sources' }).press('Enter');
        await quality.getByText(/Annual statements retrieved/).waitFor();
        await page.setViewportSize({ width, height: 1600 });
        await quality.evaluate(el => el.scrollIntoView({ block: 'center' }));
        await quality.screenshot({ path: `${output}/depth-sources-${owner ? 'owner' : 'guest'}-${theme}-${width}.png` });
        await page.setViewportSize({ width, height: 900 });
        if (owner) {
            const since = page.getByRole('region', { name: 'Since your review' });
            await since.locator('summary').filter({ hasText: 'Review evidence' }).press('Enter');
            await since.getByText('Financial changes', { exact: true }).waitFor();
            for (const label of ['Net income', 'Free cash flow', 'Debt', 'Cash', 'Share change', 'P/E']) await since.getByText(label, { exact: true }).first().waitFor();
            const financialText = await since.innerText();
            for (const amount of ['750,000', '800,000', '480,000', '500,000', '190,000', '200,000', '900,000', '1,000,000']) assert.ok(financialText.includes(amount), `Comparison includes ${amount}`);
            assert.ok(financialText.includes('+1.00×'), 'P/E increased by one');
            assert.ok(financialText.includes('-1.2 pp'), 'Annual share change comparison is visible');
            await page.setViewportSize({ width, height: 1600 });
            const financialChanges = since.getByRole('heading', { name: 'Financial changes' }).locator('..');
            await financialChanges.evaluate(el => el.scrollIntoView({ block: 'center' }));
            const overlaps = await financialChanges.locator('[class*="row"]').evaluateAll(rows => rows.filter(row => {
                const [a, b] = [...row.children].map(el => el.getBoundingClientRect());
                return a && b && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
            }).length);
            assert.equal(overlaps, 0, 'Financial comparison columns do not overlap');
            await financialChanges.screenshot({ path: `${output}/depth-comparison-${theme}-${width}.png` });
            await page.setViewportSize({ width, height: 900 });
        }
        await progress.getByText('0 of 6 checked').waitFor();
        const boxes = progress.getByRole('checkbox');
        assert.equal(await boxes.count(), 6);
        const note = page.getByRole('textbox', { name: 'Research note' });
        if (!owner) await note.fill('Unsaved synthetic guest draft.');
        await boxes.first().focus();
        await page.keyboard.press('Space');
        assert.equal(await boxes.first().isChecked(), true);
        await progress.getByText('1 of 6 checked').waitFor();
        if (!owner) assert.equal(await note.inputValue(), 'Unsaved synthetic guest draft.');
        if (!owner) await note.fill('Saved synthetic guest note.');
        await page.reload();
        await progress.waitFor();
        assert.equal(await boxes.first().isChecked(), false, 'Optional checklist resets on reload');
        for (const section of [quality, progress]) {
            assert.ok(await section.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'Section fits its container');
            const geometry = await section.evaluate(root => {
                const outside = [...root.querySelectorAll('th, td, label, input')].filter(el => {
                    const r = el.getBoundingClientRect(), p = root.getBoundingClientRect();
                    return r.width && (r.left < p.left - 1 || r.right > p.right + 1);
                }).map(el => el.textContent?.trim());
                const overlap = [...root.querySelectorAll('tr, [class*="checks"]')].flatMap(group => {
                    const rects = [...group.children].map(el => el.getBoundingClientRect()).filter(r => r.width && r.height);
                    return rects.flatMap((a, i) => rects.slice(i + 1).filter(b => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1));
                });
                return { outside, overlaps: overlap.length };
            });
            assert.deepEqual(geometry, { outside: [], overlaps: 0 }, 'Nested controls and annual cells fit without overlap');
            await page.setViewportSize({ width, height: 1600 });
            await section.evaluate(el => el.scrollIntoView({ block: 'center' }));
            await section.screenshot({ path: `${output}/depth-${owner ? 'owner' : 'guest'}-${theme}-${width}-${section === quality ? 'quality' : 'progress'}.png` });
            if (owner && width === 1280 && section === quality) await page.screenshot({ path: `${output}/depth-layout-${theme}-${width}.png` });
            await page.setViewportSize({ width, height: 900 });
        }
        assert.equal(writes.length, 0, 'Overview and checklist do not write owner records');
        if (owner) {
            const coverage = data.chart.provenance.splits.coverage;
            data.chart.provenance.splits.coverage = null;
            await page.reload();
            const since = page.getByRole('region', { name: 'Since your review' });
            await since.locator('summary').filter({ hasText: 'Review evidence' }).press('Enter');
            await since.getByText('Split coverage incomplete', { exact: true }).first().waitFor();
            data.chart.provenance.splits.coverage = coverage;
        }
        if (!owner && theme === 'dark') {
            await note.fill('Unsaved synthetic guest draft.');
            const nav = page.getByRole('navigation', { name: 'Company research' });
            await nav.getByRole('link', { name: 'Financials & valuation', exact: true }).click();
            await nav.getByRole('link', { name: 'Overview', exact: true }).click();
            assert.equal(await note.inputValue(), 'Unsaved synthetic guest draft.');
        }
    }
    const allowedPosts = new Set(['/api/research/calendar', '/api/research/quotes', '/api/analytics/events']);
    assert.deepEqual(requests.filter(r => r.method !== 'GET' && !(r.method === 'POST' && allowedPosts.has(r.path))), []);
    if (!owner) assert.deepEqual(requests.filter(r => r.path.startsWith('/api/research/watchlist')), [], 'Guest does not read owner watchlists');
    if (owner) {
        await page.goto(`${base}/v9?view=research&ticker=1155&market=MY&tab=review`);
        const journal = page.getByTestId('research-decision-journal');
        await journal.getByRole('navigation', { name: 'Review steps' }).getByRole('button', { name: 'Decision', exact: true }).click();
        await journal.getByRole('button', { name: 'Save review', exact: true }).click();
        await page.getByRole('status').filter({ hasText: 'Review saved' }).waitFor();
        assert.equal(writes.length, 1, 'Only explicit save writes a review');
        assert.ok(writes[0].reviewFinancials, 'PATCH includes the frozen current financial evidence');
        const saved = records.find(item => item.symbol === '1155' && item.market === 'MY');
        assert.deepEqual(saved.reviewHistory[0].reviewFinancials, writes[0].reviewFinancials, 'Real parsers retain the frozen evidence');
    }
}
