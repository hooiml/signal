import assert from 'node:assert/strict';

async function checkIcon(page, name) {
    const button = page.getByRole('button', { name, exact: true }).filter({ visible: true }).first();
    await button.waitFor();
    const info = await button.evaluate(node => {
        const rect = node.getBoundingClientRect();
        const icon = node.querySelector('svg[aria-hidden="true"]')?.getBoundingClientRect();
        let container = node.parentElement;
        while (getComputedStyle(container).display === 'contents') container = container.parentElement;
        const parent = container.getBoundingClientRect();
        const siblings = [...node.parentElement.children].filter(el => el !== node && el.matches('button, a, label'));
        const overlap = siblings.some(el => {
            const other = el.getBoundingClientRect();
            return rect.left < other.right && rect.right > other.left && rect.top < other.bottom && rect.bottom > other.top;
        });
        return { title: node.title, text: node.innerText.trim(), width: rect.width, height: rect.height, overlap,
            contained: rect.left >= parent.left - 1 && rect.right <= parent.right + 1,
            centered: icon && icon.width >= 16 && icon.height >= 16
                && Math.abs(icon.left + icon.width / 2 - rect.left - rect.width / 2) <= 2
                && Math.abs(icon.top + icon.height / 2 - rect.top - rect.height / 2) <= 2 };
    });
    // Market toolbar buttons share the 40px desktop height and grow to 44px on phones.
    const minimumHeight = name === 'Reload data' && page.viewportSize().width > 600 ? 40 : 44;
    assert.ok(info.title && !info.text && info.width >= 44 && info.height >= minimumHeight && info.contained && info.centered && !info.overlap,
        name + ' ' + JSON.stringify(info));
    return button;
}

export async function runIconQA({ setupContext, runCheck, assertNoOverflow, base, output }) {
    for (const width of [1280, 768, 375]) for (const theme of ['light', 'dark']) {
        const label = `icons-${width}-${theme}`;
        await runCheck(label, async () => {
            const { page, context } = await setupContext({ width, theme, owner: true });
            page.setDefaultTimeout(5000);
            try {
                await page.clock.setSystemTime(new Date());
                for (const [path, action, endpoint] of [
                    ['/v9?view=market&market=US&mode=standard&enableSocial=false', 'Reload data', '/api/signals/v2'],
                    ['/v9?view=research&ticker=AAPL&market=US', 'Refresh snapshot', '/api/research/symbol/AAPL'],
                    ['/v9?view=research&tab=watchlist', 'Reload watchlist', '/api/research/watchlist'],
                    ['/main-v8?market=US&mode=standard&enableSocial=false', 'Reload data', '/api/signals/v2'],
                    ['/research-v8?ticker=AAPL&market=US', 'Refresh provider data', '/api/research/symbol/AAPL'],
                    ['/start', 'Refresh today', '/api/research/discovery'],
                ]) {
                    await page.goto(base + path, { waitUntil: 'domcontentloaded' });
                    const refresh = await checkIcon(page, action);
                    if (action === 'Reload watchlist') {
                        const sort = await page.getByLabel('Sort watchlist').boundingBox();
                        const icon = await refresh.boundingBox();
                        assert.ok(sort && icon && Math.abs(sort.y - icon.y) <= 2 && Math.abs(sort.height - icon.height) <= 2
                            && Math.abs(icon.x - sort.x - sort.width - 12) <= 2, 'Watchlist refresh aligns with the sort field');
                    }
                    await assertNoOverflow(page, label + ' ' + path);
                    await refresh.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
                    await page.screenshot({ path: `${output}/${label}-${path.split('?')[0].slice(1)}-${action.replaceAll(' ', '-')}.png` });
                    if (path.startsWith('/v9?view=market')) await checkIcon(page, 'Copy Market Brief (Markdown)');
                    await Promise.all([page.waitForResponse(res => new URL(res.url()).pathname === endpoint && res.ok()), refresh.click()]);
                    await refresh.waitFor();
                    if (action === 'Refresh snapshot') {
                        await page.getByRole('button', { name: 'Settings', exact: true }).click();
                        const close = await checkIcon(page, 'Close settings');
                        await close.press('Enter');
                        await close.waitFor({ state: 'hidden' });
                    }
                }
            } finally { await context.close(); }
        });
    }
}
