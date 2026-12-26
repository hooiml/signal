import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const fileName = 'src/components/v9/v10-chart-view.ts';
const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const key = 'signal-v10-chart-view-v1';
const values = new Map([['unrelated', 'unchanged']]);
let blocked = false;
let readOnly = false;
const storage = {
    getItem: name => values.get(name) ?? null,
    setItem(name, value) {
        if (readOnly) throw new Error('Quota exceeded');
        values.set(name, value);
    },
    removeItem(name) {
        if (readOnly) throw new Error('Read only');
        values.delete(name);
    },
};
function tab() {
    const api = {};
    new Function('exports', 'window', outputText)(api, { get localStorage() {
        if (blocked) throw new Error('Blocked');
        return storage;
    } });
    return api;
}
const defaults = { range: '3M', volume: true, compare: false, remember: false, temporary: false };
const display = { range: '1M', volume: false, compare: true };
const editor = tab();
assert.deepEqual(editor.readChartView(), defaults);
const session = editor.changeChartView(defaults, display);
assert.deepEqual(editor.readChartView(), { ...defaults, ...display });
assert.equal(values.has(key), false);
assert.deepEqual(tab().readChartView(), defaults);
let saved = editor.changeChartView(session, { remember: true, symbol: 'FIX', selectedPeers: ['OTHER'], notes: 'private' });
assert.deepEqual(JSON.parse(values.get(key)), display);
for (const range of ['1W', '1M', '3M', '1Y', '5Y']) {
    saved = editor.changeChartView(saved, { range });
    assert.deepEqual(tab().readChartView(), { ...display, range, remember: true, temporary: false });
}
readOnly = true;
const failed = editor.changeChartView(saved, { volume: true });
assert.deepEqual(editor.readChartView(), { ...saved, volume: true, temporary: true });
assert.deepEqual(tab().readChartView(), saved);
assert.equal(editor.changeChartView(failed, { remember: false }).temporary, true);
readOnly = false;
assert.deepEqual(editor.changeChartView(editor.readChartView(), defaults), defaults);
assert.deepEqual([...values], [['unrelated', 'unchanged']]);
assert.equal(tab().changeChartView(saved, { range: '1Y' }).remember, false, 'respect reset from another tab');
assert.equal(values.has(key), false);
saved = editor.changeChartView(defaults, { ...display, remember: true });
assert.deepEqual(editor.changeChartView(saved, { remember: false }), session);
assert.deepEqual(tab().readChartView(), defaults);
for (const raw of ['{', 'null', ' '.repeat(129) + JSON.stringify(display),
    ...[{ range: 'FIX' }, { volume: 'yes' }, { compare: ['FIX'] }].map(patch => JSON.stringify({ ...display, ...patch }))]) {
    values.set(key, raw);
    assert.deepEqual(tab().readChartView(), defaults);
    assert.equal(values.get(key), raw);
}
blocked = true;
const privateTab = tab();
assert.deepEqual(privateTab.readChartView(), defaults);
privateTab.changeChartView(defaults, { ...display, remember: true });
assert.deepEqual(privateTab.readChartView(), { ...display, remember: true, temporary: true });
assert.deepEqual(tab().readChartView(), defaults);
console.log('PASS V10 chart opt-in, allowed fields, reload, opt-out, reset, validation and blocked storage.');
