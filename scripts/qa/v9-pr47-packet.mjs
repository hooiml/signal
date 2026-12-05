import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { researchSnapshotFixture } from '../harness/research-read-fixture.mjs';

async function assertFrozenPacketExports(page, markdown) {
    await page.getByRole('button', { name: 'Copy Markdown' }).click();
    await page.getByRole('status').filter({ hasText: 'Markdown copied.' }).waitFor();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    // The native Windows clipboard converts text line endings to CRLF.
    assert.ok(clipboard.replace(/\r\n/g, '\n') === markdown, 'Clipboard contents match the frozen packet');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download Markdown' }).click()]);
    assert.equal(await readFile(await download.path(), 'utf8'), markdown);
    const [printView] = await Promise.all([page.context().waitForEvent('page'), page.getByRole('button', { name: 'Open print / PDF view' }).click()]);
    await printView.getByRole('button', { name: 'Print / Save as PDF' }).waitFor();
    assert.equal(await printView.locator('pre').textContent(), markdown);
    await printView.close();
}

export async function checkOwnerPacket({ page, context, base, records, requests }) {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const us = records.find(record => record.symbol === 'AAPL');
    Object.assign(us, { positionPlan: { ...us.positionPlan, plannedEntryPrice: 160, averageCost: 180, invalidationPrice: 120, currency: 'USD' } });
    records.push({ ...structuredClone(us), market: 'MY', companyName: 'Fixture AAPL MY', positionPlan: { ...us.positionPlan, currency: 'USD' } });
    let unlocked = true;
    let eps = 5;
    let quotePrice = 200;
    let valuationReadFails = false;
    const valuationReads = [];
    await page.route('**/api/owner/session', route => route.fulfill({ json: { success: true, data: { configured: true, unlocked } } }));
    await page.route('**/api/signals/replay?*', route => {
        const params = new URL(route.request().url()).searchParams;
        return route.fulfill({ json: { success: true, data: {
            market: params.get('market'), mode: params.get('mode'), enableSocial: params.get('enableSocial') === 'true', summaries: [],
        } } });
    });
    await page.route('**/api/research/symbol/**', route => {
        const market = new URL(route.request().url()).searchParams.get('market');
        const data = structuredClone(researchSnapshotFixture.data);
        Object.assign(data, { symbol: 'AAPL', market, sources: ['Yahoo Finance'] });
        Object.assign(data.quote, {
            name: market === 'MY' ? 'Fixture AAPL MY' : 'Fixture AAPL',
            price: quotePrice, currency: market === 'MY' ? 'MYR' : 'USD', observedAt: '2026-09-11T20:00:00.000Z',
        });
        return route.fulfill({ json: { success: true, data } });
    });
    await page.route('**/api/research/valuation-plan/**', route => {
        const market = new URL(route.request().url()).searchParams.get('market');
        valuationReads.push(market);
        if (valuationReadFails) return route.fulfill({ status: 500, json: { success: false, error: 'Storage unavailable' } });
        if (market === 'MY') return route.fulfill({ status: 409, json: { success: false, code: 'VALUATION_ASSIGNMENT_REQUIRED' } });
        return route.fulfill({ json: { success: true, data: {
            ticker: 'AAPL', currentEps: eps, updatedAt: '2026-09-11T13:00:00.000Z', assumptionsStatus: 'authored',
            epsProvenance: { source: 'Audited annual report', basis: 'annual', period: 'FY 2025', currency: 'USD', capturedAt: '2026-09-10T13:00:00.000Z' },
            years: 5, annualDiscountRatePct: 10,
            scenarios: [{ epsCagrPct: 4, terminalPe: 20 }, { epsCagrPct: 10, terminalPe: 25 }, { epsCagrPct: 16, terminalPe: 30 }],
        } } });
    });
    const collection = page.getByTestId('decision-packet-preview');
    const compare = page.getByRole('region', { name: 'Changes since previous packet' });
    const generate = async (...expected) => {
        await page.getByRole('button', { name: 'Export decision packet' }).click();
        await page.getByRole('button', { name: 'Export decision packet' }).waitFor();
        const markdown = await collection.textContent();
        for (const pattern of expected) assert.match(markdown, pattern);
        return markdown;
    };
    const navigate = (market) => page.evaluate(market => {
        const url = new URL(location.href);
        url.searchParams.set('market', market);
        history.pushState(null, '', url);
    }, market);

    await page.goto(`${base}/v9?view=research&ticker=AAPL&market=US`);
    await page.getByRole('heading', { name: 'Fixture AAPL' }).waitFor();
    const first = await generate(/Starting EPS: 5 USD per share/, /Audited annual report/, /2026-09-11T20:00:00.000Z/,
        /Planned entry vs. quote \(% of quote\): -20.00%/, /\| 10% \| 115.00 \| 125.00 \| 135.00 \|/);
    assert.equal(await compare.count(), 0);
    quotePrice = 220;
    eps = 6;
    await assertFrozenPacketExports(page, first);
    assert.deepEqual(valuationReads, ['US'], 'Export formats perform no valuation reads');

    await generate(/Starting EPS: 6 USD per share/, /\| 10% \| 138.00 \| 150.00 \| 162.00 \|/);
    const valuationChanges = compare.getByText('Base valuation sensitivity', { exact: true });
    await valuationChanges.press('Enter');
    await compare.getByText('Starting EPS: 5 USD per share', { exact: false }).waitFor();
    await compare.getByText('Starting EPS: 6 USD per share', { exact: false }).waitFor();
    assert.equal(await compare.getByText('Position plan and entry guardrail distances', { exact: true }).count(), 0);

    await navigate('MY');
    await page.getByRole('heading', { name: 'Fixture AAPL MY' }).waitFor();
    const malaysia = await generate(/Market: MY/, /Assign the saved valuation assumptions to a market/, /Quote distances unavailable/);
    assert.doesNotMatch(malaysia, /Starting EPS|P\/E 25×/);
    assert.equal(await compare.count(), 0, 'Same ticker in a different market has no previous packet');

    await navigate('US');
    await page.getByRole('heading', { name: 'Fixture AAPL' }).waitFor();
    await generate(/Quote used: 220 USD per share/, /Starting EPS: 6 USD per share/);
    await compare.getByText('Position plan and entry guardrail distances', { exact: true }).waitFor();
    assert.equal(await compare.getByText('Base valuation sensitivity', { exact: true }).count(), 0, 'Reopened US listing compares with the immediately preceding US packet');
    await generate(/Quote used: 220 USD per share/, /Starting EPS: 6 USD per share/);
    await compare.getByText('No packet content changed.').waitFor();

    unlocked = false;
    await page.evaluate(() => {
        localStorage.setItem('signal.guest-research.v1', JSON.stringify({
            version: 1, guestId: '11111111-1111-4111-8111-111111111111',
            records: [{ symbol: 'AAPL', market: 'US', companyName: 'Guest AAPL', notes: 'Workspace-specific note.' }],
        }));
        window.dispatchEvent(new Event('signal:guest-workspace-cleared'));
    });
    await page.getByRole('textbox', { name: 'Research note' }).waitFor();
    const guest = await generate(/Workspace-specific note/, /AAPL guest decision packet/);
    assert.doesNotMatch(guest, /valuation|position|audited annual report/i);
    assert.equal(await compare.count(), 0, 'Guest export cannot compare with the owner export for the same listing');
    assert.deepEqual(valuationReads, ['US', 'US', 'MY', 'US', 'US']);

    unlocked = true;
    await page.evaluate(() => window.dispatchEvent(new Event('signal:guest-workspace-cleared')));
    await page.getByRole('region', { name: 'AAPL guest decision packet' }).waitFor({ state: 'hidden' });
    await generate(/Starting EPS: 6 USD per share/);
    await compare.getByText('No packet content changed.').waitFor();

    valuationReadFails = true;
    const partial = await generate(/Saved valuation assumptions could not be loaded/, /Quote used: 220 USD per share/);
    assert.doesNotMatch(partial, /No saved valuation assumptions/);
    assert.equal(requests.filter(request => request.method !== 'GET' && /^\/api\/research\//.test(request.path)).length, 0);
    assert.equal(await page.evaluate(() => Object.values(sessionStorage).some(value => value.includes('Audited annual report'))), false);
}
