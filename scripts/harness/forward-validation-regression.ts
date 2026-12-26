import assert from 'node:assert/strict';
import { addUtcDays } from '../../src/lib/research/calendar-reviews';
import { DISCOVERY_RANKING_VERSION, encodeDiscoverySnapshot } from '../../src/lib/research/discovery-history';
import { fixtureOutcome, fixtureRankings, type FixtureBar, type OutcomeFixture } from './forward-outcomes';
import { fixtureCollection, fixtureScores, type ScoreFixture, type SourceCorrection } from './forward-score';

// Explicit synthetic Arca schedule fragments. No provider calls or inferred trading dates.
const calendar = new Map<string, string | null>();
function sessions(dates: string[], hour: number) {
    for (const date of dates) calendar.set(date, date + 'T' + hour + ':00:00Z');
}
sessions(['2026-02-27', '2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06'], 21);
sessions([
    '2026-03-09', '2026-03-10', '2026-03-11', '2026-03-12', '2026-03-13',
    '2026-03-16', '2026-03-17', '2026-03-18', '2026-03-19', '2026-03-20',
    '2026-03-23', '2026-03-24', '2026-03-25', '2026-03-26', '2026-03-27',
    '2026-03-30', '2026-03-31', '2026-04-01', '2026-04-02', '2026-04-06',
    '2026-04-07', '2026-10-26',
], 20);
sessions(['2026-11-02', '2026-11-19', '2026-11-20'], 21);
sessions(['2026-11-27'], 18);
for (const date of ['2026-02-28', '2026-03-01', '2026-03-07', '2026-03-08', '2026-03-14', '2026-03-15',
    '2026-03-21', '2026-03-22', '2026-03-28', '2026-03-29', '2026-04-03', '2026-04-04', '2026-04-05',
    '2026-11-26']) calendar.set(date, null);

const bar = (date: string, close: number, symbol = 'VOO'): FixtureBar => ({
    date, symbol, close, comparable: true, currency: 'USD', basis: 'regular-split-only',
    vintage: 'fixture-1', receivedAt: '2026-12-01T00:00:00Z',
});
const entry = bar('2026-03-02', 100);
const exit = bar('2026-03-09', 100);
const fixture: OutcomeFixture = {
    asOf: '2026-12-02T00:00:00Z', calendarVersion: 'synthetic-1', arcaCore: calendar,
    bars: [entry, exit, bar('2026-03-10', 999), bar('2026-04-01', 75)],
};
const fridayClose = '2026-02-27T21:00:00Z';
const spring = fixtureOutcome(fixture, 'VOO', fridayClose, 7);
assert.equal(spring.entry?.date, entry.date, 'commit at the close must roll forward');
assert.equal(spring.returnPct, 0);
assert.ok(spring.exit && spring.entry && spring.exit.close - spring.entry.close === 167 * 3_600_000);
assert.equal(fixtureOutcome(fixture, 'VOO', fridayClose, 30).returnPct, -25);
const autumn = fixtureOutcome(fixture, 'VOO', '2026-10-26T19:59:59Z', 7);
assert.ok(autumn.exit && autumn.entry && autumn.exit.close - autumn.entry.close === 169 * 3_600_000);
const holiday = fixtureOutcome(fixture, 'VOO', '2026-11-19T20:00:00Z', 7);
assert.equal(holiday.target, '2026-11-26');
assert.equal(holiday.exit && holiday.exit.closeAt, '2026-11-27T18:00:00Z');
const early = fixtureOutcome(fixture, 'VOO', '2026-11-20T20:00:00Z', 7);
assert.equal(early.exit && early.exit.closeAt, '2026-11-27T18:00:00Z');
assert.equal(fixtureOutcome(fixture, 'VOO', '2026-03-04T19:00:00Z', 30).exit?.date, '2026-04-06');
assert.throws(() => fixtureOutcome(fixture, 'VOO', '2026-03-02', 7));
const resolve = (changes: Partial<OutcomeFixture>) => fixtureOutcome({ ...fixture, ...changes }, 'VOO', fridayClose, 7);
const incomplete = new Map(calendar);
incomplete.delete('2026-02-28');
assert.equal(resolve({ arcaCore: incomplete }).state, 'unknown-calendar');
assert.equal(resolve({ calendarVersion: '' }).state, 'unknown-calendar');
assert.equal(resolve({ asOf: '2026-03-09T19:59:59Z' }).state, 'immature');
assert.equal(resolve({ asOf: '2026-03-09T20:00:00Z' }).reason, 'missing entry');
assert.equal(resolve({ bars: [entry, bar('2026-03-10', 999)] }).reason, 'missing exit');
assert.equal(resolve({ bars: [entry, exit, exit] }).reason, 'ambiguous price');
assert.equal(resolve({ bars: [entry, exit, { ...exit, close: 200, receivedAt: '2026-12-03T00:00:00Z' }] }).returnPct, 0);
for (const bad of [{ close: 0 }, { close: NaN }, { close: Infinity }, { currency: 'MYR' }, { comparable: false },
    { basis: 'total-return' }, { vintage: 'revision' }, { receivedAt: '2026-03-09T19:59:59Z' }, { receivedAt: 'unknown' }]) {
    const outcome = resolve({ bars: [entry, { ...exit, ...bad }] });
    assert.equal(outcome.state, 'unresolved');
    assert.equal(outcome.returnPct, null);
}

