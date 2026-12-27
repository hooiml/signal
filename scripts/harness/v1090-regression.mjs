import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { load } from './v1063-fixture.mjs';
import { trendFixture } from './v1077-fixture.mjs';

const { parseResearchSnapshotResponse } = load('src/lib/research/snapshot-input.ts');
const { quarterlyInboxRow, saveQuarterlyQuestion } = load('src/lib/research/v1086-quarterly-questions.ts');
const fetchedAt = '2026-09-12T00:00:00Z';
const now = Date.parse(fetchedAt);
const read = state => parseResearchSnapshotResponse(trendFixture(fetchedAt, state));
const requireModule = createRequire(import.meta.url);
function component(name) {
    const view = {};
    const source = readFileSync('src/components/v9/' + name + '.tsx', 'utf8');
    const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } });
    new Function('require', 'exports', outputText)(id => {
        if (id.startsWith('@/')) return load('src/' + id.slice(2) + '.ts');
        if (id.endsWith('.module.css')) return {};
        if (id.startsWith('./')) return component(id.slice(2));
        return requireModule(id);
    }, view);
    return view;
}
const { V1063Quarterly } = component('V1063Quarterly');
function actions(snapshot, time = now) {
    const markup = renderToStaticMarkup(createElement(V1063Quarterly, { snapshot, now: time, fmtCompact: String }));
    return [...markup.matchAll(/aria-label="Check next quarter · ([^"]+)"/g)].map(match => match[1]);
}
const sales = read();
const margin = read('q4');
assert.deepEqual(actions(sales), ['Sales growth']);
assert.deepEqual(actions(read('partial')), ['Sales growth']);
assert.deepEqual(actions(read('revised')), ['Operating margin']);
assert.deepEqual(actions(margin), ['Operating margin']);
for (const state of ['missing', 'definition', 'ambiguous', 'conflict']) assert.deepEqual(actions(read(state)), [], state);
assert.deepEqual(actions(sales, now + 3 * 86_400_000), []);
const zero = read();
zero.quarterly.current.revenue = zero.quarterly.prior.revenue;
assert.deepEqual(actions(zero), []);
const both = read();
both.quarterly.current.operatingIncome = 0;
assert.deepEqual(actions(both), ['Sales growth', 'Operating margin']);
const unverified = read();
unverified.quote.classification = null;
assert.deepEqual(actions(unverified), []);

const values = new Map();
const store = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
const draft = { text: 'Will sales growth rise or fall?', metric: 'growth', direction: '' };
assert.throws(() => saveQuarterlyQuestion(store, sales, draft, now), /Invalid quarterly question/);
assert.equal(values.size, 0);
const [growth] = saveQuarterlyQuestion(store, sales, { ...draft, direction: 'higher' }, now);
assert.deepEqual(growth.target, { fiscalPeriod: 'Q3', start: '2026-01-01' });
assert.equal(growth.baseline.value, 28);
assert.equal(quarterlyInboxRow(growth, sales, now).result.kind, 'waiting');
const [operating, original] = saveQuarterlyQuestion(store, margin, {
    text: 'Will operating margin fall?', metric: 'margin', direction: 'lower', threshold: 0,
}, now + 1);
assert.deepEqual(original, JSON.parse(JSON.stringify(growth)));
assert.deepEqual(operating.target, { fiscalPeriod: 'Q1', start: '2026-07-01' });
assert.equal(operating.baseline.value, 15); // The margin level, distinct from the +5 pp reversal.
assert.equal(quarterlyInboxRow(operating, margin, now + 1).question.threshold, 0);
console.log('V10.90 reversal actions, evidence gaps, direction, quarterly targets and inbox baselines passed.');
