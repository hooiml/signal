import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const viewport = { width: 1280, height: 900 };

export async function accessibilityContext() {
    const work = path.resolve('work');
    const createdWork = await mkdir(work, { recursive: true });
    const root = await mkdtemp(path.join(work, 'v9-a11y-'));
    const cleanProfile = async () => {
        await rm(root, { recursive: true, maxRetries: 3 });
        if (createdWork) await rmdir(work).catch(error => { if (!['ENOTEMPTY', 'ENOENT'].includes(error.code)) throw error; });
    };
    const zoomExtension = path.join(root, 'zoom');
    await mkdir(zoomExtension);
    await writeFile(path.join(zoomExtension, 'manifest.json'), JSON.stringify({
        manifest_version: 3, name: 'Signal local browser zoom', version: '1.0', background: { service_worker: 'worker.js' },
    }));
    await writeFile(path.join(zoomExtension, 'worker.js'), 'chrome.runtime.onInstalled.addListener(() => {});');
    const context = await chromium.launchPersistentContext(path.join(root, 'profile'), {
        channel: 'chromium', headless: true, viewport, colorScheme: 'light', reducedMotion: 'reduce',
        args: [`--disable-extensions-except=${zoomExtension}`, `--load-extension=${zoomExtension}`],
    }).catch(async error => { await cleanProfile(); throw error; });
    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    return {
        context,
        async setZoom(page, factor) {
            await page.bringToFront();
            await worker.evaluate(async factor => {
                const [tab] = await chrome.tabs.query({ active: true });
                await chrome.tabs.setZoom(tab.id, factor);
            }, factor);
            await page.waitForFunction(({ width, factor }) => innerWidth === width / factor && devicePixelRatio === factor, { width: viewport.width, factor });
        },
        async close() {
            await context.close();
            await cleanProfile();
        },
    };
}

async function focusProof(control, ancestor = false) {
    await control.waitFor();
    const result = await control.evaluate((element, ancestor) => {
        const outline = candidate => {
            const style = getComputedStyle(candidate);
            return style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0;
        };
        return {
            focused: element === document.activeElement && element.matches(':focus-visible'),
            outlined: outline(element) || (ancestor && outline(element.parentElement.parentElement)),
            reached: element.getBoundingClientRect().left >= 0 && element.getBoundingClientRect().right <= innerWidth,
        };
    }, ancestor);
    assert.deepEqual(result, { focused: true, outlined: true, reached: true });
}

async function captureZoomedViewport(page, filename) {
    const cdp = await page.context().newCDPSession(page);
    try {
        // Capture the compositor viewport directly. Playwright offsets a scrolled screenshot in CSS pixels at native zoom.
        const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
        await writeFile(filename, Buffer.from(data, 'base64'));
    } finally { await cdp.detach(); }
}

