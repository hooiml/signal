// Run against an already running isolated checkout: SIGNAL_QA_URL=http://127.0.0.1:3147 node scripts/learn-games-qa.mjs
// Optional: SIGNAL_QA_OUTPUT_DIR changes the screenshot directory.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const base = process.env.SIGNAL_QA_URL;
if (!base) throw new Error('Set SIGNAL_QA_URL to the isolated local server origin.');
const parsed = new URL(base);
if (!['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) || !['http:', 'https:'].includes(parsed.protocol) || parsed.pathname !== '/' || parsed.search || parsed.hash) throw new Error('SIGNAL_QA_URL must be a localhost origin, without a path.');
const url = new URL('/learn', parsed).href;
const output = path.resolve(process.env.SIGNAL_QA_OUTPUT_DIR || path.join(root, 'work/learn-games-qa'));
const packs = JSON.parse(await readFile(path.join(root, 'src/lib/learn/games/packs.json'), 'utf8'));
const cardsDir = path.join(root, 'src/lib/learn/games/cards');
const problems = [];
const baseOrigin = parsed.origin;
let gameActivity = false;
await mkdir(output, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
const page = await context.newPage();
page.setDefaultTimeout(4000);
page.setDefaultNavigationTimeout(12000);
page.on('pageerror', error => problems.push(`page error: ${error.message}`));
page.on('console', message => { if (['warning', 'error'].includes(message.type()) && !message.text().includes('Service Worker registration blocked by Playwright')) problems.push(`console ${message.type()}: ${message.text()}`); });
page.on('requestfailed', request => { if (request.failure()?.errorText !== 'net::ERR_ABORTED') problems.push(`request failed: ${request.url()} ${request.failure()?.errorText}`); });
page.on('request', request => {
    const target = new URL(request.url());
    if (target.origin !== baseOrigin && target.protocol !== 'data:') problems.push(`external request: ${request.url()}`);
    if (gameActivity && target.origin === baseOrigin && target.pathname.startsWith('/api/')) problems.push(`API request during games: ${request.url()}`);
});

const dialog = page.locator('dialog[open]');
const game = id => page.locator(`[data-game-id="${id}"]`);
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const screenshot = name => page.screenshot({ path: path.join(output, name), animations: 'disabled', fullPage: false });
async function scenario(name, run) {
    if (process.env.SIGNAL_QA_SCENARIO && !name.includes(process.env.SIGNAL_QA_SCENARIO)) return;
    try { await run(); console.log(`PASS ${name}`); }
    catch (error) { problems.push(`${name}: ${error.stack || error}`); console.error(`FAIL ${name}: ${error.message}`); }
}
async function launch(id) {
    await game(id).click();
    await dialog.getByRole('button', { name: 'All games', exact: true }).waitFor({ state: 'visible' });
}
async function library() {
    await button(dialog, 'All games').click();
    await dialog.getByRole('searchbox', { name: 'Search games' }).waitFor({ state: 'visible' });
}
async function bounds(label) {
    const errors = await page.evaluate(() => {
        const issues = [];
        if (document.documentElement.scrollWidth > innerWidth + 1) issues.push(`document ${document.documentElement.scrollWidth}/${innerWidth}`);
        for (const e of document.querySelectorAll('dialog[open],dialog[open] h1,dialog[open] h2,dialog[open] h3,dialog[open] button,dialog[open] input,dialog[open] select,dialog[open] section,dialog[open] p,dialog[open] dl')) {
            if (!e.getClientRects().length) continue;
            const r = e.getBoundingClientRect();
            if (r.left < -1 || r.right > innerWidth + 1) issues.push(`${e.tagName} outside viewport: ${Math.round(r.left)},${Math.round(r.right)}`);
            if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible') issues.push(`${e.tagName} overflows internally: ${e.scrollWidth}/${e.clientWidth}`);
        }
        return issues;
    });
    assert.deepEqual(errors, [], `${label}: ${errors.join('; ')}`);
}
async function answer(index) {
    const ticket = dialog.getByRole('region', { name: 'Your decision' });
    const choices = ticket.locator('button[data-result], button[aria-pressed]').filter({ hasNotText: /^Hint$/ });
    await choices.nth(index).click();
}
async function next() {
    await dialog.getByRole('button', { name: /^(Next question|See results)/ }).click();
}

try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => { localStorage.removeItem('signal-learn-games-v1'); });
    await page.reload({ waitUntil: 'networkidle' });
    await button(page, 'All games').click();
    await dialog.waitFor({ state: 'visible' });
    await dialog.getByRole('searchbox', { name: 'Search games' }).waitFor({ state: 'visible' });
    gameActivity = true;
    if (/^(lesson value|command launch)/.test(process.env.SIGNAL_QA_SCENARIO || '')) await dialog.getByRole('button', { name: /Back to lesson/ }).click();
    await scenario('library cards, search, groups, and responsive themes', async () => {
        assert.equal(packs.length, 60);
        for (const id of ['bakery', 'morning', 'score', 'research', 'committee', ...packs.map(p => p.id)]) assert.equal(await game(id).count(), 1, `card ${id}`);
        const search = dialog.getByRole('searchbox', { name: 'Search games' });
        await search.fill('Kuala Lumpur');
        assert.equal(await game('signal-my-weights').isVisible(), true);
        assert.equal(await game('v0.1-evidence').isVisible(), false);
        await search.fill('no-such-game-qa-1945');
        assert.equal(await game('signal-my-weights').count(), 0);
        assert.match(await dialog.getByRole('status').innerText(), /No matching games/);
        await search.clear();
        await dialog.getByRole('group', { name: 'Filter games' }).getByRole('button', { name: 'Inside Signal', exact: true }).click();
        assert.equal(await dialog.locator('[data-game-id^="signal-"]').count(), 10);
        assert.equal(await game('v0.1-evidence').count(), 0);
        await dialog.getByRole('group', { name: 'Filter games' }).getByRole('button', { name: 'All', exact: true }).click();
        for (const theme of ['light', 'dark']) {
            await page.evaluate(t => { localStorage.setItem('signal-v8-theme-v1', t); document.documentElement.setAttribute('data-v8-theme', t); }, theme);
            for (const [width, height] of [[1280, 900], [768, 1024], [375, 812], [320, 800]]) {
                await page.setViewportSize({ width, height });
                await bounds(`library ${theme} ${width}`);
                await screenshot(`library-${theme}-${width}.png`);
            }
        }
        await page.setViewportSize({ width: 1280, height: 900 });
    });
    await scenario('News Replay cases, locked decisions, linked lessons and six challenge formats', async () => {
        const news = JSON.parse(await readFile(path.join(root, 'src/lib/learn/games/news-cases.json'), 'utf8'));
        const go = name => button(dialog, name).click();
        const back = () => go('News Replay');
        const search = dialog.getByRole('searchbox', { name: 'Search games' });
        await search.fill('DeepSeek');
        assert.ok(await game('US-2025-01-27').isVisible());
        await search.clear();
        await launch('news');
        await go('Malaysia');
        assert.equal(await dialog.locator('[data-game-id^="MY-"]').count(), 5);
        assert.equal(await dialog.locator('[data-game-id^="US-"]').count(), 0);
        await go('All');
        assert.equal(await dialog.locator('[data-game-id]').count(), 21);
        await bounds('News library');
        await screenshot('news-library.png');
        const option = i => dialog.locator('[data-replay-option="' + i + '"]');
        const score = dialog.getByTestId('replay-score');
        const outcome = dialog.getByTestId('replay-outcome');
        for (const [n, c] of news.entries()) {
            await launch(c.id);
            for (const [j, q] of c.questions.entries()) {
                await option(0).waitFor();
                assert.equal(await outcome.count(), Number(j === 3), c.id + ' reveal');
                assert.equal(await score.count(), Number(j > 0), c.id + ' evidence');
                if (j === 1 && n === 0) {
                    const before = await score.innerText();
                    assert.match(before, /21 → 32/);
                    await screenshot('news-evidence.png');
                    await dialog.getByText('How the score works', { exact: false }).click();
                    const slider = dialog.getByRole('slider');
                    await slider.press('End');
                    assert.match(await dialog.locator('output').innerText(), /Hypothetical score · 55/);
                    assert.equal(await score.innerText(), before);
                }
                if (j === 1 && n === 1) {
                    await page.setViewportSize({ width: 375, height: 812 });
                    await bounds('News mobile evidence');
                    await screenshot('news-mobile.png');
                    await page.setViewportSize({ width: 1280, height: 900 });
                }
                const miss = n === 0 && j === 0;
                await option(miss ? (q.answer + 1) % 3 : q.answer).click();
                assert.equal(await option(0).isDisabled(), true);
                if (miss) {
                    await back(); await launch(c.id);
                    assert.ok(await option(0).isDisabled());
                    assert.match(await dialog.getByRole('status').innerText(), /Best answer/);
                }
                await dialog.getByRole('button', { name: /^(Open Market Pulse|Test the evidence|Reveal what happened|See my results)/ }).click();
            }
            await dialog.getByText((n ? 4 : 3) + ' / 4 decisions correct').waitFor();
            assert.equal(await dialog.locator('a[href^="/v10?"]').filter({ hasText: 'Lesson' }).count(), 1);
            assert.ok((await dialog.getByRole('link', { name: /Market Pulse/ }).getAttribute('href')).includes('market=' + c.market));
            assert.equal(await dialog.locator('a[href^="https://"]').count(), c.refs.length);
            if (!n) {
                await dialog.getByRole('button', { name: /^Compare/ }).click();
                await dialog.getByRole('heading', { name: 'Relief reaches Bursa' }).waitFor();
            }
            await back();
        }
        const formats = ['headline', 'clock', 'question', 'rebuild', 'rates', 'benchmark'];
        for (const [f, mode] of formats.entries()) {
            await launch('news-' + mode);
            for (let j = 0; j < 4; j++) {
                if (j === 0) {
                    await page.setViewportSize({ width: 320, height: 800 });
                    await bounds(mode + ' mobile');
                    await screenshot('news-' + mode + '-mobile.png');
                    await page.setViewportSize({ width: 1280, height: 900 });
                    await bounds(mode + ' desktop');
                }
                if (mode === 'headline') {
                    const verdicts = ['KQR', 'RKQ', 'QKR', 'QRK'][j];
                    for (const [i, mark] of [...verdicts].entries()) {
                        const name = { K: 'Keep', Q: 'Qualify', R: 'Reject' }[mark];
                        await dialog.getByTestId('editorial-clause-' + i).getByRole('radio', { name }).check();
                    }
                    await go('Check headline');
                } else if (mode === 'clock') {
                    const order = ['31420', '14032', '24031', '13042'][j];
                    for (const [i, slot] of [...order].entries()) {
                        await dialog.getByTestId(i === 4 ? 'editorial-discard' : 'editorial-clock-' + i).selectOption(slot);
                    }
                    await go('Check timeline');
                } else if (mode === 'question') {
                    const file = [1, 0, 2, 1][j];
                    await dialog.getByTestId('editorial-file-' + file).click();
                    if (!j) {
                        await back(); await launch('news-question');
                        assert.equal(await dialog.getByTestId('editorial-file-0').getAttribute('aria-disabled'), 'true');
                        assert.equal(await dialog.getByTestId('editorial-file-1').getAttribute('aria-pressed'), 'true');
                    }
                    await dialog.getByTestId('editorial-unknown-' + [1, 2, 0, 2][j]).click();
                } else if (mode === 'rebuild') {
                    if (!j) await go('Check score');
                    await dialog.getByRole('slider').fill(String([99, 48, 85, 45][j]));
                    await go('Check score');
                } else if (mode === 'rates') {
                    for (const value of ['1302', '2031', '3201', '1023'][j]) await dialog.locator('[data-news-rate-step="' + value + '"]').click();
                    await dialog.locator('[data-news-rate-evidence="' + [1, 2, 0, 1][j] + '"]').check();
                    await go('Check chain');
                } else {
                    for (const [kind, value] of [['comparison', [1, 2, 0, 1][j]], ['result', [2, 1, 0, 2][j]]]) {
                        await dialog.locator('[data-news-benchmark-' + kind + '="' + value + '"]').check();
                    }
                    await go('Check benchmark');
                }
                await go(j === 3 ? 'See my results →' : 'Next challenge →');
            }
            await dialog.getByText('Challenge complete', { exact: true }).waitFor();
            assert.match(await dialog.innerText(), mode === 'rebuild' ? /First try · 3 \/ 4/ : /First try · 4 \/ 4/);
            if (f < formats.length - 1) await back();
        }
        await library();
        assert.match(await dialog.innerText(), /✓ News analyst/);
        assert.match(await dialog.innerText(), /✓ Evidence editor/);
    });
    await scenario('bakery validation, hint, retry, resume and storage isolation', async () => {
        const before = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => /^signal-learn-v0\.[1-4]-progress$/.test(k))));
        await page.evaluate(() => { localStorage.setItem('signal-v8-theme-v1', 'light'); document.documentElement.setAttribute('data-v8-theme', 'light'); });
        await launch('bakery');
        await screenshot('bakery-light-1280.png');
        for (const [width, height] of [[768, 1024], [375, 812], [320, 800]]) { await page.setViewportSize({ width, height }); await bounds(`bakery ${width}`); if (width === 375) await screenshot('bakery-light-375.png'); }
        await page.setViewportSize({ width: 1280, height: 900 });
        await button(dialog, 'Hint').click();
        assert.match(await dialog.getByRole('status').innerText(), /clue/i);
        await button(dialog, 'Check answer').click();
        assert.match(await dialog.getByRole('status').innerText(), /choose all three/i);
        const pick = async (group, value) => dialog.getByRole('group', { name: group, exact: true }).getByRole('button', { name: value, exact: true }).click();
        await pick('Cash', 'Down'); await pick('Today’s profit', 'Same'); await pick('Bank debt', 'Up');
        await button(dialog, 'Check answer').click();
        assert.match(await dialog.getByRole('status').innerText(), /check cash/i);
        await pick('Cash', 'Up'); await button(dialog, 'Check answer').click();
        assert.match(await dialog.getByRole('status').innerText(), /receipt posted/i);
        await screenshot('bakery-outcome-light-1280.png');
        await page.setViewportSize({ width: 375, height: 812 }); await dialog.getByRole('status').scrollIntoViewIfNeeded(); await screenshot('bakery-outcome-light-375.png');
        await page.setViewportSize({ width: 1280, height: 900 });
        await button(dialog, 'Next receipt').click();
        assert.match(await dialog.innerText(), /Receipt 02 of 04/i);
        await page.waitForFunction(() => JSON.parse(localStorage.getItem('signal-learn-games-v1') || '{}').rounds?.bakery?.index === 1);
        await library(); await dialog.getByRole('button', { name: /Continue · Friday at the Bakery/ }).click();
        assert.match(await dialog.innerText(), /Receipt 02 of 04/i);
        gameActivity = false;
        await page.reload({ waitUntil: 'networkidle' });
        if (!(await dialog.isVisible())) { await button(page, 'All games').click(); await dialog.getByRole('searchbox', { name: 'Search games' }).waitFor(); await dialog.getByRole('button', { name: /Continue · Friday at the Bakery/ }).click(); }
        gameActivity = true;
        assert.match(await dialog.innerText(), /Receipt 02 of 04/i);
        const after = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => /^signal-learn-v0\.[1-4]-progress$/.test(k))));
        assert.deepEqual(after, before, 'game progress must not change other local storage');
        await library();
    });
    await scenario('market desk wrong, hint, correct and dial thresholds', async () => {
        await launch('morning'); await screenshot('desk-light-1280.png');
        for (const [width, height] of [[768, 1024], [375, 812], [320, 800]]) { await page.setViewportSize({ width, height }); await bounds(`desk ${width}`); if (width === 375) await screenshot('desk-light-375.png'); }
        await page.setViewportSize({ width: 1280, height: 900 });
        await button(dialog, 'Hint').click(); assert.match(await dialog.getByRole('status').last().innerText(), /clue/i);
        await answer(0); assert.match(await dialog.getByRole('status').last().innerText(), /try another/i);
        assert.equal(await dialog.getByRole('button', { name: /Next question/ }).count(), 0);
        await answer(1); assert.match(await dialog.getByRole('status').last().innerText(), /exactly right/i);
        await screenshot('desk-outcome-light-1280.png');
        await page.setViewportSize({ width: 375, height: 812 }); await dialog.getByRole('status').last().scrollIntoViewIfNeeded(); await screenshot('desk-outcome-light-375.png');
        await page.setViewportSize({ width: 1280, height: 900 });
        await next(); assert.match(await dialog.innerText(), /Question 2 of 6/i);
        await dialog.getByText('Score dial', { exact: true }).click();
        const slider = dialog.getByRole('slider', { name: 'Signal score' });
        for (const [value, text] of [['64', 'Neutral'], ['65', 'Leaning positive'], ['85', 'Strongly positive']]) {
            await slider.fill(value); assert.match(await dialog.innerText(), new RegExp(text, 'i'));
        }
        assert.match(await dialog.innerText(), /Momentum/); assert.match(await dialog.innerText(), /Contrarian/);
        await library();
    });
    await scenario('all 60 packs open and expose their practice controls', async () => {
        for (const pack of packs) {
            await launch(pack.id);
            const ticket = dialog.getByRole('region', { name: 'Your decision' });
            await ticket.waitFor({ state: 'visible' });
            const lab = dialog.locator('[data-foundation-lab], [data-trading-lab], [data-market-lab]');
            assert.equal(await lab.count(), 1, `practice panel ${pack.id}`);
            assert.ok(await lab.locator('select, input[type="range"]').count() > 0, `practice controls ${pack.id}`);
            const control = lab.locator('select, input[type="range"]').first();
            const info = await control.evaluate(el => ({ tag: el.tagName, value: el.value, max: el.max, options: el.tagName === 'SELECT' ? Array.from(el.options, option => option.value) : [] }));
            if (info.tag === 'SELECT' && info.options.length > 1) {
                const choice = info.options.find(value => value !== info.value);
                await control.selectOption(choice); assert.equal(await control.inputValue(), choice, `practice selection ${pack.id}`);
            } else if (info.tag === 'INPUT' && info.max !== info.value) {
                await control.fill(info.max); assert.equal(await control.inputValue(), info.max, `practice range ${pack.id}`);
            }
            if (pack === packs[0]) await screenshot('practice-1280.png');
            await library();
        }
    });
    await scenario('practice round completion, replay, restart and keyboard focus', async () => {
        const pack = packs[0];
        const data = JSON.parse(await readFile(path.join(cardsDir, `${pack.id}.json`), 'utf8'));
        const trigger = game(pack.id); await trigger.focus(); await page.keyboard.press('Enter');
        await dialog.waitFor({ state: 'visible' });
        for (const card of data.cards) { await answer(card.answer); await next(); }
        assert.match(await dialog.innerText(), /Round complete/i);
        await button(dialog, 'Play this round again').click(); assert.match(await dialog.innerText(), /Question 1 of 4/i);
        await button(dialog, 'Restart').click(); await button(dialog, 'Restart round').click(); assert.match(await dialog.innerText(), /Question 1 of 4/i);
        await library();
        const back = dialog.getByRole('button', { name: /Back to lesson/ });
        await back.focus(); await page.keyboard.press('Enter'); assert.equal(await dialog.isVisible(), false);
        assert.equal(await button(page, 'All games').evaluate(el => document.activeElement === el), true, 'focus returns to library launcher');
    });
    await scenario('lesson value survives launching a game and returning', async () => {
        await page.getByRole('button', { name: 'Valuation foundations v0.1' }).click();
        await page.getByLabel('Valuation foundation modules').getByRole('button', { name: /Earnings per share/ }).click();
        const income = page.locator('label').filter({ hasText: 'Net income' }).locator('input');
        await income.fill('12300');
        const lessonGame = page.getByTestId('lesson-games').getByRole('button', { name: 'Slice the Spotlight' });
        await lessonGame.focus(); await page.keyboard.press('Enter');
        await dialog.waitFor({ state: 'visible' });
        await page.keyboard.press('Escape');
        assert.equal(await dialog.isVisible(), false);
        assert.equal(await income.inputValue(), '12300');
        assert.equal(await lessonGame.evaluate(el => document.activeElement === el), true, 'focus returns to lesson game launcher');
    });
    await scenario('committee priorities, follow-up, decisions and meeting record', async () => {
        await button(page, 'All games').click(); await launch('committee');
        const selects = dialog.locator('select'); assert.equal(await selects.count(), 3);
        for (let i = 0; i < 3; i++) await selects.nth(i).selectOption(String(i));
        await button(dialog, 'What did Harbor spend?').click();
        for (const index of [0, 2, 0, 1, 2, 1]) { await answer(index); await next(); }
        assert.match(await dialog.innerText(), /Meeting record/);
        assert.match(await dialog.innerText(), /Harbor Freight Services/);
        await library(); await page.keyboard.press('Escape');
    });
    await scenario('clear game progress confirmation preserves course progress', async () => {
        const before = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => /^signal-learn-v0\.[1-4]-progress$/.test(k))));
        await button(page, 'All games').click();
        await dialog.getByRole('searchbox', { name: 'Search games' }).waitFor();
        await button(dialog, 'Clear progress').click();
        assert.match(await dialog.innerText(), /Course progress stays intact/);
        await button(dialog, 'Cancel').click();
        assert.ok(await page.evaluate(() => localStorage.getItem('signal-learn-games-v1')));
        await button(dialog, 'Clear progress').click(); await button(dialog, 'Clear all game progress').click();
        await page.waitForFunction(() => localStorage.getItem('signal-learn-games-v1') === null);
        const after = await page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => /^signal-learn-v0\.[1-4]-progress$/.test(k))));
        assert.deepEqual(after, before);
        await page.keyboard.press('Escape');
    });
    await scenario('two tabs retain writes for separate game rounds', async () => {
        const second = await context.newPage(); second.setDefaultTimeout(4000);
        second.on('pageerror', error => problems.push(`second tab page error: ${error.message}`));
        second.on('requestfailed', request => { if (request.failure()?.errorText !== 'net::ERR_ABORTED') problems.push(`second tab request failed: ${request.url()} ${request.failure()?.errorText}`); });
        try {
            await second.goto(url, { waitUntil: 'networkidle' });
            await button(page, 'All games').click(); await dialog.getByRole('searchbox', { name: 'Search games' }).waitFor();
            await button(second, 'All games').click();
            const otherDialog = second.locator('dialog[open]'); await otherDialog.getByRole('searchbox', { name: 'Search games' }).waitFor();
            await game('bakery').click(); await otherDialog.locator('[data-game-id="morning"]').click();
            const firstPick = async (group, value) => dialog.getByRole('group', { name: group, exact: true }).getByRole('button', { name: value, exact: true }).click();
            await firstPick('Cash', 'Up'); await firstPick('Today’s profit', 'Same'); await firstPick('Bank debt', 'Up');
            const otherTicket = otherDialog.getByRole('region', { name: 'Your decision' });
            await Promise.all([
                button(dialog, 'Check answer').click(),
                otherTicket.locator('button[aria-pressed]').filter({ hasNotText: /^Hint$/ }).nth(1).click(),
            ]);
            await dialog.getByRole('status').getByText('Receipt posted!').waitFor();
            await otherTicket.getByText('Exactly right!').waitFor();
            await page.waitForFunction(() => { const b = JSON.parse(localStorage.getItem('signal-learn-games-v1') || '{}'); return b.rounds?.bakery?.solved && b.rounds?.morning?.solved; });
            const book = JSON.parse(await page.evaluate(() => localStorage.getItem('signal-learn-games-v1')));
            assert.equal(book.rounds.bakery.solved, true); assert.equal(book.rounds.morning.solved, true);
            await page.keyboard.press('Escape');
        } finally { await second.close(); }
    });
    for (const mode of ['cold Escape', 'warm Back']) {
        await scenario(`command launch ${mode} focus return`, async () => {
            if (mode.startsWith('cold')) { gameActivity = false; await page.reload({ waitUntil: 'networkidle' }); }
            const trigger = page.getByRole('button', { name: 'Open command palette' });
            await trigger.click();
            const palette = page.getByRole('dialog', { name: 'Signal command palette' });
            await palette.getByPlaceholder('Search commands or local research').fill('Open games');
            await palette.getByRole('option', { name: /Open games/ }).click();
            await dialog.getByRole('searchbox', { name: 'Search games' }).waitFor({ state: 'visible' });
            gameActivity = true;
            if (mode.endsWith('Escape')) await page.keyboard.press('Escape');
            else await dialog.getByRole('button', { name: /Back to lesson/ }).click();
            assert.equal(await dialog.isVisible(), false);
            await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Open command palette', null, { timeout: 1000 }).catch(() => {});
            const active = await page.evaluate(() => ({ tag: document.activeElement?.tagName, label: document.activeElement?.getAttribute('aria-label'), text: document.activeElement?.textContent?.trim().slice(0, 100) }));
            assert.equal(await trigger.evaluate(el => document.activeElement === el), true, `focus returns to command palette trigger; actual ${JSON.stringify(active)}`);
        });
    }
} finally {
    await context.close(); await browser.close();
}
if (problems.length) { console.error(`\n${problems.length} problem(s):\n${problems.join('\n')}`); process.exitCode = 1; }
else console.log('\nPASS no console warnings/errors, page errors, failed or external requests');
