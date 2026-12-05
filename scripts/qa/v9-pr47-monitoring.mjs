import assert from 'node:assert/strict';
import { researchSnapshotFixture } from '../harness/research-read-fixture.mjs';

export async function checkMonitoringHandoff({ page, base, records, owner, requests }) {
    const original = records.find(record => record.symbol === 'AAPL' && record.market === 'US');
    const existing = { id: '11111111-1111-4111-8111-111111111111', enabled: true,
        purpose: 'opportunity-review', metric: 'rsi14', operator: 'below', threshold: 30 };
    Object.assign(original, {
        positionPlan: { ...original.positionPlan, invalidationPrice: 120, currency: 'USD' },
        monitoringRules: { ...original.monitoringRules, structuredTriggers: { version: 1, migrationState: 'current', rules: [existing] } },
    });
    records.push({ ...structuredClone(original), market: 'MY', companyName: 'Fixture AAPL MY',
        positionPlan: { ...original.positionPlan, currency: 'MYR', invalidationPrice: 4 } });
    let quoteCurrency = 'USD';
    let persisted = structuredClone(original);
    const writes = [];
    await page.route('**/api/research/symbol/**', route => {
        const market = new URL(route.request().url()).searchParams.get('market');
        const data = structuredClone(researchSnapshotFixture.data);
        Object.assign(data, { symbol: 'AAPL', market });
        Object.assign(data.quote, { name: market === 'MY' ? 'Fixture AAPL MY' : 'Fixture AAPL', currency: market === 'MY' ? 'MYR' : quoteCurrency });
        return route.fulfill({ json: { success: true, data } });
    });
    await page.route('**/api/research/watchlist/AAPL', route => {
        assert.equal(route.request().method(), 'PATCH');
        const body = route.request().postDataJSON();
        writes.push(body);
        if (body.revision !== persisted.revision) return route.fulfill({ status: 409, json: { success: false, error: 'Research record changed. Reload before saving.' } });
        persisted = { ...body, revision: body.revision + 1 };
        delete persisted.mode;
        records.splice(records.indexOf(original), 1, persisted);
        return route.fulfill({ json: { success: true, data: persisted } });
    });
    const url = `${base}/v9?view=research&ticker=AAPL&market=US`;
    const editor = page.getByTestId('structured-trigger-editor');
    const draft = page.getByRole('button', { name: 'Draft monitoring rule', exact: true });
    const open = async () => {
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        await page.getByRole('heading', { name: 'Fixture AAPL', exact: true }).waitFor();
        await page.getByRole('region', { name: 'Security price and key metrics' }).waitFor();
        await page.getByRole('link', { name: 'Monitoring rules', exact: true }).first().click();
    };
    if (!owner) {
        await page.goto(`${url}&tab=monitoring`, { waitUntil: 'domcontentloaded' });
        await page.getByText('Unlock your owner workspace to use this tool.', { exact: false }).waitFor();
        assert.equal(await draft.count(), 0);
        assert.equal(await editor.count(), 0);
        assert.equal(requests.filter(request => request.method !== 'GET' && request.path.startsWith('/api/research/')).length, 0);
        return;
    }
    await open();
    await editor.waitFor();
    await draft.waitFor();
    await draft.click();
    const priceRule = editor.locator('li').filter({ has: page.getByLabel('Threshold for Price') });
    assert.equal(await priceRule.getByLabel('Threshold for Price').inputValue(), '120');
    assert.equal(await priceRule.getByLabel('Purpose for Price').inputValue(), 'thesis-invalidation');
    assert.equal(await priceRule.getByLabel('Operator for Price').inputValue(), 'below');
    assert.ok(await priceRule.getByLabel('Enable Price rule').isChecked());
    assert.equal(await editor.locator('li').count(), 2);
    await editor.getByRole('button', { name: 'Cancel changes' }).click();
    assert.equal(await editor.locator('li').count(), 1);
    await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
    assert.equal(await editor.getByLabel('Threshold for Price').inputValue(), '100');
    await editor.getByRole('button', { name: 'Cancel changes' }).click();
    assert.equal(await editor.locator('li').count(), 1);
    assert.equal(writes.length, 0, 'Opening and canceling do not write');

    // A draft must not survive a listing change, even for the same symbol.
    await draft.click();
    const switchListing = async market => {
        await page.getByRole('link', { name: 'Full watchlist' }).click();
        await page.locator(`[data-testid="watchlist-row"][data-symbol="AAPL"][data-market="${market}"]`).getByRole('button').first().click();
        await page.getByRole('link', { name: 'Monitoring rules', exact: true }).first().click();
    };
    await switchListing('MY');
    await page.getByRole('heading', { name: 'Monitoring rules for AAPL · MY' }).waitFor();
    assert.equal(await editor.locator('li').count(), 1);
    await draft.click();
    assert.equal(await editor.getByLabel('Threshold for Price').inputValue(), '4');
    await switchListing('US');
    await page.getByRole('heading', { name: 'Monitoring rules for AAPL · US' }).waitFor();
    assert.equal(await editor.locator('li').count(), 1);
    assert.equal(writes.length, 0);

    // Test the availability gates against fresh quote and watchlist reads.
    for (const [planCurrency, quote, threshold] of [
        ['USD', 'MYR', 120], [null, 'USD', 120], ['USD', null, 120],
        ['USD', 'USD', 0], ['USD', 'USD', 0.00001],
    ]) {
        original.positionPlan = { ...original.positionPlan, currency: planCurrency, invalidationPrice: threshold };
        quoteCurrency = quote;
        await open();
        await editor.waitFor();
        assert.equal(await draft.count(), 0, `No draft for plan ${planCurrency}, quote ${quote}, threshold ${threshold}`);
        assert.equal(writes.length, 0);
    }
    original.positionPlan = { ...original.positionPlan, currency: 'USD', invalidationPrice: 120 };
    quoteCurrency = 'USD';
    await open();
    await draft.waitFor();
    await draft.click();
    await editor.getByRole('button', { name: 'Save structured rules' }).click();
    await editor.getByText('Structured monitoring rules saved.').waitFor();
    assert.equal(writes.length, 1);
    assert.equal(writes[0].revision, original.revision);
    assert.equal(writes[0].mode, 'settings');
    assert.equal(writes[0].market, 'US');
    assert.equal(persisted.market, 'US');
    assert.deepEqual(writes[0].monitoringRules.structuredTriggers.rules[0], existing);
    const savedRule = writes[0].monitoringRules.structuredTriggers.rules[1];
    assert.deepEqual({ ...savedRule, id: '<generated>' }, { id: '<generated>', enabled: true, purpose: 'thesis-invalidation', metric: 'price', operator: 'below', threshold: 120 });
    assert.equal(persisted.monitoringRules.structuredTriggers.rules.length, 2);
    await open();
    await editor.waitFor();
    assert.equal(await editor.getByLabel('Threshold for Price').inputValue(), '120', 'Saved rule is read back on reopen');
    const loadedRevision = persisted.revision;
    persisted = { ...persisted, revision: persisted.revision + 1 };
    await editor.getByLabel('Threshold for Price').fill('121');
    await editor.getByRole('button', { name: 'Save structured rules' }).click();
    await editor.getByText('Research record changed. Reload before saving.').waitFor();
    assert.equal(writes.length, 2);
    assert.equal(writes[1].revision, loadedRevision);
    assert.equal(await editor.getByLabel('Threshold for Price').inputValue(), '121', 'Rejected draft remains visible');
    assert.equal(persisted.monitoringRules.structuredTriggers.rules[1].threshold, 120, 'Conflict did not overwrite persisted rule');
}
