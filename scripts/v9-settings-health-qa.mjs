import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = new URL(process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000');
assert.ok(['127.0.0.1', 'localhost'].includes(base.hostname));
const checkedAt = '2026-07-06T10:00:00Z';
const entries = [
    ['nasdaq-earnings', 'Nasdaq earnings calendar', 'healthy', 'Calendar'],
    ['nasdaq-ownership', 'Nasdaq institutional holdings', 'degraded', 'Trend Discovery'],
    ['rss', 'Market news RSS', 'unchecked', 'Market background'],
    ['research-ai', 'Kimi research assistance', 'unconfigured', 'Assisted Review'],
].map(([id, name, status, feature]) => ({
    id, name, status, category: 'context', cadence: 'Fixture cadence', coverage: feature,
    detail: 'Fixture check', affectedFeatures: [feature],
    checkedAt: ['healthy', 'degraded'].includes(status) ? checkedAt : null,
    ...(status === 'healthy' && { lastSuccessfulAt: checkedAt }),
    latencyMs: ['healthy', 'degraded'].includes(status) ? 31 : null,
}));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
try {
    for (const owner of [false, true]) {
        const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: owner ? 375 : 1280, height: 900 } });
        await context.addInitScript(() => {
            localStorage.setItem('signal.guest-research.v1', JSON.stringify({
                version: 1, guestId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                records: [{ symbol: 'AAPL', market: 'US', companyName: 'Fixture Apple', notes: 'Saved fixture note' }],
            }));
            localStorage.setItem('signal-portfolio-holdings-v1', JSON.stringify({
                version: 1, holdings: [], cashBalances: [], updatedAt: '2026-07-06T10:00:00Z',
            }));
        });
        const page = await context.newPage();
        page.setDefaultTimeout(12000);
        let requests = 0;
        let release;
        const gate = new Promise(resolve => { release = resolve; });
        const mutations = [];
        await context.route('**/*', async route => {
            const req = route.request();
            const { origin, pathname } = new URL(req.url());
            if (origin !== base.origin) return route.abort();
            if (!pathname.startsWith('/api/')) return route.continue();
            if (req.method() !== 'GET') mutations.push(`${req.method()} ${pathname}`);
            if (pathname === '/api/source-health') {
                requests++;
                if (requests === 1) {
                    await gate;
                    return route.fulfill({ status: 503, json: { success: false, error: 'Fixture report unavailable' } });
                }
                return route.fulfill({ json: { success: true, data: { generatedAt: checkedAt, entries } } });
            }
            if (pathname === '/api/owner/session') return route.fulfill({ json: { success: true, data: { configured: true, unlocked: owner } } });
            if (pathname === '/api/research/watchlist') return route.fulfill({ json: { success: true, data: [], archivedSymbols: [] } });
            return route.fulfill({ status: 404, json: { success: false, error: 'Outside Settings fixture' } });
        });

        await page.goto(new URL('/v9?view=research&tab=watchlist', base).href, { waitUntil: 'networkidle' });
        const storage = () => page.evaluate(() => ({ ...localStorage }));
        const before = await storage();
        const initialMutations = mutations.slice();
        const settings = page.getByRole('button', { name: 'Settings', exact: true });
        await settings.focus();
        await page.keyboard.press('Enter');
        const dialog = page.getByRole('dialog', { name: 'Settings' });
        await dialog.getByRole('switch', { name: 'Enable character shortcuts' }).waitFor();
        await dialog.getByRole('region', { name: 'Device storage' }).waitFor();
        await dialog.getByRole('button', { name: 'Export guest research' }).waitFor();
        const guestImport = dialog.getByRole('button', { name: 'Preview guest notes' });
        if (owner) await guestImport.waitFor();
        else assert.equal(await guestImport.count(), 0);
        assert.equal(requests, 0);
        const trigger = dialog.getByRole('button', { name: 'Source health', exact: true });
        await trigger.focus();
        await page.keyboard.press('Enter');
        const panel = dialog.getByRole('region', { name: 'Source health report' });
        await panel.getByRole('status').filter({ hasText: 'Running bounded source checks' }).waitFor();
        assert.ok(await panel.evaluate(el => el === document.activeElement));
        const retry = panel.getByRole('button', { name: 'Checking…' });
        assert.ok(await retry.isDisabled());
        release();
        await panel.getByRole('alert').getByText('Fixture report unavailable').waitFor();
        assert.equal(requests, 1);
        await panel.getByRole('button', { name: 'Check again' }).focus();
        await page.keyboard.press('Enter');
        for (const [entry, label] of entries.map((entry, i) => [entry, ['Healthy', 'Degraded', 'Not checked here', 'Not configured'][i]])) {
            const card = panel.getByRole('article').filter({ has: page.getByRole('heading', { name: entry.name }) });
            await card.getByText(label, { exact: true }).waitFor();
            await card.getByText('Affected features', { exact: true }).waitFor();
            assert.equal(await card.locator('dt', { hasText: 'Affected features' }).locator('+ dd').innerText(), entry.affectedFeatures[0]);
            assert.deepEqual(await card.locator('time').evaluateAll(times => times.map(time => time.dateTime)),
                entry.status === 'healthy' ? [checkedAt, checkedAt] : entry.status === 'degraded' ? [checkedAt] : []);
            if (entry.status !== 'healthy') await card.getByText('Last successful probe: Unavailable').waitFor();
        }
        assert.equal(await panel.getByRole('article').count(), entries.length);
        assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
        assert.equal(await panel.getByText(/CNN|AAII/).count(), 0);
        await panel.getByRole('button', { name: 'Degraded', exact: true }).click();
        assert.equal(await panel.getByRole('article').count(), 1);
        assert.equal(requests, 2);
        if (owner) await panel.getByRole('button', { name: 'Close source health' }).click();
        else await page.keyboard.press('Escape');
        await panel.waitFor({ state: 'hidden' });
        assert.ok(await trigger.evaluate(el => el === document.activeElement));
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        assert.ok(await settings.evaluate(el => el === document.activeElement));
        // A full Settings close also unmounts an expanded report.
        await settings.press('Enter');
        await trigger.press('Enter');
        await panel.getByRole('article').first().waitFor();
        assert.equal(requests, 3);
        await dialog.getByRole('button', { name: 'Close settings' }).click();
        await settings.press('Enter');
        assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
        assert.equal(requests, 3);
        await page.keyboard.press('Escape');
        assert.deepEqual(await storage(), before);
        assert.deepEqual(mutations, initialMutations);
        console.log(`PASS ${owner ? 'owner' : 'guest'} Settings, request counts 0/1/2, failure + retry, four statuses, probe timestamps, keyboard return focus and unchanged device data.`);
        await context.close();
    }
} finally {
    await browser.close();
}
