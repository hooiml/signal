import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { load } from './harness/v1063-fixture.mjs';
import { trendFixture } from './harness/v1082-fixture.mjs';
import { quarterlyQuestionFixture } from './harness/v1086-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) && new URL(base).origin === base,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const out = '.tmp/v1096';
await mkdir(out, { recursive: true });
const { saveQuarterlyQuestion, quarterlyQuestionKey: key } = load('src/lib/research/v1086-quarterly-questions.ts');
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const marker = 'SyntheticPrivateV1096';
const savedAt = Date.now() - 86400000;
const baseline = parseResearchSnapshotResponse(quarterlyQuestionFixture(new Date(savedAt).toISOString()));
const original = JSON.stringify(saveQuarterlyQuestion({ getItem: () => null, setItem() {} }, baseline,
    { text: marker + ' Will sales growth turn positive?', metric: 'growth', direction: 'higher', threshold: 0 }, savedAt));

async function check(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        serviceWorkers: 'block', reducedMotion: 'reduce', hasTouch: width < 600 });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('requestfailed', request => {
        if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
    });
    await page.addInitScript(({ key, original, theme }) => {
        localStorage.setItem('signal-v8-theme-v1', theme);
        if (!localStorage.getItem(key)) localStorage.setItem(key, original);
    }, { key, original, theme });
    let stage = 'gap';
    let reads = 0;
    const fixture = v9PlatformReadFixture(base);
    await page.route('**/*', route => {
        const request = route.request();
        if ([request.url(), request.postData() ?? '', JSON.stringify(request.headers())].some(value => value.includes(marker)))
            errors.push('Question appeared in a request');
        const url = new URL(request.url());
        if (url.origin !== base) return route.abort();
        if (url.pathname === '/api/research/symbol/AAPL') {
            reads++;
            const json = trendFixture(new Date().toISOString(), 'rollover');
            const slot = json.data.quarterlyTrend.quarters[1];
            if (stage === 'gap') slot.comparison = null;
            if (stage === 'revised') slot.comparison.current.revenue = 400;
            return route.fulfill({ json });
        }
        return fixture(route);
    });
    const inbox = page.locator('#v10-research-inbox');
    const editor = page.locator('#v1086-quarterly-questions');
    const row = inbox.getByRole('article').filter({ hasText: marker });
    const test = editor.getByRole('article').filter({ hasText: marker });
    const review = row.getByRole('button', { name: 'Mark reviewed' });
    const saved = () => page.evaluate(k => localStorage.getItem(k), key);
    const open = async panel => {
        const summary = panel.locator(':scope > summary');
        await summary.waitFor();
        if (!await panel.evaluate(node => node.open)) await summary.press('Enter');
    };
    const capture = async (element, state) => {
        await element.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
        assert.ok(await element.evaluate(node => document.documentElement.scrollWidth <= innerWidth + 1
            && node.scrollWidth <= node.clientWidth + 1
            && [...node.querySelectorAll('button')].every(button => button.getBoundingClientRect().height >= 43)));
        await element.screenshot({ path: `${out}/${width}-${theme}-${state}.png` });
    };
    await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
    await open(inbox);
    await row.getByText(/Unavailable/).waitFor();
    assert.match(await row.innerText(), /Fiscal Q3 starting 2026-01-01/);
    assert.equal(await review.count(), 0);
    assert.equal(await saved(), original);
    const initial = reads;
    stage = 'late';
    await inbox.getByRole('button', { name: 'Refresh US AAPL' }).click();
    await review.waitFor();
    assert.match(await row.innerText(), /2026-03-31 · 0%/);
    assert.match(await row.innerText(), /Checked later on \d{4}-\d{2}-\d{2} UTC · criterion not met/);
    assert.equal(await saved(), original);
    await capture(row, 'later');
    await review.press('Enter');
    await row.getByRole('button', { name: 'Carry forward' }).waitFor();
    const frozen = await saved();
    const [record] = JSON.parse(frozen);
    const status = `Checked later on ${record.reviews[0].reviewedAt.slice(0, 10)} UTC · criterion not met`;
    await open(editor);
    await test.getByText(status).waitFor();
    assert.match(await test.innerText(), /Target · Q3 ending 2026-03-31 · 0%/);
    assert.equal(reads, initial + 1);
    stage = 'revised';
    await page.reload({ waitUntil: 'domcontentloaded' });
    await open(inbox);
    await row.getByText(status).waitFor();
    assert.equal(await saved(), frozen);
    assert.equal(await review.count(), 0);
    await capture(row, 'frozen');
    await open(editor);
    await test.getByText(status).waitFor();
    await capture(test, 'editor');
    await row.getByRole('button', { name: 'Undo review' }).click();
    await review.waitFor();
    await test.getByText(/Checked later on .* UTC · criterion met/).waitFor();
    assert.equal(await saved(), original);
    assert.equal(await page.locator('html').getAttribute('data-v8-theme') ?? 'light', theme);
    assert.deepEqual(errors, []);
    await page.close();
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) await check(browser, width, theme);
    console.log('V10.96 missed quarter guest checks passed.');
} finally {
    await browser.close();
}
