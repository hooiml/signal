import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const compiled = { exports: {} };
const source = readFileSync('src/lib/signal-config.ts', 'utf8');
new Function('module', 'exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(compiled, compiled.exports);
const { clearSignalConfig, readSignalConfig, writeSignalConfig, DEFAULT_SIGNAL_CONFIG, SIGNAL_CONFIG_CHANGE_EVENT, SIGNAL_CONFIG_KEY } = compiled.exports;
const values = new Map();
let writes = 0;
let blockRead = false;
let blockWrite = false;
let blockRemove = false;
globalThis.window = new EventTarget();
window.localStorage = {
    getItem: key => { if (blockRead) throw new Error('blocked'); return values.get(key) ?? null; },
    setItem: (key, value) => { if (blockWrite) throw new Error('quota'); writes++; values.set(key, value); },
    removeItem: key => { if (blockRemove) throw new Error('blocked'); values.delete(key); },
};
const changes = [];
window.addEventListener(SIGNAL_CONFIG_CHANGE_EVENT, () => changes.push(readSignalConfig().config));
assert.deepEqual(readSignalConfig(), { config: DEFAULT_SIGNAL_CONFIG, error: '' });
assert.equal(writes, 0);
for (const raw of ['', '{bad', 'null', '[]', '{"market":"GB","mode":"standard","enableSocial":true}', '{"market":"MY","mode":"contrarian","enableSocial":"false"}', '{"market":"MY","mode":"contrarian","enableSocial":false,"extra":1}']) {
    values.set(SIGNAL_CONFIG_KEY, raw);
    assert.ok(readSignalConfig().error);
    assert.equal(values.get(SIGNAL_CONFIG_KEY), raw, 'invalid storage survives reading');
}
blockRead = true;
assert.deepEqual(readSignalConfig().config, DEFAULT_SIGNAL_CONFIG);
assert.match(readSignalConfig().error, /Could not read/);
blockRead = false;
assert.equal(writes, 0, 'reads never persist a fallback');
const saved = { mode: 'contrarian', market: 'MY', enableSocial: false };
writeSignalConfig(saved);
assert.equal(values.get(SIGNAL_CONFIG_KEY), JSON.stringify(saved), 'legacy key and shape stay exact');
assert.deepEqual(readSignalConfig(), { config: saved, error: '' });
blockWrite = true;
assert.throws(() => writeSignalConfig(DEFAULT_SIGNAL_CONFIG), /Could not save/);
assert.deepEqual(readSignalConfig().config, saved, 'failed save preserves prior defaults');
blockWrite = false;
assert.throws(() => writeSignalConfig({ ...saved, market: 'GB' }), /valid market/);
assert.equal(writes, 1);
assert.deepEqual(changes, [saved], 'only successful saves notify observers');
values.set('unrelated', 'fixture');
blockRemove = true;
assert.throws(clearSignalConfig, /blocked/);
assert.deepEqual(readSignalConfig().config, saved, 'failed clear preserves prior defaults');
assert.deepEqual(changes, [saved]);
blockRemove = false;
clearSignalConfig();
assert.equal(values.has(SIGNAL_CONFIG_KEY), false);
assert.equal(values.get('unrelated'), 'fixture');
assert.deepEqual(changes, [saved, DEFAULT_SIGNAL_CONFIG], 'successful clear notifies observers after removing defaults');
const { readNewsDefault, NEWS_DEFAULT_KEY } = compiled.exports;
assert.equal(readNewsDefault(false), false);
writeSignalConfig(saved, true);
assert.equal(readNewsDefault(false), true);
assert.deepEqual(readSignalConfig().config, saved);
const originalSet = window.localStorage.setItem;
window.localStorage.setItem = (key, value) => {
    if (key === SIGNAL_CONFIG_KEY) throw new Error('quota');
    originalSet(key, value);
};
assert.throws(() => writeSignalConfig(DEFAULT_SIGNAL_CONFIG, false), /Could not save/);
assert.equal(readNewsDefault(false), true, 'A failed US default write restores the Malaysia choice');
window.localStorage.setItem = originalSet;
clearSignalConfig();
assert.equal(values.has(NEWS_DEFAULT_KEY), false);
console.log('V8 settings regression passed: validated writes, legacy format, isolated clear, change notifications, corrupt and blocked storage preservation');
