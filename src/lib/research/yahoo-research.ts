import type { ResearchMarket } from '../types/research';
import type { ResearchChartPoint } from '../types/research-snapshot';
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
    readonly chart: {
        readonly interval: '1d';
        readonly points: readonly ResearchChartPoint[];
    };
    readonly history: {
        readonly observations?: readonly { readonly date: string; readonly close: number | null; readonly adjustedClose: number | null }[];
        readonly closes: readonly number[];
        readonly adjustedCloses: readonly number[];
        readonly volumes: readonly number[];
    };
};

export type YahooQuoteResult = Pick<YahooResearchResult, 'name' | 'currency' | 'price' | 'dailyChangePercent' | 'observedAt' | 'fiftyTwoWeekHigh'>;

const objectValue = (value: unknown): Record<string, unknown> | null =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : null;

const numberValue = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null;
const stringValue = (value: unknown): string | null => typeof value === 'string' && value.trim() ? value : null;
const numericArray = (value: unknown): number[] => Array.isArray(value) ? value.filter((item): item is number => numberValue(item) !== null) : [];
const rawArray = (value: unknown): readonly unknown[] => Array.isArray(value) ? value : [];

const chartPoints = (result: Record<string, unknown>, quote: Record<string, unknown>): readonly ResearchChartPoint[] => {
    const timestamps = rawArray(result.timestamp);
    const opens = rawArray(quote.open);
    const highs = rawArray(quote.high);
    const lows = rawArray(quote.low);
    const closes = rawArray(quote.close);
    const volumes = rawArray(quote.volume);
    const rows = timestamps.flatMap((timestamp, index) => {
        const seconds = numberValue(timestamp);
        const open = numberValue(opens[index]);
        const high = numberValue(highs[index]);
        const low = numberValue(lows[index]);
        const close = numberValue(closes[index]);
        if (seconds === null || open === null || high === null || low === null || close === null) return [];
        return [{
            time: new Date(seconds * 1_000).toISOString().slice(0, 10),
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
        const split = objectValue(event);
        const seconds = numberValue(split?.date);
        return seconds !== null && Number.isFinite(new Date(seconds * 1_000).getTime())
            ? [new Date(seconds * 1_000).toISOString().slice(0, 10)]
            : [];
    }).sort();
    const observations = rawArray(result.timestamp).flatMap((timestamp, index) => {
        const seconds = numberValue(timestamp);
        if (seconds === null || !Number.isFinite(new Date(seconds * 1000).getTime())) return [];
        return [{ date: new Date(seconds * 1000).toISOString().slice(0, 10), close: numberValue(rawArray(quote.close)[index]), adjustedClose: numberValue(rawArray(adjustedClose?.adjclose)[index]) }];
    });
    // The requested range can exceed the dates returned, including for recent listings.
    // Only claim split coverage for dated closes in a response requested with split events.
    const coveredDates = splitEventsRequested && (result.events == null || events !== null)
        && (events?.splits == null || splits !== null) && splitDates.length === splitEntries.length
        ? observations.filter(({ close }) => close !== null && close > 0).map(({ date }) => date).sort()
        : [];
    const startDate = coveredDates[0];
    const endDate = coveredDates.at(-1);
    const raw52High = numberValue(meta.fiftyTwoWeekHigh);
    const fiftyTwoWeekHigh = raw52High !== null && raw52High > 0 ? raw52High : null;
    return {
        instrumentType: stringValue(meta.instrumentType),
        sharesOutstanding: numberValue(meta.sharesOutstanding) !== null && Number(meta.sharesOutstanding) > 0 ? Number(meta.sharesOutstanding) : null,
        observedAt,
        splitDates,
        ...(startDate && endDate && { splitCoverage: { startDate, endDate } }),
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
        chart: { interval: '1d', points },
        history: { closes, adjustedCloses, volumes: numericArray(quote.volume), observations },
    };
};

export const fetchYahooChartPayload = async (
    providerSymbol: string,
    range: '5d' | '1y' | '5y' | '10y',
    includeSplitEvents = false,
) => {
    const query = new URLSearchParams({ interval: '1d', range });
    if (includeSplitEvents) query.set('events', 'splits');
    const response = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(providerSymbol)}?${query.toString()}`, {
        headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 Signal research dashboard' },
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Yahoo Finance request failed (${response.status}).`);
    return response.json();
};

const fetchYahooChart = async (providerSymbol: string, range: '5d' | '1y' | '5y' | '10y') =>
    fetchYahooChartPayload(providerSymbol, range);

export const fetchYahooResearch = async (symbol: string, market: ResearchMarket): Promise<YahooResearchResult> => {
    const providerSymbol = toYahooSymbol(symbol, market);
    return parseYahooResearchChart(await fetchYahooChartPayload(providerSymbol, '1y', true), true);
};

export const fetchYahooResearchChart = async (symbol: string, market: ResearchMarket, range: '1y' | '5y' | '10y') => {
    const providerSymbol = toYahooSymbol(symbol, market);
    return parseYahooResearchChart(await fetchYahooChart(providerSymbol, range)).chart;
};

export const fetchYahooQuote = async (symbol: string, market: ResearchMarket): Promise<YahooQuoteResult> => {
    const providerSymbol = toYahooSymbol(symbol, market);
    const { name, currency, price, dailyChangePercent, observedAt, fiftyTwoWeekHigh } = parseYahooResearchChart(await fetchYahooChart(providerSymbol, '5d'));
    return { name, currency, price, dailyChangePercent, observedAt, fiftyTwoWeekHigh };
};
