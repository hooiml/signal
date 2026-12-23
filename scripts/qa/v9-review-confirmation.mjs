import assert from 'node:assert/strict';
import { chooseResearchSection } from './v9-research-sections.mjs';

export async function checkReviewConfirmation({ page, base, records, reviewFixture }) {
    await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US&tab=review`);
    const journal = page.getByTestId('research-decision-journal');
    await journal.waitFor();
    assert.equal(await page.getByText('Review saved', { exact: true }).count(), 0, 'No success before saving');
    const priorHistory = records[0].reviewHistory.length;
    await journal.getByRole('navigation', { name: 'Review steps' }).getByRole('button', { name: 'Decision', exact: true }).click();
    reviewFixture.fail = true;
    await journal.getByRole('button', { name: 'Save review', exact: true }).click();
    await journal.getByRole('alert').waitFor();
    assert.equal(await page.getByText(/Review saved/i).count(), 0, 'Failed save must not show success');
    assert.equal(reviewFixture.attempts.length, 1);
    assert.equal(records[0].reviewHistory.length, priorHistory, 'Failed save creates no history');
    const before = await page.evaluateHandle(() => [...document.querySelectorAll('[role="status"], [aria-live]')]);
    reviewFixture.fail = false;
    await journal.getByRole('button', { name: 'Save review', exact: true }).click();
    await journal.getByTestId('submit-research-review').waitFor();
    assert.equal(reviewFixture.attempts.length, 2);
    assert.equal(records[0].reviewHistory.length, priorHistory + 1);
    const status = page.getByRole('status').filter({ hasText: /Review saved/i });
    await status.waitFor();
    assert.equal(await status.isVisible(), true);
    assert.ok(await status.evaluate((node, nodes) => nodes.includes(node), before), 'A pre-existing live region must be updated after success');
    await before.dispose();
    const bounds = await status.boundingBox();
    console.log('Review confirmation viewport bounds', JSON.stringify({ width: page.viewportSize().width, bounds }));
    assert.ok(bounds && bounds.y >= 0 && bounds.y + bounds.height <= page.viewportSize().height, 'Confirmation is visible immediately after saving');

    async function switchListing(symbol, market) {
        await page.getByRole('link', { name: 'Full watchlist' }).click();
        await page.locator(`[data-testid="watchlist-row"][data-symbol="${symbol}"][data-market="${market}"] > button`).click();
        await page.waitForURL(url => url.searchParams.get('ticker') === symbol && url.searchParams.get('market') === market);
        await chooseResearchSection(page, 'Review');
        await journal.waitFor();
        assert.equal(await page.getByText('Review saved', { exact: true }).count(), 0, `No stale success for ${market}:${symbol}`);
    }
    await switchListing('AAPL', 'MY');
    await journal.getByRole('navigation', { name: 'Review steps' }).getByRole('button', { name: 'Decision', exact: true }).click();
    await journal.getByRole('button', { name: 'Save review', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Review saved' }).waitFor();
    await switchListing('NVDA', 'US');
    await journal.getByRole('navigation', { name: 'Review steps' }).getByRole('button', { name: 'Decision', exact: true }).click();
    await journal.getByRole('button', { name: 'Save review', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Review saved' }).waitFor();
    await journal.getByTestId('submit-research-review').click();
    assert.equal(await page.getByText('Review saved', { exact: true }).count(), 0, 'Starting a new edit clears prior success');
}
