import { malaysiaCsv } from './malaysia-csv';
import { parseMarketReportDate } from './market-observation-date';
import type { MalaysiaMarketContext } from './types/market-context';

const base = 'https://data.bnm.gov.my/dataset/';
const hour = 3_600_000;
const day = 24 * hour;
const malaysiaDay = (now: number) => new Date(now + 8 * hour).toISOString().slice(0, 10);

function download(dataset: string) {
    return malaysiaCsv(base + dataset + '.csv', dataset === 'opr_decisions' ? 512_000 : 6_000_000);
}

// These downloads are flat, unquoted CSVs. Reject unsupported layouts instead of shifting fields.
function* rows(text: string, columns: string[], today: string) {
    const [header, ...lines] = text.trim().split(/\r?\n/);
    const names = header.split(',');
    const indexes = ['date', ...columns].map(name => names.indexOf(name));
    if (indexes.includes(-1) || new Set(names).size !== names.length || text.includes('"')) return;
    for (const line of lines) {
        const fields = line.split(',');
        if (fields.length !== names.length) continue;
        const date = fields[indexes[0]];
        if (date > today || date < '1900-01-01' || !parseMarketReportDate(date)) continue;
        yield indexes.map(index => fields[index]);
    }
}

function rate(text: string) {
    const value = Number(text);
    return /^-?\d+(\.\d+)?$/.test(text) && Math.abs(value) <= 100 ? value : null;
}

type Reading = { date: string; value: number };

function newest<T extends Reading>(values: Map<string, T | null>) {
    let result: T | null = null;
    for (const item of values.values()) {
        if (item && (!result || item.date > result.date)) result = item;
    }
    return result;
}

function latest(text: string, today: string, series: 'opr' | 'bills') {
    const columns = series === 'opr' ? ['opr'] : ['yield', 'bill', 'tenure'];
    const readings = new Map<string, Reading | null>();
    for (const [date, raw, bill, tenure] of rows(text, columns, today)) {
        if (series === 'bills' && (bill !== "m'sian_treasury_bills" || tenure !== 'up_to_3m')) continue;
        const value = rate(raw);
        readings.set(date, readings.has(date) || value === null ? null : { date, value });
    }
    return newest(readings);
}

function myor(text: string, today: string) {
    const readings = new Map<string, (Reading & { published: string }) | null>();
    for (const [date, kind, raw, published] of rows(text, ['rate', 'reference_rate', 'publication_date'], today)) {
        if (kind !== 'myor' || !parseMarketReportDate(published) || published < date || published > today) continue;
        const value = rate(raw);
        readings.set(date, readings.has(date) || value === null ? null : { date, value, published });
    }
    return newest(readings);
}

function curve(text: string, today: string) {
    const pairs = new Map<string, { '3y'?: number | null; '10y'?: number | null }>();
    let common = '';
    let last = '';
    for (const [date, instrument, tenure, raw] of rows(text, ['instrument', 'tenure', 'close'], today)) {
        if (instrument !== 'mgs') continue;
        if (date > last) last = date;
        if (tenure !== '3y' && tenure !== '10y') continue;
        const pair = pairs.get(date) ?? {};
        pair[tenure] = tenure in pair ? null : rate(raw);
        pairs.set(date, pair);
    }
    for (const [date, pair] of pairs) {
        if (pair['3y'] != null && pair['10y'] != null && date > common) common = date;
    }
    const threeYear = pairs.get(common)?.['3y'];
    const tenYear = pairs.get(common)?.['10y'];
    if (threeYear == null || tenYear == null) return null;
    const recent = pairs.get(last);
    const missing = recent?.['3y'] != null ? '10Y' : recent?.['10y'] != null ? '3Y' : '3Y and 10Y';
    return {
        date: common, value: Number((tenYear - threeYear).toFixed(2)), threeYear, tenYear,
        gap: last > common ? { date: last, missing } : null,
    };
}

// One in-flight request and one validated observation per dataset, never the historical CSV.
function series<T extends Reading>(dataset: string, parse: (text: string, today: string) => T | null, maxDays = 5) {
    let cached: T | null = null;
    let saved = 0;
    let retry = 0;
    let pending: Promise<void> | undefined;
    return async (now: number) => {
        const today = malaysiaDay(now);
        if (now >= retry) {
            pending ??= download(dataset).then(text => {
                const next = parse(text, today);
                if (!next || (cached && next.date < cached.date)) throw new Error('Missing or regressed observation');
                cached = next;
                saved = now;
                retry = now + hour;
            }).catch(() => {
                retry = now + 60_000;
            }).finally(() => { pending = undefined; });
            await pending;
        }
        if (!cached || now < saved || now - saved >= day || cached.date > today) return null;
        const stale = now - saved >= hour ? 'refresh' as const
            : Date.parse(today) - Date.parse(cached.date) > maxDays * day ? 'age' as const : null;
        return { ...cached, stale };
    };
}

const readOpr = series('opr_decisions', (csv, today) => latest(csv, today, 'opr'), 100);
const readMyor = series('myor_daily', myor);
const readCurve = series('benchmark_yields_daily', curve);
const readBills = series('short_term_bill_yields_daily', (csv, today) => latest(csv, today, 'bills'));

export async function fetchMalaysiaContext(): Promise<MalaysiaMarketContext> {
    const now = Date.now();
    const [opr, myor, mgs, bills] = await Promise.all([readOpr(now), readMyor(now), readCurve(now), readBills(now)]);
    return {
        market: 'MY',
        malaysia_series: { opr, myor, mgs, bills },
        // Keep the complete legacy shape for consumers that require all three primary series.
        malaysia_rates: opr && mgs && myor ? {
            opr_pct: opr.value, opr_report_date: opr.date,
            mgs_3y_pct: mgs.threeYear, mgs_10y_pct: mgs.tenYear, curve_spread_pct: mgs.value,
            report_date: mgs.date, myor_pct: myor.value,
            short_term_bill_3m_pct: bills?.value ?? null,
            short_term_bill_name: bills ? 'Malaysian Treasury bills (up to 3M)' : null,
            source_url: base + 'benchmark_yields_daily.csv',
        } : null,
    };
}
