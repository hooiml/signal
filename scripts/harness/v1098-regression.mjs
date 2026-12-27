import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Children, isValidElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';
import { sensitivityFixture } from '../qa/v1085-fixture.mjs';

const fetched = '2026-02-09T08:00:00Z';
const { load } = isolatedSnapshot();
const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const fileName = 'src/components/v9/V1059ImpliedGrowth.tsx';
const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});
const localRequire = createRequire(import.meta.url);

// Drive the actual component callbacks with local hook slots and a fixed quote clock.
function mount(scenario) {
    const snapshot = parseResearchSnapshotResponse(sensitivityFixture(fetched, scenario));
    const state = [], view = {};
    let index;
    function useState(initial) {
        const slot = index++;
        if (!(slot in state)) state[slot] = typeof initial === 'function' ? initial() : initial;
        return [state[slot], value => { state[slot] = typeof value === 'function' ? value(state[slot]) : value; }];
    }
    new Function('require', 'exports', 'Date', outputText)(id => {
        if (id === 'react') return { useState };
        if (id.endsWith('.module.css')) return { default: {} };
        if (id.startsWith('@/')) return load(`src/${id.slice(2)}.ts`);
        return localRequire(id);
    }, view, { now: () => Date.parse(fetched) });

    function render() {
        index = 0;
        const tree = view.V1059ImpliedGrowth({ snapshot });
        const inputs = [], cells = [];
        let reset, status;
        function visit(node) {
            if (!isValidElement(node)) return;
            const props = node.props;
            if (node.type === 'input') inputs.push(props);
            if (node.type === 'button' && 'aria-pressed' in props) cells.push(props);
            else if (node.type === 'button') reset = props.onClick;
            if (props.role === 'status') status = renderToStaticMarkup(node).replace(/<[^>]+>/g, '');
            Children.forEach(props.children, visit);
        }
        visit(tree);
        return { inputs, cells, reset, status, html: renderToStaticMarkup(tree) };
    }
    return render;
}

function select(render, multiple, years) {
    const cell = render().cells.find(item => item['aria-label'].endsWith(`at ${multiple}× terminal P/E over ${years} years`));
    cell.onClick();
    const next = render();
    assert.deepEqual(next.inputs.map(input => input.value), [String(multiple), String(years)]);
    assert.deepEqual(next.cells.filter(item => item['aria-pressed']).map(item => item['aria-label']), [cell['aria-label']]);
    assert.match(next.html, /10\.00 USD.*100 shares/);
    return next.status;
}

const full = mount('full');
const initial = full();
assert.equal(initial.cells.length, 9);
assert.match(initial.status, /Selected · 15× terminal P\/E · 5 years.*-3\.58% per year.*66\.6667 USD.*from 80 USD.*-35\.53 percentage points/);
assert.match(select(full, 10, 3), /\+7\.72% per year.*rise to 100 USD by year 3.*-18\.27 percentage points.*\+25\.99%/);
assert.match(select(full, 20, 3), /-40\.49 percentage points/);
assert.match(select(full, 10, 5), /-27\.39 percentage points.*\+31\.95%/);
assert.doesNotMatch(select(full, 20, 10), /percentage points/);
full().reset();
assert.equal(full().html, initial.html);

const edit = (index, value) => full().inputs[index].onChange({ target: { value } });
// Subtract before rounding. The two displayed rates alone would give -19.65.
edit(0, '7');
assert.match(full().status, /\+12\.3% per year.*-19\.66 percentage points/);
edit(0, '1');
assert.match(full().status, /\+\d+\.\d+ percentage points/);
edit(0, '12.5');
edit(1, '2');
assert.equal(full().cells.length, 12);
assert.match(full().status, /0% per year.*stay at 80 USD by year 2/);
assert.match(select(full, 12.5, 3), /-25\.99 percentage points/);
for (const [index, invalid] of [[0, ''], [0, '101'], [1, '1.5'], [1, '0'], [1, '11']]) {
    edit(index, invalid);
    assert.match(full().status, /whole number/);
    assert.doesNotMatch(full().html, /<table|Selected ·|Historical net income growth|percentage points/);
    full().reset();
    assert.equal(full().html, initial.html);
}
const short = mount('short');
assert.match(short().status, /No comparable 5-year history/);
assert.doesNotMatch(short().status, /percentage points/);
assert.match(select(short, 15, 3), /-31\.89 percentage points/);
const my = mount('MY')();
assert.match(my.status, /Selected · 15× terminal P\/E · 5 years.*0% per year.*80 MYR.*No comparable 5-year history/);
assert.doesNotMatch(my.html, /USD|percentage points/);
const gap = mount('split-gap')();
assert.match(gap.html, /Scenario unavailable.*Split coverage/);
assert.doesNotMatch(gap.html, /<button|<table|<input/);
console.log('V10.98 passed valuation cell selection, matching history, input validation, reset and US/MY fixtures.');
