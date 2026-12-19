import assert from 'node:assert/strict';
import { blsReadings, latestReadings, priorRelease, releaseClock, sessionMove, upcomingReleases } from '../../src/lib/research/event-history';
import type { ResearchMacroEvent } from '../../src/lib/types/research-calendar';

const now = '2026-12-19T00:00:00Z';
const event: ResearchMacroEvent = {
    id: 'us-gdp', date: '2026-12-23', market: 'US', category: 'growth', indicator: 'gdp',
    title: 'GDP', detail: '', timeLabel: '08:30 ET', trackedSymbols: [],
    source: 'U.S. Bureau of Economic Analysis', sourceUrl: 'https://www.bea.gov/news/schedule',
};
const clock = (changes: Partial<ResearchMacroEvent>) => releaseClock({ ...event, ...changes }, Date.parse(now));
assert.match(clock({}).label, /23 Dec.*21:30 MYT/);
assert.match(clock({ date: '2027-03-18' }).label, /18 Mar.*20:30 MYT/);
assert.match(clock({ timeLabel: '14:00 ET' }).label, /24 Dec.*03:00 MYT/);
assert.match(clock({ timeLabel: '12:00 MYT' }).label, /23 Dec.*12:00 MYT/);
assert.equal(clock({ timeLabel: null }).at, null);
assert.equal(clock({ date: '2026-12-18' }).elapsed, true);
const releases: ResearchMacroEvent[] = [
    { ...event, id: 'pending', timeLabel: null },
    { ...event, id: 'other-market', market: 'MY' },
    { ...event, id: 'elapsed', date: '2026-12-18' },
    event,
    { ...event, id: 'pending-2', timeLabel: null },
    { ...event, id: 'later', date: '2026-12-24' },
    { ...event, id: 'fifth', date: '2026-12-25' },
    { ...event, id: 'pce', indicator: 'pce', timeLabel: '13:30 UTC' },
];
const slots = (at: string) => upcomingReleases(releases, 'US', Date.parse(at)).map(group => group.events.map(row => row.id));
assert.deepEqual(slots(now), [['us-gdp', 'pce'], ['pending'], ['pending-2'], ['later']]);
assert.deepEqual(slots('2026-12-23T13:30:00Z'), [['pending'], ['pending-2'], ['later'], ['fifth']]);
assert.deepEqual(slots('2026-12-26T00:00:00Z'), []);
assert.equal(priorRelease({ ...event, previousDate: '2026-12-20' }, now.slice(0, 10)), undefined);
assert.equal(priorRelease({ ...event, category: 'monetary-policy', title: 'FOMC decision' }, '2026-12-19'), '2026-12-09');
assert.equal(priorRelease({ ...event, category: 'monetary-policy', title: 'FOMC strategy meeting' }, '2026-12-19'), undefined);
const prices = [{ time: '2026-12-04', close: 100 }, { time: '2026-12-07', close: 105 }];
assert.equal(sessionMove(prices, '2026-12-07')?.percent.toFixed(2), '5.00');
assert.equal(sessionMove(prices, '2026-12-06'), null);
assert.equal(sessionMove([...prices, ...prices], '2026-12-07'), null);
assert.equal(sessionMove([{ time: '2026-11-30', close: 100 }, prices[1]], '2026-12-07'), null);
const bls = (seriesID: string) => ({ status: 'REQUEST_SUCCEEDED', Results: { series: [{ seriesID,
    data: ['99', '110', '100'].map((value, i) => ({ year: '2026', period: ['M11', 'M10', 'M09'][i], value })) }] } });
assert.deepEqual(blsReadings(bls('CUSR0000SA0'), 'cpi', now)?.map(r => r.change), [10, -10]);
assert.deepEqual(blsReadings(bls('CES0000000001'), 'jobs', now)?.map(r => r.change), [10, -11]);
assert.equal(blsReadings(bls('CES0000000001'), 'cpi', now), null);
assert.equal(blsReadings(null, 'jobs', now), null);
const csv = 'observation_date,PCEPI\n2026-09-01,100\n2026-10-01,110\n2026-11-01,99\n';
assert.deepEqual(latestReadings(csv, 'pce', now)?.map(r => r.change), [10, -10]);
assert.equal(latestReadings(csv.replace('110', '.'), 'pce', now), null);
assert.equal(latestReadings(csv.replace('11-01', '12-01'), 'pce', now), null);
assert.equal(latestReadings(csv.replace('PCEPI', 'PAYEMS'), 'pce', now), null);
assert.equal(latestReadings(csv, 'pce', '2026-10-30'), null);
assert.deepEqual(latestReadings('observation_date,A191RL1Q225SBEA\n2026-04-01,2.8\n2026-07-01,-0.1', 'gdp', now),
    [{ period: 'Q2 2026', change: 2.8 }, { period: 'Q3 2026', change: -0.1 }]);
