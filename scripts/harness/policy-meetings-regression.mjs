import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

// Execute the real modules without network requests or app/database startup.
function load(filename, dependencies = {}) {
    const compiled = { exports: {} };
    const require = (dependency) => {
        assert.ok(Object.hasOwn(dependencies, dependency), `Unexpected dependency: ${dependency}`);
        return dependencies[dependency];
    };
    const code = ts.transpileModule(readFileSync(filename, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    new Function('require', 'module', 'exports', code)(require, compiled, compiled.exports);
    return compiled.exports;
}

const policy = load('src/lib/policy-meetings.ts');
const types = load('src/lib/types/research-calendar.ts');
const listings = load('src/lib/research/listing-identity.ts');
const calendarInput = load('src/lib/research/calendar-input.ts', {
    '../types/research-calendar': types,
    './listing-identity': listings,
});
const usSchedule = load('src/lib/research/us-macro-schedule.ts', {
    './calendar-input': calendarInput,
});
const { parseFomcCalendarHtml, fetchResearchMacroCalendar } = load('src/lib/research/macro-calendar.ts', {
    '../policy-meetings': policy,
    './us-macro-schedule': usSchedule,
});
const us2026 = ['2026-01-28', '2026-03-18', '2026-04-29', '2026-06-17', '2026-07-29', '2026-09-16', '2026-10-28', '2026-12-09'];
const my2026 = ['2026-01-22', '2026-03-05', '2026-05-07', '2026-07-09', '2026-09-03', '2026-11-05'];
const us2027 = ['2027-01-27', '2027-03-17', '2027-04-28', '2027-06-09', '2027-07-28', '2027-09-15', '2027-11-17'];
const my2027 = ['2027-01-21', '2027-03-04', '2027-05-06', '2027-07-08', '2027-09-09', '2027-11-04'];
assert.deepEqual(policy.policyMeetings.US.dates, [...us2026, ...us2027]);
assert.deepEqual(policy.policyMeetings.MY.dates, [...my2026, ...my2027]);
assert.deepEqual(policy.policyMeetings.US.tentativeDates, us2027);
assert.deepEqual(policy.BNM_MPC_SCHEDULE[2027], my2027);
assert.equal(policy.BNM_MPC_SCHEDULE[2028], undefined);
assert.equal(policy.FOMC_DECISION_SCHEDULE[2028], undefined);
for (const market of ['US', 'MY']) {
    const dates = policy.policyMeetings[market].dates;
    assert.deepEqual(dates, [...new Set(dates)].sort());
    const next = (today) => dates.find((date) => date >= today);
    assert.equal(next('2026-12-31'), market === 'US' ? us2027[0] : my2027[0]);
    assert.equal(next('2027-01-01'), market === 'US' ? us2027[0] : my2027[0]);
    assert.equal(next('2028-01-01'), undefined);
}
assert.deepEqual(policy.FOMC_STRATEGY_DATES, ['2027-10-27']);
assert.ok(!policy.policyMeetings.US.dates.includes('2027-10-27'));
assert.ok(!policy.policyMeetings.US.dates.includes('2027-12-08'));

// Representative Fed markup, including the strategy label outside the date cell.
const row = (month, date, extra = '') => `<div class="fomc-meeting__month"><strong>${month}</strong></div><div class="fomc-meeting__date">${date}</div>${extra}`;
const html2026 = `<h4><a>2026 FOMC Meetings</a></h4>${row('December', '8-9*')}`;
const html2027 = `<h4>2027 FOMC Meetings</h4>${row('January', '26-27')}${row('March', '16-17*')}${row('April', '27-28')}${row('June', '8-9*')}${row('July', '27-28')}${row('September', '14-15*')}${row('October', '26-27', '<div>Monetary Policy Strategy Meeting</div>')}${row('November', '16-17*')}`;
const now = new Date('2026-12-09T00:00:00Z');
const parsed = parseFomcCalendarHtml(html2026 + html2027, new Date('2026-12-19T00:00:00Z'));
assert.equal(parsed[0].title, 'FOMC interest-rate decision');
assert.deepEqual(parsed.filter((event) => event.date.startsWith('2027-') && event.title.includes('interest-rate decision')).map((event) => event.date), us2027);
assert.ok(parsed.filter((event) => event.date.startsWith('2027-')).every((event) => event.title.includes('tentative')));
const strategy = parsed.find((event) => event.date === '2027-10-27');
assert.match(strategy.title, /strategy meeting \(tentative\)/);
assert.match(strategy.detail, /no interest-rate decision is scheduled/);
assert.match(parsed.find((event) => event.date === '2027-11-17').detail, /economic projections/);
assert.ok(!parsed.some((event) => event.date === '2027-12-08'));

const inputs = [
    { market: 'US', symbol: 'MSFT', nextReviewAt: null, lastReviewedAt: null, reviewAgeDays: null, earningsWithinDays: null },
    { market: 'MY', symbol: '1155', nextReviewAt: null, lastReviewedAt: null, reviewAgeDays: null, earningsWithinDays: null },
];
const fetcher = (html, fail = false) => async (url) => {
    if (url === policy.FOMC_URL) {
        if (fail) throw new Error('Fixture provider outage');
        return new Response(html);
    }
    if (url === 'https://www.bls.gov/schedule/news_release/bls.ics') return new Response('BEGIN:VCALENDAR\nEND:VCALENDAR');
    if (String(url).startsWith('https://api.data.gov.my/')) return Response.json([]);
    throw new Error(`Unexpected request: ${url}`);
};
const calendar = (date, range, html = html2026 + html2027, fail = false) =>
    fetchResearchMacroCalendar(inputs, range, new Date(date), fetcher(html, fail));
const dates = (result) => result.events.filter((event) => event.category === 'monetary-policy').map((event) => event.date);
const policyWarnings = (result) => result.warnings.filter((warning) => /Federal Reserve|BNM/.test(warning));
const crossing = await fetchResearchMacroCalendar(inputs, 90, now, fetcher(html2026 + html2027));
assert.deepEqual(dates(crossing), ['2026-12-09', '2027-01-21', '2027-01-27', '2027-03-04']);
assert.deepEqual(policyWarnings(crossing), []);
assert.deepEqual(dates(await calendar('2026-12-28T23:59:59Z', 30)), ['2027-01-21', '2027-01-27']);
assert.deepEqual(dates(await calendar('2027-01-01T00:00:00Z', 30)), ['2027-01-21', '2027-01-27']);
assert.deepEqual(dates(await calendar('2027-01-01T00:00:00Z', 90)), ['2027-01-21', '2027-01-27', '2027-03-04', '2027-03-17']);
assert.deepEqual(crossing.events.find((event) => event.market === 'MY').trackedSymbols, ['1155']);
assert.deepEqual(crossing.events.find((event) => event.market === 'US').trackedSymbols, ['MSFT']);
assert.equal(crossing.events.find((event) => event.market === 'MY').sourceUrl, policy.BNM_2027_SCHEDULE_URL);
assert.deepEqual(dates(await calendar('2026-11-05T00:00:00Z', 30)), ['2026-11-05']);
assert.ok(dates(await calendar('2026-12-17T00:00:00Z', 90)).includes('2027-03-17'));
assert.ok(!dates(await calendar('2026-12-16T00:00:00Z', 90)).includes('2027-03-17'));
const strategyRange = await calendar('2027-10-01T00:00:00Z', 30);
assert.deepEqual(dates(strategyRange), ['2027-10-27']);
assert.match(strategyRange.events.find((event) => event.category === 'monetary-policy').title, /strategy meeting/);
const emptyRange = await calendar('2027-02-01T00:00:00Z', 30);
assert.deepEqual(dates(emptyRange), []);
assert.deepEqual(policyWarnings(emptyRange), [], 'No meeting in a covered year is not a missing schedule');
const missing = await calendar('2027-12-31T00:00:00Z', 90);
assert.deepEqual(dates(missing), []);
assert.ok(missing.warnings.includes('BNM MPC dates are not maintained for 2028.'));
assert.ok(missing.warnings.includes('Federal Reserve meeting dates were not found for 2028.'));
const absent = await calendar('2027-01-01T00:00:00Z', 30, html2026);
assert.deepEqual(dates(absent), ['2027-01-21']);
assert.ok(absent.warnings.includes('Federal Reserve meeting dates were not found for 2027.'));
const outage = await calendar('2026-12-31T00:00:00Z', 30, '', true);
assert.deepEqual(dates(outage), ['2027-01-21']);
assert.ok(outage.warnings.includes('Federal Reserve meeting coverage is temporarily unavailable.'));
assert.ok(!outage.warnings.some((warning) => warning.includes('BNM')));
console.log('Policy meeting year-rollover regressions passed.');