// Receipts can arrive out of array order. A new vintage must cover both selected endpoints.
const start2 = { ...entry, close: 80, vintage: 'v2', receivedAt: '2026-12-03T00:00:00Z',
    correction: { supersedes: entry.vintage, reason: 'revised split adjustment' } };
const end2 = { ...start2, date: exit.date, close: 100, receivedAt: '2026-12-03T00:01:00Z' };
const start3 = { ...entry, vintage: 'v3', receivedAt: '2026-12-04T00:00:00Z',
    correction: { supersedes: 'v2', reason: 'corrected closing series' } };
const end3 = { ...start3, date: exit.date, close: 75 };
const revisions = [end3, entry, start2, exit, start3, end2];
const corrected = (asOf: string) => resolve({ bars: revisions, asOf });
assert.equal(corrected(start2.receivedAt).reason, 'mixed or unknown vintage');
assert.equal(corrected(end2.receivedAt).returnPct, 25);
const latest = corrected(start3.receivedAt);
assert.ok(latest.state === 'resolved');
assert.equal(latest.returnPct, -25);
assert.deepEqual(latest.histories, { starts: [entry, start2, start3], ends: [exit, end2, end3] });
assert.deepEqual(corrected(fixture.asOf), spring);
assert.deepEqual(resolve({ bars: [...revisions].reverse(), asOf: start3.receivedAt }), latest);
assert.equal(resolve({ bars: [start2, end2], asOf: end2.receivedAt }).reason, 'invalid price correction');
assert.equal(resolve({ bars: [entry, exit, start2, { ...end2, comparable: false }], asOf: end2.receivedAt }).reason,
    'incomparable series', 'a bad correction cannot fall back to the old pair');
for (const bad of [
    { vintage: entry.vintage }, { receivedAt: start2.receivedAt }, { receivedAt: 'invalid' },
    { correction: { ...start3.correction, supersedes: entry.vintage } },
    { correction: { ...start3.correction, reason: ' ' } },
]) {
    const broken = resolve({ asOf: start3.receivedAt, bars: [entry, start2, { ...start3, ...bad }, exit, end2, end3] });
    assert.equal(broken.reason, 'invalid price correction');
    assert.equal(broken.returnPct, null);
}

function attempt(day: string): ScoreFixture {
    const evaluatedAt = day + 'T22:31:00Z';
    const receipt = { receivedAt: evaluatedAt, status: 'healthy' as const };
    const itemTimes = [addUtcDays(day, -1) + 'T22:31:00Z', evaluatedAt];
    return {
        origin: 'fixture', model: '2.2.0', evaluatedAt, committedAt: day + 'T22:32:00Z', score: 50,
        vix: { ...receipt, reference: 'primary', value: 24, primary: true, observedAt: addUtcDays(day, -1) + 'T22:32:00Z' },
        put_call: { ...receipt, reference: 'total', value: 0.9, reportDate: addUtcDays(day, -2) },
        aaii: { ...receipt, reference: 'bullish', value: 35, reportDate: addUtcDays(day, -14) },
        reddit: { ...receipt, reference: 'reddit', value: 0.5, itemTimes },
        stocktwits: { ...receipt, reference: 'stocktwits', value: -0.5, itemTimes },
    };
}
const day = '2026-02-27';
const original = attempt(day);
const single = (changes: Partial<ScoreFixture>) =>
    fixtureScores(fixture, day, day, new Map([[day, { ...original, ...changes }]])).slots[0].attempt;
