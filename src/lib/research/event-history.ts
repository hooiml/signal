import type { ResearchMacroEvent, ResearchMacroIndicator } from '../types/research-calendar';
import { parseMarketReportDate } from '../market-observation-date';
import { policyMeetings } from '../policy-meetings';

export const releaseSeries = { cpi: 'CUSR0000SA0', jobs: 'CES0000000001', gdp: 'A191RL1Q225SBEA', pce: 'PCEPI' } as const;

export function blsReadings(payload: unknown, indicator: 'cpi' | 'jobs', now: string) {
    const data = payload as { status?: string; Results?: { series?: { seriesID: string; data?: unknown[] }[] } };
    const series = data?.Results?.series;
    if (data?.status !== 'REQUEST_SUCCEEDED' || !Array.isArray(series) || series.length !== 1
        || series[0]?.seriesID !== releaseSeries[indicator] || !Array.isArray(series[0].data)) return null;
    const periods = series[0].data.slice(0, 3).reverse().flatMap(item => {
        const row = item as { year?: string; period?: string; value?: string };
        if (typeof row?.year !== 'string' || !/^\d{4}$/.test(row.year)
            || typeof row.period !== 'string' || !/^M(0[1-9]|1[0-2])$/.test(row.period)
            || typeof row.value !== 'string' || !/^\d+(?:\.\d+)?$/.test(row.value)) return [];
        return [{ date: row.year + '-' + row.period.slice(1) + '-01', value: Number(row.value) }];
    });
    return changes(periods, indicator, now);
}

export function latestReadings(csv: string, indicator: 'gdp' | 'pce', now: string) {
    const [header, ...rows] = csv.trim().split(/\r?\n/);
    if (header !== 'observation_date,' + releaseSeries[indicator]) return null;
    const periods = rows.slice(indicator === 'gdp' ? -2 : -3).flatMap(line => {
        const [date, raw, extra] = line.split(',');
        if (extra !== undefined || !/^-?\d+(?:\.\d+)?$/.test(raw)) return [];
        return [{ date, value: Number(raw) }];
    });
    return changes(periods, indicator, now);
}

// Keep revised observation periods separate from the scheduled publication date.
function changes(periods: { date: string; value: number }[], indicator: ResearchMacroIndicator, now: string) {
    if (periods.length !== (indicator === 'gdp' ? 2 : 3)) return null;
    if (periods.some(({ date, value }) => !parseMarketReportDate(date, now) || !date.endsWith('-01')
        || !Number.isFinite(value) || (indicator !== 'gdp' && value <= 0)
        || (indicator === 'gdp' && !/^\d{4}-(01|04|07|10)-01$/.test(date)))) return null;
    for (let i = 1; i < periods.length; i++) {
        const next = new Date(periods[i - 1].date);
        next.setUTCMonth(next.getUTCMonth() + (indicator === 'gdp' ? 3 : 1));
        if (next.toISOString().slice(0, 10) !== periods[i].date) return null;
    }
    return periods.slice(-2).map(({ date, value }, index) => {
        const month = Number(date.slice(5, 7));
        const prior = periods[index].value;
        const period = indicator === 'gdp' ? `Q${Math.ceil(month / 3)} ${date.slice(0, 4)}` : date.slice(0, 7);
        const change = indicator === 'gdp' ? value : indicator === 'jobs' ? value - prior : (value / prior - 1) * 100;
        return { period, change: Number(change.toFixed(indicator === 'jobs' ? 0 : 2)) };
    });
}

export function priorRelease(event: ResearchMacroEvent, today: string) {
    if (event.previousDate && event.previousDate < today) return event.previousDate;
    if (event.category !== 'monetary-policy' || /strategy/i.test(event.title)) return;
    return policyMeetings[event.market].dates.filter(date => date < today && date < event.date).at(-1);
}

export function sessionMove(points: readonly { time: string; close: number }[], date: string) {
    const index = points.findIndex(point => point.time === date);
    if (index < 1 || points.some((point, i) => !parseMarketReportDate(point.time)
        || !Number.isFinite(point.close) || point.close <= 0 || (i && point.time <= points[i - 1].time))) return null;
    const previous = points[index - 1];
    if (Date.parse(date) - Date.parse(previous.time) > 4 * 86_400_000) return null;
    return { start: previous.time, end: date, percent: (points[index].close / previous.close - 1) * 100 };
}

const myTime = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kuala_Lumpur',
});
const etHour = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'America/New_York' });

export function releaseClock(event: ResearchMacroEvent, now: number) {
    const match = /^(\d\d):(\d\d) (ET|MYT|UTC)$/.exec(event.timeLabel ?? '');
    if (!match || +match[1] > 23 || +match[2] > 59) {
        const today = new Date(now).toISOString().slice(0, 10);
        return { label: event.date + ' · ' + (event.timeLabel ?? 'Time pending'), elapsed: event.date < today, at: null };
    }
    // The scheduled US economic releases occur during the day, after any DST transition.
    const offset = match[3] === 'ET' ? 12 - Number(etHour.format(new Date(event.date + 'T12:00:00Z')))
        : match[3] === 'MYT' ? -8 : 0;
    const at = Date.parse(`${event.date}T${match[1]}:${match[2]}:00Z`) + offset * 3_600_000;
    const minutes = Math.ceil((at - now) / 60_000);
    const countdown = minutes >= 1440 ? Math.floor(minutes / 1440) + 'd'
        : minutes >= 60 ? Math.floor(minutes / 60) + 'h ' + minutes % 60 + 'm' : minutes + 'm';
    const localTime = myTime.format(at) + ' MYT';
    return { localTime, label: localTime + ' · ' + (minutes > 0 ? 'in ' + countdown : 'scheduled time passed'), elapsed: at <= now, at };
}

/** Limit the number of slots only after joining all releases at a known instant. */
export function upcomingReleases(events: readonly ResearchMacroEvent[], market: ResearchMacroEvent['market'], now: number) {
    const groups = new Map<number | string, { clock: ReturnType<typeof releaseClock>; events: ResearchMacroEvent[] }>();
    for (const event of events) {
        if (event.market !== market) continue;
        const clock = releaseClock(event, now);
        if (clock.elapsed) continue;
        const key = clock.at ?? event.id;
        const group = groups.get(key);
        if (group) group.events.push(event);
        else groups.set(key, { clock, events: [event] });
    }
    return [...groups.values()].sort((a, b) => {
        if (a.clock.at !== null && b.clock.at !== null) return a.clock.at - b.clock.at;
        return a.events[0].date.localeCompare(b.events[0].date) || Number(a.clock.at === null) - Number(b.clock.at === null);
    }).slice(0, 4);
}
