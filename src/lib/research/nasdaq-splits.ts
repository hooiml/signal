import { parseMarketReportDate } from '../market-observation-date';
import { splitCalendarStart } from './chart-provenance';

const day = 86_400_000;
const easternDay = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});
const asOf = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
});
const record = (value: unknown): Record<string, unknown> | null =>
    typeof value === 'object' && value && !Array.isArray(value) ? value as Record<string, unknown> : null;
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

type Event = { symbol: string; date: string; ratio: string };
export type ConfirmSplit = (event: Event, endDate: string, signal: AbortSignal) => Promise<boolean>;

function readEvent(value: unknown): Event | null {
    const { symbol, name, executionDate, ratio } = record(value) ?? {};
    const parts = typeof executionDate === 'string' && /^(\d{1,2})\/(\d{2})\/(\d{4})$/.exec(executionDate);
    if (!parts || typeof symbol !== 'string' || !/^[A-Z][A-Z0-9]{0,9}$/.test(symbol)
        || typeof name !== 'string' || !name.trim() || typeof ratio !== 'string') return null;
    const date = parseMarketReportDate(`${parts[3]}-${parts[1].padStart(2, '0')}-${parts[2]}`);
    // Percentage stock distributions are also potential share-basis changes.
    const match = /^(\d{1,8}(?:\.\d{1,8})?)(?:%| *: *(\d{1,8}(?:\.\d{1,8})?))$/.exec(ratio);
    if (!date || new Date(date).getUTCDay() % 6 === 0 || !match || !Number(match[1])
        || (match[2] && (!Number(match[2]) || Number(match[1]) === Number(match[2])))) return null;
    return { symbol, date, ratio: ratio.replaceAll(' ', '') };
}

async function readCalendar(start: string, end: string, now: number, signal: AbortSignal) {
    const response = await fetch(`https://api.nasdaq.com/api/calendar/splits?date=${start}`, {
        headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 Signal research dashboard' },
        cache: 'no-store', redirect: 'error', signal,
    });
    if (response.status !== 200) return null;
    const root = record(await response.json());
    const status = record(root?.status);
    const data = record(root?.data);
    const headers = record(data?.headers);
    const rows = data?.rows;
    // Unknown paging or partial-result metadata needs review before trusting absence.
    if (status?.rCode !== 200 || status.bCodeMessage !== null || status.developerMessage !== null
        || root?.message !== null || data?.asOf !== asOf.format(now) || !Array.isArray(rows)
        || Object.keys(root).length !== 3 || Object.keys(data).length !== 3 || Object.keys(status).length !== 3
        || headers?.symbol !== 'SYMBOL' || headers.ratio !== 'RATIO' || headers.executionDate !== 'EFFECTIVE DATE'
        || !rows.length || rows.length >= 500) return null;
    const events: Event[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
        const event = readEvent(row);
        if (!event || event.date < start || Date.parse(event.date) > now + 366 * day) return null;
        const key = event.date + event.symbol;
        if (seen.has(key)) return null;
        seen.add(key);
        events.push(event);
    }
    // The endpoint has no total and silently drops older rows on long requests.
    // Require both edges and at least two distinct execution days per rolling week.
    events.sort((a, b) => a.date.localeCompare(b.date) || a.symbol.localeCompare(b.symbol));
    const dates = [...new Set(events.map(event => event.date))].map(Date.parse);
    const through = Date.parse(end);
    const past = dates.filter(time => time <= through);
    if (!dates.some(time => time >= through && time <= through + 7 * day)
        || past.length < 2 || past[1] - Date.parse(start) >= 7 * day
        || through - past[past.length - 2] >= 7 * day
        || past.some((time, i) => i >= 2 && time - past[i - 2] > 7 * day)) return null;
    return events;
}

async function verifiedCalendar(end: string, now: number, confirm: ConfirmSplit, signal: AbortSignal) {
    const start = splitCalendarStart(end);
    const [wide, recent] = await Promise.all([isoDay(Date.parse(start) - 7 * day), start]
        .map(date => readCalendar(date, end, now, signal)));
    if (!wide || !recent || wide.length <= recent.length
        || JSON.stringify(wide.filter(event => event.date >= start)) !== JSON.stringify(recent)) return null;
    const events = recent.filter(event => event.date <= end);
    // Independently confirm actual dates and factors near opposite ends of the window.
    const controls = events.filter(event => /^(?:[2-9]|[1-9]\d+):1$/.test(event.ratio));
    const first = controls[0], last = controls.at(-1);
    if (!first || !last || first.symbol === last.symbol || Date.parse(last.date) - Date.parse(first.date) < 45 * day
        || !(await Promise.all([first, last].map(event => confirm(event, end, signal)))).every(Boolean)) return null;
    signal.throwIfAborted();
    return events;
}

let cache: { key: string; expires: number; pending: Promise<Event[] | null> } | undefined;

export async function recentNasdaqSplits(
    symbol: string, days: readonly string[], confirm: ConfirmSplit, signal?: AbortSignal,
) {
    const endDate = days.at(-1);
    const now = Date.now(), today = easternDay.format(now);
    if (signal?.aborted || !endDate || endDate > today || Date.parse(today) - Date.parse(endDate) > 4 * day
        || !/^[A-Z]{1,5}$/.test(symbol)) return null;
    // Share one bounded calendar and its controls across the entire Discover shortlist.
    const key = today + endDate;
    if (!cache || cache.key !== key || cache.expires <= now) {
        const timeout = AbortSignal.timeout(4_000);
        const pending = verifiedCalendar(endDate, now, confirm, signal ? AbortSignal.any([signal, timeout]) : timeout)
            .catch(() => null);
        cache = { key, expires: now + 300_000, pending };
        void pending.then(events => {
            if (!events && cache?.pending === pending) {
                cache.expires = signal?.aborted ? 0 : now + 30_000;
                if (!signal?.aborted) console.warn('Split calendar verification failed', timeout.aborted ? 'timeout' : 'unverified');
            }
        });
    }
    const events = await cache.pending;
    if (!events || signal?.aborted || easternDay.format(Date.now()) !== today) return null;
    const startDate = days.find(date => date >= events[0].date);
    if (!startDate) return null;
    const dates = events.filter(event => event.symbol === symbol && event.date >= startDate).map(event => event.date);
    return { dates, coverage: { startDate, endDate }, source: 'Nasdaq split calendar' as const };
}
