import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const requireModule = createRequire(import.meta.url);
const ts = requireModule('typescript');
const { createElement } = requireModule('react');
const { renderToStaticMarkup } = requireModule('react-dom/server');

function load(file) {
    const source = readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    });
    const compiled = { exports: {} };
    new Function('require', 'module', 'exports', outputText)(
        id => id.startsWith('@/') ? load(`${id.slice(2)}.ts`) : id.endsWith('.module.css') ? {} : requireModule(id),
        compiled, compiled.exports,
    );
    return compiled.exports;
}

const { V10ScoreRegimeHistory } = load('components/v9/V10ScoreRegimeHistory.tsx');
const point = (day, value, extra) => ({ date: `2026-12-${day}`, value, origin: 'observed', modelVersion: '2.2.0', ...extra });
const render = (points, props) => renderToStaticMarkup(createElement(V10ScoreRegimeHistory, {
    points, mode: 'standard', recalculated: false, missingDates: 0, ...props,
}));
const rowCount = html => html.match(/<li>/g)?.length ?? 0;

const timeline = render([point(10, 39), point(11, 40), point(12, 64), point(13, 65)]);
assert.equal(rowCount(timeline), 3);
assert.match(timeline, /Leaning positive.*Neutral.*last score 64\/100.*11 Dec 2026.*12 Dec 2026.*Leaning negative/);
assert.match(render([point(10, 85)], { mode: 'contrarian' }), /Strongly negative/);
assert.equal(rowCount(render([10, 12, 14, 16, 18].map(day => point(day, 65)))), 4);
assert.doesNotMatch(render([point(10, 65), point(13, 65)]), /last score|11 Dec|12 Dec/);
for (const boundary of [{ breakBefore: true }, { modelVersion: '2.1.0' }, { modelVersion: null },
    { newsEligibilityVersion: 2 }, { origin: 'reconstructed' }, { origin: undefined }]) {
    assert.equal(rowCount(render([point(10, 65), point(11, 65, boundary)])), 2);
}
assert.match(render([point(10, 20, { origin: undefined })]), /Origin unavailable/);
const recalculated = render([
    point(10, 70, { recalculatedV220: { score: 70, missing_inputs: [] } }),
    point(11, 70, { origin: 'reconstructed', recalculatedV220: { score: 70, missing_inputs: ['vix'] } }),
], { recalculated: true, missingDates: 1 });
assert.match(recalculated, /Reconstructed.*Recalculated with v2.2.0.*Partial inputs.*Observed.*1 date has no recalculated score/);
assert.match(render([], { recalculated: true, missingDates: 2 }), /No dated scores.*2 dates have no recalculated score/);
assert.equal(rowCount(render([point(10, NaN), point(11, 101), point(32, 50)])), 0);
console.log('V10 score regime history regression passed');
