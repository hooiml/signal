import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import ts from 'typescript';

const modules = new Map();
function load(path) {
    const filename = resolve(path);
    if (modules.has(filename)) return modules.get(filename);
    const compiled = { exports: {} };
    const require = (name) => load(resolve(dirname(filename), `${name}.ts`));
    const source = ts.transpileModule(readFileSync(filename, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    new Function('require', 'module', 'exports', source)(require, compiled, compiled.exports);
    modules.set(filename, compiled.exports);
    return compiled.exports;
}

const { fetchResearchMacroCalendar } = load('src/lib/research/macro-calendar.ts');
const { parseBlsReleaseScheduleHtml, parseBeaCalendarIcs, fetchBeaReleaseSchedule } = load('src/lib/research/us-macro-schedule.ts');
const { parseResearchCalendarResponse } = load('src/lib/research/calendar-response.ts');

const makeIcs = (...entries) => ['BEGIN:VCALENDAR', ...entries.flat(), 'END:VCALENDAR'].join('\r\n');
const entry = (title, stamp, extra = []) => ['BEGIN:VEVENT', `SUMMARY:${title}`, `DTSTART${stamp}`, ...extra, 'END:VEVENT'];
const beaFeed = makeIcs(
    entry('GDP (Third Estimate)\\, Industries\\, Corporate Profits\\, State GDP\\, and Sta\r\n te Personal Income, 2nd Quarter 2026', ';VALUE=DATE-TIME:20260930T123000Z'),
    entry('Personal Income and Outlays\\, October 2026', ':20261125T133000Z'),
    entry('GDP (Second Estimate) and Corporate Profits\\, 3rd Quarter 2026', ':20261125T133000Z'),
    entry('GDP (Third Estimate)\\, Industries\\, Corporate Profits\\, State GDP\\, and State Personal Income, 3rd Quarter 2026', ':20261223T133000Z'),
    entry('Personal Income and Outlays\\, November 2026', ':20261223T133000Z'),
    entry('GDP by County and Personal Income by County', ':20261223T133000Z'),
    entry('Personal Income and Outlays\\, Never Released', ':20270120T133000Z', ['STATUS:CANCELLED']),
    entry('GDP (Advance Estimate)\\, 4th Quarter and Year 2026', ':20270128T133000Z'),
    entry('Personal Income and Outlays\\, December 2026', ':20270128T133000Z'),
    entry('Personal Income and Outlays\\, Invalid Date', ':20270230T133000Z'),
);

const jobsHtml = `<table><tr><th>Reference Month</th><th>Release Date</th><th>Release Time</th></tr>
<tr><th scope="row">November 2026</th><td><a>Dec. 04, 2026</a></td><td>08:30&nbsp;AM</td></tr>
<tr><td>December 2026</td><td>Jan. 08, 2027</td><td>8:30 AM</td></tr>
<tr><td>January 2027</td><td>Feb. 30, 2027</td><td>8:30 AM</td></tr>
</table>`;
assert.deepEqual(parseBlsReleaseScheduleHtml(jobsHtml, 'jobs').map(({ date, timeLabel }) => [date, timeLabel]), [
    ['2026-12-04', '08:30 ET'], ['2027-01-08', '08:30 ET'],
]);
const parsedBea = parseBeaCalendarIcs(beaFeed);
assert.equal(parsedBea.length, 7);
assert.match(parsedBea[0].title, /State Personal Income/);
assert.ok(parsedBea.every((event) => event.timeLabel === '08:30 ET'));
assert.equal(parsedBea.find((event) => event.title.startsWith('PCE')).title, 'PCE inflation · Personal Income and Outlays, October 2026');

const partialBsFeed = makeIcs(entry('Employment Situation for December 2026', ';TZID=America/New_York:20270109T083000', ['URL:https://invalid.example/']));
const fetchFixture = ({ blsFeed = '', jobsPage = jobsHtml, beaCalendar = beaFeed } = {}) => async (url) => {
    if (url.endsWith('/bls.ics')) return new Response(blsFeed);
    if (url.endsWith('/empsit.htm')) return new Response(jobsPage);
    if (url.endsWith('/cpi.htm')) return new Response('', { status: 403 });
    if (url.endsWith('/online-calendar-subscription.ics')) return new Response(beaCalendar);
    if (url.startsWith('https://api.data.gov.my/')) return Response.json([]);
    if (url.startsWith('https://www.federalreserve.gov/')) return new Response('', { status: 503 });
    throw new Error(`Unexpected fixture request: ${url}`);
};

const now = new Date('2026-12-19T00:00:00.000Z');
const calendar = (fixture = fetchFixture()) => fetchResearchMacroCalendar([], 30, now, fixture);
const results = await calendar();
const us = (result) => result.events.filter((event) => event.market === 'US');
assert.deepEqual(us(results).map(({ date, indicator, previousDate }) => [date, indicator, previousDate]), [
    ['2026-12-23', 'gdp', '2026-09-30'],
    ['2026-12-23', 'pce', '2026-11-25'],
    ['2027-01-08', 'jobs', '2026-12-04'],
    ['2027-01-13', 'cpi', '2026-12-10'],
]);
assert.ok(results.warnings.some((warning) => /Live BLS Consumer Price Index dates/.test(warning)));
assert.ok(!results.warnings.some((warning) => /Live BLS Employment Situation dates/.test(warning)));
assert.ok(!results.warnings.some((warning) => /BEA/.test(warning)));
assert.deepEqual(us(await calendar(fetchFixture({ blsFeed: partialBsFeed }))).filter((event) => event.indicator === 'jobs').map((event) => event.date), ['2027-01-08']);

const shiftFixture = fetchFixture({ jobsPage: jobsHtml.replace('Jan. 08, 2027', 'Jan. 11, 2027') });
const shifted = us(await calendar(shiftFixture)).filter((event) => event.indicator === 'jobs');
assert.deepEqual(shifted.map((event) => event.date), ['2027-01-11']);

const beaPartial = await fetchBeaReleaseSchedule({ start: '2027-01-01', end: '2027-02-28' }, async () => beaFeed);
assert.equal(beaPartial.warnings.length, 2);
assert.ok(beaPartial.warnings.every((warning) => warning.endsWith('2027-02.')));
const outages = await calendar(fetchFixture({ jobsPage: '', beaCalendar: '<html>Provider error</html>' }));
assert.deepEqual(us(outages).map(({ date }) => date), ['2027-01-08', '2027-01-13']);
assert.ok(outages.warnings.some((warning) => /BEA GDP/.test(warning)));
assert.ok(outages.warnings.some((warning) => /BEA PCE/.test(warning)));
const later = await fetchResearchMacroCalendar([], 30, new Date('2028-01-01T00:00:00Z'), fetchFixture());
assert.equal(us(later).length, 0);
assert.ok(later.warnings.some((warning) => /BLS Consumer Price Index release coverage is unavailable for 2028-01/.test(warning)));

const response = { generatedAt: now.toISOString(), rangeDays: 30, timezone: 'UTC', events: [], macroEvents: results.events, warnings: results.warnings };
assert.deepEqual(parseResearchCalendarResponse({ success: true, data: response }), response);
assert.throws(() => parseResearchCalendarResponse({ success: true, data: { ...response, macroEvents: [{ ...results.events[0], previousDate: '2027-01-10' }] } }), /previous macro release date/);
assert.throws(() => parseResearchCalendarResponse({ success: true, data: { ...response, macroEvents: [{ ...results.events[0], previousDate: '2026-12-20' }] } }), /previous macro release date/);
console.log('U.S. macro schedule passed for live-format parsers, year boundaries, partial outages, prior releases and response validation.');

if (process.argv.includes('--live')) {
    const verifiedFetch = async (url, init) => {
        const result = await fetch(url, init);
        if (url.includes('bls.gov') || url.includes('bea.gov')) console.log(`HTTP ${result.status} ${url}`);
        return result;
    };
    const live = await fetchResearchMacroCalendar([], 30, now, verifiedFetch);
    const releases = us(live).filter((event) => event.indicator);
    assert.deepEqual(releases.map(({ date, indicator, timeLabel, previousDate }) => [date, indicator, timeLabel, previousDate]), [
        ['2026-12-23', 'gdp', '08:30 ET', '2026-09-30'],
        ['2026-12-23', 'pce', '08:30 ET', '2026-11-25'],
        ['2027-01-08', 'jobs', '08:30 ET', '2026-12-04'],
        ['2027-01-13', 'cpi', '08:30 ET', '2026-12-10'],
    ]);
    assert.match(releases.find((event) => event.indicator === 'jobs').sourceUrl, /bls\.gov\/schedule\/news_release\/empsit\.htm$/);
    assert.match(releases.find((event) => event.indicator === 'cpi').sourceUrl, /bls\.gov\/schedule\/news_release\/cpi\.htm$/);
    assert.ok(live.warnings.every((warning) => !/BLS|BEA/.test(warning)));
    console.log('Official source check returned the Dec. 23 BEA and January BLS schedule dates at 08:30 ET.');
}
