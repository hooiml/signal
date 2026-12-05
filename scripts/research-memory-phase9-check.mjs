import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createResearchValuationPlan, evaluateResearchValuationPlan, parseResearchValuationPlan, researchValuationSensitivity } from '../src/lib/research/research-valuation-plan.ts';

const draft = createResearchValuationPlan('msft', new Date('2026-08-29T00:00:00.000Z'));
const plan = parseResearchValuationPlan({
    ...draft,
    currentEps: 12,
    epsProvenance: { basis: 'annual', period: 'FY 2025', currency: 'usd', source: 'Annual report, p. 42', capturedAt: '2026-08-01T00:00:00Z' },
    years: 5,
    annualDiscountRatePct: 10,
    scenarios: [
        { ...draft.scenarios[0], epsCagrPct: 4, terminalPe: 20 },
        { ...draft.scenarios[1], epsCagrPct: 10, terminalPe: 25 },
        { ...draft.scenarios[2], epsCagrPct: 16, terminalPe: 30 },
    ],
});
const result = evaluateResearchValuationPlan(plan, 420, 'USD');
assert.equal(result.comparableMarketPrice, 420);
assert.equal(plan.epsProvenance.currency, 'USD');
assert.equal(plan.epsProvenance.capturedAt, '2026-08-01T00:00:00.000Z');
assert.deepEqual(parseResearchValuationPlan(JSON.parse(JSON.stringify(plan))), plan);
assert.equal(result.scenarioResults.length, 3);
assert.ok(result.scenarioResults[0].presentValue < result.scenarioResults[1].presentValue);
assert.ok(result.scenarioResults[1].presentValue < result.scenarioResults[2].presentValue);
assert.ok(Number.isFinite(result.impliedEpsCagrPct));
for (const [basis, period, epsCurrency, quoteCurrency, price] of [
    [null, 'FY 2025', 'USD', 'USD', 420],
    ['annual', null, 'USD', 'USD', 420],
    ['annual', 'FY 2025', null, 'USD', 420],
    ['forward', 'FY 2027', 'MYR', 'USD', 420],
    ['trailing', 'TTM Sep 2026', 'GBp', 'GBP', 420],
    ['normalized', '2023–2025 average', 'USD', null, 420],
    ['annual', 'FY 2025', 'USD', 'USD', Infinity],
]) {
    const edited = { ...plan, epsProvenance: { ...plan.epsProvenance, basis, period, currency: epsCurrency } };
    const incomparable = evaluateResearchValuationPlan(edited, price, quoteCurrency);
    assert.equal(incomparable.comparableMarketPrice, null);
    assert.equal(incomparable.impliedEpsCagrPct, null);
    assert.ok(incomparable.scenarioResults.every(scenario => scenario.gapPct === null));
    assert.equal(researchValuationSensitivity(incomparable, 'base').rows[1].values[1], result.scenarioResults[1].presentValue);
}
for (const basis of ['annual', 'trailing', 'forward', 'normalized']) {
    const edited = { ...plan, epsProvenance: { ...plan.epsProvenance, basis, currency: 'GBp' } };
    assert.equal(evaluateResearchValuationPlan(edited, 420, 'GBp').impliedEpsCagrPct, result.impliedEpsCagrPct);
}
for (const invalid of [{ capturedAt: '2026-02-30T00:00:00Z' }, { capturedAt: '2026-01-01' }, { source: 3 }, { period: 'x'.repeat(121) }, []]) {
    assert.throws(() => parseResearchValuationPlan({ ...plan, epsProvenance: invalid }), /EPS/);
}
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
assert.match(store, /INSERT INTO research_listing_valuation_plans/);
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
