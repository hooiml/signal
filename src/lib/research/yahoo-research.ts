import { parseMarketReportDate } from '../market-observation-date';
import { toYahooSymbol } from './listing-identity';
export { toYahooSymbol } from './listing-identity';
import type { ResearchMarket } from '../types/research';
import type { ResearchChart, ResearchChartPoint, ResearchSnapshot } from '../types/research-snapshot';
import { readResearchChartProvenance } from './chart-provenance';
import { recentNasdaqSplits, type ConfirmSplit } from './nasdaq-splits';
import { calculateTechnicals, type TechnicalSnapshot } from './technicals';
import { calculateTechnicalSeries } from './technical-series';

type SplitRequest = {
    readonly symbol: string;
    readonly exchange: string;
    readonly firstTrade: number;
    readonly days: readonly string[];
    readonly valuationStart: string;
};

export type YahooResearchResult = {
    readonly instrumentType?: string | null;
    readonly sharesOutstanding?: number | null;
    readonly observedAt?: string | null;
    readonly scanPriceBasis?: 'quote' | 'close';
    readonly splitDates?: readonly string[];
    readonly splitCoverage?: { readonly startDate: string; readonly endDate: string };
    readonly splitRequest?: SplitRequest;
    readonly name: string | null;
    readonly currency: string | null;
    readonly price: number | null;
    readonly dailyChangePercent: number | null;
    readonly fiftyTwoWeekHigh?: number | null;
    readonly technicals: TechnicalSnapshot;
    readonly chart: ResearchChart & { readonly dailyHistoryMetadataVerified?: true };
    readonly history: {
        readonly observations?: readonly { readonly date: string; readonly close: number | null; readonly adjustedClose: number | null }[];
        readonly closes: readonly number[];
        readonly adjustedCloses: readonly number[];
        readonly volumes: readonly number[];
    };
};

export type YahooQuoteResult = Pick<YahooResearchResult, 'name' | 'currency' | 'price' | 'dailyChangePercent' | 'observedAt' | 'fiftyTwoWeekHigh'> & {
    readonly recentCloses?: readonly number[];
    readonly openingGap?: ResearchSnapshot['quote']['openingGap'];
};

export class YahooChartRequestError extends Error {
    constructor(readonly status: number) {
        super(`Yahoo Finance request failed (${status}).`);
    }
}

const objectValue = (value: unknown): Record<string, unknown> | null =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null;

