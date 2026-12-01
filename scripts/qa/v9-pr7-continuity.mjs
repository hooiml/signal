import assert from 'node:assert/strict';
import { expect } from 'playwright/test';

async function openBackup(page) {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    await dialog.getByRole('button', { name: 'Backup and restore' }).click();
    return dialog;
}

export async function checkBackup({ page, base, records, requests, width, output }) {
    const sourceThesis = 'Confidential fixture AAPL thesis';
    const localThesis = 'Existing thesis on this device';
    const passphrase = 'local-fixture-passphrase';
    records[0].whyInterested = sourceThesis;
    const review = base + '/v9?view=research&market=US&ticker=AAPL&tab=review';
    await page.goto(review);
    let dialog = await openBackup(page);
    const create = dialog.getByRole('region', { name: 'Create backup' });
    const enterPassphrase = async () => {
        await create.getByLabel('Passphrase', { exact: true }).fill(passphrase);
        await create.getByLabel('Confirm passphrase').fill(passphrase);
    };
    await enterPassphrase();
    const downloading = page.waitForEvent('download');
    await create.getByRole('button', { name: 'Download encrypted backup' }).click();
    assert.match((await downloading).suggestedFilename(), /\.signal-backup$/);
    await enterPassphrase();
    await create.getByRole('button', { name: 'Create device transfer package' }).click();
    const encrypted = await create.getByLabel('Encrypted transfer package', { exact: true }).inputValue();
    assert.equal(JSON.parse(encrypted).cipher.name, 'AES-GCM');
    for (const privateText of ['AAPL', sourceThesis, passphrase]) assert.ok(!encrypted.includes(privateText));

    // A second device has a different AAPL revision, no NVDA, and an unrelated stock.
    records.splice(records.findIndex(record => record.symbol === 'NVDA'), 1);
    records[0] = { ...records[0], whyInterested: localThesis, revision: records[0].revision + 1 };
    records.push({ ...records[0], symbol: 'NVDA', market: 'MY', companyName: 'Distinct Malaysian listing' });
    const imports = [];
    await page.route('**/api/research/backup', async route => {
        const body = route.request().postDataJSON();
        assert.deepEqual(Object.keys(body).sort(), ['conflictPolicy', 'records']);
        imports.push(body.conflictPolicy);
        let added = 0, replaced = 0, skipped = 0;
        const saved = [];
        for (const incoming of body.records) {
            const i = records.findIndex(record => record.symbol === incoming.symbol && record.market === incoming.market);
            if (i >= 0 && body.conflictPolicy === 'add-only') { skipped++; continue; }
            const record = { ...incoming, revision: i < 0 ? 1 : records[i].revision + 1 };
            if (i < 0) { records.push(record); added++; }
            else { records[i] = record; replaced++; }
            saved.push(record);
        }
        await route.fulfill({ json: { success: true, data: { records: saved, added, replaced, skipped } } });
    });
    await page.reload();
    const currentThesis = page.getByRole('textbox', { name: /^Why interested/ });
    await expect(currentThesis).toHaveValue(localThesis);
    const dirtyThesis = 'Unsaved edit on this device';
    await currentThesis.fill(dirtyThesis);
    dialog = await openBackup(page);
    const input = dialog.getByRole('region', { name: 'Preview and import' });
    async function preview(key) {
        await input.getByLabel('Paste encrypted transfer package').fill(encrypted);
        await input.getByLabel('Passphrase', { exact: true }).fill(key);
        await input.getByRole('button', { name: 'Decrypt and preview' }).click();
    }
    await preview('incorrect-fixture-passphrase');
    await expect(dialog.getByRole('alert')).toContainText('Unable to decrypt');
    await preview(passphrase);
    const reviewImport = dialog.getByRole('region', { name: 'Import preview' });
    await expect(reviewImport.getByRole('radio', { name: /Add only/ })).toBeChecked();
    assert.deepEqual(imports, []);
    assert.ok(requests.every(request => !request.body?.includes(sourceThesis) && !request.body?.includes(passphrase) && !request.body?.includes('ciphertext')));
    const metrics = await dialog.evaluate(el => ({ width: el.clientWidth, scroll: el.scrollWidth }));
    assert.ok(metrics.scroll <= metrics.width + 1, 'Backup dialog content overflows');
    await page.screenshot({ path: output + '/restore-' + width + '.png' });
    await reviewImport.getByRole('button', { name: 'Import 4 records' }).click();
    await expect(dialog.getByRole('status')).toContainText('1 added, 0 replaced, 3 skipped');
    await dialog.getByRole('button', { name: 'Close settings' }).click();
    await expect(currentThesis).toHaveValue(dirtyThesis);
    const addedStock = width >= 1024 ? page.locator('aside').getByRole('button', { name: /NVDA.*US/ })
        : page.getByRole('group', { name: 'Quick tickers' }).getByRole('button', { name: 'US NVDA' });
    await expect(addedStock).toBeVisible();
    const otherListing = width >= 1024 ? page.locator('aside').getByRole('button', { name: /NVDA.*MY/ })
        : page.getByRole('group', { name: 'Quick tickers' }).getByRole('button', { name: 'MY NVDA' });
    await expect(otherListing).toBeVisible();
    dialog = await openBackup(page);
    await preview(passphrase);
    await reviewImport.getByRole('radio', { name: /Replace matching/ }).check();
    const apply = reviewImport.getByRole('button', { name: 'Import 4 records' });
    await expect(apply).toBeDisabled();
    await expect(reviewImport.getByRole('checkbox')).toHaveAccessibleName(/Unsaved edits for a replaced listing/);
    await reviewImport.getByRole('checkbox').check();
    await apply.click();
    await expect(dialog.getByRole('status')).toContainText('0 added, 4 replaced, 0 skipped');
    await dialog.getByRole('button', { name: 'Close settings' }).click();
    await expect(currentThesis).toHaveValue(sourceThesis);
    assert.deepEqual(imports, ['add-only', 'replace-existing']);
    assert.equal(records.find(record => record.symbol === 'NVDA' && record.market === 'MY')?.companyName, 'Distinct Malaysian listing');
    assert.ok(requests.every(request => !request.body?.includes(passphrase) && !request.body?.includes('ciphertext')));
    const storage = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
    assert.ok(!storage.includes(passphrase) && !storage.includes(sourceThesis));
}

export async function checkGuestPreview({ page, base, requests }) {
    const overview = base + '/v9?view=research&market=MY&ticker=1155';
    for (const [label, tab] of [['Review', 'review'], ['Cited evidence', 'evidence'], ['Monitoring rules', 'monitoring']]) {
        await page.goto(overview);
        await page.getByText('Preview owner research tools', { exact: true }).click();
        await page.getByRole('link', { name: label, exact: true }).click();
        const unlock = page.getByRole('link', { name: 'Unlock Signal' });
        const target = new URL(await unlock.getAttribute('href'), base);
        assert.equal(target.pathname, '/unlock');
        const back = new URL(target.searchParams.get('next'), base);
        assert.equal(back.pathname, '/v9');
        for (const [key, expected] of Object.entries({ view: 'research', market: 'MY', ticker: '1155', tab })) assert.equal(back.searchParams.get(key), expected);
    }
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Backup and restore' }).count(), 0);
    assert.ok(!requests.some(request => ['/api/research/backup', '/api/research/watchlist'].includes(request.path)));
}