const valid = single({});
assert.ok(valid && valid.reason === null);
assert.equal(valid.agreementPct, 100);
assert.equal(valid.row.put_call.reportDate, '2026-02-25');
assert.deepEqual(valid.weights, { vix: 0.4, social: 0.15, put_call: 0.2, aaii: 0.25 });
for (const origin of ['observed', 'reconstructed', 'backfill', 'trial']) {
    assert.equal(single({ origin })?.reason, 'ineligible origin or model');
}
assert.equal(single({ model: '2.1.0' })?.reason, 'ineligible origin or model');
assert.equal(single({ committedAt: day + 'T23:00:01Z' })?.reason, 'outside window');
assert.deepEqual(single({ score: 51 }), { reason: 'score discrepancy', recorded: 51, replayed: 50 });
const stress = single({ vix: { ...original.vix, value: 40 }, score: 24 });
assert.ok(stress && stress.reason === null);
assert.equal(stress.weights.vix, 0.6);
assert.ok(stress.weights.aaii > 0 && stress.weights.put_call > 0);
for (const change of [
    { stocktwits: undefined },
    { put_call: { ...original.put_call, value: 0 } },
    { vix: { ...original.vix, primary: false } }, { vix: { ...original.vix, observedAt: '2026-02-26T22:31:59Z' } },
    { put_call: { ...original.put_call, reportDate: '2026-02-24' } },
    { aaii: { ...original.aaii, reportDate: '2026-02-12' } },
    { aaii: { ...original.aaii, reportDate: '2026-02-28' } },
    { aaii: { ...original.aaii, reference: '' } },
    { aaii: { ...original.aaii, receivedAt: '2026-02-28T00:00:00Z' } },
    { aaii: { ...original.aaii, publishedAt: '2026-02-28T00:00:00Z' } },
    { reddit: { ...original.reddit, itemTimes: ['2026-02-26T22:30:59Z', original.evaluatedAt] } },
    { stocktwits: { ...original.stocktwits, itemTimes: [] } },
]) assert.equal(single(change)?.reason, 'source evidence');
const outages = single({ reddit: { ...original.reddit, status: 'unchecked' },
    stocktwits: { ...original.stocktwits, status: 'unconfigured' }, vix: { ...original.vix, status: 'degraded' } });
assert.ok(outages?.reason === 'source evidence');
assert.deepEqual(outages.issues.map(issue => issue.reason), ['degraded', 'unchecked', 'unconfigured']);

const noSlots = fixtureScores(fixture, '2026-02-28', '2026-03-01', new Map());
assert.equal(noSlots.captureCoverage, null);
const rows = new Map([[day, original], ['2026-03-03', { ...attempt('2026-03-03'), score: 51 }]]);
const partial = fixtureScores(fixture, day, '2026-03-03', rows);
assert.deepEqual([partial.scheduled, partial.accepted, partial.missed, partial.rejected], [3, 1, 1, 1]);
assert.equal(partial.captureCoverage, 1 / 3);
assert.equal(partial.horizons[0].zones[1].resolutionCoverage, 1);
assert.equal(partial.horizons[0].zones[0].resolutionCoverage, null);
const pending = fixtureScores({ ...fixture, asOf: '2026-03-10T00:00:00Z' }, day, day, rows);
assert.equal(pending.horizons[0].zones[1].resolutionCoverage, 0);
assert.equal(pending.horizons[1].zones[1].immature, 1);
assert.equal(pending.horizons[1].zones[1].resolutionCoverage, null);

// The Friday retry is the first valid commitment. A mid-window stop on Tuesday
// leaves Monday missed and Tuesday rejected. Only the next two weekdays are paused.
const failed = { ...original, score: 51, committedAt: day + 'T22:31:30Z' };
const duplicate = { ...original, committedAt: day + 'T22:33:00Z',
    vix: { ...original.vix, observedAt: original.evaluatedAt } };
const interrupted = { from: day, declaredAt: day + 'T22:29:59Z',
    suspension: { at: '2026-03-03T22:40:00Z', reason: 'fixture interruption' } };
const restart = { from: '2026-03-06', declaredAt: '2026-03-06T22:29:59Z' };
const resumed = attempt(restart.from);
const atClose = { ...resumed, committedAt: restart.from + 'T23:00:00Z',
    vix: { ...resumed.vix, observedAt: resumed.evaluatedAt } };
