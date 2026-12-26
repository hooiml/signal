import { marketClockTime, parseMarketReportDate } from '../market-observation-date';
import { earningsHistory, type EarningsHistoryInput, type EpsReceipt } from './earnings-history';
import { researchListingKey } from './listing-identity';

export const earningsImportLimit = 128 * 1024;

function record(value: unknown, fields: string, context: string) {
    const allowed = fields.split(' ');
    if (!value || typeof value !== 'object' || Array.isArray(value)
        || Object.keys(value).some(key => !allowed.includes(key))) {
        throw new Error(`Check ${context}. Allowed fields are ${allowed.join(', ')}.`);
    }
    return value as Record<string, unknown>;
}

function rows(value: unknown, field: string, limit: number): unknown[] {
    if (!Array.isArray(value) || value.length > limit) throw new Error(`Supply an array of up to ${limit} ${field}.`);
    return value;
}

function label(value: unknown, field: string) {
    if (typeof value !== 'string' || !value.trim() || value.trim() !== value || value.length > 120
        || /[\p{Cc}\p{Cf}]/u.test(value)) throw new Error(`Supply a plain ${field} (1–120 characters).`);
    return value;
}

function clock(value: unknown, field: string) {
    if (typeof value !== 'string' || !Number.isFinite(marketClockTime(value)) || /\.\d{4}/.test(value)) {
        throw new Error(`${field} needs an ISO timestamp with seconds and a time zone, up to millisecond precision.`);
    }
    return value;
}

const eastern = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

function readCalendar(value: unknown, listingId: string): EarningsHistoryInput['calendar'] {
    if (value === undefined) return undefined;
    const data = record(value, 'listingId version receivedAt sessions', 'calendar');
    if (data.listingId !== listingId) throw new Error(`Calendar must match ${listingId}.`);
    const sessions = new Map<string, { openAt: string; closeAt: string } | null>();
    for (const entry of rows(data.sessions, 'session dates', 366)) {
        const day = record(entry, 'date closed openAt closeAt', 'session');
        const date = parseMarketReportDate(day.date);
        if (!date || sessions.has(date)) throw new Error('Each session needs a unique YYYY-MM-DD date.');
        if (day.closed === true && day.openAt === undefined && day.closeAt === undefined) {
            sessions.set(date, null);
            continue;
        }
        const openAt = clock(day.openAt, 'Session openAt');
        const closeAt = clock(day.closeAt, 'Session closeAt');
        const weekday = new Date(date).getUTCDay();
        if (day.closed !== undefined || weekday === 0 || weekday === 6
            || Date.parse(openAt) % 1000 || Date.parse(closeAt) % 1000
            || eastern.format(Date.parse(openAt)) !== '09:30:00'
            || !['13:00:00', '16:00:00'].includes(eastern.format(Date.parse(closeAt)))) {
            throw new Error(`Check ${date}. Use regular US hours, a 1 pm early close or an explicit closure.`);
        }
        // The history calculation also requires both clocks to fall on this exact New York day.
        sessions.set(date, { openAt, closeAt });
    }
    return { listingId, version: label(data.version, 'calendar version'),
        receivedAt: clock(data.receivedAt, 'Calendar receivedAt'), sessions };
}

export function importEarnings(text: string, symbol: string, now: number) {
    if (text.length > earningsImportLimit || new TextEncoder().encode(text).length > earningsImportLimit)
        throw new Error('Use a JSON document up to 128 KiB.');
    let parsed: unknown;
    try { parsed = JSON.parse(text); } catch { throw new Error('Invalid JSON. Check the example format.'); }
    const data = record(parsed, 'listingId asOf receipts calendar bars', 'document');
    const listing = { market: 'US', symbol, listingId: researchListingKey('US', symbol) };
    const { listingId } = listing;
    if (data.listingId !== listingId) throw new Error(`Use listingId ${listingId} for this equity.`);
    const asOf = clock(data.asOf, 'asOf');
    if (!(Date.parse(asOf) <= now)) throw new Error('Choose an asOf time no later than now.');

    const receipts = rows(data.receipts, 'EPS receipts', 200).map((item, index): EpsReceipt => {
        const context = `Receipt ${index + 1}`;
        const row = record(item, 'listingId kind source period start end currency basis shareBasis eps publishedAt receivedAt', context);
        const { kind, eps, period, currency, basis } = row;
        if (row.listingId !== listingId || (kind !== 'issuer-release' && kind !== 'consensus')
            || period !== 'quarter' || currency !== 'USD' || basis !== 'GAAP diluted'
            || typeof eps !== 'number' || !Number.isFinite(eps)) {
            throw new Error(`${context} must be ${listingId} quarterly GAAP diluted EPS in USD from consensus or issuer-release.`);
        }
        const start = parseMarketReportDate(row.start);
        const end = parseMarketReportDate(row.end);
        const days = start && end ? 1 + (Date.parse(end) - Date.parse(start)) / 86400000 : 0;
        if (!start || !end || days < 80 || days > 100) throw new Error(`${context} needs quarter dates spanning 80–100 days.`);
        const publishedAt = clock(row.publishedAt, context + ' publishedAt');
        const receivedAt = clock(row.receivedAt, context + ' receivedAt');
        if (Date.parse(publishedAt) > Date.parse(receivedAt)) throw new Error(`${context} was received before publication.`);
        return { ...listing, kind, eps, period, currency, basis, start, end, publishedAt, receivedAt,
            source: label(row.source, context + ' source'), shareBasis: label(row.shareBasis, context + ' shareBasis') };
    });
    const bars = rows(data.bars === undefined ? [] : data.bars, 'closes', 200).map((item, index) => {
        const context = `Close ${index + 1}`;
        const row = record(item, 'listingId date close currency basis comparable vintage receivedAt', context);
        const { close, currency, basis, comparable } = row;
        const date = parseMarketReportDate(row.date);
        if (row.listingId !== listingId || !date || typeof close !== 'number' || !Number.isFinite(close)
            || close <= 0 || currency !== 'USD' || basis !== 'regular-split-only' || typeof comparable !== 'boolean') {
            throw new Error(`${context} needs a dated ${listingId} regular-split-only USD price and a comparable flag.`);
        }
        return { ...listing, date, close, currency, basis, comparable, vintage: label(row.vintage, context + ' vintage'),
            receivedAt: clock(row.receivedAt, context + ' receivedAt') };
    });
    return earningsHistory({ listing, asOf, receipts, bars, calendar: readCalendar(data.calendar, listingId) });
}
