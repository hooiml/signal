import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { annualTestFixture } from './qa/v1073-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.ok(base && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base) && new URL(base).origin === base,
    'Set SIGNAL_QA_URL to the loopback HTTP production origin.');
const out = '.tmp/v1073';
const legacyKey = 'signal-v10-research-questions-v1';
const key = 'signal-v10-research-questions-v2';
const marker = 'SyntheticPrivateV1073';
const edited = `${marker} Will cash conversion stay above 49.5%?`;
const route = base + '/v10?view=research&market=US&ticker=AAPL&fromScan=trending&scanMarket=US&scanRow=AAPL&idea=';
await mkdir(out, { recursive: true });

async function run(browser, width, theme) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: theme,
        hasTouch: width < 600, serviceWorkers: 'block', reducedMotion: 'reduce' });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    page.on('requestfailed', request => {
        if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
    });
    await page.addInitScript(value => {
        localStorage.setItem('signal-v8-theme-v1', value);
        localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format());
    }, theme);
    const fixture = v9PlatformReadFixture(base);
    let stage = 'saved';
    await page.route('**/*', route => {
        const request = route.request();
        if ([request.url(), request.postData() ?? '', JSON.stringify(request.headers())].some(part => part.includes(marker)))
            errors.push('Question text left the device');
        const url = new URL(request.url());
        if (url.origin !== base) return route.abort();
        if (url.pathname === '/api/research/symbol/AAPL')
            return route.fulfill({ json: annualTestFixture(new Date().toISOString(), stage) });
        return fixture(route);
    });

    const idea = page.locator('section[aria-labelledby="v10-idea-question"]');
    const draft = idea.getByRole('button', { name: 'Draft an annual test' });
    const panel = page.locator('#v10-research-questions');
    const input = panel.getByLabel('Question for US AAPL');
    const metric = panel.getByLabel('Annual figure');
    const threshold = panel.getByLabel(/Threshold \(/);
    const submit = panel.getByRole('button', { name: 'Save question on this device' });
    const card = panel.getByRole('article');
    const saved = () => page.evaluate(name => localStorage.getItem(name), key);
    const legacy = () => page.evaluate(name => localStorage.getItem(name), legacyKey);
    const visit = async name => {
        await page.goto(route + name, { waitUntil: 'domcontentloaded' });
        await idea.waitFor();
        await panel.locator('form').waitFor({ state: 'attached' });
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        assert.equal(await panel.evaluate(el => el.open), false);
    };
    const capture = async (locator, state) => {
        assert.ok(await locator.evaluate(el => {
            const bounds = el.getBoundingClientRect();
            const controls = [...el.querySelectorAll('input, select, button')].map(control => control.getBoundingClientRect());
            return document.documentElement.scrollWidth <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1
                && controls.every((rect, i) => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
                    && rect.height >= 39 && controls.slice(i + 1).every(other => rect.bottom <= other.top + 1
                        || other.bottom <= rect.top + 1 || rect.right <= other.left + 1 || other.right <= rect.left + 1));
        }), `Layout at ${width}px in ${theme} · ${state}`);
        await locator.screenshot({ path: `${out}/${width}-${theme}-${state}.png` });
    };

    await visit('quality');
    await capture(idea, 'idea');
    await draft.press('Enter');
    await input.waitFor();
    assert.ok(await input.evaluate(el => el === document.activeElement));
    assert.equal(await input.inputValue(), 'Did cash flow keep up with earnings?');
    assert.equal(await metric.inputValue(), 'conversion');
    await panel.getByText(/Free cash flow divided by positive net income for the same year.*2023-07-01 to 2024-06-30/).waitFor();
    await panel.getByText('Baseline · 2024-06-30 · 100% · SEC EDGAR').waitFor();
    await input.fill(edited);
    await threshold.fill('49%');
    assert.ok(await submit.isDisabled());
    await threshold.fill('49.5');
    await draft.click();
    assert.equal(await input.inputValue(), edited);
    await panel.getByText('Next fiscal year · Cash conversion · higher than 49.5%').waitFor();
    assert.equal(await saved(), null);
    await capture(panel, 'draft');
    await submit.press('Enter');
    await card.getByText(edited).waitFor();
    const original = await saved();
    assert.equal(await legacy(), null);
    const [question] = JSON.parse(original);
    assert.equal(question.threshold, 49.5);
    assert.equal(question.baseline.value, 100);
    assert.equal(question.text, edited);
    stage = 'next';
    await page.reload({ waitUntil: 'domcontentloaded' });
    await panel.locator('summary').press('Enter');
    await card.getByText('New period · criterion met').waitFor();
    await card.getByText('Current reading · 2025-06-30 · 50%').waitFor();
    await card.getByText('Cash conversion · higher than 49.5%').waitFor();
    assert.equal(await saved(), original);
    await capture(panel, 'revisit');
    const inbox = page.locator('#v10-research-inbox');
    await inbox.locator('summary').click();
    const entry = inbox.getByRole('region', { name: 'New comparable evidence' });
    await entry.getByText(edited).waitFor();
    await entry.getByText('New period · criterion met').waitFor();
    assert.match(await entry.getByRole('link').getAttribute('href'), /#v9-profit-title$/);
    await card.getByRole('button', { name: 'Clear question' }).click();
    await inbox.getByText(/Save a question in Research questions/).waitFor();
    assert.equal(await saved(), null);
    assert.equal(await legacy(), null);

    await visit('improving');
    await draft.click();
    assert.equal(await input.inputValue(), 'Did business results improve too?');
    assert.equal(await metric.inputValue(), 'revenue');
    await threshold.fill('1200');
    await metric.selectOption('margin');
    assert.equal(await threshold.inputValue(), '');
    await visit('emerging');
    assert.equal(await draft.count(), 0);
    await idea.getByRole('link', { name: 'Chart & technicals' }).waitFor();
    await panel.locator('summary').press('Enter');
    assert.equal(await input.inputValue(), '');
    stage = 'missing';
    await visit('quality');
    await draft.click();
    await panel.getByText(/No verified baseline/).waitFor();
    assert.ok(await submit.isDisabled());
    assert.equal(await saved(), null);
    assert.deepEqual(errors, []);
    await page.close();
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) await run(browser, width, theme);
    console.log('V10.73 idea question browser checks passed.');
} finally {
    await browser.close();
}
