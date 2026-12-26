import { instant } from './discover-research-origin';
import { parseReviewFile, reviewAssessments, type ReviewFile } from './discovery-review-file';

export const horizons = [30, 90, 180] as const;
export const actions = ['Buy', 'Avoid', 'Watch'] as const;
export const confidenceLevels = ['Low', 'Medium', 'High'] as const;
export const journalBytes = 2 * 1024 * 1024;
export const fileLimit = 10;

export type Entry = {
    symbol: string;
    recordedAt: string;
    action: typeof actions[number] | 'Review';
    assessment: string;
    thesis: string;
    risks: string;
    confidence: typeof confidenceLevels[number] | '';
    target: number | null;
    invalidation: string;
    reviewDate: string;
    strategy: string;
    mistakes: string[];
    reviewedOn: string | null;
};

type Quote = { symbol: string; observedAt: string; price: number };
export type Journal = { entries: Entry[]; prices: Quote[] };
const header = { format: 'signal-decision-journal', version: 1, market: 'US', currency: 'USD' };

export function journalText(journal: Journal) {
    return JSON.stringify({ ...header, entries: journal.entries, prices: journal.prices }, null, 2) + '\n';
}

export function dayAfter(date: string, days: number) {
    return new Date(Date.parse(date.slice(0, 10)) + days * 86400000).toISOString().slice(0, 10);
}

function day(value: unknown): value is string {
    return typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(instant(value + 'T00:00:00Z'));
}

function dated(value: unknown, now: number): value is string {
    if (typeof value !== 'string') return false;
    if (day(value)) return Date.parse(value) <= now;
    return instant(value) <= now;
}

function fields(value: unknown, keys: string[]): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value)
        && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function ticker(value: unknown): value is string {
    return typeof value === 'string' && /^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(value);
}

function price(value: unknown) {
    return typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1e12 && value >= 1e-10;
}

function note(value: unknown, limit = 4000): value is string {
    return typeof value === 'string' && value.length <= limit;
}

export function mistakeTags(text: string) {
    return [...new Set(text.split(',').map(tag => tag.trim().toLowerCase()).filter(Boolean))];
}

function validEntry(row: unknown, now: number): row is Entry {
    if (!fields(row, ['symbol', 'recordedAt', 'action', 'assessment', 'thesis', 'risks', 'confidence',
        'target', 'invalidation', 'reviewDate', 'strategy', 'mistakes', 'reviewedOn'])
        || !ticker(row.symbol) || !dated(row.recordedAt, now) || !day(row.reviewDate)
        || row.reviewDate < row.recordedAt.slice(0, 10)
        || !(row.reviewedOn === null || (day(row.reviewedOn) && row.reviewedOn >= row.recordedAt.slice(0, 10)
            && Date.parse(row.reviewedOn) <= now))
        || !note(row.thesis) || !note(row.risks) || !note(row.invalidation) || !note(row.strategy, 60)
        || !(row.target === null || price(row.target)) || !Array.isArray(row.mistakes)
        || row.mistakes.length > 10 || !row.mistakes.every(tag => note(tag, 40) && tag.trim() && !tag.includes(','))
        || mistakeTags(row.mistakes.join(',')).length !== row.mistakes.length) return false;

    if (row.action === 'Review') return !day(row.recordedAt) && row.confidence === '' && row.strategy === ''
        && typeof row.assessment === 'string' && (!row.assessment || reviewAssessments.includes(row.assessment))
        && !!(row.assessment || row.thesis.trim());
    return actions.some(name => name === row.action) && confidenceLevels.some(name => name === row.confidence)
        && row.assessment === '' && !!row.thesis.trim() && !!row.strategy.trim();
}

function fromReview(file: ReviewFile): Journal {
    const entries: Entry[] = file.decisions.map(({ recordedAt, scan, review }) => ({
        symbol: scan.symbol, recordedAt, action: 'Review', assessment: review.assessment, thesis: review.rationale,
        risks: '', confidence: '', target: null, invalidation: '', strategy: '', mistakes: [],
        reviewDate: dayAfter(recordedAt, 30), reviewedOn: null,
    }));
    const prices = [file.origin, ...file.decisions.map(item => item.scan)].flatMap(({ symbol, observedAt, price }) =>
        observedAt ? [{ symbol, observedAt, price }] : []);
    return { entries, prices };
}

function readFile(text: string, now: number): Journal {
    if (new TextEncoder().encode(text).length > journalBytes) throw Error('Choose files up to 2 MiB each.');
    let file: unknown;
    try { file = JSON.parse(text); } catch { throw Error('Invalid JSON. Choose a Signal journal or review file.'); }
    if (fields(file, [...Object.keys(header), 'entries', 'prices'])
        && file.format === header.format && file.version === header.version
        && file.market === header.market && file.currency === header.currency
        && Array.isArray(file.entries) && Array.isArray(file.prices) && (file.entries.length || file.prices.length)) {
        return { entries: file.entries, prices: file.prices };
    }
    if (file && typeof file === 'object' && 'origin' in file && file.origin && typeof file.origin === 'object'
        && 'symbol' in file.origin && ticker(file.origin.symbol)) {
        const review = parseReviewFile(text, file.origin.symbol, now);
        if (review) return fromReview(review);
    }
    throw Error('Choose a valid US / USD Signal journal or Discover review JSON file.');
}

