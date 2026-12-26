import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { researchReadFixture } from './research-read-fixture.mjs';

const { load } = researchReadFixture();
const { briefThesisChecks, briefOpeningMoves } = load('src/components/v9/brief-review.ts');
const { V9Navigation, workspaceHref } = load('src/components/v9/v9-navigation.ts');
const { createResearchRecord } = load('src/lib/research/records.ts');
const { parseResearchQuoteBatchResponse } = load('src/lib/research/snapshot-input.ts');
const { earningsEvent } = load('src/lib/research/earnings-ticket.ts');
const { parseResearchAlertsResponse } = load('src/lib/research/alert-response.ts');
const require = createRequire(import.meta.url);
const fileName = 'src/components/v9/BriefAttention.tsx';
const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), { fileName, compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
} });
const component = {};
new Function('require', 'exports', outputText)(id => {
    if (id.endsWith('.module.css')) return {};
    if (id.startsWith('@/')) return load('src/' + id.slice(2) + '.ts');
    if (id.startsWith('./')) return load('src/components/v9/' + id.slice(2) + '.ts');
    return require(id);
}, component);

const now = new Date();
const generatedAt = now.toISOString();
const date = offset => new Date(now.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
const rule = { id: 'low', enabled: true, purpose: 'thesis-invalidation', metric: 'price', operator: 'below', threshold: 100 };
const base = createResearchRecord({ symbol: 'TEST', companyName: 'Fixture', market: 'US', saveOnly: true });
const owner = { ...base, decisionJournal: { ...base.decisionJournal, nextReviewAt: date(-1) },
    monitoringRules: { ...base.monitoringRules, structuredTriggers: { rules: [rule] } } };
const gap = { closeDate: date(-1), close: 100, openDate: date(0), open: 95 };
const quote = { name: 'Fixture', price: 98, currency: 'USD', dailyChangePercent: 12, observedAt: generatedAt, openingGap: gap };
function batch(input) {
    const results = parseResearchQuoteBatchResponse({ success: true, data: { fetchedAt: generatedAt,
        items: [{ success: true, data: { market: 'US', symbol: 'TEST', providerSymbol: 'TEST', quote: input, fetchedAt: generatedAt } }] } });
    return { status: 'ready', quotes: new Map([['US:TEST', results[0].data.quote]]) };
}
const quotes = batch(quote);
assert.equal(briefOpeningMoves([base], quotes, date(4)).moves.length, 1);
assert.equal(briefOpeningMoves([base], quotes, date(5)).covered, 0);
assert.equal(briefOpeningMoves([base], batch({ ...quote, openingGap: { ...gap, open: 100 } }), date(0)).moves.length, 0);
for (const invalid of [{ observedAt: null }, { currency: null }, { openingGap: undefined },
    { openingGap: { ...gap, close: 0 } }, { openingGap: { ...gap, openDate: date(1) } }]) {
    assert.equal(briefOpeningMoves([base], batch({ ...quote, ...invalid }), date(0)).covered, 0);
}

const trigger = { symbol: 'TEST', market: 'US', rule, status: 'matched', severity: 'risk', title: 'Thesis invalidation review',
    detail: 'Price below 100 USD', observed: { value: 98, label: '98 USD', source: 'Fixture', observedAt: date(0), freshness: 'current' } };
const waiting = { ...trigger, status: 'not-matched', observed: { ...trigger.observed, value: 102 } };
const scan = (...rows) => parseResearchAlertsResponse({ success: true, data: {
    generatedAt, monitoredCount: 1, alerts: [], warnings: [], triggerCoverage: rows,
} }, 1);
const prior = row => briefThesisChecks([owner], { ...scan(row), generatedAt: date(0) + 'T09:00:00Z' }, null).check;
const compare = (previous, ...rows) => briefThesisChecks([owner], { ...scan(...rows), generatedAt: date(0) + 'T10:00:00Z' }, previous);
assert.match(compare(prior(waiting), trigger).highlights[0].details[0], /^Newly matched/);
assert.match(compare(prior(trigger), trigger).highlights[0].details[0], /^Still matched/);
assert.match(compare(prior(trigger), waiting).highlights[0].details[0], /^No longer matched/);
assert.equal(compare(prior(waiting), waiting).highlights.length, 0);
assert.equal(compare(prior(waiting), trigger).check.size, 1);
const secondRule = { ...rule, id: 'lower', threshold: 90 };
const twoRules = { ...owner, monitoringRules: { structuredTriggers: { rules: [rule, secondRule] } } };
const twoMatches = briefThesisChecks([twoRules], scan(trigger, { ...trigger, rule: secondRule,
    observed: { ...trigger.observed, value: 85 }, detail: 'Price below 90 USD' }), null);
assert.equal(twoMatches.highlights.length, 1);
assert.equal(twoMatches.highlights[0].details.length, 2);
for (const rows of [[], [waiting, waiting], [{ ...waiting, status: 'unavailable' }], [{ ...waiting, market: 'MY' }],
    [{ ...waiting, rule: { ...rule, threshold: 101 } }], [{ ...trigger, observed: null }],
    [{ ...trigger, observed: { ...trigger.observed, observedAt: date(-5) } }],
    [{ ...trigger, observed: { ...trigger.observed, observedAt: date(1) } }]]) {
    const result = compare(prior(trigger), ...rows);
    assert.equal(result.highlights.length, 0);
    assert.ok(result.incomplete);
    const later = briefThesisChecks([owner], { ...scan(waiting), generatedAt: date(0) + 'T11:00:00Z' }, result.check);
    assert.match(later.highlights[0]?.details[0] ?? '', /^No longer matched/, 'invalid coverage preserves the last valid match');
}
const failed = briefThesisChecks([owner], null, prior(trigger));
assert.equal(failed.highlights.length, 0);
assert.match(compare(failed.check, waiting).highlights[0].details[0], /^No longer matched/);
const partial = briefThesisChecks([twoRules], { ...scan(waiting), generatedAt: date(0) + 'T10:00:00Z' },
    briefThesisChecks([twoRules], { ...scan(trigger, { ...trigger, rule: secondRule }), generatedAt: date(0) + 'T09:00:00Z' }, null).check);
const recovered = briefThesisChecks([twoRules], { ...scan(trigger, { ...waiting, rule: secondRule }), generatedAt: date(0) + 'T11:00:00Z' }, partial.check);
assert.match(recovered.highlights[0].details[0], /^Newly matched/);
assert.match(recovered.highlights[0].details[1], /^No longer matched/);
const changed = { ...owner, monitoringRules: { structuredTriggers: { rules: [{ ...rule, threshold: 101 }] } } };
const reset = briefThesisChecks([changed], null, prior(trigger));
assert.equal(compare(reset.check, waiting).highlights.length, 0, 'changing the saved rule drops the old comparison');

const event = earningsEvent(base, { date: date(2), timing: 'after-hours', source: 'Nasdaq earnings calendar',
    fiscalQuarterEnding: 'Sep 2026', epsForecast: '1.25' }, date(0), date(30));
const earnings = { generatedAt, rangeDays: 30, events: [event], warnings: [] };
function render({ access = 'owner', market = 'US', data = scan(trigger), calendar = earnings, quoteBatch = quotes, v10 = true } = {}) {
    const saved = [{ ...owner, market }];
    const href = (view, params) => workspaceHref(view, { market, mode: 'standard', enableSocial: false }, params, v10 ? '/v10' : '/v9');
    return renderToStaticMarkup(createElement(V9Navigation.Provider, { value: href }, createElement(component.BriefAttention, {
        day, utcDay: date(0), market, access, records: saved, quoteBatch: v10 ? quoteBatch : undefined,
        alerts: { status: data ? 'ready' : 'idle', data, monitoredCount: 1, sortedAlerts: [],
            matchedTriggers: data?.triggerCoverage.filter(row => row.status === 'matched') ?? [], scan: assert.fail },
        evidence: { saved, reviews: new Map(), filings: {}, calendar: { data: calendar } },
    })));
}
const html = render();
assert.match(html, /4 highlights/);
assert.match(html, /Show 1 more highlight/);
assert.match(html, /Matched · Price below 100 USD/);
assert.doesNotMatch(html, /Newly matched|Overnight gap down/);
assert.match(html, /In 2 days · after close · Fiscal quarter Sep 2026 · EPS forecast 1.25/);
assert.match(html, /Review overdue/);
for (const tab of ['monitoring', 'review']) assert.ok(html.includes('ticker=TEST&amp;tab=' + tab));
assert.ok(html.includes('discover=calendar&amp;calendarDate=' + date(2)));
const guest = render({ access: 'guest' });
assert.match(guest, /Overnight gap down 5.00%/);
assert.match(guest, /ticker=TEST&amp;tab=overview#research-price-chart/);
assert.doesNotMatch(guest, /monitoring|Review overdue|thesis|12%/i);
assert.doesNotMatch(render({ access: 'unavailable' }), /TEST|Overnight gap|Review overdue|Price below/);
assert.doesNotMatch(render({ calendar: { ...earnings, events: [{ ...event, sourceDate: date(7), displayDate: date(7) }] } }),
    /Estimated earnings/);
assert.doesNotMatch(render({ market: 'MY' }), /Overnight gap down|Estimated earnings|Price below/);
assert.doesNotMatch(render({ v10: false }), /Overnight gap|after close|Review thesis rules/);
assert.match(render({ data: null }), /Check alerts to review thesis rules/);
assert.match(render({ quoteBatch: { status: 'error' } }), /Overnight gaps unavailable/);
const stale = date(-1) + 'T00:00:00Z';
const expired = render({ data: { ...scan(trigger), generatedAt: stale }, calendar: { ...earnings, generatedAt: stale } });
assert.doesNotMatch(expired, /Price below|Estimated earnings/);
assert.match(expired, /Alert check out of date/);
assert.match(expired, /Earnings unavailable or out of date/);
console.log('Daily Brief passed for dated opening gaps, reviews, thesis comparisons, earnings, direct links, stale inputs and guest isolation.');
