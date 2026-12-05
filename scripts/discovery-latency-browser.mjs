import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// Run only against a task-owned server whose discovery cache is known cold.
// SIGNAL_QA_URL=http://127.0.0.1:3148 node scripts/discovery-latency-browser.mjs
const base = process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3148';
assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
const url = `${base}/v9?view=discover&discover=trending`;
const browser = await chromium.launch({ headless: true });

async function createPage() {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });
    const issues = [];
    await context.route('**/api/**', async route => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/api/research/discovery') return route.continue();
        if (path === '/api/owner/session') return route.fulfill({ json: { success: true, data: { configured: false, unlocked: false } } });
        return route.abort();
    });
    await context.addInitScript(() => {
        window.__firstRankedVisible = null;
        function sample() {
            const row = document.querySelector('[data-testid="research-trending"] li[data-group="Leader"] button[aria-label^="Read "]');
            if (row) {
                const box = row.getBoundingClientRect();
                const style = getComputedStyle(row);
                if (box.width > 0 && box.height > 0 && box.bottom > 0 && box.top < innerHeight && style.visibility !== 'hidden' && style.display !== 'none') {
                    window.__firstRankedVisible = { ms: performance.now(), label: row.getAttribute('aria-label') };
                    return;
                }
            }
            requestAnimationFrame(sample);
        }
        requestAnimationFrame(sample);
    });
    const page = await context.newPage();
    page.on('pageerror', error => issues.push(error.message));
    return { context, page, issues };
}

async function captureResponse(page, action) {
    const previousEntries = await page.evaluate(() => performance.getEntriesByType('resource').filter(entry => new URL(entry.name).pathname === '/api/research/discovery').length);
    const wait = page.waitForResponse(response => new URL(response.url()).pathname === '/api/research/discovery', { timeout: 180000 });
    await action();
    const response = await wait;
    const body = await response.json();
    const data = body.data;
    await page.waitForFunction(count => performance.getEntriesByType('resource').filter(entry => new URL(entry.name).pathname === '/api/research/discovery').length > count, previousEntries, { timeout: 10000 });
    const timing = await page.evaluate(() => {
        const entries = performance.getEntriesByType('resource').filter(entry => new URL(entry.name).pathname === '/api/research/discovery');
        const entry = entries.at(-1);
        return entry ? { startTime: entry.startTime, responseStart: entry.responseStart, responseEnd: entry.responseEnd, duration: entry.duration, transferSize: entry.transferSize } : null;
    });
    return {
        status: response.status(), timing,
        generatedAt: data?.generatedAt ?? null, rankingVersion: data?.rankingVersion ?? null,
        universeSize: data?.universeSize ?? null, scannedCount: data?.scannedCount ?? null,
        checkedCount: data?.scanCoverage?.checkedSymbols?.length ?? null,
        candidates: data?.candidates?.length ?? null, contenders: data?.contenders?.length ?? null,
        earlyCandidates: data?.emergingCandidates?.length ?? null,
        warnings: data?.warnings ?? [], error: body.error ?? null,
    };
}

async function navigation(label) {
    const run = await createPage();
    const { page } = run;
    const response = await captureResponse(page, () => page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180000 }));
    await page.getByRole('button', { name: 'Check for a newer scan' }).waitFor({ timeout: 180000 });
    // The animation-frame sample records when the row actually intersects the viewport.
    if (response.candidates > 0) await page.waitForFunction(() => window.__firstRankedVisible !== null, null, { timeout: 10000 }).catch(() => {});
    const firstVisible = await page.evaluate(() => window.__firstRankedVisible);
    const emptyMessage = await page.getByText('This scan returned no ranked Trending candidates.').isVisible().catch(() => false);
    return { ...run, result: { label, response, firstVisible, emptyMessage, issues: run.issues } };
}

try {
    const cold = await navigation('first document; server cache initially cold');
    const warm = await navigation('clean document; server cache warm');
    assert.equal(cold.result.response.status, 200);
    assert.equal(warm.result.response.status, 200);
    for (const field of ['generatedAt', 'rankingVersion', 'universeSize', 'scannedCount', 'checkedCount', 'candidates', 'contenders', 'earlyCandidates']) {
        assert.deepEqual(warm.result.response[field], cold.result.response[field], `Warm cached scan identity differs: ${field}`);
    }
    if (process.env.SIGNAL_QA_EXPECT_RANKED === '1') {
        assert.ok(cold.result.firstVisible && warm.result.firstVisible, 'Fixture must show a leader within the viewport');
    }
    const page = warm.page;
    const firstRow = page.locator('[data-testid="research-trending"] li[data-group="Leader"] button[aria-label^="Read "]').first();
    const before = await firstRow.count() ? await firstRow.getAttribute('aria-label') : null;
    const scanBefore = await page.locator('#discover-panel time').first().getAttribute('datetime');
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route('**/api/research/discovery', async route => { await gate; await route.continue(); });
    const checkPromise = captureResponse(page, () => page.getByRole('button', { name: 'Check for a newer scan' }).click());
    await page.getByText('Checking for a newer scan…').waitFor({ timeout: 10000 });
    const during = await firstRow.count() ? await firstRow.getAttribute('aria-label') : null;
    const retainedVisible = before !== null && before === during && await firstRow.isVisible();
    release();
    const check = await checkPromise;
    await page.getByText('No newer scan is available.').waitFor({ timeout: 10000 });
    const scanAfter = await page.locator('#discover-panel time').first().getAttribute('datetime');
    assert.equal(scanBefore, scanAfter);
    assert.equal(check.generatedAt, warm.result.response.generatedAt);
    if (before !== null) assert.ok(retainedVisible, 'Prior ranked row must remain visible during check');
    console.log(JSON.stringify({ url, viewport: '1440x1000', cold: cold.result, warm: warm.result,
        explicitCheck: { response: check, before, during, retainedVisible, scanBefore, scanAfter, unchangedStatus: true,
            note: 'Request intentionally held while checking retained rows; timing includes that hold.' } }, null, 2));
    await cold.context.close();
    await warm.context.close();
} finally {
    await browser.close();
}