const attempts = new Map([
    [day, [duplicate, original, failed]],
    ['2026-03-03', [{ ...attempt('2026-03-03'), committedAt: interrupted.suspension.at }]],
    ['2026-03-04', [attempt('2026-03-04')]],
    [restart.from, [atClose]],
    ['2026-03-09', [{ ...attempt('2026-03-09'), committedAt: '2026-03-09T23:00:00.001Z' }]],
]);
const collection = fixtureCollection(fixture, '2026-03-09', [interrupted, restart], attempts);
const [first, second] = collection.reports;
assert.deepEqual(first.slots[0].checks.map(check => check.result.reason), ['score discrepancy', null, 'already captured']);
assert.deepEqual(first.slots[0].attempt, valid);
assert.deepEqual(first.slots.map(slot => slot.attempt?.reason), [null, undefined, 'suspended']);
assert.deepEqual([first.scheduled, first.accepted, first.missed, first.rejected, first.captureCoverage], [3, 1, 1, 1, 1 / 3]);
assert.deepEqual(collection.suspended, [
    { date: '2026-03-04', ignoredAttempts: 1 }, { date: '2026-03-05', ignoredAttempts: 0 },
]);
assert.deepEqual(second.slots.map(slot => slot.attempt?.reason), [null, 'outside window']);
assert.equal(second.captureCoverage, 1 / 2);
assert.equal(first.horizons[0].outcomes[0].returnPct, 0, 'resolve original captures even after suspension');
assert.deepEqual(fixtureCollection(fixture, '2026-03-09', [interrupted, restart],
    new Map(attempts).set(day, [failed, original, duplicate])), collection);
assert.throws(() => fixtureScores(fixture, day, day, new Map([[day, [original, { ...original, score: 51 }]]])),
    /Ambiguous fixture retry order/);
assert.throws(() => fixtureScores({ ...fixture, asOf: day + 'T22:59:59Z' }, day, day, attempts), /Invalid fixture interval/);
assert.equal(fixtureScores({ ...fixture, asOf: '2026-03-09T23:00:00Z' }, '2026-03-09', '2026-03-09', attempts).missed, 1);
for (const declaredAt of [interrupted.suspension.at, restart.from + 'T22:30:00Z', 'invalid']) {
    assert.throws(() => fixtureCollection(fixture, restart.from, [interrupted, { ...restart, declaredAt }], attempts),
        /Invalid fixture segment/);
}
const stopped = fixtureCollection(fixture, '2026-03-09', [interrupted], attempts);
assert.equal(stopped.suspended.length, 4, 'no implicit restart from a later attempt or weekend');
const earlyCutoff = { ...fixture, asOf: day + 'T23:00:00Z' };
assert.deepEqual(fixtureCollection(earlyCutoff, day, [interrupted, restart], attempts),
    fixtureCollection(earlyCutoff, day, [{ from: day, declaredAt: interrupted.declaredAt }], attempts));
const beforeOpen = fixtureCollection(fixture, '2026-03-03', [
    { ...interrupted, suspension: { ...interrupted.suspension, at: '2026-03-03T22:29:59Z' } },
], attempts);
assert.deepEqual(beforeOpen.suspended, [{ date: '2026-03-03', ignoredAttempts: 1 }]);
assert.equal(beforeOpen.reports[0].scheduled, 2);
assert.throws(() => fixtureCollection(fixture, restart.from, [
    { from: day, declaredAt: interrupted.declaredAt }, restart,
], attempts), /Invalid fixture segment/, 'a restart must follow a suspension');

const dates = [...calendar].filter(([, close]) => close).map(([date]) => date);
const cohort = new Map(dates.slice(0, 21).map(date => [date, attempt(date)]));
cohort.set(day, { ...original, aaii: { ...original.aaii, value: 20 }, score: 38 });
// The first observation loses 50%. The mixed group has ten flat returns and ten gains of 25%.
const sample = { ...fixture, bars: dates.map((date, index) =>
    bar(date, date === entry.date ? 200 : index < 12 ? 100 : index < 17 ? 125 : 156.25)) };