// Use a single validation path for local forms, older review files and reopened journals.
export function mergeJournal(current: Journal, incoming: Journal, now: number): Journal {
    const entries = new Map<string, Entry>();
    const prices = new Map<string, Quote>();
    for (const row of [...current.entries, ...incoming.entries]) {
        if (!validEntry(row, now)) throw Error('Check the ticker, decision and review dates, notes and mistake tags.');
        const key = row.symbol + '/' + (day(row.recordedAt) ? row.recordedAt : Date.parse(row.recordedAt));
        const previous = entries.get(key);
        if (previous && Object.keys(previous).some(field => {
            const k = field as keyof Entry;
            return JSON.stringify(previous[k]) !== JSON.stringify(row[k]);
        })) throw Error('Conflicting decisions for ' + row.symbol + ' on ' + row.recordedAt + '. Choose one version.');
        entries.set(key, row);
    }
    for (const quote of [...current.prices, ...incoming.prices]) {
        if (!fields(quote, ['symbol', 'observedAt', 'price']) || !ticker(quote.symbol)
            || !dated(quote.observedAt, now) || !price(quote.price)) throw Error('Check the US ticker, observation date and positive USD price.');
        const key = quote.symbol + '/' + (day(quote.observedAt) ? quote.observedAt : Date.parse(quote.observedAt));
        if (prices.has(key) && prices.get(key)?.price !== quote.price) {
            throw Error('Conflicting prices for ' + quote.symbol + ' on ' + quote.observedAt + '. Choose one version.');
        }
        prices.set(key, quote);
    }
    const result = { entries: [...entries.values()], prices: [...prices.values()] };
    if (entries.size > 200 || prices.size > 1500 || new TextEncoder().encode(journalText(result)).length > journalBytes) {
        throw Error('A journal holds up to 200 decisions, 1,500 prices and 2 MiB. Open fewer files.');
    }
    return result;
}

export function importJournal(current: Journal, files: string[], now: number) {
    if (!files.length || files.length > fileLimit) throw Error('Select 1 to 10 files.');
    return files.reduce((journal, file) => mergeJournal(journal, readFile(file, now), now), current);
}

export function reviewQueue({ entries, prices }: Journal, today: string) {
    const byDay = new Map<string, Quote[]>();
    for (const quote of prices) {
        const key = quote.symbol + '/' + quote.observedAt.slice(0, 10);
        const group = byDay.get(key) ?? [];
        group.push(quote);
        byDay.set(key, group);
    }
    // Date-only observations represent a daily price and cannot establish an earlier intraday baseline.
    const latest = (symbol: string, date: string, cutoff?: string) => {
        const quotes = byDay.get(symbol + '/' + date) ?? [];
        let selected: Quote | undefined;
        for (const quote of quotes) {
            if (day(quote.observedAt)) {
                if (!cutoff) return quote;
                continue;
            }
            const time = instant(quote.observedAt);
            if (cutoff && time > instant(cutoff)) continue;
            if (!selected || time > instant(selected.observedAt)) selected = quote;
        }
        return selected;
    };
    return entries.map(entry => {
        const baseline = latest(entry.symbol, entry.recordedAt.slice(0, 10), day(entry.recordedAt) ? undefined : entry.recordedAt);
        const outcomes = horizons.map(days => {
            const date = dayAfter(entry.recordedAt, days);
            const end = latest(entry.symbol, date);
            const pending = date > today;
            const change = !pending && baseline && end ? (end.price / baseline.price - 1) * 100 : null;
            return { days, date, end, pending, change };
        });
        const status = entry.reviewedOn ? 'Reviewed' : entry.reviewDate <= today ? 'Due' : 'Upcoming';
        return { entry, baseline, outcomes, status };
    }).sort((a, b) => Number(!!a.entry.reviewedOn) - Number(!!b.entry.reviewedOn)
        || a.entry.reviewDate.localeCompare(b.entry.reviewDate));
}

type Queue = ReturnType<typeof reviewQueue>;

export function breakdown(rows: Queue, field: 'confidence' | 'strategy') {
    const groups = new Map<string, Queue>();
    for (const row of rows) {
        if (row.entry.action === 'Review') continue;
        const key = row.entry.action + ' · ' + row.entry[field].trim().toLowerCase();
        const group = groups.get(key) ?? [];
        group.push(row);
        groups.set(key, group);
    }
    return Array.from(groups, ([label, group]) => ({
        label, total: group.length,
        samples: horizons.map((days, index) => {
            const values = group.flatMap(row => row.outcomes[index].change ?? []);
            const mean = values.length < 5 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;
            return { days, measured: values.length, mean };
        }),
    }));
}

export function recurringMistakes(entries: Entry[]) {
    const counts = new Map<string, number>();
    for (const entry of entries) {
        for (const tag of mistakeTags(entry.mistakes.join(','))) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return [...counts].filter(([, count]) => count >= 2).sort((a, b) => b[1] - a[1]);
}
