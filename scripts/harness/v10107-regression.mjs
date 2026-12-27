import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { isolatedSnapshot } from './research-improvements-regression.mjs';

const { load } = isolatedSnapshot();
function component(name) {
    const fileName = `src/components/v9/${name}.tsx`;
    const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), { fileName, compilerOptions: {
        target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    } });
    const exports = {};
    new Function('require', 'exports', outputText)(id => {
        if (id === 'react') return React;
        if (id === 'react/jsx-runtime') return jsx;
        if (id.endsWith('.css')) return {};
        if (id.startsWith('@/')) return load(`src/${id.slice(2)}.ts`);
        return component(id.slice(2));
    }, exports);
    return exports;
}
const { useV9PriceChartPlot, V9PriceChartLayers } = component('V9PriceChartPlot');

function chart(closes, check, provisional = false) {
    const points = closes.map((close, i) => ({ time: `2026-09-0${i + 1}`, close }));
    function Plot() {
        const plot = useV9PriceChartPlot(points, '3M', undefined, [], {}, null, 225, provisional ? points.at(-1).time : undefined);
        check(plot.drawdown, plot.milestones.map(m => [m.label, m.point.time, m.point.close]));
        return React.createElement('svg', null, React.createElement(V9PriceChartLayers, { plot, range: '3M', gradId: 'test' }));
    }
    return renderToStaticMarkup(React.createElement(Plot));
}

const recovered = chart([90, 100, 75, 99, 100, 125], (drop, marks) => {
    assert.deepEqual(marks, [
        ['Before drop', '2026-09-02', 100], ['Low after drop', '2026-09-03', 75], ['Recovered', '2026-09-05', 100],
    ]);
    assert.equal(drop.percentage, 25);
});
assert.match(recovered, />Before drop<.*>Low after drop</);
assert.doesNotMatch(recovered, />(Peak|Trough)/);
chart([419.91, 390, 500.95], (_, marks) => assert.deepEqual(marks.at(-1), ['Recovered', '2026-09-03', 500.95]));
for (const [closes, provisional] of [[[100, 80, 99]], [[100, 80, 110], true]]) {
    const html = chart(closes, (drop, marks) => {
        assert.equal(drop.recovery, null);
        assert.equal(marks.length, 2);
    }, provisional);
    assert.doesNotMatch(html, /data-drawdown-point="Recovery"/);
}
for (const [closes, provisional] of [[[90, 100, 125]], [[90, 90]], [[90, 100, 75], true]]) {
    const html = chart(closes, (drop, marks) => {
        assert.deepEqual(drop, { kind: 'none' });
        assert.deepEqual(marks, []);
    }, provisional);
    assert.doesNotMatch(html, /data-drawdown-point/);
}
chart([90, 80], drop => assert.equal(drop, null), true);
console.log('V10.107 closing decline labels and recovery passed.');