const below = fixtureScores(sample, day, dates[19], cohort);
assert.equal(below.horizons[0].zones[1].resolved, 19);
assert.equal(below.horizons[0].zones[1].preliminary, null);
const report = fixtureScores(sample, day, dates[20], cohort);
const stats = report.horizons[0].zones[1].preliminary;
assert.deepEqual(stats?.group, { count: 20, medianPct: 12.5, positivePct: 50 });
assert.deepEqual(stats?.baseline, { count: 21, medianPct: 0, positivePct: 1000 / 21 });
assert.equal(report.horizons[0].outcomes[0].returnPct, -50);
assert.equal(report.horizons[1].zones[1].preliminary, null);

// Late price revisions have no evidence of supersession. Neither version can win by arrival order.
const revisedEntry = { ...entry, close: 175, vintage: 'fixture-2', receivedAt: '2026-12-03T00:00:00Z' };
const revisedNext = { ...bar('2026-03-03', 125), vintage: 'fixture-2', receivedAt: '2026-12-04T00:00:00Z' };
const replayAt = (asOf: string) => fixtureScores({
    ...sample, asOf, bars: [...sample.bars, revisedEntry, revisedNext],
}, day, dates[20], cohort);

// The disputed loss leaves the baseline. All 20 mixed-zone outcomes are still comparable.
const disputed = replayAt(revisedEntry.receivedAt);
const firstConflict = disputed.horizons[0];
assert.equal(firstConflict.outcomes[0].reason, 'ambiguous price');
assert.equal(firstConflict.outcomes[0].returnPct, null);
assert.deepEqual(firstConflict.zones[1].preliminary, { group: stats?.group, baseline: stats?.group });

// Losing a flat return in the mixed zone drops it below the reporting floor without losing a capture.
const secondConflict = replayAt(revisedNext.receivedAt);
assert.equal(secondConflict.captureCoverage, 1);
assert.deepEqual(secondConflict.slots, report.slots);
assert.equal(secondConflict.horizons[0].outcomes[1].reason, 'ambiguous price');
const mixed = secondConflict.horizons[0].zones[1];
assert.deepEqual([mixed.mature, mixed.resolved, mixed.unresolved], [20, 19, 1]);
assert.equal(mixed.resolutionCoverage, 19 / 20);
assert.equal(mixed.preliminary, null);
assert.deepEqual(replayAt(sample.asOf), report, 'later receipts must not rewrite an earlier report');

// Source corrections never replace the committed score or create a spare retry.
const withdrawal: SourceCorrection = {
    date: day, provider: 'aaii', version: 'notice-1', receivedAt: revisedEntry.receivedAt,
    correction: { supersedes: original.aaii.reference, reason: 'survey withdrawn' },
};
const amendment = { ...withdrawal, version: 'notice-2', receivedAt: revisedNext.receivedAt,
    correction: { supersedes: 'notice-1', reason: 'withdrawal scope clarified' } };
const another = { ...withdrawal, date: dates[1], receivedAt: '2026-12-05T00:00:00Z' };
const withNotices = (asOf: string, notices = [another, amendment, withdrawal]) =>
    fixtureScores({ ...sample, asOf }, day, dates[20], cohort, notices);
assert.deepEqual(withNotices(sample.asOf), report);
const amended = withNotices(amendment.receivedAt);
assert.deepEqual(amended.corrections, [withdrawal, amendment]);
assert.equal(amended.invalidated, 1, 'count captures, not notices');
assert.deepEqual(amended.horizons[0].zones[1].preliminary, { group: stats?.group, baseline: stats?.group });
const invalidated = withNotices(another.receivedAt);
assert.deepEqual(invalidated.slots, report.slots);
assert.deepEqual([invalidated.accepted, invalidated.invalidated, invalidated.eligible], [21, 2, 19]);
assert.equal(invalidated.captureCoverage, 1);
assert.equal(invalidated.eligibleCoverage, 19 / 21);
for (const horizon of invalidated.horizons) {
    assert.equal(horizon.outcomes.length, 19);
    const zone = horizon.zones[1];
    assert.deepEqual([zone.accepted, zone.invalidated, zone.eligible], [20, 1, 19]);
    assert.equal(zone.preliminary, null);
}
for (const broken of [
    [amendment], [withdrawal, { ...amendment, provider: 'vix' as const }],
    [withdrawal, { ...amendment, correction: withdrawal.correction }],
    [{ ...withdrawal, date: '2026-02-28' }], [{ ...withdrawal, receivedAt: original.committedAt }],
]) assert.throws(() => withNotices(another.receivedAt, broken), /source correction/i);

