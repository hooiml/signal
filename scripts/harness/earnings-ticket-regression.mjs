import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import { isEarningsCalendarRead } from '../qa-earnings-calendar-fixture.mjs';

// Run the actual public route and service boundaries with isolated provider responses.
const modules = new Map();
const days = new Map();
const weeks = new Map();
function load(file) {
    const absolute = path.resolve(file);
    if (modules.has(absolute)) return modules.get(absolute).exports;
    const compiled = { exports: {} };
    modules.set(absolute, compiled);
    const code = ts.transpileModule(readFileSync(absolute, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const require = id => {
        if (id === 'next/server') return createRequire(absolute)(id);
        if (id === 'next/cache') return { unstable_cache: (read, [key], options) => async (...args) => {
            assert.equal(options.revalidate, 21600);
            assert.equal(args.length, 1);
            const [date] = args;
            assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
            const cache = key.startsWith('fizland-') ? weeks : days;
            if (!cache.has(date)) cache.set(date, JSON.stringify(await read(date)));
            return JSON.parse(cache.get(date));
        } };
        assert.ok(id.startsWith('.') || id.startsWith('@/'), `Unexpected dependency: ${id}`);
        const resolved = id.startsWith('@/') ? path.resolve('src', id.slice(2)) : path.resolve(path.dirname(absolute), id);
        return load(`${resolved}.ts`);
    };
    new Function('require', 'module', 'exports', code)(require, compiled, compiled.exports);
    return compiled.exports;
}

const { buildResearchCalendar, getResearchCalendar } = load('src/lib/research/calendar.ts');
const { parseResearchCalendarInputs, parseResearchCalendarQuery } = load('src/lib/research/calendar-input.ts');
const { parseResearchCalendarResponse } = load('src/lib/research/calendar-response.ts');
const { applyDiscoveryEarnings, calendarEarnings, canReuseEarnings, scanEarnings } = load('src/lib/research/discovery-earnings.ts');
const { buildResearchCalendarRequest } = load('src/lib/research/calendar-request.ts');
const { calendarDownloadEvents, serializeResearchCalendar } = load('src/lib/research/calendar-export.ts');
const { createResearchRecord } = load('src/lib/research/records.ts');
const { fetchUpcomingCatalysts, EARNINGS_COVERAGE_PARTIAL_WARNING } = load('src/lib/research/catalysts.ts');
const { POST } = load('src/app/api/research/calendar/route.ts');
const { parseEarningsCalendarTarget, earningsCalendarInput, earningsCalendarWindow, earningsTicketContext,
    nextEarningsEvent, earningsTimingLabel, reviewDateAfterEarnings } = load('src/lib/research/earnings-ticket.ts');
const now = new Date('2026-10-28T12:00:00.000Z');
const identity = (symbol = 'AAPL', market = 'US') => ({
    symbol, market, nextReviewAt: null, lastReviewedAt: null, reviewAgeDays: null, earningsWithinDays: 30,
});
const catalyst = (date = '2026-10-29', timing = 'pre-market') => ({
    date, type: 'earnings', timing, fiscalQuarterEnding: 'Sep/2026', epsForecast: '1.50', source: 'Nasdaq earnings calendar',
});
const query = parseResearchCalendarQuery(new URLSearchParams('range=30&market=US&ticker=AAPL&type=earnings'));
const inputs = parseResearchCalendarInputs([identity()]);
const fixtureRequest = (body = inputs, suffix = '') => ({ url: () => `http://127.0.0.1:3113/api/research/calendar?range=30&type=earnings&market=US&ticker=AAPL${suffix}`, method: () => 'POST', postDataJSON: () => body });
assert.equal(isEarningsCalendarRead(fixtureRequest()), true);
assert.throws(() => isEarningsCalendarRead(fixtureRequest([{ ...identity(), notes: 'private' }])));
assert.throws(() => isEarningsCalendarRead(fixtureRequest([{ ...identity(), lastReviewedAt: '2026-10-20' }])));
assert.throws(() => isEarningsCalendarRead(fixtureRequest(inputs, '&extra=value')));
assert.equal(isEarningsCalendarRead({ ...fixtureRequest(), method: () => 'PATCH' }), false);
assert.deepEqual(earningsCalendarInput('AAPL', 'US'), inputs);
assert.equal(parseEarningsCalendarTarget('AAPL', 'US', '2026-02-30'), undefined);
assert.equal(parseEarningsCalendarTarget('AAPL<script>', 'US', '2026-10-29'), undefined);
assert.equal(parseEarningsCalendarTarget('AAPL', 'UK', '2026-10-29'), undefined);
assert.deepEqual(parseEarningsCalendarTarget('5347', 'MY', '2026-10-29'), { symbol: '5347', market: 'MY', date: '2026-10-29' });
assert.equal(earningsTimingLabel(undefined), 'time not supplied');
let macroCalls = 0;
let requestedSymbols;
const fetcher = async (symbols, range, date) => {
    requestedSymbols = symbols;
    assert.equal(range, 30);
    assert.equal(date, now);
    return { coverage: 'complete', catalysts: new Map([['AAPL', catalyst()], ['MSFT', catalyst()]]) };
};
const macroFetcher = async () => { macroCalls += 1; return { events: [], warnings: ['Macro fixture'] }; };
const result = await getResearchCalendar([...inputs, identity('MSFT')], query, now, fetcher, macroFetcher);
assert.deepEqual(requestedSymbols, ['AAPL'], 'An earnings ticket only requests its selected US symbol.');
assert.equal(macroCalls, 0, 'An earnings-only read skips all macro work.');
assert.deepEqual(result.events.map(event => event.symbol), ['AAPL']);
assert.equal(result.events[0].earningsTiming, 'pre-market');
assert.equal(earningsTicketContext(result.events[0].detail), 'Fiscal quarter Sep/2026 · EPS forecast 1.50');
assert.equal(earningsTicketContext('After market close · EPS forecast 0'), 'EPS forecast 0');
assert.equal(earningsTicketContext('Timing not supplied · EPS forecast ($0.25)'), 'EPS forecast ($0.25)');
assert.equal(earningsTicketContext('Before market open · Fiscal quarter Dec/2026'), 'Fiscal quarter Dec/2026');
assert.equal(earningsTicketContext('Timing not supplied'), '');
assert.equal(earningsTicketContext('Unknown detail'), '');
assert.deepEqual(earningsCalendarWindow({ generatedAt: '2026-12-26T23:59:59.000Z', rangeDays: 30 }),
    { start: '2026-12-26', end: '2027-01-25' });
const lastDay = { ...result.events[0], sourceDate: '2026-11-27', displayDate: '2026-11-27' };
assert.equal(nextEarningsEvent({ ...result, events: [lastDay] }, 'AAPL', 'US', '2026-10-28'), lastDay,
    'The final UTC date shown in the ticket window is included.');
assert.equal(nextEarningsEvent(result, 'AAPL', 'US', '2026-10-28').displayDate, '2026-10-29');
assert.equal(reviewDateAfterEarnings('2026-10-30'), '2026-10-31', 'Friday earnings schedule the Saturday UTC calendar date.');
assert.equal(reviewDateAfterEarnings('2028-02-28'), '2028-02-29', 'The preset includes leap day.');
assert.equal(reviewDateAfterEarnings('2028-02-29'), '2028-03-01', 'The preset crosses the end of a leap month.');
assert.equal(reviewDateAfterEarnings('2026-12-31'), '2027-01-01', 'The preset crosses the end of a UTC year.');
assert.equal(nextEarningsEvent(result, 'AAPL', 'US', '2026-10-30'), null, 'Past dates cannot become upcoming tickets.');
assert.throws(() => nextEarningsEvent(result, 'MSFT', 'US', '2026-10-28'), /selected security/);
assert.throws(() => nextEarningsEvent(result, 'AAPL', 'MY', '2026-10-28'), /selected security/);
assert.throws(() => nextEarningsEvent({ ...result, warnings: ['Unavailable'] }, 'AAPL', 'US', '2026-10-28'), /unavailable/);
assert.equal(nextEarningsEvent({ ...result, warnings: [EARNINGS_COVERAGE_PARTIAL_WARNING] }, 'AAPL', 'US', '2026-10-28').displayDate, '2026-10-29');
assert.throws(() => nextEarningsEvent({ ...result, events: [], warnings: [EARNINGS_COVERAGE_PARTIAL_WARNING] }, 'AAPL', 'US', '2026-10-28'), /partial/);
assert.equal(nextEarningsEvent({ ...result, events: [{ ...result.events[0], sourceDate: '2026-12-01', displayDate: '2026-12-01' }] }, 'AAPL', 'US', '2026-10-28'), null, 'Out-of-window dates are withheld.');
assert.deepEqual(result.macroEvents, []);
assert.deepEqual(result.warnings, []);
assert.equal(inputs[0].lastReviewedAt, null, 'Reading an unsaved identity does not manufacture a review.');

await getResearchCalendar(inputs, { ...query, type: 'ALL' }, now, fetcher, macroFetcher);
assert.equal(macroCalls, 1, 'The existing ALL workflow retains macro work.');
let usCalls = 0;
const myResult = await getResearchCalendar([identity('AAPL', 'MY')], { ...query, market: 'MY' }, now,
    async () => { usCalls += 1; return { coverage: 'complete', catalysts: new Map([['AAPL', catalyst()]]) }; }, macroFetcher);
assert.equal(usCalls, 0, 'Malaysia does not request US Nasdaq coverage.');
assert.deepEqual(myResult.events, []);
const joined = buildResearchCalendar({
    inputs: [identity(), identity('AAPL', 'MY'), identity('MYONLY', 'MY')],
    catalysts: [{ symbol: 'AAPL', ...catalyst() }, { symbol: 'MYONLY', ...catalyst() }],
    macroEvents: [], now, rangeDays: 30,
});
assert.deepEqual(joined.events.map(event => [event.symbol, event.market]), [['AAPL', 'US']], 'A same-symbol MY row cannot acquire US earnings.');

// Exercise the same source-date projection used by the download with a real Calendar result.
const exportResult = buildResearchCalendar({
    inputs: ['MY', 'US'].map(market => ({
        ...identity('DUAL', market), nextReviewAt: '2026-10-25', lastReviewedAt: '2026-09-01', reviewAgeDays: 30,
    })),
    catalysts: [{ symbol: 'DUAL', ...catalyst('2026-12-15') }], macroEvents: [], now, rangeDays: 90,
});
const downloadEvents = calendarDownloadEvents(exportResult.events, '2026-10-28', '2027-01-26');
assert.deepEqual(downloadEvents.map(({ market, type }) => [market, type]), [['MY', 'review'], ['US', 'review'], ['US', 'earnings']]);
assert.equal(calendarDownloadEvents(exportResult.events, '2026-10-28', '2026-11-27').length, 2);
const detail = 'Before market open, fiscal; ' + '東京📅'.repeat(20) + '\\\r\nSTATUS:CONFIRMED\u0000';
const file = serializeResearchCalendar(downloadEvents.map(event => event.type === 'earnings' ? { ...event, detail } : event),
    'Partial, saved listings', now.toISOString());
assert.ok(file.endsWith('END:VCALENDAR\r\n'));
assert.doesNotMatch(file.replaceAll('\r\n', ''), /[\r\n]/);
for (const line of file.split('\r\n')) {
    assert.ok(Buffer.byteLength(line, 'utf8') <= 75);
    assert.equal(Buffer.from(line, 'utf8').toString('utf8'), line, 'A fold must not split a Unicode character.');
}
const unfolded = file.replaceAll('\r\n ', '');
const properties = unfolded.split('\r\n');
assert.ok(properties.includes('X-SIGNAL-COVERAGE:Partial\\, saved listings'));
assert.equal(properties.filter(line => line === 'DTSTART;VALUE=DATE:20261025').length, 2);
assert.equal(properties.filter(line => line === 'DURATION:P1D').length, 3);
assert.equal(properties.filter(line => line === 'DTSTAMP:20261028T120000Z').length, 3);
assert.ok(properties.includes('DTSTART;VALUE=DATE:20261215'));
assert.equal(properties.filter(line => line === 'STATUS:TENTATIVE').length, 1);
assert.ok(!properties.includes('STATUS:CONFIRMED') && !file.includes('\u0000'));
assert.ok(properties.includes('DESCRIPTION:Nasdaq earnings calendar\\nEstimated date\\, unconfirmed by issuer.\\nBefore market open\\, fiscal\\; ' +
    '東京📅'.repeat(20) + '\\\\\\nSTATUS:CONFIRMED'));
const uids = properties.filter(line => line.startsWith('UID:'));
assert.equal(new Set(uids).size, downloadEvents.length);
const later = serializeResearchCalendar(downloadEvents, '', '2026-11-01T23:59:59.000Z');
assert.deepEqual(later.split('\r\n').filter(line => line.startsWith('UID:')), uids);

const response = data => ({ success: true, data });
for (const timing of ['pre-market', 'after-hours', 'time-not-supplied']) {
    const timed = structuredClone(result);
    timed.events[0].earningsTiming = timing;
    assert.equal(parseResearchCalendarResponse(response(timed)).events[0].earningsTiming, timing);
}
const legacy = structuredClone(result);
delete legacy.events[0].earningsTiming;
assert.equal(parseResearchCalendarResponse(response(legacy)).events[0].earningsTiming, undefined, 'Legacy timing stays unknown.');
for (const timing of [null, '', 'confirmed', 'before-open', 1]) {
    const invalid = structuredClone(result);
    invalid.events[0].earningsTiming = timing;
    assert.throws(() => parseResearchCalendarResponse(response(invalid)), /Invalid earnings timing/);
}
const invalidReview = structuredClone(result);
invalidReview.events[0].type = 'review';
assert.throws(() => parseResearchCalendarResponse(response(invalidReview)), /Invalid earnings timing/);

const originalFetch = globalThis.fetch;
const originalTimeout = AbortSignal.timeout;
const calls = [];
const weekCalls = [];
const providerFetch = (handler, fallback = () => ({ ok: false, status: 503 })) => {
    calls.length = 0;
    weekCalls.length = 0;
    weeks.clear();
    days.clear();
    globalThis.fetch = async (url, options) => {
        const parsed = new URL(url);
        if (parsed.origin === 'https://fizland.com') {
            const start = parsed.searchParams.get('start');
            weekCalls.push({ url, options, start });
            return fallback(start, options);
        }
        assert.equal(parsed.origin, 'https://api.nasdaq.com');
        assert.equal(parsed.pathname, '/api/calendar/earnings');
        assert.deepEqual([...parsed.searchParams.keys()], ['date'], 'The upstream calendar receives dates only.');
        assert.ok(options.signal instanceof AbortSignal);
        assert.equal(options.cache, 'no-store');
        calls.push({ date: parsed.searchParams.get('date'), signal: options.signal });
        return handler(parsed.searchParams.get('date'), options);
    };
};
const json = data => ({ ok: true, json: async () => data });
const row = (symbol, time = 'time-after-hours') => ({ symbol, time, fiscalQuarterEnding: null, epsForecast: null });
const isoDay = (start, offset) => new Date(Date.parse(start) + offset * 86_400_000).toISOString().slice(0, 10);
const week = (start, byDate = {}) => {
    const fetchedAt = new Date().toISOString();
    return { start, days: Array.from({ length: 7 }, (_, i) => {
        const date = isoDay(start, i);
        const events = (byDate[date] ?? []).map(([ticker, session = 'unknown']) =>
            ({ ticker, date, session, status: 'estimated', epsForecast: 4.863764, fetchedAt }));
        return { date, events, failed: false, fetchedAt };
    }) };
};
const down = () => ({ ok: false, status: 503 });
try {
    providerFetch(() => { throw new Error('No request expected'); });
    assert.deepEqual(await fetchUpcomingCatalysts([], 90, now), { coverage: 'complete', catalysts: new Map() });
    assert.equal(calls.length, 0, 'An empty symbol set does no upstream work.');

    providerFetch(async date => {
        // Later calendar dates finish first; the earliest date must still win.
        await new Promise(resolve => setTimeout(resolve, 7 - Number(date.slice(-2)) % 7));
        return json({ data: { rows: [row('AAPL'), row('IGNORED')] } });
    });
    const { catalysts: earliest, coverage: earliestCoverage } = await fetchUpcomingCatalysts(['AAPL'], 90, now);
    assert.equal(earliest.get('AAPL').date, '2026-10-28');
    assert.equal(earliest.get('AAPL').timing, 'after-hours');
    assert.equal(earliest.has('IGNORED'), false);
    assert.equal(calls.length, 7, 'A complete first batch stops the 91-day scan.');
    assert.equal(earliestCoverage, 'complete');
    const other = await fetchUpcomingCatalysts(['IGNORED'], 90, now);
    assert.deepEqual([...other.catalysts.keys()], ['IGNORED']);
    assert.equal(calls.length, 7, 'Another listing uses the same completed public days without sharing the first selection.');

    providerFetch(date => json({ data: { rows: date < '2026-11-04' ? [row('AAPL')] : [row('AAPL'), row('MSFT', 'unknown-provider-time')] } }));
    const { catalysts: secondBatch } = await fetchUpcomingCatalysts(['AAPL', 'MSFT'], 90, now);
    assert.equal(calls.length, 14, 'The scan stops after the complete chronological batch that finds every symbol.');
    assert.equal(secondBatch.get('AAPL').date, '2026-10-28');
    assert.equal(secondBatch.get('MSFT').date, '2026-11-04');
    assert.equal(secondBatch.get('MSFT').timing, 'time-not-supplied');

    providerFetch(() => json({ data: { rows: null } }));
    assert.deepEqual(await fetchUpcomingCatalysts(['MISSING'], 30, now), { coverage: 'complete', catalysts: new Map() });
    assert.equal(calls.length, 31, 'A legitimate empty calendar checks the whole requested range.');
    assert.equal(weekCalls.length, 0, 'A successful empty scan does not need a second provider.');

    const day = offset => isoDay(now.toISOString(), offset);
    const listings = {
        [day(-1)]: [['AAPL']], [day(2)]: [['MSFT', 'before'], ['IGNORED']], [day(20)]: [['MSFT']],
        [day(30)]: [['AAPL', 'after']], [day(31)]: [['AMD']], [day(90)]: [['NVDA']], [day(91)]: [['LATE']],
    };
    providerFetch(down, start => json(week(start, listings)));
    const fallbackCalendar = parseResearchCalendarResponse(response(await getResearchCalendar(inputs, query, now)));
    const ticket = nextEarningsEvent(fallbackCalendar, 'AAPL', 'US', day(0));
    assert.equal(ticket.source, 'Fizland earnings calendar');
    assert.equal(ticket.displayDate, day(30));
    assert.equal(ticket.earningsTiming, 'after-hours');
    assert.equal(calls.length, 7, 'Stop after the first entirely failed Nasdaq batch.');
    assert.equal(weekCalls.length, 5);
    assert.deepEqual(fallbackCalendar.warnings, []);
    const fallbackQuery = { ...query, ticker: 'ALL', market: 'ALL', rangeDays: 90, discoverySymbols: ['AAPL', 'MSFT', 'NVDA', 'LATE'] };
    const extended = parseResearchCalendarResponse(response(await getResearchCalendar(inputs, fallbackQuery, now)));
    assert.deepEqual(extended.discoveryEarnings.map(e => [e.symbol, e.displayDate, e.earningsTiming]), [
        ['MSFT', day(2), 'pre-market'], ['AAPL', day(30), 'after-hours'], ['NVDA', day(90), 'time-not-supplied'],
    ]);
    assert.equal(weekCalls.length, 14, 'Shared public weeks serve both ranges, including day 90.');
    const unavailable = 'Upcoming earnings coverage is temporarily unavailable.';
    const scan = {
        generatedAt: now.toISOString(), warnings: ['Ownership unavailable', unavailable],
        candidates: [{ symbol: 'AAPL', discoveryScore: 84, nextEarnings: null }],
        contenders: [{ symbol: 'MSFT' }], emergingCandidates: [{ symbol: 'AAPL' }, { symbol: 'NVDA' }],
        recoveryCandidates: [{ symbol: 'LATE' }],
    };
    const failed = scanEarnings(scan, day(0));
    assert.equal(failed.pending, true);
    assert.deepEqual(failed.symbols, ['AAPL', 'LATE', 'MSFT', 'NVDA']);
    const publicRead = { ...extended, events: [] };
    const restored = calendarEarnings(failed, publicRead);
    const { data, events } = applyDiscoveryEarnings(restored);
    assert.deepEqual(data.warnings, ['Ownership unavailable']);
    assert.equal(data.candidates[0].discoveryScore, 84);
    assert.equal(data.candidates[0].catalyst, null);
    assert.equal(data.candidates[0].nextEarnings.date, day(30));
    assert.deepEqual(data.candidates[0].nextEarnings, data.emergingCandidates[0].nextEarnings);
    assert.equal(data.contenders[0].catalyst.timing, 'pre-market');
    assert.equal(data.emergingCandidates[1].nextEarnings.date, day(90));
    assert.equal(data.recoveryCandidates[0].nextEarnings, null);
    assert.deepEqual(events.map(e => [e.symbol, e.displayDate, e.source, e.earningsTiming]),
        extended.discoveryEarnings.map(e => [e.symbol, e.displayDate, e.source, e.earningsTiming]));
    assert.equal(scanEarnings(data, day(0)).pending, false, 'A complete scan needs no second calendar call.');
    assert.equal(scanEarnings(data, day(1)).pending, true, 'A new UTC day needs a fresh window.');
    assert.equal(scanEarnings({ ...scan, warnings: [] }, day(0)).pending, true, 'Legacy scans need a longer window.');
    assert.equal(scan.candidates[0].nextEarnings, null, 'The cached ranking stays unchanged.');
    const retry = scanEarnings({ ...scan, generatedAt: '2026-10-28T13:00:00Z', contenders: [] }, day(0), restored);
    assert.deepEqual([...retry.dates.keys()], ['AAPL', 'NVDA'], 'A newer failed scan retains only overlapping dates.');
    const latest = { ...publicRead, generatedAt: '2026-10-28T13:01:00Z', discoveryEarnings: [] };
    const gaps = calendarEarnings(retry, { ...latest, warnings: [EARNINGS_COVERAGE_PARTIAL_WARNING] });
    assert.deepEqual(gaps.dates, retry.dates);
    assert.equal(gaps.retainedAt.get('AAPL'), publicRead.generatedAt);
    assert.equal(canReuseEarnings(restored, Date.parse(publicRead.generatedAt)), true);
    assert.equal(canReuseEarnings(gaps, Date.parse(latest.generatedAt)), false);
    assert.equal(canReuseEarnings(restored, Date.parse(publicRead.generatedAt) + 3_600_000), false);
    assert.equal(scanEarnings(scan, day(1), restored).dates.size, 0);
    const repeated = calendarEarnings(gaps, { ...latest, warnings: [EARNINGS_COVERAGE_PARTIAL_WARNING] });
    assert.equal(repeated.retainedAt.get('AAPL'), publicRead.generatedAt);
    assert.equal(calendarEarnings(repeated, latest).retainedAt.size, 0);
    assert.equal(gaps.warning, EARNINGS_COVERAGE_PARTIAL_WARNING);
    assert.throws(() => calendarEarnings(gaps, publicRead), 'An older read cannot replace newer estimates.');
    assert.equal(calendarEarnings(gaps, latest).dates.size, 0);
    for (const bad of [extended, { ...publicRead, warnings: [unavailable] }, { ...publicRead, rangeDays: 30 },
        { ...publicRead, discoveryEarnings: undefined }, { ...publicRead, generatedAt: day(-1) },
        ...[{ symbol: 'PRIVATE' }, { market: 'MY' }, { displayDate: day(5) }, { sourceDate: day(91), displayDate: day(91) }]
            .map(fields => ({ ...publicRead, discoveryEarnings: [{ ...ticket, ...fields }] }))]) {
        assert.throws(() => calendarEarnings(restored, bad));
    }
    const farTicket = { ...publicRead, events: [events[2]] };
    assert.throws(() => nextEarningsEvent(farTicket, 'NVDA', 'US', day(0)), /selected security/);
    assert.equal(nextEarningsEvent(farTicket, 'NVDA', 'US', day(0), 90).displayDate, day(90));
    for (const { url, start, options } of weekCalls) {
        assert.equal(url, `https://fizland.com/api/report-calendar?start=${start}`);
        assert.equal(options.cache, 'no-store');
        assert.equal(options.body, undefined);
        assert.ok(options.signal instanceof AbortSignal);
    }
    const exported = serializeResearchCalendar(extended.events, '', extended.generatedAt);
    assert.match(exported, /DESCRIPTION:Fizland earnings calendar/);
    assert.match(exported, /URL:https:\/\/fizland.com\/digests\//);
    assert.match(exported, /STATUS:TENTATIVE/);
    assert.doesNotMatch(exported, /MSFT|NVDA|Nasdaq/);
    const discovery = await fetchUpcomingCatalysts(['MSFT', 'AAPL', 'AMD'], 90, now);
    assert.deepEqual([...discovery.catalysts.keys()].sort(), ['AAPL', 'AMD', 'MSFT']);
    assert.equal(discovery.catalysts.get('MSFT').date, day(2));
    assert.equal(weekCalls.length, 14);
    for (const source of ['Research journal', 'Unknown provider']) {
        assert.throws(() => parseResearchCalendarResponse(response({ ...extended, events: [{ ...ticket, source }] })), /event source/);
    }

    for (const mutate of [
        payload => { payload.start = day(4); },
        payload => { payload.days.pop(); },
        (_, d) => { d.failed = true; },
        (_, d) => { d.date = day(1); },
        (_, d) => { d.events = null; },
        (_, d) => { d.fetchedAt = d.events[0].fetchedAt = new Date(Date.now() - 86_400_000).toISOString(); },
        (_, d) => { d.events[0].date = day(1); },
        (_, d) => { d.events[0].ticker = ''; },
        (_, d) => { d.events[0].session = 'invalid'; },
        (_, d) => { d.events[0].epsForecast = 'bad'; },
        (_, d) => { d.events[0].status = 'cancelled'; },
    ]) {
        providerFetch(down, start => {
            const payload = week(start, { [day(0)]: [['AAPL']] });
            mutate(payload, payload.days.find(d => d.date === day(0)));
            return json(payload);
        });
        assert.deepEqual(await fetchUpcomingCatalysts(['AAPL'], 0, now), { coverage: 'unavailable', catalysts: new Map() });
        assert.equal(weeks.size, 0, 'Invalid and failed weeks cannot poison the cache.');
    }
    providerFetch(date => date === day(0) ? json({ data: { rows: [row('AAPL')] } }) : down(), start => {
        const payload = week(start, { [day(0)]: [['NVDA']], [day(1)]: [['MSFT']] });
        payload.days.find(d => d.date === day(2)).failed = true;
        return json(payload);
    });
    const mixed = await fetchUpcomingCatalysts(['AAPL', 'MSFT', 'NVDA'], 2, now);
    assert.equal(mixed.coverage, 'partial');
    assert.equal(mixed.catalysts.get('AAPL').source, 'Nasdaq earnings calendar');
    assert.equal(mixed.catalysts.get('MSFT').source, 'Fizland earnings calendar');
    assert.equal(mixed.catalysts.has('NVDA'), false, 'The fallback only supplies missing dates.');
    assert.equal(weeks.size, 0);

    providerFetch(() => json({ data: { asOf: 'Thu, Oct 29, 2026', rows: [row('AAPL')] } }),
        start => json(week(start, { [day(0)]: [['AAPL'], ['MSFT']] })));
    const conflict = await fetchUpcomingCatalysts(['AAPL', 'MSFT'], 1, now);
    assert.equal(conflict.coverage, 'complete');
    assert.equal(conflict.catalysts.get('MSFT').date, day(0), 'Fizland fills the date rejected for a mismatched Nasdaq asOf.');
    assert.equal(conflict.catalysts.get('AAPL').date, day(1), 'A fallback projection cannot displace a valid primary date.');
    assert.equal(conflict.catalysts.get('AAPL').source, 'Nasdaq earnings calendar');

    for (const malformed of [null, {}, { data: null }, { data: {} }, { data: { rows: {} } }, { data: { rows: [null] } }, { data: { rows: [row('')] } }, { data: { rows: [{ ...row('AAPL'), epsForecast: 123 }] } }]) {
        providerFetch(() => json(malformed));
        assert.deepEqual(await fetchUpcomingCatalysts(['AAPL'], 30, now), { coverage: 'unavailable', catalysts: new Map() });
    }
    for (const handler of [
        () => ({ ok: false, status: 503 }),
        () => { throw new Error('Network fixture failure'); },
        () => ({ ok: true, json: async () => { throw new Error('Invalid JSON fixture'); } }),
        () => json({ data: {} }),
    ]) {
        providerFetch(handler);
        const degraded = await getResearchCalendar(inputs, query, now);
        assert.deepEqual(degraded.events, []);
        assert.deepEqual(degraded.warnings, ['Upcoming earnings coverage is temporarily unavailable.'], 'Provider failure cannot become a successful no-event result.');
    }

    const timeouts = [];
    AbortSignal.timeout = milliseconds => { timeouts.push(milliseconds); return originalTimeout(10); };
    providerFetch((_date, options) => new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true });
        // Keep the process alive while exercising AbortSignal's unreferenced timer.
        const keepAlive = setTimeout(() => resolve(json({ data: { rows: [] } })), 100);
        options.signal.addEventListener('abort', () => clearTimeout(keepAlive), { once: true });
    }));
    assert.deepEqual(await fetchUpcomingCatalysts(['AAPL'], 90, now), { coverage: 'unavailable', catalysts: new Map() });
    assert.equal(timeouts[0], 8_000, 'The upstream scan has a bounded eight-second wait.');
    assert.deepEqual(new Set(timeouts.slice(1)), new Set([2_000]), 'Each Nasdaq request also has its own bounded timeout.');
    assert.equal(calls.length, 7, 'A timed-out provider does not start another batch.');
    providerFetch(down, () => ({ ok: true, json: () => new Promise(resolve => setTimeout(() => resolve({}), 100)) }));
    assert.deepEqual(await fetchUpcomingCatalysts(['MSFT'], 90, now), { coverage: 'unavailable', catalysts: new Map() });
    assert.equal(weekCalls.length, 7, 'A stalled fallback body shares the scan deadline and bounds concurrency.');
    assert.equal(weeks.size, 0);
    providerFetch(date => date === '2026-10-28' ? json({ data: { rows: [row('MSFT')] } })
        : { ok: true, json: () => new Promise(resolve => setTimeout(() => resolve({ data: { rows: [] } }), 100)) });
    const stalled = await fetchUpcomingCatalysts(['MSFT'], 30, now);
    assert.equal(stalled.coverage, 'partial', 'A stalled body cannot hold a completed batch open past its deadline.');
    assert.equal(stalled.catalysts.get('MSFT').date, '2026-10-28');
    assert.deepEqual([...days.keys()], ['2026-10-28'], 'Only the completed response may enter the day cache.');
    AbortSignal.timeout = ms => originalTimeout(ms === 8_000 ? 500 : 10);
    providerFetch(date => date === day(0)
        ? { ok: true, json: () => new Promise(resolve => setTimeout(() => resolve({ data: { rows: [] } }), 100)) }
        : json({ data: { rows: [] } }), start => json(week(start, listings)));
    const stalledDay = await fetchUpcomingCatalysts(['AAPL'], 30, now);
    assert.equal(calls.length, 7, 'A partially stalled batch leaves time for weekly reads.');
    assert.equal(stalledDay.coverage, 'complete');
    assert.equal(stalledDay.catalysts.get('AAPL').date, day(30));
    for (const [key, cached] of weeks) {
        const expired = JSON.parse(cached).map(d => ({ ...d, fetchedAt: Date.now() - 21_601_000 }));
        weeks.set(key, JSON.stringify(expired));
    }
    const expired = await fetchUpcomingCatalysts(['AAPL'], 30, now);
    assert.equal(expired.coverage, 'partial');
    assert.equal(expired.catalysts.size, 0, 'A stale cache hit cannot restore an expired date.');
    AbortSignal.timeout = originalTimeout;

    providerFetch(date => date === '2026-10-29' ? { ok: false, status: 429 }
        : json({ data: { rows: date === '2026-10-28' ? [row('AAPL')] : date === '2026-11-07' ? [row('MSFT')] : [] } }));
    const partial = await fetchUpcomingCatalysts(['AAPL', 'MSFT'], 30, now);
    assert.equal(partial.coverage, 'partial');
    assert.deepEqual([...partial.catalysts].map(([symbol, event]) => [symbol, event.date]), [['AAPL', '2026-10-28'], ['MSFT', '2026-11-07']]);
    const partialCalendar = await getResearchCalendar(inputs, query, now);
    assert.deepEqual(partialCalendar.warnings, [EARNINGS_COVERAGE_PARTIAL_WARNING]);
    assert.equal(partialCalendar.events[0].sourceDate, '2026-10-28');

    let earlyReadCount = 0;
    providerFetch(date => {
        if (date === '2026-10-28' && ++earlyReadCount === 1) return { ok: false, status: 503 };
        return json({ data: { rows: [row('AAPL')] } });
    });
    const recovered = await fetchUpcomingCatalysts(['AAPL'], 30, now);
    assert.equal(recovered.coverage, 'complete');
    assert.equal(recovered.catalysts.get('AAPL').date, '2026-10-28', 'Retry recovers an earlier earnings date.');
    assert.equal(calls.length, 8);

    providerFetch(() => json({ data: { rows: [row('AAPL')] } }));
    const routeResponse = await POST(new Request('http://localhost/api/research/calendar?range=30&market=US&ticker=AAPL&type=earnings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([identity()]),
    }));
    assert.equal(routeResponse.status, 200, 'One unsaved identity can use the existing public POST route.');
    const routeResult = parseResearchCalendarResponse(await routeResponse.json());
    assert.equal(routeResult.events.length, 1);
    assert.equal(routeResult.events[0].symbol, 'AAPL');
    assert.equal(routeResult.events[0].earningsTiming, 'after-hours');
    assert.deepEqual(routeResult.macroEvents, []);
    assert.equal(calls.length, 7, 'The public ticket route only reads the bounded Nasdaq batch.');
    assert.deepEqual(routeResult.warnings, []);

    const today = new Date();
    const dateOffset = offset => {
        const date = new Date(today);
        date.setUTCDate(date.getUTCDate() + offset);
        return date.toISOString().slice(0, 10);
    };
    const reviewDate = dateOffset(3);
    const savedListing = (market, reviewAgeDays, earningsWithinDays) => {
        const record = createResearchRecord({ market, symbol: 'AAPL', companyName: `Fixture AAPL ${market}` });
        return {
            ...record,
            decisionJournal: { ...record.decisionJournal, nextReviewAt: reviewDate },
            lastReviewedAt: dateOffset(-reviewAgeDays - 2),
            monitoringRules: { ...record.monitoringRules, reviewAgeDays, earningsWithinDays },
        };
    };
    const savedInputs = buildResearchCalendarRequest([savedListing('US', 10, 5), savedListing('MY', 15, 12)]);
    const postCalendar = (body, queryString = 'range=30') => POST(new Request(`http://localhost/api/research/calendar?${queryString}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }));
    const providerHosts = [];
    days.clear();
    globalThis.fetch = async url => {
        const provider = new URL(url).hostname;
        providerHosts.push(provider);
        if (provider === 'api.nasdaq.com') return json({ data: { rows: [row('AAPL')] } });
        if (provider === 'www.federalreserve.gov') return new Response('');
        if (provider === 'www.bls.gov') return new Response(`BEGIN:VEVENT\nSUMMARY:Consumer Price Index\nDTSTART:${reviewDate.replaceAll('-', '')}\nEND:VEVENT`);
        if (provider === 'api.data.gov.my') return Response.json([{ publication_type: 'cpi', title_en: 'Malaysia CPI fixture', release_date: reviewDate }]);
        throw new Error(`Unexpected calendar provider: ${provider}`);
    };
    const savedResponse = await postCalendar(savedInputs);
    assert.equal(savedResponse.status, 200, 'The real Calendar route accepts the same saved ticker in both markets.');
    const savedCalendar = parseResearchCalendarResponse(await savedResponse.json());
    assert.deepEqual(savedCalendar.events.map(({ type, market, sourceDate }) => [type, market, sourceDate]), [
        ['stale', 'MY', dateOffset(-2)], ['stale', 'US', dateOffset(-2)], ['earnings', 'US', dateOffset(0)],
        ['review', 'MY', reviewDate], ['review', 'US', reviewDate],
    ]);
    assert.equal(new Set(savedCalendar.events.map(event => event.id)).size, 5, 'Same-date reviews and stale reminders have distinct event IDs.');
    for (const event of savedCalendar.events) {
        const target = new URL(event.targetHref, 'http://localhost');
        assert.equal(target.searchParams.get('market'), event.market);
        assert.equal(target.searchParams.get('ticker'), event.symbol);
    }
    assert.deepEqual(savedCalendar.macroEvents.filter(event => event.date === reviewDate && event.category === 'inflation')
        .map(event => [event.market, event.trackedSymbols]), [['MY', ['AAPL']], ['US', ['AAPL']]]);
    assert.equal(providerHosts.filter(host => host === 'api.nasdaq.com').length, 7);

    const fetchCalendarFixture = globalThis.fetch;
    days.clear();
    globalThis.fetch = async (url, options) => {
        const parsed = new URL(url);
        if (parsed.hostname === 'fizland.com') return down();
        if (parsed.hostname !== 'api.nasdaq.com') return fetchCalendarFixture(url, options);
        assert.deepEqual([...parsed.searchParams.keys()], ['date']);
        const date = parsed.searchParams.get('date');
        if (date === dateOffset(5)) return { ok: false, status: 429 };
        const symbols = date === dateOffset(2) ? ['AAPL', 'LEADER'] : date === dateOffset(28) ? ['EARLY'] : date === dateOffset(80) ? ['RECOVERY', 'UNREQUESTED'] : [];
        return json({ data: { rows: symbols.map(symbol => row(symbol)) } });
    };
    const requestedDiscovery = 'discoverySymbols=aapl,leader,early,recovery,aapl';
    const anonymous = await postCalendar([], `range=90&type=earnings&${requestedDiscovery}`);
    const publicDates = parseResearchCalendarResponse(await anonymous.json());
    assert.deepEqual(publicDates.events, []);
    assert.deepEqual(publicDates.macroEvents, []);
    assert.deepEqual(publicDates.discoveryEarnings.map(e => e.symbol), ['AAPL', 'LEADER', 'EARLY', 'RECOVERY']);
    for (const range of [30, 90]) for (const earningsOnly of [false, true]) {
        providerHosts.length = 0;
        const response = await postCalendar(savedInputs, `range=${range}&${requestedDiscovery}${earningsOnly ? '&type=earnings' : ''}`);
        assert.equal(response.status, 200);
        const calendar = parseResearchCalendarResponse(await response.json());
        const expected = range === 90 ? ['AAPL', 'LEADER', 'EARLY', 'RECOVERY'] : ['AAPL', 'LEADER', 'EARLY'];
        assert.deepEqual(calendar.discoveryEarnings.map(event => event.symbol), expected);
        if (earningsOnly) {
            assert.deepEqual(providerHosts, [], 'The earnings-only query must skip all macro providers.');
            assert.deepEqual(calendar.macroEvents, []);
            assert.deepEqual(calendar.events.map(event => event.type), ['earnings']);
        }
        assert.deepEqual(calendar.events.filter(event => event.type === 'earnings').map(event => event.symbol), ['AAPL'], 'Discovery events stay outside saved listings and their export.');
        assert.ok(calendar.warnings.includes(EARNINGS_COVERAGE_PARTIAL_WARNING));
    }
    for (const params of [
        'range=30&type=earnings&market=US&ticker=AAPL&discoverySymbols=LEADER',
        'range=30&market=MY&discoverySymbols=LEADER',
        'range=30&discoverySymbols=LEADER,invalid%20symbol',
        `range=30&discoverySymbols=${Array.from({ length: 51 }, (_, index) => `SYM${index}`).join(',')}`,
    ]) assert.equal((await postCalendar(savedInputs, params)).status, 400, params);
    globalThis.fetch = fetchCalendarFixture;
    days.clear();

    providerHosts.length = 0;
    const marketResponse = await postCalendar(savedInputs, 'range=30&market=MY&ticker=aapl');
    assert.equal(marketResponse.status, 200);
    const marketCalendar = parseResearchCalendarResponse(await marketResponse.json());
    assert.deepEqual(marketCalendar.events.map(({ type, market }) => [type, market]), [['stale', 'MY'], ['review', 'MY']]);
    assert.equal(providerHosts.includes('api.nasdaq.com'), false, 'A MY-only Calendar filter skips the Nasdaq scan even with a matching US listing in the body.');

    providerHosts.length = 0;
    const duplicateResponse = await postCalendar([...savedInputs, { ...savedInputs[0], symbol: ' aapl ' }]);
    assert.equal(duplicateResponse.status, 400, 'Case and whitespace variants of the same listing are rejected.');
    assert.match((await duplicateResponse.json()).error, /listings must be unique/);
    assert.deepEqual(providerHosts, [], 'Duplicate identities are rejected before any provider reads.');
} finally {
    globalThis.fetch = originalFetch;
    AbortSignal.timeout = originalTimeout;
}

console.log('Calendar contracts passed: saved US/MY events, public reads, provider fallback, timing, exports, failures and bounded work.');

if (process.argv.includes('--live')) {
    // Simulate a stalled primary and read only public weekly data. No app server or saved records.
    const tickers = ['JPM', 'MSFT', 'AAPL', 'NVDA', 'AMD', 'META', 'TSLA'];
    providerFetch((_date, options) => new Promise(resolve => {
        const keepAlive = setTimeout(() => resolve(down()), 3_000);
        options.signal.addEventListener('abort', () => clearTimeout(keepAlive), { once: true });
    }), (start, options) =>
        originalFetch(`https://fizland.com/api/report-calendar?start=${start}`, options));
    try {
        const today = new Date();
        const started = Date.now();
        const live = await fetchUpcomingCatalysts(tickers, 90, today);
        const elapsed = Date.now() - started;
        console.log('Fizland live scan', { elapsed, coverage: live.coverage, weeks: weekCalls.length,
            events: [...live.catalysts].map(([ticker, event]) => [ticker, event.date, event.timing]) });
        assert.ok(elapsed < 15_000 && weekCalls.length <= 14);
        assert.ok(live.catalysts.size > 0, 'No live public dates recovered.');
        for (const [ticker, event] of live.catalysts) {
            assert.ok(tickers.includes(ticker));
            assert.equal(event.source, 'Fizland earnings calendar');
            assert.ok(event.date >= isoDay(today.toISOString(), 0) && event.date <= isoDay(today.toISOString(), 90));
        }
    } finally {
        globalThis.fetch = originalFetch;
    }
}
