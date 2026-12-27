import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { trendFixture } from './harness/v1077-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) && new URL(base).origin === base,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const out = '.tmp/v1090';
const key = 'signal-v10-quarterly-questions-v1';
const marker = 'SyntheticPrivateV1090';
await mkdir(out, { recursive: true });

async function run(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: width < 600, serviceWorkers: 'block', reducedMotion: 'reduce' });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('requestfailed', request => {
        if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
    });
    await page.addInitScript(value => localStorage.setItem('signal-v8-theme-v1', value), theme);
    const fixture = v9PlatformReadFixture(base);
    let state = 'reversal';
    let reads = 0;
    await page.route('**/*', route => {
        const request = route.request();
        if ([request.url(), request.postData() ?? '', JSON.stringify(request.headers())].some(part => part.includes(marker)))
            errors.push('Question text appeared in a request');
        const url = new URL(request.url());
        if (url.origin !== base) return route.abort();
        if (url.pathname === '/api/research/symbol/AAPL') {
            reads++;
            return route.fulfill({ json: trendFixture(new Date().toISOString(), state) });
        }
        return fixture(route);
    });

    const trend = page.getByRole('region', { name: 'Quarter versus annual trend', exact: true });
    const sales = trend.getByRole('button', { name: 'Check next quarter · Sales growth' });
    const margin = trend.getByRole('button', { name: 'Check next quarter · Operating margin' });
    const editor = page.locator('#v1086-quarterly-questions');
    const inbox = page.locator('#v10-research-inbox');
    const input = editor.getByLabel('Quarterly question for US AAPL');
    const metric = editor.getByLabel('Quarterly figure');
    const direction = editor.getByLabel('Look for');
    const threshold = editor.getByLabel(/Threshold/);
    const save = editor.getByRole('button', { name: 'Save quarterly question' });
    const back = editor.getByRole('button', { name: 'Back to reversal' });
    const saved = () => page.evaluate(name => localStorage.getItem(name), key);
    const focused = locator => locator.evaluate(node => document.activeElement === node);
    const visibleHeading = panel => panel.locator(':scope > summary').evaluate(heading => {
        const box = heading.getBoundingClientRect();
        return heading.contains(document.elementFromPoint(box.left + 12, box.top + 6));
    });
    const capture = async (panel, label) => {
        assert.ok(await panel.evaluate(node => {
            const bounds = node.getBoundingClientRect();
            const controls = [...node.querySelectorAll('button, input, select')].map(control => control.getBoundingClientRect());
            const fields = [...node.querySelectorAll('form div label')].map(label => ({
                box: label.getBoundingClientRect(), field: label.querySelector('select, input').getBoundingClientRect(),
            }));
            return document.documentElement.scrollWidth <= innerWidth + 1 && node.scrollWidth <= node.clientWidth + 1
                && controls.every((box, i) => box.left >= bounds.left - 1 && box.right <= bounds.right + 1 && box.height >= 43
                    && controls.slice(i + 1).every(other => box.bottom <= other.top + 1 || other.bottom <= box.top + 1
                        || box.right <= other.left + 1 || other.right <= box.left + 1))
                && fields.every(({ box, field }) => field.top > box.top && field.bottom <= box.bottom + 1
                    && fields.every(other => Math.abs(box.top - other.box.top) > 2
                        || (Math.abs(field.top - other.field.top) <= 2 && Math.abs(field.height - other.field.height) <= 2)));
        }), `${label} layout at ${width}px in ${theme}`);
        await panel.screenshot({ path: `${out}/${label}-${width}-${theme}.png` });
    };
    await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
    await sales.waitFor();
    await page.locator('#v10-research-questions summary').filter({ hasText: /^Annual questions/ }).waitFor();
    assert.equal(await margin.count(), 0);
    const before = reads;
    const url = page.url();
    await capture(trend, 'reversal');
    if (width < 600) await sales.tap();
    else await sales.press('Enter');
    await input.waitFor();
    assert.ok(await focused(input));
    assert.ok(await visibleHeading(editor), 'Draft heading must clear sticky navigation');
    assert.match(await input.inputValue(), /sales growth/);
    assert.equal(await metric.inputValue(), 'growth');
    assert.equal(await direction.inputValue(), '');
    assert.ok(await save.isDisabled());
    await editor.getByText(/Fiscal Q3 starting 2026-01-01/).waitFor();
    assert.match(await editor.innerText(), /Baseline · Q2 ending 2025-12-31 · 28%/);
    await capture(editor, 'draft');
    await input.fill(marker + ' Will sales growth rise?');
    await direction.selectOption('higher');
    await threshold.fill('0');
    await back.click();
    assert.ok(await focused(sales));
    await sales.press('Enter');
    await editor.getByText(/Your draft is unchanged/).waitFor();
    assert.equal(await input.inputValue(), marker + ' Will sales growth rise?');
    assert.equal(await direction.inputValue(), 'higher');
    assert.equal(await threshold.inputValue(), '0');
    assert.equal(await saved(), null);
    await save.press('Enter');
    await editor.getByText('Quarterly question saved on this device.').waitFor();
    await editor.locator('button:focus').filter({ hasText: 'Open Research inbox' }).waitFor();
    await editor.getByRole('button', { name: 'Open Research inbox' }).press('Enter');
    const row = inbox.getByRole('article').filter({ hasText: marker });
    await row.waitFor();
    assert.ok(await focused(inbox.locator(':scope > summary')));
    assert.ok(await visibleHeading(inbox), 'Inbox heading must clear sticky navigation');
    assert.match(await row.innerText(), /US AAPL · Sales growth \(YoY\) · Fiscal Q3 starting 2026-01-01/);
    assert.match(await row.innerText(), /Look for higher than 0%/);
    const original = await saved();
    assert.equal(JSON.parse(original).length, 1);
    assert.equal(reads, before);
    assert.equal(page.url(), url);

    state = 'q4';
    if (theme === 'light') {
        await sales.click();
        await input.fill(marker + ' Keep my original Q3 draft');
        await direction.selectOption('higher');
        await page.locator('details').filter({ has: page.getByText('Details', { exact: true }) })
            .locator(':scope > summary').filter({ hasText: /^Details$/ }).click();
        await page.getByRole('button', { name: 'Refresh snapshot' }).click();
        await editor.getByText(/quarterly figures changed/).waitFor();
        assert.ok(await save.isDisabled());
        assert.equal(await input.inputValue(), marker + ' Keep my original Q3 draft');
        await editor.getByRole('button', { name: 'Use new baseline' }).click();
        assert.equal(await direction.inputValue(), '');
        assert.ok(await save.isDisabled());
        assert.equal(await saved(), original);
    }
    await page.reload({ waitUntil: 'domcontentloaded' });
    await margin.waitFor();
    const second = reads;
    await editor.locator('summary').press('Enter');
    await threshold.fill('12');
    await margin.click();
    await editor.getByText(/Your draft is unchanged/).waitFor();
    assert.equal(await metric.inputValue(), 'growth');
    assert.equal(await threshold.inputValue(), '12');
    await editor.getByRole('button', { name: 'Discard draft' }).click();
    await margin.press('Enter');
    assert.match(await input.inputValue(), /operating margin/);
    assert.equal(await metric.inputValue(), 'margin');
    assert.equal(await direction.inputValue(), '');
    assert.ok(await save.isDisabled());
    assert.equal(await saved(), original);
    assert.match(await editor.locator('form').innerText(), /Baseline · Q4 ending 2026-06-30 · 15%/);
    await direction.selectOption('lower');
    await editor.getByText('Fiscal Q1 starting 2026-07-01 · Operating margin lower than 15%').waitFor();
    await capture(editor, 'margin');
    await save.click();
    await editor.getByText('Quarterly question saved on this device.').waitFor();
    const [secondQuestion, firstQuestion] = JSON.parse(await saved());
    assert.deepEqual(firstQuestion, JSON.parse(original)[0]);
    assert.equal(secondQuestion.baseline.value, 15);
    assert.equal(secondQuestion.direction, 'lower');
    assert.equal(reads, second);
    assert.deepEqual(errors, []);
    await page.close();
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.90 reversal drafts, focus, explicit save and local inbox checks passed.');
} finally {
    await browser.close();
}
