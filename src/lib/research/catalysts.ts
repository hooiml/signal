import { unstable_cache } from 'next/cache';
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

type CalendarDay = [string, DiscoveryCatalyst][];

const fetchCalendarDate = async (date: string, signal: AbortSignal): Promise<CalendarDay> => {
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
    if (!data) throw new Error('Nasdaq earnings calendar returned invalid data.');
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
    // Only cache a complete public day. Keep listing selection and scan deadlines out of the cache key.
    const scanDate = (date: string) => {
        const signal = AbortSignal.any([deadline, AbortSignal.timeout(2_000)]);
        const readDay = unstable_cache((day: string) => fetchCalendarDate(day, signal),
            ['nasdaq-earnings-day-v1'], { revalidate: 21600 });
        return new Promise<CalendarDay>((resolve, reject) => {
            signal.throwIfAborted();
            const abort = () => reject(signal.reason);
            signal.addEventListener('abort', abort, { once: true });
            readDay(date).then(resolve, reject)
                .finally(() => signal.removeEventListener('abort', abort));
        });
    };
    const gaps = new Set<string>();
    const retryDates: string[] = [];
    let successfulDays = 0;
    const merge = (date: string, result: PromiseSettledResult<CalendarDay>) => {
        if (result.status === 'rejected') {
            gaps.add(date);
            return;
        }
        successfulDays += 1;
        gaps.delete(date);
        for (const [symbol, catalyst] of result.value) {
            if (!requested.has(symbol)) continue;
            const existing = catalysts.get(symbol);
            if (!existing || catalyst.date < existing.date) catalysts.set(symbol, catalyst);
        }
    };

    let offset = 0;
    for (; offset <= rangeDays && !deadline.aborted; ) {
        const batchSize = Math.min(7, rangeDays - offset + 1);
        const dates = Array.from({ length: batchSize }, (_, index) => calendarDate(offset + index, now));
        const results = await Promise.allSettled(dates.map(scanDate));
        for (const [index, result] of results.entries()) {
            merge(dates[index], result);
            if (result.status === 'rejected' && (result.reason instanceof RetryableEarningsRequestError || result.reason instanceof TypeError)) retryDates.push(dates[index]);
        }
        offset += batchSize;
        if (catalysts.size === requested.size) break;
    }

    // Retry a few transient gaps only when the feed supplied usable days.
    if (successfulDays > 0 && retryDates.length > 0 && !deadline.aborted) {
        const dates = retryDates.slice(0, 4);
        const results = await Promise.allSettled(dates.map(scanDate));
        for (const [index, result] of results.entries()) merge(dates[index], result);
    }

    const exhausted = offset > rangeDays || catalysts.size === requested.size;
    const coverage = successfulDays === 0 ? 'unavailable' : gaps.size > 0 || !exhausted ? 'partial' : 'complete';
    return { catalysts, coverage };
};