const numberValue = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null;
const stringValue = (value: unknown): string | null => typeof value === 'string' && value.trim() ? value : null;
const numericArray = (value: unknown): number[] => Array.isArray(value) ? value.filter((item): item is number => numberValue(item) !== null) : [];
const rawArray = (value: unknown): readonly unknown[] => Array.isArray(value) ? value : [];
const providerTimestamp = (value: unknown): string | null => {
    const seconds = numberValue(value);
    if (seconds === null) return null;
    const date = new Date(seconds * 1_000);
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

const chartPoints = (timestamps: readonly unknown[], quote: Record<string, unknown>): readonly ResearchChartPoint[] => {
    const opens = rawArray(quote.open);
    const highs = rawArray(quote.high);
    const lows = rawArray(quote.low);
    const closes = rawArray(quote.close);
    const volumes = rawArray(quote.volume);
    const rows = timestamps.flatMap((timestamp, index) => {
        const time = providerTimestamp(timestamp);
        const open = numberValue(opens[index]);
        const high = numberValue(highs[index]);
        const low = numberValue(lows[index]);
        const close = numberValue(closes[index]);
        if (time === null || open === null || high === null || low === null || close === null) return [];
        return [{
            time: time.slice(0, 10),
            open,
            high,
            low,
            close,
            volume: numberValue(volumes[index]),
        }];
    });
    const indicators = calculateTechnicalSeries(rows);
    return rows.map((row, index) => ({
        ...row,
        ...indicators[index],
    }));
};

// A longer split request must not feed older prices into charts, technicals or rankings.
function trailingYearOffset(timestamps: readonly unknown[]) {
    const last = parseMarketReportDate(providerTimestamp(timestamps.at(-1))?.slice(0, 10));
    if (!last) return timestamps.length;
    const boundary = String(Number(last.slice(0, 4)) - 1) + last.slice(4);
    return timestamps.findIndex(time => (providerTimestamp(time)?.slice(0, 10) ?? '') > boundary);
}

function yahooSplits(events: unknown, timestamps: readonly unknown[], closes: readonly unknown[], requested: boolean) {
    const map = objectValue(objectValue(events)?.splits);
    const entries = Object.entries(map ?? {});
    let complete = requested && entries.length <= 100 && timestamps.length === closes.length;
    const dates = entries.flatMap(([key, value]) => {
        const event = objectValue(value);
        const date = parseMarketReportDate(providerTimestamp(event?.date)?.slice(0, 10));
        const numerator = numberValue(event?.numerator), denominator = numberValue(event?.denominator);
        if (!date || !Number.isSafeInteger(event?.date) || key !== String(event?.date)
            || !numerator || numerator <= 0 || !denominator || denominator <= 0
            || (event?.splitRatio !== undefined && event.splitRatio !== `${numerator}:${denominator}`)) complete = false;
        // Retain a known split as a veto even if another entry is corrupt.
        return date ? [date] : [];
    }).sort();
    const unknown = { dates, coverage: undefined, days: undefined };
    if (!complete) return unknown;

    // Bound the evidence by positive closes. Do not bridge internal holes or
    // more than a week between daily bars, even with an explicit empty map.
    const days = timestamps.map(time => Number.isSafeInteger(time) ? providerTimestamp(time)?.slice(0, 10) ?? '' : '');
    const positive = (value: unknown) => (numberValue(value) ?? 0) > 0;
    const first = closes.findIndex(positive);
    const last = closes.reduce<number>((index, value, i) => positive(value) ? i : index, -1);
    for (let i = 0; i < days.length; i++) {
        const date = days[i], previous = days[i - 1];
        if (!date || !parseMarketReportDate(date) || (i > first && i < last && !positive(closes[i]))
            || (previous && (date <= previous || Date.parse(date) - Date.parse(previous) > 7 * 86_400_000))) return unknown;
    }
    const startDate = days[first], endDate = days[last];
    if (!startDate || !endDate || dates.some(date => date < startDate || date > endDate)) return unknown;
    return { dates, coverage: map ? { startDate, endDate } : undefined,
        days: first === 0 && last === days.length - 1 ? days : undefined };
}

// Only an omitted map on an otherwise verified US equity window can trigger a second read.
// A malformed map or any known event must never be replaced.
function splitRequest(meta: Record<string, unknown>, events: unknown, days: readonly string[] | undefined,
    observedAt: string | null, valuationStart: string | undefined): SplitRequest | undefined {
    const firstTrade = numberValue(meta.firstTradeDate);
    const listed = parseMarketReportDate(providerTimestamp(firstTrade)?.slice(0, 10));
    const actions = objectValue(events);
    if (!days || days.length > 1_400 || !valuationStart || observedAt?.slice(0, 10) !== days.at(-1)
        || !Number.isSafeInteger(meta.regularMarketTime) || (numberValue(meta.regularMarketPrice) ?? 0) <= 0
        || (events !== undefined && (!actions || actions.splits !== undefined))
        || typeof meta.symbol !== 'string' || !/^[A-Z0-9.-]{1,15}$/.test(meta.symbol)
        || meta.currency !== 'USD' || meta.instrumentType !== 'EQUITY' || meta.exchangeTimezoneName !== 'America/New_York'
        || typeof meta.exchangeName !== 'string' || !meta.exchangeName || !firstTrade || !Number.isSafeInteger(firstTrade)
        || !listed || listed >= days[0]) return;
    return { symbol: meta.symbol, exchange: meta.exchangeName, firstTrade, days, valuationStart };
}

function longerSplitHistory(payload: unknown, request: SplitRequest, period1: number) {
    const chart = objectValue(objectValue(payload)?.chart);
    const results = rawArray(chart?.result);
    const row = objectValue(results[0]);
    const meta = objectValue(row?.meta);
    const quotes = rawArray(objectValue(row?.indicators)?.quote);
    const times = rawArray(row?.timestamp);
    if (chart?.error !== null || results.length !== 1 || !row || quotes.length !== 1
        || meta?.symbol !== request.symbol || meta.exchangeName !== request.exchange || meta.firstTradeDate !== request.firstTrade
        || meta.currency !== 'USD' || meta.instrumentType !== 'EQUITY' || meta.exchangeTimezoneName !== 'America/New_York'
        || !Number.isSafeInteger(meta.regularMarketTime) || providerTimestamp(meta.regularMarketTime)?.slice(0, 10) !== request.days.at(-1)
        || meta.range !== '' || meta.dataGranularity !== '1d' || times.length > 11_000 || times.length < request.days.length
        || (row.events !== undefined && !objectValue(row.events))) return null;
    const { coverage, dates, days } = yahooSplits(row.events, times, rawArray(objectValue(quotes[0])?.close), true);
    if (!days || days[0] >= request.days[0] || !dates.every(date => days.includes(date))
        || Date.parse(days[0]) < period1 * 1000 || Date.parse(days[0]) > Math.max(period1, request.firstTrade) * 1000 + 7 * 86_400_000
        || !request.days.every((day, i) => days[days.length - request.days.length + i] === day)) return null;
    if (objectValue(row.events)?.splits === undefined) return 'omitted' as const;
    return coverage && dates.length ? dates : null;
}

const confirmCalendarSplit: ConfirmSplit = async ({ symbol, date, ratio }, endDate, signal) => {
    const payload = await fetchYahooChartPayload(symbol, '1y', true, signal);
    const chart = objectValue(objectValue(payload)?.chart);
    const rows = rawArray(chart?.result);
    const row = objectValue(rows[0]), meta = objectValue(row?.meta);
    const quotes = rawArray(objectValue(row?.indicators)?.quote);
    if (chart?.error !== null || rows.length !== 1 || !row || quotes.length !== 1
        || meta?.symbol !== symbol || meta.range !== '1y' || meta.dataGranularity !== '1d'
        || meta.currency !== 'USD' || meta.exchangeTimezoneName !== 'America/New_York') return false;
    const { coverage, days } = yahooSplits(row.events, rawArray(row.timestamp), rawArray(objectValue(quotes[0])?.close), true);
    if (!coverage || coverage.endDate < endDate || !days?.includes(date)) return false;
    return Object.values(objectValue(objectValue(row.events)?.splits) ?? {}).some(value => {
        const actual = objectValue(value);
        return providerTimestamp(actual?.date)?.slice(0, 10) === date && actual?.splitRatio === ratio;
    });
};

const splitCache = new Map<string, { expires: number; dates: ReturnType<typeof longerSplitHistory> }>();

export async function recoverYahooSplits(request: SplitRequest, signal?: AbortSignal) {
    const { symbol, days, valuationStart } = request;
    const endDate = days[days.length - 1];
    const key = [symbol, request.exchange, request.firstTrade, ...days].join('|');
    const cached = splitCache.get(key);
    let dates = cached && cached.expires > Date.now() ? cached.dates : undefined;
    if (dates === undefined) {
        // range=max silently aggregates daily bars and buckets event keys by month or quarter.
        const period2 = Date.parse(endDate) / 1000 + 86_400;
        const period1 = period2 - 40 * 365 * 86_400;
        const query = new URLSearchParams({ interval: '1d', period1: String(period1), period2: String(period2),
            includeAdjustedClose: 'false', events: 'splits' });
        try {
            const timeout = AbortSignal.timeout(2_000);
            const response = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?${query}`, {
                headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 Signal research dashboard' },
                cache: 'no-store', redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
            });
            if (response.status !== 200) return null;
            dates = longerSplitHistory(await response.json(), request, period1);
            const oldest = splitCache.keys().next().value;
            if (splitCache.size >= 100 && oldest) splitCache.delete(oldest);
            splitCache.set(key, { expires: Date.now() + (Array.isArray(dates) ? 21_600_000 : 900_000), dates });
        } catch {
            return null;
        }
    }
    if (!dates || signal?.aborted) return null;
    if (dates === 'omitted') {
        if (!['NYQ', 'NMS', 'NGM', 'NCM'].includes(request.exchange)) return null;
        const splits = await recentNasdaqSplits(symbol, days, confirmCalendarSplit, signal);
        if (!splits) return null;
        const startDate = splits.coverage.startDate > valuationStart ? splits.coverage.startDate : valuationStart;
        return { splits, splitDates: splits.dates.filter(date => date >= startDate), splitCoverage: { startDate, endDate } };
    }
    return {
        splitDates: dates.filter(date => date >= valuationStart),
        splitCoverage: { startDate: valuationStart, endDate },
        splits: { dates: dates.filter(date => date >= days[0]), coverage: { startDate: days[0], endDate } },
    };
}

async function withSplitHistory(data: YahooResearchResult, market: ResearchMarket, signal?: AbortSignal) {
    const provenance = data.chart.provenance;
    if (market !== 'US' || !provenance || !data.splitRequest) return data;
    const recovered = await recoverYahooSplits(data.splitRequest, signal);
    if (!recovered) return data;
    const { splits, splitDates, splitCoverage } = recovered;
    return { ...data, splitDates, splitCoverage, chart: { ...data.chart, provenance: { ...provenance, splits } } };
}

export const parseYahooResearchChart = (
    payload: unknown, splitEventsRequested = false, extended?: { symbol: string; trailingYear: boolean }, expectedSymbol?: string,
): YahooResearchResult => {
    const root = objectValue(payload);
    const chart = objectValue(root?.chart);
    const results = chart?.result;
    const raw = Array.isArray(results) ? objectValue(results[0]) : null;
    const meta = objectValue(raw?.meta);
    const indicators = objectValue(raw?.indicators);
    const quoteEntries = indicators?.quote;
    const rawQuote = Array.isArray(quoteEntries) ? objectValue(quoteEntries[0]) : null;
    const adjustedCloseEntries = indicators?.adjclose;
    const rawAdjusted = Array.isArray(adjustedCloseEntries) ? objectValue(adjustedCloseEntries[0]) : null;
    if (!raw || !meta || !rawQuote) throw new Error('Yahoo Finance returned an invalid chart response.');
    if (expectedSymbol !== undefined && (chart?.error != null || !Array.isArray(results) || results.length !== 1
        || meta.symbol !== expectedSymbol)) throw new Error('Yahoo Finance chart listing identity could not be verified.');
    const allTimestamps = rawArray(raw.timestamp);
    const verified = (!extended || (meta.symbol === extended.symbol && meta.range === '5y' && meta.dataGranularity === '1d'))
        && chart?.error == null && Array.isArray(results) && results.length === 1
        && Array.isArray(quoteEntries) && quoteEntries.length === 1;
    const splits = yahooSplits(raw.events, allTimestamps, rawArray(rawQuote.close), splitEventsRequested && verified);
    const offset = extended?.trailingYear ? trailingYearOffset(allTimestamps) : 0;
    const timestamps = allTimestamps.slice(offset);
    const quote = {
        open: rawArray(rawQuote.open).slice(offset), high: rawArray(rawQuote.high).slice(offset),
        low: rawArray(rawQuote.low).slice(offset), close: rawArray(rawQuote.close).slice(offset),
        volume: rawArray(rawQuote.volume).slice(offset),
    };
    const adjustedClose = rawArray(rawAdjusted?.adjclose).slice(offset);

    const closes = numericArray(quote.close);
    const adjustedCloses = numericArray(adjustedClose);
    const points = chartPoints(timestamps, quote);
    const regularPrice = numberValue(meta.regularMarketPrice);
    const price = regularPrice ?? closes.at(-1) ?? null;
    // The metadata clock belongs to regularMarketPrice only. A last-close fallback must
    // retain that close's original timestamp index, including gaps in the raw arrays.
    const fallbackCloseIndex = quote.close.reduce<number>((last, value, index) => numberValue(value) === null ? last : index, -1);
    const observedSeconds = regularPrice !== null
        ? numberValue(meta.regularMarketTime)
        : fallbackCloseIndex < 0 ? null : numberValue(timestamps[fallbackCloseIndex]);
    const observedAt = observedSeconds !== null && Number.isFinite(new Date(observedSeconds * 1_000).getTime())
        ? new Date(observedSeconds * 1_000).toISOString()
        : null;
    const previousClose = closes.at(-2) ?? null;
    const calculated = calculateTechnicals(closes, numericArray(quote.volume));
    const latest = points.at(-1);
    const observations = timestamps.flatMap((timestamp, index) => {
        const seconds = numberValue(timestamp);
        if (seconds === null || !Number.isFinite(new Date(seconds * 1000).getTime())) return [];
        return [{ date: new Date(seconds * 1000).toISOString().slice(0, 10), close: numberValue(quote.close[index]), adjustedClose: numberValue(adjustedClose[index]) }];
    });
    // Keep current SEC counts within the original quote window. Annual comparisons
    // can use the entire verified event interval, independent of plotted prices.
    const startDate = observations.find(row => (row.close ?? 0) > 0)?.date;
    const splitCoverage = splits.coverage && startDate ? { startDate, endDate: splits.coverage.endDate } : undefined;
    const splitDates = splitCoverage ? splits.dates.filter(date => date >= splitCoverage.startDate) : splits.dates;
    const request = extended && !splitCoverage ? splitRequest(meta, raw.events, splits.days, observedAt, startDate) : undefined;
    const regular = objectValue(objectValue(meta.currentTradingPeriod)?.regular);
    const startsAt = providerTimestamp(regular?.start);
    // For daily bars Yahoo publishes the opening timestamp. Match the actual bar
    // before using the reported session end and the dated regular-market clock.
    const regularSession = startsAt && startsAt === providerTimestamp(timestamps.at(-1))
        ? { date: startsAt.slice(0, 10), startsAt, endsAt: providerTimestamp(regular?.end),
            confirmedAt: regularPrice !== null && regularPrice > 0 ? providerTimestamp(meta.regularMarketTime) : null }
        : null;
    const provenance = readResearchChartProvenance({
        source: 'Yahoo Finance',
        currency: meta.currency,
        exchangeTimezone: meta.exchangeTimezoneName,
        regularSession,
        splits,
    }, points);
    const raw52High = numberValue(meta.fiftyTwoWeekHigh);
    const fiftyTwoWeekHigh = raw52High !== null && raw52High > 0 ? raw52High : null;
    return {
        instrumentType: stringValue(meta.instrumentType),
        sharesOutstanding: numberValue(meta.sharesOutstanding) !== null && Number(meta.sharesOutstanding) > 0 ? Number(meta.sharesOutstanding) : null,
        observedAt,
        ...(verified && extended?.trailingYear && price !== null && {
            scanPriceBasis: regularPrice !== null ? 'quote' : 'close',
        }),
        splitDates,
        ...(request && { splitRequest: request }),
        ...(splitCoverage && { splitCoverage }),
        name: stringValue(meta.longName) ?? stringValue(meta.shortName) ?? stringValue(meta.symbol),
        currency: stringValue(meta.currency),
        price,
        dailyChangePercent: price === null || previousClose === null || previousClose === 0
            ? null
            : Number((((price - previousClose) / previousClose) * 100).toFixed(2)),
        fiftyTwoWeekHigh,
        technicals: {
            ...calculated,
            ma50: latest?.ma50 ?? calculated.ma50,
            ma200: latest?.ma200 ?? calculated.ma200,
            averageVolume20: latest?.averageVolume20 ?? calculated.averageVolume20,
            rsi14: latest?.rsi14 ?? calculated.rsi14,
            macd: latest?.macd ?? calculated.macd,
        },
        chart: { interval: '1d', points, provenance,
            ...(extended && !extended.trailingYear && verified && { dailyHistoryMetadataVerified: true }) },
        history: { closes, adjustedCloses, volumes: numericArray(quote.volume), observations },
    };
};

export const fetchYahooChartPayload = async (
    providerSymbol: string,
    range: '5d' | '1y' | '5y' | '10y',
    includeSplitEvents = false,
    signal?: AbortSignal,
) => {
    const query = new URLSearchParams({ interval: '1d', range });
    if (includeSplitEvents) query.set('events', 'splits');
    const requestTimeout = AbortSignal.timeout(10_000);
    const response = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(providerSymbol)}?${query.toString()}`, {
        headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 Signal research dashboard' },
        cache: 'no-store',
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, requestTimeout]) : requestTimeout,
    });
    if (!response.ok) throw new YahooChartRequestError(response.status);
    return response.json();
};

