import assert from 'node:assert/strict';
import { addUtcDays } from '../../src/lib/research/calendar-reviews';
import { DISCOVERY_RANKING_VERSION, encodeDiscoverySnapshot } from '../../src/lib/research/discovery-history';
import { fixtureOutcome, fixtureRankings, type FixtureBar, type OutcomeFixture } from './forward-outcomes';
import { fixtureScores, type ScoreFixture } from './forward-score';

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
console.log('Forward outcome fixtures passed (synthetic only, excluded from validation).');
