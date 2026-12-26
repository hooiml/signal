import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const fileName = 'src/components/v9/V10WorkspaceLayout.tsx';
const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React, jsxFactory: 'element' },
});
const key = 'signal-v10-workspace-layouts-v1';
const original = ['market', 'portfolio', 'discover', 'research'];
const first = ['portfolio', 'market', 'discover', 'research'];
const second = ['market', 'portfolio', 'research', 'discover'];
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
        if (readOnly) throw new Error('Storage read-only');
        values.delete(name);
    },
};

// Use the real component callbacks and client snapshot against a fresh tab.
function tab() {
    const window = new EventTarget();
    Object.defineProperty(window, 'localStorage', { get() {
        if (blocked) throw new Error('Storage blocked');
        return storage;
    } });
    const buttons = new Map();
    const widgets = new Map();
    let subscribe;
    const react = { ...React, useSyncExternalStore(listen, read, server) {
        subscribe = listen;
        assert.equal(server(), null);
        return read();
    } };
    function element(tag, props, ...children) {
        if (tag === 'button') buttons.set(props['aria-label'] ?? children.join(''), props);
        if (tag === 'label') widgets.set(children[1], children[0].props);
        return React.createElement(tag, props, ...children);
    }
    const api = {};
    new Function('exports', 'require', 'element', 'window', outputText)(api,
        id => id === 'react' ? react : { default: {} }, element, window);
    function render() {
        buttons.clear();
        widgets.clear();
        return renderToStaticMarkup(React.createElement(api.V10WorkspaceLayout));
    }
    return {
        render,
        hidden(enabled = true) {
            let hidden;
            function Probe() { hidden = api.useHiddenMarketWidgets(enabled); return null; }
            renderToStaticMarkup(React.createElement(Probe));
            return hidden;
        },
        toggle(label) {
            render();
            const input = widgets.get(label);
            assert.ok(input, label);
            input.onChange({ target: { checked: !input.checked } });
        },
        order(enabled = true) {
            let order;
            function Probe() { order = api.useWorkspaceOrder(enabled); return null; }
            renderToStaticMarkup(React.createElement(Probe));
            return order;
        },
        click(name) {
            render();
            assert.ok(buttons.has(name), name);
            buttons.get(name).onClick({ currentTarget: {} });
        },
        listen: callback => subscribe(callback),
        changed: name => window.dispatchEvent(Object.assign(new Event('storage'), { key: name, storageArea: storage })),
    };
}

const editor = tab();
assert.deepEqual(editor.order(), original);
let changes = 0;
const stop = editor.listen(() => changes++);
editor.click('Move Market Pulse up');
editor.click('Move Stock Research down');
assert.equal(values.has(key), false);
editor.click('Move Portfolio up');
assert.equal(changes, 1);
assert.deepEqual(editor.order(), first);
assert.deepEqual(editor.order(false), original);
readOnly = true;
editor.click('Reset layout 1');
assert.deepEqual(editor.order(), original);
assert.match(editor.render(), /role="alert"/);
editor.click('Move Discover down');
assert.deepEqual(editor.order(), second);
assert.deepEqual(tab().order(), first);
readOnly = false;
editor.click('Move Discover up');
assert.doesNotMatch(editor.render(), /role="alert"/);
editor.click('Move Portfolio up');
editor.click('Layout 2');
assert.deepEqual(editor.order(), original);
editor.click('Move Stock Research up');
assert.deepEqual(JSON.parse(values.get(key)), { active: 1, orders: [first, second] });
const reopened = tab();
assert.deepEqual(reopened.order(), second);
reopened.click('Layout 1');
assert.deepEqual(reopened.order(), first);
reopened.click('Reset layout 1');
assert.deepEqual(reopened.order(), original);
reopened.click('Layout 2');
assert.deepEqual(reopened.order(), second);
reopened.click('Reset layout 2');
reopened.click('Layout 1');
assert.deepEqual([...values], [['unrelated', 'unchanged']]);

for (const raw of ['null', '{', 'x'.repeat(513), ...[
    { active: 2, orders: [first, second] },
    { active: 0, orders: [first] },
    { active: 0, orders: [first, ['market', 'market', 'discover', 'research']] },
    { active: 0, orders: [['unknown', ...first.slice(1)], second] },
].map(value => JSON.stringify(value))]) {
    values.set(key, raw);
    assert.deepEqual(editor.order(), original);
    assert.equal(values.get(key), raw);
}

blocked = true;
editor.click('Move Market Pulse down');
assert.deepEqual(editor.order(), first);
assert.match(editor.render(), /role="alert"/);
assert.deepEqual(tab().order(), original);
blocked = false;
changes = 0;
editor.changed('unrelated');
assert.equal(changes, 0);
assert.deepEqual(editor.order(), first);
values.set(key, JSON.stringify({ active: 1, orders: [first, second] }));
editor.changed(key);
assert.deepEqual(editor.order(), second);
assert.doesNotMatch(editor.render(), /role="alert"/);
values.delete(key);
editor.changed(null);
assert.equal(changes, 2);
assert.deepEqual(editor.order(), original);
stop();
editor.changed(key);
assert.equal(changes, 2);

values.set(key, JSON.stringify({ active: 0, orders: [first, original] }));
assert.deepEqual(editor.hidden(), []);
editor.toggle('Next big events');
assert.deepEqual(tab().hidden(), ['events']);
assert.deepEqual(editor.hidden(false), []);
editor.click('Layout 2');
assert.deepEqual(editor.hidden(), []);
editor.toggle('Cross-market checks');
editor.click('Move Stock Research up');
assert.deepEqual(JSON.parse(values.get(key)), { active: 1, orders: [first, second], hidden: [['events'], ['checks']] });
editor.click('Show all widgets');
assert.deepEqual(editor.order(), second);
assert.deepEqual(editor.hidden(), []);
editor.click('Reset layout 2');
editor.click('Layout 1');
assert.deepEqual(editor.hidden(), ['events']);
editor.click('Reset layout 1');
assert.deepEqual([...values], [['unrelated', 'unchanged']]);
for (const hidden of [[['events']], [['events', 'events'], []], [['unknown'], []], [null, []]]) {
    values.set(key, JSON.stringify({ active: 0, orders: [first, second], hidden }));
    assert.deepEqual(editor.hidden(), []);
    assert.deepEqual(editor.order(), first);
}
blocked = true;
editor.toggle('Cross-market checks');
assert.deepEqual(editor.hidden(), ['checks']);
assert.match(editor.render(), /role="alert"/);
assert.deepEqual(tab().hidden(), []);
console.log('PASS V10 layout ordering, widget visibility, slots, reload, reset, validation, tab fallback, storage events and V9 defaults.');
