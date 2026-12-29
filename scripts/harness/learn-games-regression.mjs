import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const root = path.resolve('src/lib/learn');
function load(name) {
    const file = path.join(root, name + '.ts');
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
    });
    const exports = {};
    new Function('require', 'exports', outputText)(createRequire(file), exports);
    return exports;
}

const packs = JSON.parse(readFileSync(path.join(root, 'games/packs.json'), 'utf8'));
const cardDir = path.join(root, 'games/cards');
assert.equal(packs.length, 60);
assert.deepEqual(readdirSync(cardDir).sort(), packs.map(p => p.id + '.json').sort());
const topics = course => packs.filter(p => p.course === course).map(p => p.topic);
for (const n of [1, 2, 3, 4]) {
    assert.deepEqual(topics('v0.' + n), load('v0-' + n)['learnModuleIdsV0' + n]);
}
assert.deepEqual(topics('metrics'), load('metric-links').metricLessons.map(m => m.id));
assert.equal(topics('signal').length, 10);
const seen = new Set();
const prompts = new Set();
for (const pack of packs) {
    assert.equal(pack.id, pack.course + '-' + pack.topic);
    const { cards } = JSON.parse(readFileSync(path.join(cardDir, pack.id + '.json'), 'utf8'));
    assert.equal(cards.length, 4);
    for (const [index, card] of cards.entries()) {
        assert.equal(card.id, pack.id + '-' + (index + 1));
        seen.add(card.id);
        prompts.add(card.prompt);
        assert.ok([card.prompt, card.hint, card.explanation, ...card.options].every(s => s.trim().length), card.id);
        assert.equal(card.options.length, 3);
        assert.equal(new Set(card.options).size, 3);
        assert.ok(Number.isInteger(card.answer) && card.options[card.answer], card.id);
    }
}
assert.equal(seen.size, 240);
assert.equal(prompts.size, 240);

const { deskRounds } = load('games/desk');
assert.deepEqual(deskRounds.map(round => round.cards.length), [6, 6, 6]);
for (const { cards } of deskRounds) for (const card of cards) {
    assert.ok(card.options[card.answer] && card.hint && card.notes.every(Boolean));
    assert.equal(card.notes.length, card.options.length);
}
const { emptyRound, gameSizes, parseGameBook, updateGame } = load('games/progress');
const cases = JSON.parse(readFileSync(path.join(root, 'games/news-cases.json'), 'utf8'));
const formats = JSON.parse(readFileSync(path.join(root, 'games/news-challenges.json'), 'utf8'));
assert.equal(cases.length, 15);
assert.equal(formats.length, 6);
assert.equal(gameSizes.size, 86);
const byId = new Map(cases.map(c => [c.id, c]));
const { normalizeV220Vix, getUsV220Weights } = load('../market-score-v220');
const decisions = new Set();
for (const c of cases) {
    assert.equal(c.id, c.market + '-' + c.date);
    assert.ok(byId.has(c.related) && c.id !== c.related);
    assert.ok(c.headline && c.outcome && c.when && c.refs.length >= 2);
    assert.ok(c.cutoff && c.zone && packs.some(p => p.course === c.track && p.topic === c.lesson));
    assert.equal(c.observationSources.length, c.observations.length);
    assert.ok(c.observationSources.every(i => c.refs[i]));
    for (const [name, url] of c.refs) assert.ok(name && new URL(url).protocol === 'https:');
    assert.equal(c.questions.length, 4);
    for (const q of c.questions) {
        assert.ok(q.explanation && q.prompt && q.options[q.answer]);
        assert.equal(new Set(q.options.map(o => o.text)).size, 3);
        assert.ok(q.options.every(o => o.text && o.feedback));
        decisions.add(q.prompt);
    }
    if (c.market === 'US') {
        const [before, close] = c.observations[1][1].split(' → ').map(Number);
        assert.equal(c.weight, getUsV220Weights(close, false).vix);
        assert.equal(c.input, normalizeV220Vix(close));
        assert.equal(c.previous, Math.round(50 + (normalizeV220Vix(before) - 50) * getUsV220Weights(before, false).vix));
    } else {
        const change = parseFloat(c.observations[1][1]);
        assert.equal(c.input, Math.round(Math.min(100, Math.max(0, 50 + change * 12))));
        assert.equal(c.weight, .35);
    }
    assert.equal(c.score, Math.round(c.input * c.weight + (1 - c.weight) * 50));
}
assert.equal(decisions.size, 60);
for (const format of formats) {
    assert.equal(format.sources.length, 4);
    for (const ids of format.sources) assert.ok(ids.length && ids.every(id => byId.has(id)));
}
const restore = rounds => parseGameBook(JSON.stringify({ version: 1, rounds })).rounds;
const first = emptyRound();
for (const invalid of [null, '{', 'null', '{"version":2,"rounds":{}}', 'x'.repeat(64001)]) {
    assert.deepEqual(parseGameBook(invalid), { rounds: {} });
}
assert.deepEqual(restore({
    fake: first, research: { ...first, index: 7 }, morning: { ...first, pick: 3 },
    score: { ...first, missed: [2] }, committee: { ...first, index: 1 },
    bakery: { ...first, pick: 64 }, 'metrics-rsi': { ...first, solved: true }, 'metrics-pe': { ...first, index: 4 },
}), {});
assert.equal(restore({ bakery: { ...first, missed: [3], pick: 63 } }).bakery.pick, 63);
assert.deepEqual(restore({
    'US-2025-04-09': { ...first, index: 2, decisions: [1] },
    'MY-2025-04-10': { ...first, index: 4, best: 4 },
    'news-question': { ...first, solved: true },
}), {});
assert.equal(restore({ 'news-question': { ...first, pick: 2, missed: [0] } })['news-question'].pick, 2);
const replay = cases[0];
const wrong = (replay.questions[0].answer + 1) % 3;
const locked = { ...first, pick: wrong, solved: true, missed: [0], decisions: [wrong] };
assert.deepEqual(restore({ [replay.id]: locked })[replay.id].decisions, [wrong]);
assert.deepEqual(restore({ committee: { ...first, pitch: 0, decisions: [2, 1, 2] } }).committee.decisions, [2, 1, 2]);
let book = updateGame({ rounds: {} }, 'bakery', { ...first, index: 1 });
for (const [id, length] of gameSizes) {
    const extra = id === 'committee' ? { pitch: 1, decisions: [0, 1, 2] }
        : byId.has(id) ? { decisions: byId.get(id).questions.map((q, i) => i ? q.answer : (q.answer + 1) % 3) } : {};
    book = updateGame(book, id, { ...first, ...extra, index: length, missed: [0] });
    assert.equal(restore(book.rounds)[id].best, length - 1);
    book = updateGame(book, id, first, true);
    assert.equal(book.rounds[id].turn, 1);
    assert.equal(book.rounds[id].best, length - 1);
}
assert.equal(Object.keys(restore(book.rounds)).length, 86);
assert.equal(book.rounds.bakery.best, 5);
console.log('Learn games passed. 60 mapped packs, 240 cards, 18 desk questions, 15 news cases, 6 challenges and 86 independent rounds.');
