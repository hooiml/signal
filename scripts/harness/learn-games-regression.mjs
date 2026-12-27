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
assert.equal(gameSizes.size, 65);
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
assert.deepEqual(restore({ committee: { ...first, pitch: 0, decisions: [2, 1, 2] } }).committee.decisions, [2, 1, 2]);
let book = updateGame({ rounds: {} }, 'bakery', { ...first, index: 1 });
for (const [id, length] of gameSizes) {
    const extra = id === 'committee' ? { pitch: 1, decisions: [0, 1, 2] } : {};
    book = updateGame(book, id, { ...first, ...extra, index: length, missed: [0] });
    assert.equal(restore(book.rounds)[id].best, length - 1);
    book = updateGame(book, id, first, true);
    assert.equal(book.rounds[id].turn, 1);
    assert.equal(book.rounds[id].best, length - 1);
}
assert.equal(Object.keys(restore(book.rounds)).length, 65);
assert.equal(book.rounds.bakery.best, 5);
console.log('Learn games passed. 60 mapped packs, 240 unique cards, 18 desk cases and 65 independent rounds.');
