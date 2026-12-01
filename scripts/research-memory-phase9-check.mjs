import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createResearchValuationPlan, evaluateResearchValuationPlan, parseResearchValuationPlan, researchValuationSensitivity } from '../src/lib/research/research-valuation-plan.ts';

const draft = createResearchValuationPlan('msft', new Date('2026-08-29T00:00:00.000Z'));
const plan = parseResearchValuationPlan({
    ...draft,
    currentEps: 12,
    years: 5,
    annualDiscountRatePct: 10,
    scenarios: [
        { ...draft.scenarios[0], epsCagrPct: 4, terminalPe: 20 },
        { ...draft.scenarios[1], epsCagrPct: 10, terminalPe: 25 },
        { ...draft.scenarios[2], epsCagrPct: 16, terminalPe: 30 },
    ],
});
const result = evaluateResearchValuationPlan(plan, 420);
assert.equal(result.scenarioResults.length, 3);
assert.ok(result.scenarioResults[0].presentValue < result.scenarioResults[1].presentValue);
assert.ok(result.scenarioResults[1].presentValue < result.scenarioResults[2].presentValue);
assert.ok(Number.isFinite(result.impliedEpsCagrPct));
assert.equal(evaluateResearchValuationPlan({ ...plan, currentEps: null }, 420).scenarioResults.length, 0);
assert.throws(() => parseResearchValuationPlan({ ...plan, annualDiscountRatePct: 60 }), /Discount rate/);

const before = structuredClone(result);
for (const scenario of result.scenarioResults) {
    const table = researchValuationSensitivity(result, scenario.id);
    assert.equal(table.rows[1].values[1], scenario.presentValue);
    assert.deepEqual(table.terminalPes, [-2, 0, 2].map(delta => scenario.terminalPe + delta));
    assert.deepEqual(table.rows.map(row => row.epsCagrPct), [-2, 0, 2].map(delta => scenario.epsCagrPct + delta));
    for (const row of table.rows) {
        const discountedEps = 12 * ((1 + row.epsCagrPct / 100) / 1.1) ** 5;
        row.values.forEach((value, i) => assert.ok(Math.abs(value - discountedEps * table.terminalPes[i]) < 1e-9));
    }
}
assert.deepEqual(result, before);
assert.equal(researchValuationSensitivity(evaluateResearchValuationPlan(draft, 420), 'base'), null);
for (const missing of [null, '', undefined]) {
    assert.throws(() => evaluateResearchValuationPlan({ ...plan, annualDiscountRatePct: missing }, null), /Discount rate/);
    const scenarios = plan.scenarios.map(s => ({ ...s, epsCagrPct: missing }));
    assert.throws(() => evaluateResearchValuationPlan({ ...plan, scenarios }, null), /EPS CAGR/);
}
const edgePlan = { ...plan, currentEps: 2.5, years: 2, annualDiscountRatePct: 0,
    scenarios: plan.scenarios.map(s => ({ ...s, epsCagrPct: -50, terminalPe: 100 })) };
const edge = researchValuationSensitivity(evaluateResearchValuationPlan(edgePlan, null), 'base');
assert.deepEqual(edge.rows[0].values, [null, null, null]);
assert.deepEqual(edge.rows[1].values, [61.25, 62.5, null]);

const [store, route, panel, panelStyles, reviewTools, wrapper] = await Promise.all([
    readFile('src/lib/research/research-valuation-plan-store.ts', 'utf8'),
    readFile('src/app/api/research/valuation-plan/[ticker]/route.ts', 'utf8'),
    readFile('src/components/v9/ResearchValuationReasoningV9.tsx', 'utf8'),
    readFile('src/components/v9/research-valuation-v9.module.css', 'utf8'),
    readFile('src/components/v12/ResearchReviewToolsV12.tsx', 'utf8'),
    readFile('src/components/v7/ResearchIntegratedPageV7.tsx', 'utf8'),
]);
assert.match(store, /CREATE TABLE IF NOT EXISTS research_valuation_plans/);
assert.match(route, /export const GET/);
assert.match(route, /export const POST/);
assert.match(panel, /data-testid="valuation-reasoning-v9"/);
assert.match(panel, /not a fair-value oracle/);
assert.match(panel, /does not infer forward earnings from trailing P\/E/);
assert.match(panel, /Market-implied EPS CAGR/);
assert.match(panelStyles, /\.input\s*\{[^}]*min-height: 44px/);
assert.match(panel, /try \{/);
assert.match(reviewTools, /id: 'valuation'/);
assert.match(reviewTools, /snapshot=\{snapshot\}/);
assert.doesNotMatch(panel, /\/api\/research\/watchlist|\/api\/research\/symbol\//);
assert.doesNotMatch(wrapper, /ResearchValuationDockV9/);
console.log('research-memory phase9 valuation reasoning: ok');