export async function auditV9Accessibility({ page, base, zoom, runCheck, report, output }) {
    const go = async route => {
        const records = page.waitForResponse(response => response.ok() && new URL(response.url()).pathname === '/api/research/watchlist');
        await page.goto(new URL(route, base).toString(), { waitUntil: 'domcontentloaded' });
        await page.getByTestId('v9-workspace').waitFor();
        await records;
    };
    const bodyFits = () => page.evaluate(() => {
        const { scrollWidth, clientWidth } = document.documentElement;
        return { scrollWidth, clientWidth };
    }).then(({ scrollWidth, clientWidth }) => assert.ok(scrollWidth <= clientWidth + 1, `${scrollWidth}px document width exceeds ${clientWidth}px viewport`));
    const tab = () => page.keyboard.press('Tab');
    const esc = () => page.keyboard.press('Escape');
    const ax = (name, tree) => { (report.accessibility ??= {})[name] = tree; return tree; };

    await runCheck('sidebar at 1280px and mobile navigation at actual 200% browser zoom', async () => {
        await go('/v9?view=market&market=MY&enableSocial=false');
        const primary = page.getByRole('navigation', { name: 'Primary navigation' });
        const portfolio = primary.getByRole('button', { name: 'Portfolio' });
        await portfolio.press('Shift+Tab');
        await tab();
        await focusProof(portfolio);
        await portfolio.press('Enter');
        await page.waitForURL(/view=portfolio/);
        await zoom.setZoom(page, 2);
        assert.equal(await primary.isVisible(), false);
        const mobile = page.getByRole('navigation', { name: 'Mobile navigation' });
        const discover = mobile.getByRole('button', { name: 'Discover' });
        await discover.press('Shift+Tab');
        await tab();
        await focusProof(discover);
        await discover.press('Enter');
        await page.waitForURL(/view=discover/);
        await bodyFits();
        report.zoom = await page.evaluate(() => ({ width: innerWidth, devicePixelRatio }));
    });

    await runCheck('quick jump, attention and Preview keyboard focus at 200%', async () => {
        await go('/v9?view=discover&discover=trending');
        const attention = page.getByRole('button', { name: /Reviews and alerts/ });
        await attention.press('Control+k');
        const palette = page.getByRole('dialog', { name: /Search stocks or pages/ });
        const input = palette.getByRole('textbox');
        await focusProof(input);
        const selected = await palette.getByRole('status').innerText();
        await input.press('ArrowDown');
        assert.notEqual(await palette.getByRole('status').innerText(), selected);
        await input.press('End');
        await esc();
        // The native dialog restores focus before its close event updates the trigger.
        await page.getByRole('button', { name: 'Search stocks or pages (Ctrl+K)', expanded: false }).waitFor();
        await focusProof(attention);
        await attention.press('Enter');
        const attentionDialog = page.getByRole('dialog', { name: 'Reviews and alerts' });
        await focusProof(attentionDialog.getByRole('button', { name: 'Close reviews and alerts' }).and(page.locator(':focus')));
        await tab();
        assert.ok(await attentionDialog.evaluate(element => element.contains(document.activeElement)));
        await esc();
        await focusProof(attention);

        const quickPeek = page.getByRole('button', { name: 'Preview MSFT' });
        await quickPeek.press('Enter');
        const drawer = page.getByRole('dialog', { name: 'MSFT' });
        await focusProof(drawer.getByRole('button', { name: 'Close preview' }));
        const save = drawer.getByRole('button', { name: 'Save to watchlist' });
        const research = drawer.getByRole('button', { name: 'Open full research' });
        // Glossary controls and evidence disclosures precede the footer actions.
        const firstAction = await save.isVisible() ? save : research;
        for (let step = 0; step < 16; step++) {
            await tab();
            assert.ok(await drawer.evaluate(element => element.contains(document.activeElement)));
            assert.ok(await drawer.evaluate(element => {
                const footer = element.lastElementChild;
                const target = document.activeElement;
                const rect = target.getBoundingClientRect();
                return footer.contains(target) || (rect.top >= element.getBoundingClientRect().top - 1
                    && rect.bottom <= footer.getBoundingClientRect().top + 1);
            }), 'Keyboard focus stays visible above the Preview actions');
            if (await firstAction.evaluate(element => element === document.activeElement)) break;
        }
        await focusProof(firstAction);
        if (firstAction === save) { await tab(); await focusProof(research); }
        await tab();
        assert.ok(await drawer.evaluate(element => element.contains(document.activeElement) || document.activeElement === document.body));
        await esc();
        await focusProof(quickPeek);
        await bodyFits();
    });

    await runCheck('MY Market score history dates, values and keyboard at 200%', async () => {
        await go('/v9?view=market&market=MY&enableSocial=false');
        const history = page.getByRole('slider', { name: 'Market condition score' });
        await history.press('Home');
        assert.match(await history.getAttribute('aria-valuetext'), /10 Sept? 2026.*score 42/i);
        await focusProof(history, true);
        await history.press('ArrowRight');
        const score = await history.getAttribute('aria-valuetext');
        assert.match(score, /11 Sept? 2026.*score 67/i);
        ax('market history', { tree: await history.ariaSnapshot(), score });
        await bodyFits();
    });

    await runCheck('MY Fear & Greed is US context and has keyboard chart data at 200%', async () => {
        await go('/v9?view=market&market=MY&enableSocial=false');
        const fear = page.getByRole('region', { name: 'CNN Fear & Greed' });
        await fear.getByText('US context', { exact: true }).waitFor();
        const seeChart = fear.getByRole('button', { name: 'See 1Y chart' });
        await seeChart.press('Enter');
        const dialog = page.getByRole('dialog', { name: /CNN Fear & Greed/ });
        await focusProof(dialog.getByRole('button', { name: 'Close Fear & Greed chart' }));
        await tab();
        const fng = dialog.getByRole('slider');
        await focusProof(fng);
        await fng.press('Home');
        assert.match(await fng.getAttribute('aria-valuetext'), /1 Aug 2026.*35 out of 100.*Fear/i);
        await fng.press('ArrowUp');
        const score = await fng.getAttribute('aria-valuetext');
        assert.match(score, /2 Aug 2026.*39 out of 100.*Neutral/i);
        ax('fear and greed', { tree: await fng.ariaSnapshot(), score });
        await fng.scrollIntoViewIfNeeded();
        await captureZoomedViewport(page, `${output}/fear-greed-zoom200.png`);
        await esc();
        await focusProof(seeChart);
        await bodyFits();
    });

    await runCheck('Research tabs, glossary, price and peer data and annual tables at 200%', async () => {
        await go('/v9?view=research&ticker=AAPL&market=US');
        const tabs = page.getByRole('navigation', { name: 'Company research' });
        const sections = tabs.getByRole('button', { name: 'More research sections' });
        const dialog = tabs.getByRole('dialog', { name: 'Research sections' });
        const close = dialog.getByRole('button', { name: 'Close research sections' });
        await sections.press('Shift+Tab');
        await tab();
        await focusProof(sections);
        await sections.press('Enter');
        await focusProof(close);
        await esc();
        await dialog.waitFor({ state: 'hidden' });
        await focusProof(sections);
        assert.equal(await sections.getAttribute('aria-expanded'), 'false');
        await sections.press('Enter');
        await focusProof(close);
        await tab();
        await focusProof(dialog.getByRole('link', { name: 'Overview', exact: true }));
        const technicals = dialog.getByRole('link', { name: 'Technicals', exact: true });
        await tab();
        await focusProof(technicals);
        await technicals.press('Enter');
        await page.waitForURL(/tab=technicals/);
        await dialog.waitFor({ state: 'hidden' });
        const overview = tabs.getByRole('link', { name: 'Overview', exact: true });
        assert.equal(await tabs.getByRole('link', { name: 'Technicals', exact: true }).getAttribute('aria-current'), 'page');
        await overview.press('Enter');
        const price = page.getByRole('slider', { name: /Price history over 3M/ });
        await price.press('Home');
        assert.match(await price.getAttribute('aria-valuetext'), /2026-07-08,.*200\.00/);
        await focusProof(price);
        await page.getByRole('button', { name: '+ MSFT' }).press('Enter');
        await page.getByTestId('v9-peer-overlay-line-MSFT').waitFor();
        const peers = page.getByRole('slider', { name: /Rebased percentage price history/ });
        await peers.press('Home');
        assert.match(await peers.getAttribute('aria-valuetext'), /2026-07-08, AAPL \+0\.0%, MSFT unavailable for this date/);
        await peers.press('ArrowRight');
        const prices = await peers.getAttribute('aria-valuetext');
        assert.match(prices, /2026-07-09, AAPL .+%, MSFT \+0\.0%/);
        ax('peer price history', { tree: await peers.ariaSnapshot(), prices });
        const glossary = page.getByRole('button', { name: 'P/E Ratio definition' });
        await glossary.press('Tab');
        const term = page.getByRole('dialog', { name: 'P/E', exact: true });
        await focusProof(term.getByRole('link', { name: /Learn more/ }));
        await tab();
        await focusProof(term.getByRole('button', { name: /Close/ }));
        await esc();
        await focusProof(glossary);

        const financials = page.getByRole('region', { name: 'Annual financials' });
        for (const [mode, data] of [
            ['Revenue & FCF', /row "2024-09-30 USD 90.00B Unavailable"/],
            ['Margins %', /row "2025-09-30 41% 25%"/],
            ['Cushion & Shares', /row "2025-09-30 .+ -10%"/],
        ]) {
            await financials.getByRole('button', { name: mode, exact: true }).press('Enter');
            const disclosure = financials.getByText('View chart data', { exact: true });
            await disclosure.press('Enter');
            await focusProof(disclosure);
            const tree = await financials.getByRole('table', { name: 'Annual financials chart data' }).ariaSnapshot();
            assert.match(ax(mode, tree), data);
        }
        await financials.getByRole('table', { name: 'Annual financials chart data' }).scrollIntoViewIfNeeded();
        await captureZoomedViewport(page, `${output}/annual-financials-zoom200.png`);
        await bodyFits();
    });

    await runCheck('factor matrix roles, missing values and detail focus at 200%', async () => {
        await go('/v9?view=portfolio&tab=factors');
        const matrix = page.getByRole('table', { name: 'Factor matrix for Core US USD' });
        const tableTree = ax('factor matrix', await matrix.ariaSnapshot());
        assert.match(tableTree, /columnheader "Consumer demand"/);
        assert.match(tableTree, /cell "No assessment"/);
        const factor = matrix.getByRole('button', { name: /AAPL, Consumer demand, Benefits when factor rises, High materiality/ });
        await factor.press('Enter');
        const detail = page.getByTestId('v9-factor-detail');
        assert.match(ax('factor detail', await detail.ariaSnapshot()), /Dated 2026-08-20/);
        await detail.getByRole('button', { name: 'Close detail' }).press('Enter');
        await focusProof(factor);
        await bodyFits();
    });
}
