import { parseMarketReportDate } from '../market-observation-date';
import type { ResearchMarket } from '../types/research';
import type { ResearchChart, ResearchChartPoint } from '../types/research-snapshot';
import { readResearchChartProvenance } from './chart-provenance';
import { calculateTechnicals, type TechnicalSnapshot } from './technicals';
import { calculateTechnicalSeries } from './technical-series';

export type YahooResearchResult = {
    readonly instrumentType?: string | null;
    readonly sharesOutstanding?: number | null;
    readonly observedAt?: string | null;
    readonly splitDates?: readonly string[];
    readonly splitCoverage?: { readonly startDate: string; readonly endDate: string };
    readonly name: string | null;
    readonly currency: string | null;
    readonly price: number | null;
    readonly dailyChangePercent: number | null;
    readonly fiftyTwoWeekHigh?: number | null;
    readonly technicals: TechnicalSnapshot;
    readonly chart: ResearchChart;
    readonly history: {
        readonly observations?: readonly { readonly date: string; readonly close: number | null; readonly adjustedClose: number | null }[];
        readonly closes: readonly number[];
        readonly adjustedCloses: readonly number[];
        readonly volumes: readonly number[];
    };
};

export type YahooQuoteResult = Pick<YahooResearchResult, 'name' | 'currency' | 'price' | 'dailyChangePercent' | 'observedAt' | 'fiftyTwoWeekHigh'> & {
    readonly recentCloses?: readonly number[];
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

const chartPoints = (result: Record<string, unknown>, quote: Record<string, unknown>): readonly ResearchChartPoint[] => {
    const timestamps = rawArray(result.timestamp);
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

const malaysiaYahooAliases: Readonly<Record<string, string>> = {
    MAYBANK: '1155.KL',
    KLCI: '^KLSE',
};

export const toYahooSymbol = (symbol: string, market: ResearchMarket) => {
    if (market !== 'MY') return symbol;
    return malaysiaYahooAliases[symbol.toUpperCase()] ?? (symbol.toUpperCase().endsWith('.KL') ? symbol.toUpperCase() : `${symbol}.KL`);
};

export const parseYahooResearchChart = (payload: unknown, splitEventsRequested = false): YahooResearchResult => {
    const root = objectValue(payload);
    const chart = objectValue(root?.chart);
    const results = chart?.result;
    const result = Array.isArray(results) ? objectValue(results[0]) : null;
    const meta = objectValue(result?.meta);
    const indicators = objectValue(result?.indicators);
    const quoteEntries = indicators?.quote;
    const quote = Array.isArray(quoteEntries) ? objectValue(quoteEntries[0]) : null;
    const adjustedCloseEntries = indicators?.adjclose;
    const adjustedClose = Array.isArray(adjustedCloseEntries) ? objectValue(adjustedCloseEntries[0]) : null;
    if (!result || !meta || !quote) throw new Error('Yahoo Finance returned an invalid chart response.');

    const closes = numericArray(quote.close);
    const adjustedCloses = numericArray(adjustedClose?.adjclose);
    const points = chartPoints(result, quote);
    const regularPrice = numberValue(meta.regularMarketPrice);
    const price = regularPrice ?? closes.at(-1) ?? null;
    // The metadata clock belongs to regularMarketPrice only. A last-close fallback must
    // retain that close's original timestamp index, including gaps in the raw arrays.
    const fallbackCloseIndex = rawArray(quote.close).reduce<number>((last, value, index) => numberValue(value) === null ? last : index, -1);
    const observedSeconds = regularPrice !== null
        ? numberValue(meta.regularMarketTime)
        : fallbackCloseIndex < 0 ? null : numberValue(rawArray(result.timestamp)[fallbackCloseIndex]);
    const observedAt = observedSeconds !== null && Number.isFinite(new Date(observedSeconds * 1_000).getTime())
        ? new Date(observedSeconds * 1_000).toISOString()
        : null;
    const previousClose = closes.at(-2) ?? null;
    const calculated = calculateTechnicals(closes, numericArray(quote.volume));
    const latest = points.at(-1);
    const events = objectValue(result.events);
    const splits = objectValue(events?.splits);
    const splitEntries = Object.values(splits ?? {});
    const splitDates = splitEntries.flatMap((event) => {
        const date = parseMarketReportDate(providerTimestamp(objectValue(event)?.date)?.slice(0, 10));
        return date === null ? [] : [date];
    }).sort();
    const observations = rawArray(result.timestamp).flatMap((timestamp, index) => {
        const seconds = numberValue(timestamp);
        if (seconds === null || !Number.isFinite(new Date(seconds * 1000).getTime())) return [];
        return [{ date: new Date(seconds * 1000).toISOString().slice(0, 10), close: numberValue(rawArray(quote.close)[index]), adjustedClose: numberValue(rawArray(adjustedClose?.adjclose)[index]) }];
    });
    // The requested range can exceed the dates returned, including for recent listings.
    // Only an explicit map with a usable date for every entry establishes split coverage.
    const coveredDates = splitEventsRequested && splits !== null && splitDates.length === splitEntries.length
        ? observations.filter(({ close }) => close !== null && close > 0).map(({ date }) => date).sort()
        : [];
    const startDate = coveredDates[0];
    const endDate = coveredDates.at(-1);
    const splitCoverage = startDate && endDate ? { startDate, endDate } : undefined;
    const regular = objectValue(objectValue(meta.currentTradingPeriod)?.regular);
    const startsAt = providerTimestamp(regular?.start);
    // For daily bars Yahoo publishes the opening timestamp. Match the actual bar
    // before using the reported session end and the dated regular-market clock.
    const regularSession = startsAt && startsAt === providerTimestamp(rawArray(result.timestamp).at(-1))
        ? { date: startsAt.slice(0, 10), startsAt, endsAt: providerTimestamp(regular?.end),
            confirmedAt: regularPrice !== null && regularPrice > 0 ? providerTimestamp(meta.regularMarketTime) : null }
        : null;
    const provenance = readResearchChartProvenance({
        source: 'Yahoo Finance',
        currency: meta.currency,
        exchangeTimezone: meta.exchangeTimezoneName,
        regularSession,
        splits: { dates: splitDates, coverage: splitCoverage },
    }, points);
    const raw52High = numberValue(meta.fiftyTwoWeekHigh);
    const fiftyTwoWeekHigh = raw52High !== null && raw52High > 0 ? raw52High : null;
    return {
        instrumentType: stringValue(meta.instrumentType),
        sharesOutstanding: numberValue(meta.sharesOutstanding) !== null && Number(meta.sharesOutstanding) > 0 ? Number(meta.sharesOutstanding) : null,
        observedAt,
        splitDates,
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
        chart: { interval: '1d', points, provenance },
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

const fetchYahooChart = async (providerSymbol: string, range: '5d' | '1y' | '5y' | '10y') =>
    fetchYahooChartPayload(providerSymbol, range);

export const fetchYahooResearch = async (symbol: string, market: ResearchMarket, signal?: AbortSignal): Promise<YahooResearchResult> => {
    const providerSymbol = toYahooSymbol(symbol, market);
    return parseYahooResearchChart(await fetchYahooChartPayload(providerSymbol, '1y', true, signal), true);
};

export const fetchYahooResearchChart = async (symbol: string, market: ResearchMarket, range: '1y' | '5y' | '10y') => {
    const providerSymbol = toYahooSymbol(symbol, market);
    const splitEventsRequested = range === '5y';
    return parseYahooResearchChart(await fetchYahooChartPayload(providerSymbol, range, splitEventsRequested), splitEventsRequested).chart;
};

export const fetchYahooQuote = async (symbol: string, market: ResearchMarket): Promise<YahooQuoteResult> => {
    const providerSymbol = toYahooSymbol(symbol, market);
    const { name, currency, price, dailyChangePercent, observedAt, fiftyTwoWeekHigh, history, chart } = parseYahooResearchChart(await fetchYahooChart(providerSymbol, '5d'));
    const session = chart.provenance?.regularSession;
    const today = new Date().toISOString().slice(0, 10);
    // A five-day quote can include the still-open daily bar. Keep its live price
    // in the quote, but require session-end evidence before charting it as a close.
    const closes = history.observations?.filter(({ date }) =>
        session?.date === date ? !!session.confirmedAt : date < today
    ).slice(-5).map(row => row.close);
    const recentCloses = closes && closes.length >= 2 && closes.every((value): value is number => value !== null && Number.isFinite(value) && value > 0)
        ? closes : undefined;
    return { name, currency, price, dailyChangePercent, observedAt, fiftyTwoWeekHigh, recentCloses };
};
