import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { v9PlatformReadFixture } from './harness/v9-platform-fixture.mjs';
import { fulfillPulseCalendarRead } from './qa-pulse-calendar-fixture.mjs';

const base = new URL(process.env.SIGNAL_QA_URL || 'http://127.0.0.1:3000');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname), 'Use a local production server for fixture QA.');
const output = path.resolve('.tmp', 'v9-pr10');
const report = { base: base.origin, scenarios: [] };
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
const marketPath = (market, view = 'market', mode = 'standard') => `/v9?view=${view}&market=${market}&mode=${mode}&enableSocial=false`;
const marketScore = page => page.getByRole('region', { name: 'Market assessment', exact: true }).getByTestId('connected-score');
const go = (page, url) => page.goto(new URL(url, base).toString(), { waitUntil: 'domcontentloaded' });
const settled = page => page.waitForLoadState('networkidle');

async function scenario(name, exercise, { width = 1280, offline = false, onScore } = {}) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: offline ? 'allow' : 'block' });
    const result = { name, scores: [], errors: [], expectedErrors: [], passed: false };
    report.scenarios.push(result);
    const fixture = v9PlatformReadFixture(base.origin, { onScore });
    await context.route('**/*', async route => {
        if (new URL(route.request().url()).origin === base.origin && await fulfillPulseCalendarRead(route)) return;
        return fixture(route);
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    page.on('request', request => {
        const url = new URL(request.url());
        if (url.origin === base.origin && url.pathname === '/api/signals/v2') {
            result.scores.push({ method: request.method(), ...Object.fromEntries(url.searchParams) });
        }
    });
    page.on('pageerror', error => result.errors.push(error.message));
    page.on('console', message => {
        if (!['error', 'warning'].includes(message.type())) return;
        const expected = (!offline && message.text() === 'Service Worker registration blocked by Playwright')
            || (offline && /ERR_INTERNET_DISCONNECTED/.test(message.text()))
            || (onScore && /status of 422/.test(message.text()));
        (expected ? result.expectedErrors : result.errors).push(message.text());
    });
    page.on('requestfailed', request => {
        const error = request.failure()?.errorText;
        if (error === 'net::ERR_ABORTED') return;
        (offline && error === 'net::ERR_INTERNET_DISCONNECTED' ? result.expectedErrors : result.errors)
            .push(`${request.method()} ${new URL(request.url()).pathname}: ${error}`);
    });
    const verifyScores = async (...expected) => {
        await settled(page);
        assert.deepEqual(result.scores, expected.map(([market, mode = 'standard']) => ({
            method: 'GET', market, mode, enableSocial: 'false',
        })));
    };
    try {
        await exercise({ context, page, result, verifyScores });
        assert.deepEqual(result.errors, [], 'Unexpected browser console errors, warnings or failed requests');
        result.passed = true;
        console.log(`PASS ${name}`);
    } catch (error) {
        result.failure = error.stack;
        console.error(`FAIL ${name}: ${error.message}`);
    } finally {
        await context.close();
    }
}

try {
    const directRoutes = [
        ['Stock Research', '/v9?view=research&ticker=AAPL&market=US', page => page.getByRole('heading', { name: 'Fixture Apple' }), 1280],
        ['Portfolio', '/v9?view=portfolio', page => page.getByText('No holdings yet'), 1280],
        ['Discover', '/v9?view=discover', page => page.getByRole('heading', { name: 'Discover Ideas' }), 1280],
        ['Learn', '/v9?view=learn', page => page.locator('#learn-content'), 375],
        ['Watchlist', '/v9?view=research&tab=watchlist', page => page.getByRole('heading', { name: 'Watchlist' }), 375],
    ];
    for (const [name, url, ready, width] of directRoutes) {
        await scenario(`direct ${name} makes zero shell score requests`, async ({ page, verifyScores }) => {
            await go(page, url);
            await ready(page).waitFor();
            await verifyScores();
        }, { width });
    }

    await scenario('Market requests the selected market and changes to Malaysia', async ({ page, verifyScores }) => {
        await go(page, marketPath('US'));
        const selectMarket = page.getByRole('group', { name: 'Select market' });
        await marketScore(page).waitFor();
        await verifyScores(['US']);
        const usScore = await marketScore(page).innerText();
        await selectMarket.getByRole('button', { name: 'Malaysia · Bursa' }).click();
        await page.waitForURL(url => url.searchParams.get('market') === 'MY');
        await marketScore(page).filter({ hasNotText: usScore }).waitFor();
        const fearGreed = page.getByRole('region', { name: /CNN Fear & Greed/ });
        await fearGreed.getByText(/US (market |sentiment )?context/i).waitFor();
        await verifyScores(['US'], ['MY']);
    });

    let failedComparison = false;
    await scenario('Comparison retries the opposite market and derives both modes from the active reading', async ({ page, verifyScores }) => {
        await go(page, marketPath('MY'));
        await marketScore(page).waitFor();
        await verifyScores(['MY']);
        await page.getByRole('button', { name: 'Compare', exact: true }).click();
        const compare = page.getByRole('region', { name: 'Market comparison' });
        await compare.getByRole('heading', { name: 'Compare readings' }).and(page.locator(':focus')).waitFor();
        const usReading = compare.getByRole('article').filter({ has: page.getByRole('heading', { name: 'US Market' }) });
        await usReading.getByText('The score response does not match the selected source setting.').waitFor();
        await compare.getByRole('button', { name: 'Retry comparison' }).waitFor();
        await verifyScores(['MY'], ['US']);
        await compare.getByRole('button', { name: 'Retry comparison' }).click();
        await usReading.getByText(/\d+\/100/).waitFor();
        await verifyScores(['MY'], ['US'], ['US']);
        await compare.getByRole('button', { name: 'Momentum vs. Contrarian' }).click();
        await compare.getByRole('columnheader', { name: 'Contrarian' }).waitFor();
        await verifyScores(['MY'], ['US'], ['US']);
        await compare.getByRole('button', { name: 'Close compare' }).click();
        await compare.waitFor({ state: 'hidden' });
        await page.getByRole('button', { name: 'Compare', exact: true }).and(page.locator(':focus')).waitFor();
        await verifyScores(['MY'], ['US'], ['US']);
    }, { onScore: (key, json) => {
        if (key !== 'US:standard:false' || failedComparison) return { json };
        failedComparison = true;
        json.data.metadata.source_included = true;
        return { json };
    } });

    let failedInitialScore = false;
    await scenario('Market Retry requests the same selected configuration', async ({ page, verifyScores }) => {
        await go(page, marketPath('US', 'market', 'contrarian'));
        const alert = page.getByRole('alert').filter({ hasText: 'Data request failed (422)' });
        await alert.waitFor();
        assert.equal(await marketScore(page).count(), 0);
        await verifyScores(['US', 'contrarian']);
        await alert.getByRole('button', { name: 'Retry', exact: true }).click();
        await marketScore(page).waitFor();
        await verifyScores(['US', 'contrarian'], ['US', 'contrarian']);
    }, { onScore: (_, json) => {
        if (failedInitialScore) return { json };
        failedInitialScore = true;
        return { status: 422, json: { success: false, error: 'Fixture score failure' } };
    } });

    await scenario('Home alias opens Market and retains browser Back and mobile navigation', async ({ page, result, verifyScores }) => {
        await go(page, marketPath('MY', 'home'));
        const navigation = page.getByRole('navigation', { name: 'Mobile navigation' });
        await navigation.getByRole('button', { name: 'Market' }).and(page.locator('[aria-current="page"]')).waitFor();
        await marketScore(page).waitFor();
        await verifyScores(['MY']);
        await navigation.getByRole('button', { name: 'Portfolio' }).click();
        await page.getByRole('heading', { name: 'Portfolio', exact: true }).waitFor();
        await verifyScores(['MY']);
        await page.goBack();
        await page.waitForURL(url => url.searchParams.get('view') === 'home');
        await marketScore(page).waitFor();
        await settled(page);
        assert.ok(result.scores.every(request => request.market === 'MY' && request.mode === 'standard'));
    }, { width: 375 });

    let reconnecting = false;
    await scenario('Offline keeps the mounted reading, retries on reconnect, and falls back after reload', async ({ context, page, verifyScores }) => {
        await go(page, marketPath('US'));
        await marketScore(page).waitFor();
        await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
        const score = await marketScore(page).innerText();
        await verifyScores(['US']);

        await context.setOffline(true);
        const offlineReading = page.getByRole('status').filter({ hasText: 'Offline reading' });
        await offlineReading.waitFor();
        await offlineReading.filter({ hasText: /Snapshot 12 Sept? 2026/ }).waitFor();
        assert.equal(await marketScore(page).innerText(), score);
        await verifyScores(['US']);

        const selectMarket = page.getByRole('group', { name: 'Select market' });
        await selectMarket.getByRole('button', { name: 'Malaysia · Bursa' }).click();
        await page.waitForURL(url => url.searchParams.get('market') === 'MY');
        await page.getByRole('status').filter({ hasText: 'Offline · No reading loaded for this configuration.' }).waitFor();
        assert.equal(await marketScore(page).count(), 0);
        await verifyScores(['US']);
        await selectMarket.getByRole('button', { name: 'US Market' }).click();
        await page.waitForURL(url => url.searchParams.get('market') === 'US');
        await offlineReading.filter({ hasText: /Snapshot 12 Sept? 2026/ }).waitFor();
        await marketScore(page).waitFor();
        assert.equal(await marketScore(page).innerText(), score);
        await verifyScores(['US']);

        reconnecting = true;
        await context.setOffline(false);
        const reconnectError = page.getByRole('alert').filter({ hasText: 'Data request failed (422)' });
        await reconnectError.waitFor();
        await offlineReading.waitFor({ state: 'hidden' });
        assert.equal(await marketScore(page).innerText(), score);
        await verifyScores(['US'], ['US']);
        reconnecting = false;
        await reconnectError.getByRole('button', { name: 'Retry', exact: true }).click();
        await reconnectError.waitFor({ state: 'hidden' });
        await verifyScores(['US'], ['US'], ['US']);

        await context.setOffline(true);
        await offlineReading.waitFor();
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.getByText('Bounded offline mode', { exact: true }).waitFor();
        assert.equal(await marketScore(page).count(), 0);
        assert.deepEqual(await page.evaluate(async () => {
            const cache = await caches.open('signal-offline-v1');
            return (await cache.keys()).map(request => new URL(request.url).pathname).sort();
        }), ['/icons/signal-192.svg', '/icons/signal-512.svg', '/manifest.webmanifest', '/offline']);
    }, { offline: true, onScore: (_, json) => reconnecting
        ? { status: 422, json: { success: false, error: 'Fixture reconnect failure' } } : { json } });

    await scenario('Offline keeps an unverified observation date unknown', async ({ context, page, verifyScores }) => {
        await go(page, marketPath('US'));
        const assessment = page.getByRole('region', { name: 'Market assessment', exact: true });
        await assessment.getByText('Assessment unavailable', { exact: true }).waitFor();
        assert.equal(await marketScore(page).count(), 0, 'undated unavailable assessment does not show a calculated score');
        await verifyScores(['US']);
        await context.setOffline(true);
        await page.getByRole('status').filter({ hasText: 'Offline reading · Observation date unavailable' }).waitFor();
        assert.equal(await page.getByRole('status').filter({ hasText: 'Offline reading' }).locator('time').count(), 0);
        await verifyScores(['US']);
    }, { offline: true, onScore: (_, json) => {
        delete json.data.metadata.score_delta;
        delete json.data.metadata.snapshot_persistence;
        return { json };
    } });
} finally {
    await browser.close();
    await mkdir(output, { recursive: true });
    await writeFile(path.join(output, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
    console.log(`PR-10 browser report: ${path.join(output, 'report.json')}`);
}

if (report.scenarios.some(scenario => !scenario.passed)) process.exitCode = 1;