export const fetchYahooResearch = async (
    symbol: string, market: ResearchMarket, signal?: AbortSignal, splitHistory: '1y' | '5y' = '1y',
    recovery: 'immediate' | 'shortlist' = 'immediate',
): Promise<YahooResearchResult> => {
    const providerSymbol = toYahooSymbol(symbol, market);
    const data = parseYahooResearchChart(await fetchYahooChartPayload(providerSymbol, splitHistory, true, signal), true,
        splitHistory === '5y' ? { symbol: providerSymbol, trailingYear: true } : undefined, market === 'MY' ? providerSymbol : undefined);
    return recovery === 'shortlist' ? data : withSplitHistory(data, market, signal);
};

export const fetchYahooResearchChart = async (symbol: string, market: ResearchMarket, range: '1y' | '5y' | '10y') => {
    const providerSymbol = toYahooSymbol(symbol, market);
    const splitEventsRequested = range === '5y';
    const data = parseYahooResearchChart(await fetchYahooChartPayload(providerSymbol, range, splitEventsRequested), splitEventsRequested,
        splitEventsRequested ? { symbol: providerSymbol, trailingYear: false } : undefined);
    return (await withSplitHistory(data, market)).chart;
};

// Use the original indexes. The chart and sidebar can omit incomplete bars,
// which would incorrectly bridge a missing close or use an earlier open.
function quoteOpeningGap(payload: unknown, providerSymbol: string, chart: ResearchChart) {
    const response = objectValue(objectValue(payload)?.chart);
    const results = rawArray(response?.result);
    const row = objectValue(results[0]);
    const meta = objectValue(row?.meta);
    const times = rawArray(row?.timestamp);
    const bars = rawArray(objectValue(row?.indicators)?.quote);
    const opens = rawArray(objectValue(bars[0])?.open);
    const closes = rawArray(objectValue(bars[0])?.close);
    if (response?.error != null || results.length !== 1 || bars.length !== 1 || meta?.symbol !== providerSymbol
        || meta.dataGranularity !== '1d' || !chart.provenance?.currency || times.length < 2
        || times.length !== opens.length || times.length !== closes.length) return;
    const closeDate = providerTimestamp(times.at(-2))?.slice(0, 10);
    const startsAt = providerTimestamp(times.at(-1));
    const observed = providerTimestamp(meta.regularMarketTime);
    const openDate = startsAt?.slice(0, 10);
    const open = numberValue(opens.at(-1)), close = numberValue(closes.at(-2));
    if (!closeDate || !startsAt || !openDate || !observed || !observed.startsWith(openDate) || observed < startsAt
        || Date.parse(observed) > Date.now() || closeDate >= openDate || Date.parse(openDate) - Date.parse(closeDate) > 7 * 86400000
        || chart.provenance.splits.dates.includes(openDate) || (numberValue(meta.regularMarketPrice) ?? 0) <= 0
        || !open || open <= 0 || !close || close <= 0 || !Number.isFinite((open - close) / close * 100)) return;
    return { closeDate, close, openDate, open };
}

export const fetchYahooQuote = async (symbol: string, market: ResearchMarket): Promise<YahooQuoteResult> => {
    const providerSymbol = toYahooSymbol(symbol, market);
    const payload = await fetchYahooChartPayload(providerSymbol, '5d', true);
    const { name, currency, price, dailyChangePercent, observedAt, fiftyTwoWeekHigh, history, chart } = parseYahooResearchChart(payload, true);
    const openingGap = quoteOpeningGap(payload, providerSymbol, chart);
    const session = chart.provenance?.regularSession;
    const today = new Date().toISOString().slice(0, 10);
    // A five-day quote can include the still-open daily bar. Keep its live price
    // in the quote, but require session-end evidence before charting it as a close.
    const closes = history.observations?.filter(({ date }) =>
        session?.date === date ? !!session.confirmedAt : date < today
    ).slice(-5).map(row => row.close);
    const recentCloses = closes && closes.length >= 2 && closes.every((value): value is number => value !== null && Number.isFinite(value) && value > 0)
        ? closes : undefined;
    return { name, currency, price, dailyChangePercent, observedAt, fiftyTwoWeekHigh, recentCloses, ...(openingGap && { openingGap }) };
};
