import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { researchSnapshotFixture } from './harness/research-read-fixture.mjs';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const base = process.env.SIGNAL_QA_URL;
assert.match(base, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/);
const out = '.tmp/v10-refinements';
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
try {
    for (const width of [375, 768, 1280]) {
        const page = await browser.newPage({ viewport: { width, height: width === 375 ? 812 : 900 },
            colorScheme: width === 375 ? 'light' : 'dark', hasTouch: width === 375, serviceWorkers: 'block' });
        page.setDefaultTimeout(10000);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        let fail = false;
        page.on('console', message => {
            if (message.type() === 'error' && !(fail && message.text().includes('500'))) errors.push(message.text());
        });
        page.on('requestfailed', request => {
            if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url());
        });
        page.on('response', response => {
            const expected = fail && response.status() === 500 && new URL(response.url()).pathname === '/api/signals/v2';
            if (response.status() >= 400 && !expected) errors.push(response.url());
        });
        const platform = v9PlatformReadFixture(base, { onScore: (_key, json) => {
            json.data.metadata.source_availability = {
                reddit: { status: 'unconfigured', count: 0 }, stocktwits: { status: 'disabled', count: 0 },
            };
            return fail ? { status: 500, json: { success: false, error: 'Test failure' } } : { json };
        } });
        await page.route('**/*', async route => {
            const url = new URL(route.request().url());
            if (url.origin !== base) return route.abort();
            if (await fulfillPulseCalendarRead(route)) return;
            if (url.pathname === '/api/research/quotes') {
                const { symbol, quote, market } = researchSnapshotFixture.data;
                const fetchedAt = new Date().toISOString();
                return route.fulfill({ json: { success: true, data: { fetchedAt, items: [
                    { success: true, data: { symbol, market, providerSymbol: symbol, fetchedAt, quote } },
                ] } } });
            }
            return platform(route);
        });
        const button = name => page.getByRole('button', { name, exact: true });
        async function capture(stage) {
            await page.evaluate(() => document.fonts.ready);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), stage);
            await page.screenshot({ path: `${out}/${width}-${stage}.png` });
        }
        try {
            await page.goto(base + '/?view=market&market=US');
            assert.equal(new URL(page.url()).pathname, '/v10');
            assert.equal(new URL(page.url()).searchParams.get('market'), 'US');
            const score = page.getByTestId('connected-score').first();
            const initial = await score.innerText();
            const social = page.locator('[data-indicator="social"][data-available="false"]').first();
            await social.waitFor();
            assert.match(await social.innerText(), /No social sources connected/);
            assert.doesNotMatch(await social.innerText(), /OAuth|on refresh/);
            await capture('market');
            assert.equal(await page.locator('nav[aria-label="Mobile navigation"]').count(), 1);
            let reached = false;
            for (let i = 0; i < 60; i++) {
                await page.keyboard.press('Tab');
                const focus = await page.evaluate(async () => {
                    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                    const el = document.activeElement;
                    const nav = document.querySelector('nav[aria-label="Mobile navigation"]');
                    const rect = el.getBoundingClientRect();
                    return { label: el.getAttribute('aria-label') || el.innerText.trim().slice(0, 45),
                        covered: !!(nav.offsetHeight && el.closest('main') && rect.bottom > nav.getBoundingClientRect().top) };
                });
                assert.equal(focus.covered, false, JSON.stringify(focus));
                if (focus.label === 'Score history') { reached = true; break; }
            }
            assert.ok(reached, 'Reached Score history by Tab');
            await capture('focus');
            await social.click();
            const close = button('Close indicator detail').first();
            await close.waitFor();
            const details = close.locator('../..');
            assert.match(await details.innerText(), /No social sources connected/);
            assert.doesNotMatch(await details.innerText(), /OAuth|Next update: on refresh/);
            await capture('social');
            await close.click();
            await page.evaluate(() => scrollTo(0, 0));
            fail = true;
            await button('Reload data').click();
            const alert = page.getByRole('alert').filter({ hasText: 'Refresh failed.' });
            await alert.waitFor();
            assert.equal(await score.innerText(), initial);
            assert.ok(await alert.evaluate(el => el.getBoundingClientRect().bottom < innerHeight - 65));
            await capture('error');
            fail = false;
            await alert.getByRole('button', { name: 'Retry' }).click();
            await alert.waitFor({ state: 'hidden' });
            await button('Reload data').waitFor();
            if (await button('Open daily market brief').isVisible()) await button('Open daily market brief').click();
            else { await button('More workspace options').click(); await button('Daily market brief').click(); }
            const brief = page.getByRole('dialog', { name: 'Daily market brief' });
            await brief.getByText(/Score as of/).first().waitFor();
            assert.match(await brief.innerText(), /Brief for/i);
            await capture('brief');
            await page.keyboard.press('Escape');
            await page.goto(base + '/v10?view=research&market=US&ticker=AAPL');
            await page.getByRole('link', { name: 'Add note', exact: true }).click();
            const editor = page.getByRole('region', { name: 'Thesis and note' });
            const field = editor.getByRole('textbox', { name: 'Research note' });
            await field.fill('First note');
            await editor.getByRole('button', { name: 'Save to watchlist' }).click();
            await editor.getByText('Note saved in this browser.').waitFor();
            await field.fill('Second draft');
            await editor.getByText('Unsaved changes', { exact: true }).waitFor();
            assert.doesNotMatch(await editor.innerText(), /Note saved|Saved locally|^Saved$/m);
            await capture('draft');
            await editor.getByRole('button', { name: 'Update note' }).click();
            await editor.getByText('Note saved in this browser.').waitFor();
            await field.fill('');
            await editor.getByText('Unsaved changes', { exact: true }).waitFor();
            page.once('dialog', async dialog => {
                assert.equal(dialog.type(), 'confirm');
                await dialog.accept();
            });
            await editor.getByRole('button', { name: 'Discard changes' }).click();
            await editor.getByText('Note saved in this browser.').waitFor();
            assert.equal(await field.inputValue(), 'Second draft');
            await page.goto(base + '/v10?view=research&tab=watchlist');
            await page.getByRole('searchbox', { name: 'Filter saved stocks' }).waitFor();
            await page.locator('#company-search summary').click();
            await capture('watchlist');
            const savedFilter = page.getByRole('searchbox', { name: 'Filter saved stocks' });
            const list = page.getByRole('combobox', { name: 'List', exact: true });
            const filterBox = await savedFilter.boundingBox();
            const listBox = await list.boundingBox();
            assert.ok(filterBox && listBox && Math.abs(filterBox.y - listBox.y) <= 2
                && filterBox.x + filterBox.width < listBox.x, 'Watchlist filters align without overlap');
            await savedFilter.fill('AAPL');
            assert.ok(await page.getByText('1 of 1 listings', { exact: true }).isVisible());
            await page.goto(base + '/v10?view=learn');
            await page.getByRole('link', { name: 'Start first lesson' }).waitFor();
            await capture('learn');
            await page.getByRole('link', { name: 'Start first lesson' }).click();
            await page.getByRole('heading', { name: 'Evidence & uncertainty', exact: true }).first().waitFor();
            await page.getByRole('link', { name: 'Courses', exact: true }).click();
            await page.getByRole('heading', { name: 'Continue learning', exact: true }).waitFor();
            await capture('resume');
            await button('Settings').click();
            await button('Save market defaults').waitFor();
            await capture('settings');
            await page.keyboard.press('Escape');
            await page.getByRole('dialog', { name: 'Settings' }).waitFor({ state: 'hidden' });
            assert.deepEqual(errors, []);
            console.log('V10 refinements passed at', width);
        } catch (error) {
            await page.screenshot({ path: `${out}/${width}-stop.png` });
            throw error;
        } finally { await page.close(); }
    }
} finally { await browser.close(); }
