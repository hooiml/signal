import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { pullbackFixture } from './harness/v1054-fixture.mjs';
import { laterPullbackFixture } from './harness/v1068-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';

const origin = process.env.SIGNAL_QA_URL;
assert.ok(origin && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin), 'Set SIGNAL_QA_URL to the loopback HTTP origin.');
const output = '.tmp/v1068';
await mkdir(output, { recursive: true });

async function verify(browser, width, theme) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme,
        reducedMotion: 'reduce', serviceWorkers: 'block', hasTouch: width < 600 });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const platform = v9PlatformReadFixture(origin);
    const errors = [];
    const requests = [];
    let fixture = pullbackFixture();
    fixture.data.candidates[1].price = 94;
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('requestfailed', request => {
        const url = new URL(request.url());
        if (url.origin === origin && url.pathname === '/v10' && url.searchParams.has('_rsc')
            && request.failure()?.errorText === 'net::ERR_ABORTED') return;
        errors.push(request.url() + ' ' + request.failure()?.errorText);
    });
    await page.addInitScript(value => {
        localStorage.setItem('signal-v8-theme-v1', value);
        localStorage.setItem('signal-v9-daily-brief-day', new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
        }).format());
    }, theme);
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) requests.push(url.pathname);
        if (url.pathname === '/api/research/discovery') return route.fulfill({ json: fixture });
        if (url.pathname === '/api/research/calendar') return route.fulfill({ json: { success: true, data: {
            generatedAt: new Date().toISOString(), rangeDays: 90, timezone: 'UTC', events: [], macroEvents: [],
            warnings: [], discoveryEarnings: [],
        } } });
        return platform(route);
    });
    const summary = page.locator('summary', { hasText: 'Quality pullbacks' });
    const follow = page.getByTestId('pullback-follow-up');
    async function open() {
        await page.clock.setFixedTime(new Date(fixture.data.generatedAt));
        await page.goto(origin + '/v10?view=discover&discover=trending&market=US', { waitUntil: 'networkidle' });
        await summary.waitFor();
        const count = requests.length;
        if (width < 600) await summary.tap();
        else await summary.press('Enter');
        await follow.waitFor();
        assert.equal(await page.locator('html').getAttribute('data-v8-theme'), theme);
        return count;
    }
    try {
        const initial = await open();
        await page.getByRole('button', { name: 'Preview pullback for AAPL' }).waitFor();
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('signal-v10-us-pullbacks-v1'))?.[0]?.symbol === 'AAPL');
        assert.doesNotMatch(await follow.innerText(), /Trading risk/);
        assert.equal(requests.length, initial);
        for (const split of [false, true]) {
            fixture = laterPullbackFixture(split);
            const before = await open();
            await follow.getByText(/AAPL · 2026-11-25 → 2027-02-12/).waitFor();
            const text = await follow.innerText();
            assert.match(text, /Trading risk · increased · moderate → high/);
            assert.match(text, /Operating margin · weakened · 24.0% \(2025-12-31\) → 17.0% \(2026-12-31\)/);
            if (split) {
                assert.match(text, /Price · Split detected/);
                assert.doesNotMatch(text, /Fell further|\$51\.00|Recovered/);
            } else assert.match(text, /Recovered to the sampled high or above · \+7\.4%/);
            assert.equal(await page.getByRole('button', { name: 'Preview pullback for AAPL' }).count(), 0);
            const choice = follow.getByLabel('Past pullback');
            await choice.selectOption('LLY');
            await follow.getByText('Price · No verified quote session').waitFor();
            await choice.selectOption('AAPL');
            await follow.getByText(/Trading risk · increased/).waitFor();
            await follow.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
            assert.ok(await follow.evaluate(el => {
                const lines = [...el.querySelectorAll(':scope > div > div')];
                return document.documentElement.scrollWidth <= innerWidth + 1 && lines.length === 3
                    && el.querySelector('select').getBoundingClientRect().height >= 44
                    && [el.closest('details'), el, ...lines].every(node => node.scrollWidth <= node.clientWidth + 1)
                    && lines.every((line, i) => !i || line.getBoundingClientRect().top >= lines[i - 1].getBoundingClientRect().bottom);
            }));
            await follow.screenshot({ path: output + '/' + width + '-' + theme + (split ? '-split' : '-rebound') + '.png' });
            assert.equal(requests.length, before);
        }
        fixture = laterPullbackFixture();
        Object.assign(fixture.data, { candidates: [], recoveryCandidates: [] });
        const emptyGroup = await open();
        await follow.getByText('Price · Outside the loaded lists').waitFor();
        assert.equal(await page.getByRole('button', { name: /Preview pullback for/ }).count(), 0);
        assert.equal(requests.length, emptyGroup);
        assert.deepEqual(errors, []);
        console.log('Passed V10.68', width, theme);
    } finally { await context.close(); }
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) await verify(browser, width, theme);
} finally { await browser.close(); }
