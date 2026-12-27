import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { reviewFixture, reviewMarker } from './qa/v1087-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) && new URL(base).origin === base,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const out = '.tmp/v1087';
const key = 'signal-v10-annual-reviews-v1';
const questionKeys = ['signal-v10-research-questions-v1', 'signal-v10-research-questions-v2'];
await mkdir(out, { recursive: true });

async function run(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: width < 600, serviceWorkers: 'block', reducedMotion: 'reduce' });
    page.setDefaultTimeout(12000);
    const errors = [], reads = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('requestfailed', request => {
        if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
    });
    await page.addInitScript(value => {
        localStorage.setItem('signal-v8-theme-v1', value);
        localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format());
    }, theme);
    let stage = 'saved';
    const fixture = v9PlatformReadFixture(base);
    await page.route('**/*', route => {
        const request = route.request();
        const url = new URL(request.url());
        if ([request.url(), request.postData() ?? '', JSON.stringify(request.headers())].some(raw =>
            raw.includes(reviewMarker) || raw.includes(key) || raw.includes('reviewedAt') || raw.includes('carriedAt')))
            errors.push('Private annual question or review left the browser');
        if (url.origin !== base) return route.abort();
        if (url.pathname === '/api/research/symbol/AAPL') {
            reads.push(request.method() + ' ' + url.pathname + url.search);
            return route.fulfill({ json: reviewFixture(new Date().toISOString(), stage) });
        }
        return fixture(route);
    });
    const editor = page.locator('#v10-research-questions');
    const inbox = page.locator('#v10-research-inbox');
    const button = (panel, name) => panel.getByRole('button', { name, exact: true });
    const card = (panel, metric) => panel.getByRole('article').filter({ hasText: reviewMarker + ' ' + metric });
    const group = name => inbox.getByRole('region', { name, exact: true });
    const stored = () => page.evaluate(name => localStorage.getItem(name), key);
    const originals = () => page.evaluate(keys => keys.map(name => localStorage.getItem(name)), questionKeys);
    const open = async () => {
        await editor.locator('form').waitFor({ state: 'attached' });
        await inbox.locator(':scope > summary').press('Enter');
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
    };
    const capture = async state => {
        assert.ok(await inbox.evaluate(panel => {
            const bounds = panel.getBoundingClientRect();
            const controls = [...panel.querySelectorAll('summary, button, a')].map(node => node.getBoundingClientRect());
            return document.documentElement.scrollWidth <= innerWidth + 1
                && [panel, ...panel.querySelectorAll('section, article, div, p')].every(el => el.scrollWidth <= el.clientWidth + 1)
                && controls.every((rect, i) => rect.height >= 36 && rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
                    && controls.slice(i + 1).every(other => rect.bottom <= other.top + 1 || other.bottom <= rect.top + 1
                        || rect.right <= other.left + 1 || other.right <= rect.left + 1));
        }), `Inbox geometry at ${width}px in ${theme} · ${state}`);
        await inbox.screenshot({ path: `${out}/${width}-${theme}-${state}.png` });
    };
    await page.goto(base + '/v10?view=research&market=US&ticker=AAPL', { waitUntil: 'domcontentloaded' });
    await open();
    await editor.locator('summary').press('Enter');
    for (const metric of ['revenue', 'conversion']) {
        await editor.getByLabel('Annual figure').selectOption(metric);
        await editor.getByLabel('Question for US AAPL').fill(reviewMarker + ' ' + metric);
        if (metric === 'conversion') await editor.getByLabel(/Threshold \(/).fill('50');
        await button(editor, 'Save question on this device').press('Enter');
        await card(group('Unchanged evidence'), metric).waitFor();
    }
    const saved = await originals();
    assert.ok(saved.every(raw => JSON.parse(raw).length === 1));
    assert.equal(await button(inbox, 'Mark reviewed').count(), 0);
    stage = 'next';
    await button(inbox, 'Refresh US AAPL').click();
    const sales = card(inbox, 'revenue');
    const conversion = card(inbox, 'conversion');
    await sales.getByText('New period · criterion met').waitFor();
    await conversion.getByText('New period · criterion not met').waitFor();
    assert.match(await sales.innerText(), /2024-06-30 · USD 1,000[\s\S]*2025-06-30 · USD 1,100/);
    assert.equal(await stored(), null);
    await button(sales, 'Mark reviewed').press('Enter');
    await card(group('Reviewed'), 'revenue').waitFor();
    assert.ok(await sales.evaluate(node => node === document.activeElement));
    await button(conversion, 'Mark reviewed').click();
    const reviewed = group('Reviewed');
    await card(reviewed, 'conversion').getByText('Criterion not met', { exact: true }).waitFor();
    assert.equal(await reviewed.getByRole('article').count(), 2);
    const frozen = await stored();
    assert.ok(!frozen.includes(reviewMarker) && JSON.parse(frozen).every(record => record.carriedAt === null));
    assert.deepEqual(await originals(), saved);
    await capture('reviewed');

    stage = 'amended';
    await page.reload({ waitUntil: 'domcontentloaded' });
    await open();
    await card(reviewed, 'revenue').getByText('Criterion met', { exact: true }).waitFor();
    assert.equal(await stored(), frozen);
    await button(sales, 'Carry forward').press('Enter');
    await card(group('Missing coverage'), 'revenue').getByText(/Same period, revised figure/).waitFor();
    assert.match(await sales.innerText(), /Baseline · 2025-06-30 · USD 1,100[\s\S]*Comparison · 2025-06-30 · USD 900/);
    await button(conversion, 'Carry forward').click();
    await card(group('Unchanged evidence'), 'conversion').getByText('Look for higher than 50%').waitFor();
    await sales.locator('summary').press('Enter');
    await sales.getByText(/Criterion met ·/).waitFor();
    assert.match(await sales.innerText(), /Baseline · 2024-06-30 · USD 1,000/);
    await capture('carried');
    const carried = await stored();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await open();
    await button(sales, 'Undo carry').waitFor();
    assert.equal(await stored(), carried);
    assert.deepEqual(await originals(), saved);
    await button(sales, 'Undo carry').click();
    await button(sales, 'Undo review').click();
    await sales.getByText('New period · criterion not met').waitFor();
    assert.equal(JSON.parse(await stored()).length, 1);
    page.once('dialog', dialog => dialog.dismiss());
    await button(inbox, 'Clear all annual reviews').click();
    assert.equal(JSON.parse(await stored()).length, 1);
    page.once('dialog', dialog => dialog.accept());
    await button(inbox, 'Clear all annual reviews').click();
    await button(conversion, 'Mark reviewed').waitFor();
    assert.equal(await stored(), null);
    assert.deepEqual(await originals(), saved);
    await button(conversion, 'Mark reviewed').click();
    await editor.locator('summary').press('Enter');
    await card(editor, 'conversion').getByRole('button', { name: 'Clear question' }).click();
    await conversion.waitFor({ state: 'detached' });
    assert.equal(await stored(), null);
    page.once('dialog', dialog => dialog.accept());
    await button(editor, 'Clear all annual questions').click();
    await inbox.getByText(/Save a question in Research questions/).waitFor();
    assert.deepEqual(await originals(), [null, null]);
    assert.deepEqual(reads, Array(4).fill('GET /api/research/symbol/AAPL?market=US&benchmark=defer'));
    assert.deepEqual(errors, []);
    await page.close();
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.87 annual review browser checks passed.');
} finally {
    await browser.close();
}
