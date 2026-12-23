import assert from 'node:assert/strict';

// Reuses the workspace suite's isolated API fixtures and error collection.
export async function runShortcuts({ setup, scenario, base, output }) {
    const start = `${base}/v9?view=market&market=US&mode=standard&enableSocial=false`;
    const pairs = [['p', 'portfolio'], ['d', 'discover'], ['r', 'research'], ['w', 'research'], ['l', 'learn'], ['m', 'market']];
    async function waitForHydration(page) {
        const control = page.getByRole('button', { name: 'Keyboard shortcuts' });
        await control.waitFor({ state: 'visible' });
        await page.waitForFunction(() => {
            const button = [...document.querySelectorAll('button')].find(el => el.getAttribute('aria-label') === 'Keyboard shortcuts' && el.getClientRects().length);
            return button && Object.keys(button).some(key => key.startsWith('__reactProps$'));
        });
    }
    async function openWorkspace(page) {
        await page.goto(start, { waitUntil: 'domcontentloaded' });
        await waitForHydration(page);
    }
    const currentView = page => new URL(page.url()).searchParams.get('view') ?? 'market';
    for (const width of [1280, 768, 375, 320]) for (const theme of ['light', 'dark']) {
        await scenario(`shortcuts layout and help ${width} ${theme}`, async () => {
            const { context, page } = await setup(width, theme);
            try {
                await openWorkspace(page);
                const help = page.getByRole('button', { name: 'Keyboard shortcuts' });
                await help.waitFor({ state: 'visible' });
                const box = await help.boundingBox();
                assert.ok(box && box.x >= 0 && box.x + box.width <= width, 'help control fits viewport');
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal page overflow');
                const controls = await page.locator('header button:visible, header a:visible, header input:visible').evaluateAll(nodes => nodes.map(node => {
                    const r = node.getBoundingClientRect();
                    return { name: node.getAttribute('aria-label') || node.textContent.trim(), x: r.x, y: r.y, right: r.right, bottom: r.bottom };
                }));
                for (const [index, a] of controls.entries()) {
                    assert.ok(a.x >= 0 && a.right <= width, `header control fits viewport: ${JSON.stringify(a)}`);
                    for (const b of controls.slice(index + 1)) assert.ok(a.right <= b.x || b.right <= a.x || a.bottom <= b.y || b.bottom <= a.y, 'header controls do not overlap');
                }
                await page.screenshot({ path: `${output}/shortcuts-header-${width}-${theme}.png` });
                await help.click();
                const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
                await dialog.waitFor({ state: 'visible' });
                await dialog.getByRole('heading', { name: 'Navigation and help' }).waitFor();
                await dialog.getByText('Search stocks or pages', { exact: true }).waitFor();
                assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth), 'guide fits dialog width');
                await page.screenshot({ path: `${output}/shortcuts-${width}-${theme}.png` });
                await page.keyboard.press('Escape');
                await dialog.waitFor({ state: 'hidden' });
                assert.equal(await help.evaluate(el => el === document.activeElement), true, 'focus returns to help button');
                if (width === 375) assert.equal(await page.getByRole('navigation', { name: 'Mobile navigation' }).isVisible(), true);
            } finally { await context.close(); }
        });
    }
    await scenario('keyboard navigation, guards and reset', async () => {
        const { context, page } = await setup(1280, 'light');
        try {
            await openWorkspace(page);
            for (const [key, view] of pairs) {
                await page.keyboard.press('g'); await page.keyboard.press(key);
                await page.waitForURL(url => (url.searchParams.get('view') ?? 'market') === view);
                if (key === 'w') assert.equal(new URL(page.url()).searchParams.get('tab'), 'watchlist');
            }
            await openWorkspace(page);
            const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
            const opener = page.getByRole('button', { name: 'Settings', exact: true });
            await opener.focus();
            await page.keyboard.press('?'); await dialog.waitFor({ state: 'visible' });
            await page.keyboard.press('g'); await page.keyboard.press('p');
            assert.equal(currentView(page), 'market', 'modal blocks navigation');
            await page.keyboard.press('Escape');
            assert.equal(await opener.evaluate(el => el === document.activeElement), true, 'keyboard help restores prior focus');
            for (const keys of [['g', 'x', 'p'], ['g', 'Shift+p'], ['Control+g', 'p'], ['Meta+g', 'p']]) {
                for (const key of keys) await page.keyboard.press(key);
                assert.equal(currentView(page), 'market', `guard/reset: ${keys}`);
            }
            await page.keyboard.press('g'); await page.waitForTimeout(1600); await page.keyboard.press('p');
            assert.equal(currentView(page), 'market', 'sequence times out');
            await page.keyboard.press('g'); await page.getByRole('button', { name: 'Keyboard shortcuts' }).focus(); await page.keyboard.press('p');
            assert.equal(currentView(page), 'market', 'focus change resets sequence');
            for (const tag of ['input', 'textarea', 'select', 'div']) {
                await page.evaluate(tag => {
                    const el = document.createElement(tag);
                    el.id = 'shortcut-qa-edit';
                    if (tag === 'div') el.contentEditable = 'true';
                    document.body.append(el);
                    el.focus();
                }, tag);
                await page.keyboard.press('g'); await page.keyboard.press('p');
                assert.equal(currentView(page), 'market', `${tag} blocks shortcuts`);
                await page.locator('#shortcut-qa-edit').evaluate(el => el.remove());
            }
            await page.evaluate(() => {
                const node = document.createElement('p');
                node.id = 'shortcut-qa-selection';
                node.textContent = 'Selected text';
                document.body.append(node);
                const range = document.createRange();
                range.selectNodeContents(node);
                const selection = getSelection();
                selection.removeAllRanges();
                selection.addRange(range);
                document.body.focus();
            });
            await page.keyboard.press('g'); await page.keyboard.press('p');
            assert.equal(currentView(page), 'market', 'selection blocks shortcuts');
            await page.evaluate(() => { getSelection().removeAllRanges(); document.querySelector('#shortcut-qa-selection').remove(); });
            for (const init of [{ key: 'g', repeat: true }, { key: 'g', isComposing: true }, { key: 'g', altKey: true }, { key: 'G', shiftKey: true }]) {
                await page.evaluate(init => document.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true })), init);
                await page.keyboard.press('p');
                assert.equal(currentView(page), 'market', `synthetic guard: ${JSON.stringify(init)}`);
            }
            assert.equal(await page.evaluate(() => {
                const event = new KeyboardEvent('keydown', { key: 'g', ctrlKey: true, bubbles: true, cancelable: true });
                window.dispatchEvent(event);
                return event.defaultPrevented;
            }), false, 'browser modifier shortcut is not prevented');
            await page.keyboard.press('Control+k');
            assert.ok(await page.locator('dialog[open]').count(), 'Ctrl+K still opens command palette');
            await page.keyboard.press('Escape');
            await page.keyboard.press('Meta+k');
            assert.ok(await page.locator('dialog[open]').count(), 'Cmd+K still opens command palette');
        } finally { await context.close(); }
    });
    await scenario('mobile navigation works with shortcuts disabled', async () => {
        const { context, page } = await setup(375, 'light');
        try {
            await openWorkspace(page);
            await page.getByRole('button', { name: 'Settings', exact: true }).click();
            await page.getByRole('switch', { name: 'Enable character shortcuts' }).click();
            await page.getByRole('button', { name: 'Close settings' }).click();
            await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: 'Portfolio' }).click();
            await page.waitForURL(url => url.searchParams.get('view') === 'portfolio');
        } finally { await context.close(); }
    });
    await scenario('shortcut preference persists and visible controls still work', async () => {
        const { context, page } = await setup(1280, 'light');
        try {
            await openWorkspace(page);
            await page.getByRole('button', { name: 'Settings', exact: true }).click();
            const settings = page.getByRole('dialog', { name: 'Settings' });
            const toggle = settings.getByRole('switch', { name: 'Enable character shortcuts' });
            assert.equal(await toggle.isChecked(), true, 'enabled by default');
            await toggle.click();
            await page.getByRole('button', { name: 'Close settings' }).click();
            await page.reload();
            await waitForHydration(page);
            await page.getByRole('button', { name: 'Settings', exact: true }).click();
            assert.equal(await page.getByRole('switch', { name: 'Enable character shortcuts' }).isChecked(), false, 'disabled choice survives reload');
            await page.getByRole('button', { name: 'Close settings' }).click();
            await page.keyboard.press('?'); await page.keyboard.press('g'); await page.keyboard.press('p');
            assert.equal(new URL(page.url()).searchParams.get('view'), 'market');
            assert.equal(await page.getByRole('dialog', { name: 'Keyboard shortcuts' }).isVisible(), false);
            await page.getByRole('button', { name: 'Keyboard shortcuts' }).click();
            const guide = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
            await guide.getByText('To use these shortcuts, turn on character shortcuts in Settings.').waitFor();
            await guide.getByText('Search stocks or pages', { exact: true }).waitFor();
            await page.keyboard.press('Escape');
            await page.keyboard.press('Control+k');
            assert.ok(await page.locator('dialog[open]').count(), 'Ctrl+K works when character shortcuts disabled');
        } finally { await context.close(); }
    });
    await scenario('cross-tab preference and denied storage writes', async () => {
        const { context, page } = await setup(1280, 'light');
        try {
            await openWorkspace(page);
            const other = await context.newPage();
            await openWorkspace(other);
            await other.getByRole('button', { name: 'Settings', exact: true }).click();
            await other.getByRole('switch', { name: 'Enable character shortcuts' }).click();
            await page.waitForFunction(() => localStorage.getItem('signal-v9-character-shortcuts') === 'off');
            await page.keyboard.press('g'); await page.keyboard.press('p');
            assert.equal(new URL(page.url()).searchParams.get('view'), 'market', 'other tab disables shortcuts');
            await other.getByRole('switch', { name: 'Enable character shortcuts' }).click();
            await page.waitForFunction(() => localStorage.getItem('signal-v9-character-shortcuts') === null);
            await page.keyboard.press('?');
            await page.getByRole('dialog', { name: 'Keyboard shortcuts' }).waitFor({ state: 'visible' });
            await other.close();
        } finally { await context.close(); }
        const denied = await setup(1280, 'light');
        try {
            await denied.page.addInitScript(() => {
                const original = Storage.prototype.setItem;
                Storage.prototype.setItem = function (key, value) {
                    if (key === 'signal-v9-character-shortcuts') throw new DOMException('Denied', 'SecurityError');
                    return original.call(this, key, value);
                };
            });
            await openWorkspace(denied.page);
            await denied.page.getByRole('button', { name: 'Settings', exact: true }).click();
            const toggle = denied.page.getByRole('switch', { name: 'Enable character shortcuts' });
            await toggle.click();
            assert.equal(await toggle.isChecked(), false, 'failed write keeps current session choice');
            await denied.page.getByRole('alert').filter({ hasText: 'Preference applied in this tab' }).waitFor({ state: 'visible' });
            await denied.page.getByRole('button', { name: 'Close settings' }).click();
            await denied.page.keyboard.press('g'); await denied.page.keyboard.press('p');
            assert.equal(new URL(denied.page.url()).searchParams.get('view'), 'market');
        } finally { await denied.context.close(); }
    });
}
