import assert from 'node:assert/strict';
import { isolatedSnapshot } from '../harness/research-improvements-regression.mjs';

const { appendResearchReview } = isolatedSnapshot().load('src/lib/research/records.ts');
const filing = (date, form, index) => ({
    accessionNumber: `0000320193-26-${String(index).padStart(6, '0')}`,
    form, filingDate: date, reportingPeriod: null, title: `Fixture ${form} ${index}`,
    sourceUrl: `https://www.sec.gov/Archives/edgar/data/320193/000032019326${String(index).padStart(6, '0')}/fixture.htm`, providerLabel: 'SEC EDGAR',
});

export async function checkFilingReviewCount({ page, base, records, owner, requests }) {
    const original = structuredClone(records[0]);
    let reports = [], providerFailure = false, unavailable = false;
    const filingsHandler = route => providerFailure
        ? route.fulfill({ status: 503, json: { success: false, error: 'Fixture provider failure' } })
        : route.fulfill({ json: { success: true, data: { symbol: 'AAPL', cik: '0000320193', issuer: 'Fixture issuer', filings: reports } } });
    const watchlistHandler = route => unavailable
        ? route.fulfill({ status: 503, json: { success: false, error: 'Fixture watchlist failure' } })
        : route.fallback();
    await page.route('**/api/research/filings/**', filingsHandler);
    await page.route('**/api/research/watchlist', watchlistHandler);
    const open = async (market = 'US') => {
        const before = requests.filter(request => request.path.startsWith('/api/research/filings/')).length;
        await page.goto(`${base}/v9?view=research&ticker=${market === 'US' ? 'AAPL' : '1155'}&market=${market}&tab=filings`, { waitUntil: 'domcontentloaded' });
        const panel = page.getByTestId('research-filings');
        await panel.waitFor();
        return { panel, before };
    };
    try {
        reports = [filing('2026-10-22', '10-K', 1), filing('2026-10-19', '10-Q', 2)];
        records[0] = appendResearchReview(original, '2026-10-20T12:00:00.000Z');
        const verify = async (expected, market = 'US') => {
            const { panel, before } = await open(market);
            const count = panel.getByTestId('filings-since-review');
            await count.filter({ hasText: expected }).waitFor();
            const after = requests.filter(request => request.path.startsWith('/api/research/filings/')).length;
            assert.equal(after - before, market === 'US' ? 1 : 0, 'One existing filing read for US and none for MY');
            return { panel, count };
        };
        if (owner) {
            let state = await verify('1 new filing');
            assert.match(await state.count.innerText(), /^1 new filing ·/);
            await state.panel.getByRole('link', { name: 'Fixture 10-K 1 ↗', exact: true }).waitFor();
            assert.equal(await state.panel.getByRole('link', { name: 'Cite this filing', exact: true }).count(), 2);

            reports = [filing('2026-10-19', '10-Q', 2)];
            state = await verify('0 new filings');
            assert.match(await state.count.innerText(), /^0 new filings ·/);

            reports = [filing('2026-10-22', '8-K', 1), filing('2026-10-19', '20-F', 2)];
            state = await verify('1 new filing');
            assert.match(await state.count.innerText(), /^1 new filing ·/);

            reports = [{ ...filing('2026-10-22', '10-K', 1), sourceUrl: 'https://example.invalid/filing' }, filing('2026-10-19', '10-Q', 2)];
            state = await open();
            const invalidCount = state.panel.getByTestId('filings-since-review');
            await invalidCount.filter({ hasText: /Partial coverage/ }).waitFor();
            assert.doesNotMatch(await invalidCount.innerText(), /0 new filings/);
            await state.panel.getByRole('link', { name: 'Fixture 10-Q 2 ↗', exact: true }).waitFor();
            await state.panel.getByRole('link', { name: 'Cite this filing', exact: true }).waitFor();
            assert.equal(requests.filter(request => request.path.startsWith('/api/research/filings/')).length - state.before, 1);

            reports = [filing('2026-10-22', '10-K', 1), filing('2026-10-20', '8-K', 2), filing('2026-10-19', '10-Q', 3)];
            state = await verify('At least 1 new filing');
            await state.count.filter({ hasText: /on the review date/ }).waitFor();

            reports = [filing('2026-10-22', '10-K', 1), filing('2026-10-21', '10-Q', 2)];
            state = await verify('At least 2 new filings');
            await state.count.filter({ hasText: /Partial coverage/ }).waitFor();

            reports = [];
            state = await open();
            await state.panel.getByTestId('filings-since-review').filter({ hasText: /Partial coverage/ }).waitFor();
            assert.doesNotMatch(await state.panel.getByTestId('filings-since-review').innerText(), /0 new filings/);
            assert.equal(requests.filter(request => request.path.startsWith('/api/research/filings/')).length - state.before, 1);

            reports = Array.from({ length: 10 }, (_, i) => filing(`2026-10-${String(31 - i).padStart(2, '0')}`, ['10-K', '10-Q', '8-K', '20-F', '6-K'][i % 5], i + 1));
            state = await verify('At least 6 new filings');
            await state.count.filter({ hasText: /Partial coverage/ }).waitFor();
            assert.equal(await state.panel.getByRole('link', { name: /Fixture (10-K|10-Q|8-K|20-F|6-K) \d+ ↗/ }).count(), 10);

            records[0] = original;
            await verify('No completed saved review');
            records[0] = appendResearchReview(original, '2026-10-20T12:00:00.000Z');
            unavailable = true;
            const failedWatchlist = page.waitForResponse(response => new URL(response.url()).pathname === '/api/research/watchlist' && response.status() === 503);
            state = await verify('Saved review data is unavailable');
            await failedWatchlist;
            await page.getByRole('button', { name: 'Retry workspace' }).waitFor();
            await state.count.filter({ hasText: 'Saved review data is unavailable' }).waitFor();
            unavailable = false;
            providerFailure = true;
            await verify('Filing count unavailable');
            providerFailure = false;
        } else {
            await verify('Unlock owner research');
        }
        await verify('SEC filing counts are unavailable for Malaysia', 'MY');
        assert.deepEqual(requests.filter(request => request.path.startsWith('/api/research/') && !['GET', 'HEAD'].includes(request.method)), [], 'Viewing counts performs no research writes');
    } finally {
        records[0] = original;
        await page.unroute('**/api/research/filings/**', filingsHandler);
        await page.unroute('**/api/research/watchlist', watchlistHandler);
    }
}
