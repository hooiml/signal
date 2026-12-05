import assert from 'node:assert/strict';
import { researchSnapshotFixture } from '../harness/research-read-fixture.mjs';

export async function checkPaletteActions({ page, context, base, records, owner, requests }) {
    const stamp = '2026-07-26T10:00:00.000Z';
    const holdingsKey = 'signal-portfolio-holdings-v1', guestKey = 'signal.guest-research.v1';
    const listings = [
        { symbol: 'AAPL', market: 'US' }, { symbol: 'MSFT', market: 'US' },
        { symbol: 'DUAL', market: 'US' }, { symbol: 'DUAL', market: 'MY' },
    ];
    const holding = { accountLabel: 'QA', currency: 'USD', quantity: 1, averageCost: 10, importedAt: stamp, provenanceLabel: 'QA' };
    const holdings = JSON.stringify({ version: 1, updatedAt: stamp, cashBalances: [], holdings: listings.slice(0, 2).map(listing => ({ ...holding, ...listing })) });
    const guest = JSON.stringify({ version: 1, guestId: '309e7b4a-bf95-4e20-a5d3-28032526d295', records: listings.map(listing => ({ ...listing, companyName: listing.symbol, notes: 'QA' })) });
    await context.addInitScript(({ holdingsKey, holdings, guestKey, guest }) => {
        if (!localStorage.getItem(holdingsKey)) localStorage.setItem(holdingsKey, holdings);
        if (!localStorage.getItem(guestKey)) localStorage.setItem(guestKey, guest);
    }, { holdingsKey, holdings, guestKey, guest });
    if (owner) await page.route('**/api/research/watchlist', route => route.fulfill({ json: { success: true, data: listings.map(listing => ({
        ...records[0], ...listing, companyName: listing.symbol,
        monitoringRules: { ...records[0].monitoringRules, reviewAgeDays: null },
        decisionJournal: { ...records[0].decisionJournal, nextReviewAt: listing.symbol === 'MSFT' ? '2020-01-01' : null },
    })) } }));
    let allPriced = false;
    await page.route('**/api/research/quotes', route => route.fulfill({ json: { success: true, data: { fetchedAt: stamp,
        items: route.request().postDataJSON().filter(({ symbol }) => allPriced || symbol === 'AAPL').map(({ market, symbol }) => ({
            success: true, data: { symbol, market, providerSymbol: symbol, fetchedAt: stamp,
                quote: { ...researchSnapshotFixture.data.quote, price: 120, currency: market === 'US' ? 'USD' : 'MYR', observedAt: stamp } },
        })),
    } } }));
    const dialog = page.getByRole('dialog', { name: /Quick jump/ });
    const input = dialog.getByRole('textbox');
    async function typeCommand(text) {
        await page.keyboard.press('Control+k');
        await input.fill(text);
    }
    async function runCommand(text) {
        await typeCommand(text);
        await input.press('Enter');
        await dialog.waitFor({ state: 'hidden' });
    }
    await page.goto(base + '/v9?view=research&tab=watchlist');
    await page.getByTestId('watchlist-row').first().waitFor();
    const opener = page.getByRole('button', { name: 'Reload watchlist' });
    await opener.focus();
    await typeCommand('AAPL');
    await dialog.getByRole('link', { name: /AAPL/ }).first().waitFor();
    await input.fill('compare AAPL');
    assert.equal(await dialog.getByRole('link', { name: /^Compare / }).count(), 0);
    await input.press('Escape');
    await page.waitForFunction(() => document.activeElement?.textContent === 'Reload watchlist');

    const table = page.getByRole('table', { name: 'Stock comparison', exact: true });
    await runCommand('compare AAPL MSFT');
    await table.getByRole('columnheader', { name: 'MSFT (US)' }).waitFor();
    const params = new URL(page.url()).searchParams;
    assert.deepEqual(['compareFirst', 'comparePeer'].map(key => params.get(key)), ['US:AAPL', 'US:MSFT']);
    await typeCommand('compare DUAL MSFT');
    await input.press('Enter');
    assert.equal(await dialog.isVisible(), true);
    await dialog.getByRole('link', { name: /^Compare MY:DUAL with US:MSFT/ }).press('Enter');
    await table.getByRole('columnheader', { name: 'DUAL (MY)' }).waitFor();
    await page.reload();
    await table.getByRole('columnheader', { name: 'DUAL (MY)' }).waitFor();
    await runCommand('compare US:DUAL MY:DUAL');
    await table.getByRole('columnheader', { name: 'DUAL (US)' }).waitFor();
    await table.getByRole('columnheader', { name: 'DUAL (MY)' }).waitFor();

    await runCommand('due');
    const due = page.getByRole('button', { name: /^Due this week/ });
    const assertDue = async () => {
        if (owner) {
            await page.getByText(/Showing 1 of 4 loaded stocks · oldest due first/).waitFor();
            assert.equal(await due.getAttribute('aria-pressed'), 'true');
        } else {
            await page.getByText('Guest bookmarks have no review schedule or review history.').waitFor();
            assert.equal(await due.count(), 0);
        }
    };
    await assertDue();
    await page.reload();
    await assertDue();

    await runCommand('unpriced');
    await page.getByRole('heading', { name: 'Unpriced holdings' }).waitFor();
    const positionTable = page.getByRole('region', { name: 'Imported holdings table' });
    await positionTable.getByText('No price quote available').waitFor();
    assert.deepEqual(await positionTable.getByRole('rowheader').allTextContents(), ['MSFTUS']);
    await runCommand('stress');
    const stress = page.getByRole('heading', { name: 'Factor stress test' });
    async function assertStressInView() {
        await stress.waitFor();
        await page.waitForFunction(() => {
            const rect = document.getElementById('factor-stress-title')?.getBoundingClientRect();
            return rect && rect.bottom > 0 && rect.top < innerHeight;
        });
    }
    await assertStressInView();
    await page.reload();
    await assertStressInView();
    await page.goBack();
    await page.getByRole('heading', { name: 'Unpriced holdings' }).waitFor();
    allPriced = true;
    await page.reload();
    await page.getByText('No unpriced positions in this snapshot.').waitFor();
    assert.equal(await positionTable.count(), 0);

    assert.deepEqual(await page.evaluate(keys => keys.map(key => localStorage.getItem(key)), [holdingsKey, guestKey]), [holdings, guest]);
    assert.deepEqual(requests.filter(({ path, method }) => method !== 'GET' && !['/api/analytics/events', '/api/research/quotes'].includes(path)), []);
    if (!owner) assert.equal(requests.filter(({ path }) => path.startsWith('/api/research/watchlist')).length, 0);
}
