import { unstable_cache } from 'next/cache';
import { fetchFizlandWeek, IncompleteWeek, type EarningsDay } from './fizland-earnings';
import { DISCOVERY_EARNINGS_UNAVAILABLE_WARNING, EARNINGS_COVERAGE_PARTIAL_WARNING, type DiscoveryCatalyst } from '../types/research-discovery';

export { EARNINGS_COVERAGE_PARTIAL_WARNING };

export type CatalystCoverage = 'complete' | 'partial' | 'unavailable';

export type UpcomingCatalysts = {
    readonly catalysts: ReadonlyMap<string, DiscoveryCatalyst>;
    readonly coverage: CatalystCoverage;
};

export const earningsCoverageWarning = (coverage: CatalystCoverage): string | null =>
    coverage === 'complete' ? null : coverage === 'partial' ? EARNINGS_COVERAGE_PARTIAL_WARNING : DISCOVERY_EARNINGS_UNAVAILABLE_WARNING;

class RetryableEarningsRequestError extends Error {}

const objectValue = (value: unknown): Record<string, unknown> | null =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null;

const calendarDate = (offset: number, now: Date): string => {
    const date = new Date(now);
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
};

const timingValue = (value: unknown): DiscoveryCatalyst['timing'] => {
    if (value === 'time-pre-market') return 'pre-market';
    if (value === 'time-after-hours') return 'after-hours';
    return 'time-not-supplied';
};

