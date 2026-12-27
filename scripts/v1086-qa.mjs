import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { quarterlyQuestionFixture } from './harness/v1086-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) && new URL(base).origin === base,
    'Set SIGNAL_QA_URL to the bare loopback HTTP production origin.');
const out = '.tmp/v1086';
const key = 'signal-v10-quarterly-questions-v1';
const annualKey = 'signal-v10-research-questions-v1';
const marker = 'SyntheticPrivateV1086';
const salesText = `${marker} Will sales grow faster than 19.5%?`;
const marginText = `${marker} Will operating margin fall?`;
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
    await page.addInitScript(value => {
        localStorage.setItem('signal-v8-theme-v1', value);
        localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format());
    }, theme);
    let stage = 'saved';
    let reads = 0;
    const fixture = v9PlatformReadFixture(base);
    await page.route('**/*', route => {
        const request = route.request();
        if ([request.url(), request.postData() ?? '', JSON.stringify(request.headers())].some(part => part.includes(marker)))
            errors.push('Private question appeared in a request');
        const url = new URL(request.url());
        if (url.origin !== base) return route.abort();
        if (url.pathname === '/api/research/symbol/AAPL') {
            reads++;
            return route.fulfill({ json: quarterlyQuestionFixture(new Date().toISOString(), stage) });
        }
        return fixture(route);
    });

    const annual = page.locator('#v10-research-questions');
    const panel = page.locator('#v1086-quarterly-questions');
    const input = panel.getByLabel('Quarterly question for US AAPL');
    const threshold = panel.getByLabel(/Threshold/);
    const submit = panel.getByRole('button', { name: 'Save quarterly question' });
    const sales = panel.getByRole('article').filter({ hasText: salesText });
    const margin = panel.getByRole('article').filter({ hasText: marginText });
    const saved = (name = key) => page.evaluate(k => localStorage.getItem(k), name);
    const revisit = async name => {
        stage = name;
        await page.reload({ waitUntil: 'domcontentloaded' });
        await panel.locator('summary').press('Enter');
        await sales.waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
    };
    const capture = async state => {
        assert.ok(await panel.evaluate(el => {
            const bounds = el.getBoundingClientRect();
            const controls = [...el.querySelectorAll('input, select, button')].map(node => node.getBoundingClientRect());
            const labels = [...el.querySelectorAll('form div label')].map(label => ({
                box: label.getBoundingClientRect(), field: label.querySelector('select, input').getBoundingClientRect(),
            }));
            return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                && controls.every((r, i) => r.left >= bounds.left - 1 && r.right <= bounds.right + 1 && r.height >= 43
                    && controls.slice(i + 1).every(other => r.bottom <= other.top + 1 || other.bottom <= r.top + 1
                        || r.right <= other.left + 1 || other.right <= r.left + 1))
                && labels.every(({ box, field }) => field.top > box.top && field.bottom <= box.bottom + 1
                    && labels.every(other => Math.abs(box.top - other.box.top) > 2
                        || (Math.abs(field.top - other.field.top) <= 2 && Math.abs(field.height - other.field.height) <= 2)));
        }), `Layout at ${width}px in ${theme} · ${state}`);
        await panel.screenshot({ path: `${out}/${width}-${theme}-${state}.png` });
    };
    await page.goto(base + '/v10?view=research&market=US&ticker=AAPL&tab=overview', { waitUntil: 'domcontentloaded' });
    await annual.locator('summary').press('Enter');
    await annual.getByLabel('Question for US AAPL').fill(`${marker} Annual sales?`);
    await annual.getByRole('button', { name: 'Save question on this device' }).click();
    await annual.getByRole('article').waitFor();
    const annualBefore = await saved(annualKey);
    assert.ok(annualBefore);
    await annual.locator('summary').click();
    const before = reads;
    await panel.locator('summary').press('Enter');
    await input.fill(salesText);
    await threshold.fill('19.5%');
    assert.ok(await submit.isDisabled());
    await threshold.fill('19.5');
    await panel.getByText('Fiscal Q3 starting 2026-01-01 · Sales growth (YoY) higher than 19.5%').waitFor();
    assert.equal(await saved(), null);
    await capture('draft');
    await submit.press('Enter');
    await sales.getByText('Waiting for the next quarter.').waitFor();
    await input.fill(marginText);
    await panel.getByLabel('Quarterly figure').selectOption('margin');
    await panel.getByLabel('Look for').selectOption('lower');
    assert.equal(await threshold.inputValue(), '');
    await submit.click();
    await margin.getByText('Waiting for the next quarter.').waitFor();
    const original = await saved();
    assert.deepEqual(JSON.parse(original).map(item => item.baseline.value), [15, 28]);
    assert.equal(reads, before);
    await revisit('revision');
    await sales.getByText(/Revised figures for the saved quarter/).waitFor();
    assert.match(await sales.innerText(), /Amended filing/);
    assert.doesNotMatch(await panel.innerText(), /criterion met|criterion not met/);
    await capture('revision');
    await revisit('missing');
    await sales.getByText(/Unavailable. Comparable year-ago sales/).waitFor();
    await margin.getByText('New quarter · criterion met').waitFor();
    await capture('missing');
    await revisit('next');
    await sales.getByText('New quarter · criterion met').waitFor();
    assert.match(await sales.innerText(), /Saved · Q2 ending 2025-12-31 · 28%[\s\S]*Latest · Q3 ending 2026-03-31 · 20%/);
    assert.match(await sales.innerText(), /Year-ago sales \(2025-03-31\) USD 300/);
    assert.match(await sales.getByRole('link', { name: 'Year-ago filing' }).last().getAttribute('href'),
        /\/000000000125000004\/0000000001-25-000004-index\.html$/);
    assert.match(await margin.innerText(), /Latest · Q3 ending 2026-03-31 · 10%/);
    assert.equal(await saved(), original);
    await capture('next');
    const inbox = page.locator('#v10-research-inbox');
    await inbox.locator(':scope > summary').click();
    const entry = inbox.getByRole('article').filter({ hasText: salesText });
    await entry.getByRole('button', { name: 'Mark reviewed' }).click();
    await entry.getByRole('button', { name: 'Carry forward' }).click();
    await entry.getByText('Waiting for the next quarter.').waitFor();
    assert.match(await entry.innerText(), /Fiscal Q4 starting 2026-04-01/);
    assert.equal(JSON.parse(await saved())[1].baseline.value, 28);
    await entry.locator('summary').click();
    await entry.screenshot({ path: out + '/' + width + '-' + theme + '-carried.png' });
    await entry.getByRole('button', { name: 'Undo carry' }).click();
    await entry.getByRole('button', { name: 'Undo review' }).click();
    await entry.getByRole('button', { name: 'Mark reviewed' }).waitFor();
    assert.equal(await saved(), original);
    await revisit('absent');
    await panel.getByText(/No separate SEC quarter/).waitFor();
    assert.equal(await submit.count(), 0);
    assert.equal(await saved(), original);
    await sales.getByRole('button', { name: 'Clear quarterly question' }).click();
    assert.equal(JSON.parse(await saved()).length, 1);
    page.once('dialog', dialog => dialog.accept());
    await panel.getByRole('button', { name: 'Clear all quarterly questions' }).click();
    await panel.getByText('All quarterly questions cleared.').waitFor();
    assert.equal(await saved(), null);
    assert.equal(await saved(annualKey), annualBefore);
    await annual.locator('summary').press('Enter');
    await annual.getByRole('button', { name: 'Clear question', exact: true }).click();
    assert.equal(await saved(annualKey), null);
    assert.deepEqual(errors, []);
    await page.close();
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.86 quarterly guest question browser checks passed.');
} finally {
    await browser.close();
}
