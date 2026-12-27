import { marketClockTime, parseMarketReportDate } from '../market-observation-date';
import type { ResearchSnapshot } from '../types/research-snapshot';
import { researchEvidenceCutoff } from './retrieval-time';

export const minimumPairs = 20;
type Series = Map<string, number | null>;
type Pair = { start: string; end: string; stock: number; fx: number };

function record(series: Series, date: string, value: number | null) {
    // Keep ambiguous days in the calendar so neither neighbouring move can bridge them.
    series.set(date, !series.has(date) && value !== null && Number.isFinite(value) && value > 0 ? value : null);
}

function readFx(payload: unknown, today: string) {
    if (!payload || typeof payload !== 'object' || !('source' in payload) || payload.source !== 'fx'
        || !('rows' in payload) || !Array.isArray(payload.rows) || !payload.rows.length || payload.rows.length > 30) return null;
    const rates: Series = new Map();
    for (const row of payload.rows) {
        const date = parseMarketReportDate(row?.date);
        if (!date || date > today || !Array.isArray(row.values) || row.values.length !== 1) return null;
        const value = row.values[0];
        if (value !== null && !Number.isFinite(value)) return null;
        record(rates, date, value >= 0.01 && value <= 100 ? value : null);
    }
    return rates;
}

function correlation(pairs: Pair[]) {
    if (pairs.length < minimumPairs) return null;
    const deviations = (field: 'stock' | 'fx') => {
        const mean = pairs.reduce((sum, pair) => sum + pair[field], 0) / pairs.length;
        const values = pairs.map(pair => pair[field] - mean);
        const norm = Math.hypot(...values);
        return Number.isFinite(norm) && norm > 1e-12 ? values.map(value => value / norm) : null;
    };
    const stock = deviations('stock'), fx = deviations('fx');
    if (!stock || !fx) return null;
    const r = stock.reduce((sum, value, i) => sum + value * fx[i], 0);
    return Math.min(1, Math.max(-1, r));
}

export function compareRinggit({ chart, fetchedAt }: Pick<ResearchSnapshot, 'chart' | 'fetchedAt'>, payload: unknown, now: number) {
    const cutoff = researchEvidenceCutoff(fetchedAt, now);
    if (!cutoff) return null;
    const rates = readFx(payload, new Date(now + 8 * 3_600_000).toISOString().slice(0, 10));
    if (!rates) return null;
    const fxDates = [...rates.keys()].sort();
    const first = fxDates[0], last = fxDates[fxDates.length - 1];
    const session = chart.provenance?.regularSession;
    const snapshotDay = cutoff.slice(0, 10);
    const provisional = session ? (marketClockTime(session.confirmedAt) <= Date.parse(cutoff) ? null : session.date) : snapshotDay;
    const closes: Series = new Map();
    let latestStock: string | null = null;
    for (const { time, close } of chart.points) {
        if (time > snapshotDay || !parseMarketReportDate(time)) continue;
        if (!latestStock || time > latestStock) latestStock = time;
        if (time >= first && time <= last) record(closes, time, time === provisional ? null : close);
    }

    // Align both endpoints in the combined calendar, even if one side is missing a session.
    const dates = [...new Set([...rates.keys(), ...closes.keys()])].sort();
    const gaps: string[] = [];
    const pairs: Pair[] = [];
    for (const [i, end] of dates.entries()) {
        const price = closes.get(end), rate = rates.get(end);
        if (!price) gaps.push(end + (price === undefined ? ' · missing close'
            : end === provisional ? ' · unconfirmed close' : ' · duplicate or invalid close'));
        if (!rate) gaps.push(end + (rate === undefined ? ' · missing USD/MYR rate' : ' · duplicate or unusable USD/MYR rate'));
        if (!i || !price || !rate) continue;
        const start = dates[i - 1];
        const priorPrice = closes.get(start), priorRate = rates.get(start);
        if (!priorPrice || !priorRate) continue;
        const stock = (price / priorPrice - 1) * 100;
        const fx = (rate / priorRate - 1) * 100;
        if (Date.parse(end) - Date.parse(start) > 4 * 86_400_000) gaps.push(start + ' to ' + end + ' · over four days');
        else if (!Number.isFinite(stock) || stock <= -100) gaps.push(end + ' · unusable price change');
        else pairs.push({ start, end, stock, fx });
    }
    return { first, last, latestStock, pairs, gaps, skipped: dates.length - 1 - pairs.length, correlation: correlation(pairs) };
}
