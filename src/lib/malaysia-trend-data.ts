import { malaysiaCsv } from './malaysia-csv';
import { malaysiaInflation } from './malaysia-inflation';
import { monthWindow, tenors, trendSources, type TrendHistory, type TrendRow, type TrendSource } from './malaysia-trends';
import { parseMarketReportDate } from './market-observation-date';

const files = {
    mei: 'https://storage.dosm.gov.my/mei/mei.csv',
    lfs: 'https://storage.dosm.gov.my/labour/lfs_month.csv',
    ipi: 'https://storage.dosm.gov.my/ipi/ipi.csv',
    fx: 'https://storage.data.gov.my/finsector/exr/daily_1700.csv',
    cpi: 'https://storage.dosm.gov.my/cpi/cpi_2d_inflation.csv',
    opr: trendSources.opr,
    mgs: trendSources.mgs,
    calendar: 'https://storage.dosm.gov.my/meta/arc.csv',
};

const fields = {
    mei: ['leading', 'coincident', 'lagging'], lfs: ['u_rate'], ipi: ['index'], fx: ['USD'],
    cpi: ['inflation_yoy'], opr: ['opr'], mgs: ['close'],
};
const monthly = (key: TrendSource) => ['mei', 'lfs', 'ipi', 'cpi'].includes(key);

function numberFor(key: TrendSource, raw: string) {
    if (!/^-?\d+(?:\.\d+)?$/.test(raw)) return null;
    const value = Number(raw);
    if (key === 'mei' || key === 'ipi') return value > 0 && value < 10000 ? value : null;
    if (key === 'fx') return value >= 0.01 && value <= 100 ? value : null;
    if (key === 'cpi') return value > -100 && value < 100 ? value : null;
    return value >= 0 && value <= 100 ? value : null;
}

// These exports use unquoted numeric fields. Reject shifted columns and ambiguous keys.
export function parseTrend(key: TrendSource, csv: string, now = Date.now()): TrendRow[] {
    const today = new Date(now + 8 * 3_600_000).toISOString().slice(0, 10);
    const [header, ...lines] = csv.trim().split(/\r?\n/);
    const columns = header.split(',');
    if (columns.length > 64 || new Set(columns).size !== columns.length || lines.length > 100000) return [];
    const history = new Map<string, TrendRow>();
    const seen = new Set<string>();
    for (const line of lines) {
        if (!line || line.length > 2048 || line.includes('"')) continue;
        const cells = line.split(',');
        if (cells.length !== columns.length) continue;
        const read = (name: string) => cells[columns.indexOf(name)];
        if ((key === 'fx' && read('rate_type') !== 'middle') || (key === 'ipi' && read('series') !== 'abs')
            || (key === 'cpi' && read('division') !== 'overall') || (key === 'mgs' && read('instrument') !== 'mgs')) continue;
        const date = parseMarketReportDate(read('date'));
        if (!date || date < '1900-01-01' || date > today) continue;
        if (monthly(key) && (!date.endsWith('-01') || date.slice(0, 7) >= today.slice(0, 7))) continue;
        if (key === 'fx' && Date.parse(date + 'T17:00:00+08:00') > now) continue;
        const slot = key === 'mgs' ? tenors.findIndex(year => year + 'y' === read('tenure')) : 0;
        if (slot < 0) continue;
        const id = date + ':' + slot;
        const row = history.get(date) ?? { date, values: Array(key === 'mgs' ? tenors.length : fields[key].length).fill(null) };
        fields[key].forEach((name, index) => {
            row.values[slot + index] = seen.has(id) ? null : numberFor(key, read(name));
        });
        seen.add(id);
        history.set(date, row);
    }
    const rows = [...history.values()].sort((a, b) => a.date.localeCompare(b.date));
    const last = rows.at(-1);
    if (!last) return [];
    if (key === 'cpi') {
        const overall = rows.slice(-12).map(row => ({ date: row.date, division: 'overall', inflation_yoy: row.values[0] }));
        return malaysiaInflation(overall, today).reverse().map(row => ({ date: row.date, values: [row.inflation_yoy] }));
    }
    if (monthly(key)) return monthWindow(last.date).map(date => history.get(date) ?? { date, values: Array(fields[key].length).fill(null) });
    return rows.slice(key === 'opr' ? -12 : -30);
}

export function releaseCalendar(csv: string) {
    const [header, ...lines] = csv.trim().split(/\r?\n/);
    const dates = new Map<string, string>();
    if (!header.startsWith('publication_id,release_date,')) return dates;
    for (const line of lines) {
        // Titles may contain commas. Only the first two columns are needed.
        const [id, time] = line.split(',', 2);
        if (!/^(mei|ipi|lfs|cpi)_\d{4}-\d{2}$/.test(id) || !/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d$/.test(time)) continue;
        const date = parseMarketReportDate(time.slice(0, 10));
        if (date && date.slice(0, 7) > id.slice(4)) dates.set(id, dates.has(id) ? '' : date);
    }
    return dates;
}

function download(key: keyof typeof files) {
    return malaysiaCsv(files[key], key === 'fx' || key === 'mgs' ? 6_000_000 : 512_000);
}

// Cache normalized histories, never raw CSV. Limit retries independently for each fixed file.
function cached<T>(read: () => Promise<T | null>) {
    let pending: Promise<T | null> | undefined;
    let value: T | null = null;
    let expires = 0;
    return () => {
        if (Date.now() < expires) return Promise.resolve(value);
        return pending ??= read().catch(() => null).then(result => {
            value = result;
            expires = Date.now() + (result ? 3_600_000 : 15_000);
            pending = undefined;
            return value;
        });
    };
}

const calendar = cached(async () => {
    const dates = releaseCalendar(await download('calendar'));
    return dates.size ? dates : null;
});
const loaders = new Map<TrendSource, () => Promise<TrendRow[] | null>>();

export async function loadMalaysiaTrend(source: TrendSource): Promise<TrendHistory | null> {
    if (!Object.hasOwn(trendSources, source)) return null;
    let load = loaders.get(source);
    if (!load) {
        load = cached(async () => {
            const rows = parseTrend(source, await download(source));
            return rows.some(row => row.values.some(value => value !== null)) ? rows : null;
        });
        loaders.set(source, load);
    }
    const [rows, dates] = await Promise.all([load(), monthly(source) ? calendar() : null]);
    if (!rows) return null;
    if (!monthly(source)) return { source, rows };
    return {
        source, calendarAvailable: !!dates,
        rows: rows.map(row => ({ ...row, release: dates?.get(source + '_' + row.date.slice(0, 7)) || undefined })),
    };
}