const nasdaqDate = new Intl.DateTimeFormat('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});

const fetchCalendarDate = async (date: string, signal: AbortSignal): Promise<EarningsDay['rows']> => {
    signal.throwIfAborted();
    const response = await fetch(`https://api.nasdaq.com/api/calendar/earnings?date=${date}`, {
        headers: {
            Accept: 'application/json, text/plain, */*',
            Origin: 'https://www.nasdaq.com',
            Referer: 'https://www.nasdaq.com/',
            'User-Agent': 'Mozilla/5.0 Signal research dashboard',
        },
        // A cached fetch can keep reading a cloned body after the scan has timed out.
        cache: 'no-store',
        signal,
    });
    if (response.status >= 500 && response.status < 600) throw new RetryableEarningsRequestError(`Nasdaq earnings calendar failed (${response.status}).`);
    if (!response.ok) throw new Error(`Nasdaq earnings calendar failed (${response.status}).`);
    const root = objectValue(await response.json());
    signal.throwIfAborted();
    const data = objectValue(root?.data);
    if (!data || (data.asOf !== undefined && data.asOf !== nasdaqDate.format(new Date(date)))) {
        throw new Error('Nasdaq earnings calendar returned invalid data.');
    }
    const rows = data.rows;
    if (rows === null) return [];
    if (!Array.isArray(rows)) throw new Error('Nasdaq earnings calendar returned invalid data.');
    const catalysts = new Map<string, DiscoveryCatalyst>();
    for (const raw of rows) {
        const row = objectValue(raw);
        if (!row || typeof row.symbol !== 'string' || row.symbol.trim().length === 0) throw new Error('Nasdaq earnings calendar returned an invalid row.');
        for (const field of ['fiscalQuarterEnding', 'epsForecast']) {
            if (row[field] !== undefined && row[field] !== null && typeof row[field] !== 'string') throw new Error('Nasdaq earnings calendar returned an invalid row.');
        }
        const symbol = row.symbol.trim().toUpperCase();
        catalysts.set(symbol, {
            date,
            type: 'earnings',
            timing: timingValue(row?.time),
            fiscalQuarterEnding: typeof row?.fiscalQuarterEnding === 'string' ? row.fiscalQuarterEnding : null,
            epsForecast: typeof row?.epsForecast === 'string' ? row.epsForecast : null,
            source: 'Nasdaq earnings calendar',
        });
    }
    return [...catalysts];
};

const cacheSeconds = 21_600;
const fresh = (day: EarningsDay) => {
    const age = Date.now() - day.fetchedAt;
    return age >= -60_000 && age < cacheSeconds * 1000;
};

// Bound the cache lookup and the entire body read, even if the transport ignores abort.
const readCalendar = async (date: string, provider: 'nasdaq' | 'fizland', deadline: AbortSignal) => {
    const signal = provider === 'nasdaq' ? AbortSignal.any([deadline, AbortSignal.timeout(2_000)]) : deadline;
    const read = unstable_cache(async (start: string): Promise<EarningsDay[]> => {
        const days = provider === 'nasdaq'
            ? [{ date: start, rows: await fetchCalendarDate(start, signal), fetchedAt: Date.now() }]
            : await fetchFizlandWeek(start, signal);
        signal.throwIfAborted();
        if (!days.every(fresh)) throw new IncompleteWeek(days.filter(fresh));
        return days;
    }, [`${provider}-earnings-v2`], { revalidate: cacheSeconds });
    return new Promise<EarningsDay[]>((resolve, reject) => {
        signal.throwIfAborted();
        const abort = () => reject(signal.reason);
        signal.addEventListener('abort', abort, { once: true });
        read(date).then(resolve, error => error instanceof IncompleteWeek ? resolve(error.days) : reject(error))
            .finally(() => signal.removeEventListener('abort', abort));
    });
};

export const fetchUpcomingCatalysts = async (
    symbols: readonly string[],
    rangeDays = 20,
    now = new Date(),
): Promise<UpcomingCatalysts> => {
    if (!Number.isInteger(rangeDays) || rangeDays < 0 || rangeDays > 90) throw new Error('Catalyst range must be between 0 and 90 days.');
    const requested = new Set(symbols);
    const catalysts = new Map<string, DiscoveryCatalyst>();
    if (requested.size === 0) return { catalysts, coverage: 'complete' };
    const deadline = AbortSignal.timeout(8_000);
    const scanDate = (date: string) => readCalendar(date, 'nasdaq', deadline);
    const dates = Array.from({ length: rangeDays + 1 }, (_, i) => calendarDate(i, now));
    const gaps = new Set(dates);
    const retryDates: string[] = [];
    const merge = (day: EarningsDay) => {
        // Next may serve a previous value while revalidating. Never use an expired day.
        if (!fresh(day) || !gaps.delete(day.date)) return;
        for (const [symbol, catalyst] of day.rows) {
            if (!requested.has(symbol)) continue;
            const existing = catalysts.get(symbol);
            // The two feeds can disagree on an estimate. Keep a supplied Nasdaq date.
            if (!existing || (existing.source === catalyst.source && catalyst.date < existing.date)) catalysts.set(symbol, catalyst);
        }
    };

    let offset = 0;
    for (; offset <= rangeDays && !deadline.aborted; ) {
        const batch = dates.slice(offset, offset + 7);
        const results = await Promise.allSettled(batch.map(scanDate));
        for (const [index, result] of results.entries()) {
            if (result.status === 'fulfilled') result.value.forEach(merge);
            else if (result.reason instanceof RetryableEarningsRequestError || result.reason instanceof TypeError) retryDates.push(batch[index]);
        }
        offset += batch.length;
        // Even a few stalled dates per batch can otherwise spend the whole fallback budget.
        const stalled = results.some(result => result.status === 'rejected' && result.reason?.name === 'TimeoutError');
        if (catalysts.size === requested.size || stalled || batch.every(date => gaps.has(date))) break;
    }

    // Retry a few transient gaps only when the feed supplied usable days.
    if (gaps.size < dates.length && retryDates.length > 0 && !deadline.aborted) {
        const results = await Promise.allSettled(retryDates.slice(0, 4).map(scanDate));
        for (const result of results) if (result.status === 'fulfilled') result.value.forEach(merge);
    }

    const needed = catalysts.size === requested.size ? dates.slice(0, offset) : dates;
    // Use stable Monday keys across dates and ranges. Only merge missing, in-range days.
    const mondayOffset = (now.getUTCDay() + 6) % 7;
    const weeks: string[] = [];
    for (let i = -mondayOffset; i < needed.length; i += 7) {
        if (needed.slice(Math.max(0, i), i + 7).some(date => gaps.has(date))) weeks.push(calendarDate(i, now));
    }
    // At most 14 weekly requests for 91 inclusive dates, seven in flight at a time.
    const worker = async () => {
        while (!deadline.aborted && weeks.length) {
            const start = weeks.shift();
            if (!start) return;
            const days = await readCalendar(start, 'fizland', deadline).catch(() => []);
            days.forEach(merge);
        }
    };
    await Promise.all(Array.from({ length: Math.min(7, weeks.length) }, worker));
    const coverage = gaps.size === dates.length ? 'unavailable' : needed.some(date => gaps.has(date)) ? 'partial' : 'complete';
    return { catalysts, coverage };
};