// Two consecutive segments cannot pool their samples to pass the 20-outcome floor.
const split = fixtureCollection(sample, dates[20], [
    { ...interrupted, suspension: { ...interrupted.suspension, at: dates[10] + 'T23:01:00Z' } },
    { from: dates[11], declaredAt: dates[11] + 'T22:00:00Z' },
], cohort);
assert.deepEqual(split.suspended, []);
assert.deepEqual(split.reports.map(segment => segment.horizons[0].zones[1].resolved), [10, 10]);
assert.ok(split.reports.every(segment => segment.horizons[0].zones[1].preliminary === null));

function evidenceSummary() {
    const summarize = (result: typeof report) => ({
        from: result.from, through: result.through, asOf: result.asOf,
        scheduled: result.scheduled, accepted: result.accepted, rejected: result.rejected, missed: result.missed,
        invalidated: result.invalidated, eligible: result.eligible,
        captureCoverage: result.captureCoverage, eligibleCoverage: result.eligibleCoverage,
        horizons: result.horizons.map(({ days, zones, outcomes }) => ({
            days, zones: zones.filter(zone => zone.accepted),
            unresolved: outcomes.filter(item => item.state === 'unresolved')
                .map(item => ({ committedAt: item.committedAt, reason: item.reason })),
        })),
    });
    return {
        origin: report.origin, policy: report.policy, policyStatus: report.policyStatus,
        scope: 'Synthetic examples only. Full-input selection and overlapping periods limit interpretation. Price returns exclude distributions and costs.',
        interrupted: collection.reports.map(segment => ({
            ...summarize(segment), declaredAt: segment.declaredAt, suspension: segment.suspension,
            windows: segment.slots.map(slot => ({
                date: slot.date, status: slot.attempt ? slot.attempt.reason ?? 'accepted' : 'missed',
                attempts: slot.checks.map(check => ({ at: check.committedAt, status: check.result.reason ?? 'accepted' })),
            })),
        })),
        suspended: collection.suspended,
        sourceCorrections: { ...summarize(invalidated), notices: invalidated.corrections },
        priceCorrections: [fixture.asOf, start2.receivedAt, end2.receivedAt, start3.receivedAt].map(asOf => {
            const { state, reason, returnPct } = corrected(asOf);
            return { asOf, state, reason, returnPct };
        }),
        unlinkedPrices: [report, disputed, secondConflict].map(summarize),
    };
}

const universe = ['ONE', 'TWO', 'THREE'];
const scope = { universe, market: 'US' as const, rankingVersion: DISCOVERY_RANKING_VERSION };
const ranked = universe.map((symbol, i) => ({ symbol, discoveryScore: 90 - i, price: 999 }));
const scan = {
    origin: 'fixture', generatedAt: '2026-02-27T20:00:00Z', committedAt: original.committedAt,
    stored: encodeDiscoverySnapshot(ranked, [ranked[1]], universe, { scope, coveredSymbols: universe.slice(0, 2),
        session: { date: day, previousDate: '2026-02-26', alignedSymbols: universe, checks: [] } }, [ranked[2]]),
};
const prices = [bar(entry.date, 100, 'ONE'), bar(exit.date, 75, 'ONE'), bar(entry.date, 100, 'TWO')];
const ranks = fixtureRankings({ ...fixture, bars: [entry, { ...exit, close: 125 }, ...prices] }, scan, 7);
assert.equal(ranks.lists.length, 2, 'Recovery has no rank');
assert.equal(ranks.lists[0].matched, 1);
assert.deepEqual(ranks.lists[0].rows?.map(row => [row.rank, row.relativePct, row.reason]),
    [[1, -50, null], [2, null, 'missing exit'], [3, null, 'incomplete scan evidence']]);
assert.equal(ranks.lists[1].rows?.[0].rank, 1);
assert.equal(fixtureRankings({ ...fixture, bars: prices }, scan, 7).lists[0].matched, 0);
assert.throws(() => fixtureRankings(fixture, { ...scan, origin: 'observed' }, 7));
assert.throws(() => fixtureRankings(fixture, { ...scan, stored: ranked }, 7));
if (process.argv.includes('--summary')) console.log(JSON.stringify(evidenceSummary(), null, 2));
else console.log('Forward outcome fixtures passed (synthetic only, excluded from validation).');
