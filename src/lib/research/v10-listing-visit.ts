import { marketClockTime, parseMarketReportDate } from '../market-observation-date';
import { isEarningsSource, type EarningsSource } from '../types/research-discovery';
import type { ResearchMarket } from '../types/research';
import type { ResearchChart, ResearchSnapshot } from '../types/research-snapshot';
import { businessQuality, splitGap } from './business-quality';
import { researchListingKey } from './listing-identity';
import { isAnnualShareSpan } from './metric-provenance';
import { researchPriceCurrency } from './price-format';
import { researchEvidenceCutoff } from './retrieval-time';
import { isSecAccessionNumber } from './sec-filing-selection';

export const listingVisitKey = 'signal-v10-listing-visits-v1';
export const listingVisitLimit = 24;
export const visitPriceThreshold = 3;
export const visitAnnualAmountThreshold = 5;
export const visitMarginThreshold = 2;
const earningsBaselineMaxAge = 30 * 86_400_000;

type Price = { value: number; currency: string; observedAt: string };
type Earnings = { date: string; source: EarningsSource; timing?: 'pre-market' | 'after-hours' };
// undefined means there was no complete calendar read; null means the read returned no date.
type Calendar = Earnings | null | undefined;
type CalendarCheck = { visitedAt: string; event: Earnings | null };
type Annual = {
    period: string;
    source: 'SEC EDGAR' | 'Yahoo Finance';
    currency: 'USD' | 'MYR';
    revenue: number | null;
    revenueStart: string | null;
    revenueFiling?: { cik: string; accession: string };
    income: number | null;
    incomeStart: string | null;
    flow: number | null;
    flowStart: string | null;
    margin: number | null;
};
type Capture = { visitedAt: string; fetchedAt: string };
export type ListingVisit = Capture & {
    market: ResearchMarket;
    symbol: string;
    price: Price | null;
    annual: Annual | null;
    priceOrigin?: Capture;
    annualOrigin?: Capture;
    earnings?: CalendarCheck;
};

const object = (value: unknown): Record<string, unknown> | undefined =>
    value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;
const clock = (value: unknown): value is string =>
    typeof value === 'string' && value.length <= 35 && Number.isFinite(marketClockTime(value));
const positive = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0;

function readPrice(input: unknown, cutoff: string): Price | null {
    const { currency: code, observedAt, value } = object(input) ?? {};
    const currency = researchPriceCurrency(code);
    return currency && clock(observedAt) && marketClockTime(observedAt) <= marketClockTime(cutoff) && typeof value === 'number' && positive(value)
        ? { observedAt, currency, value } : null;
}

function readAnnual(input: unknown, market: ResearchMarket, cutoff: string): Annual | null {
    const { period, currency, source, revenue, revenueStart, revenueFiling, income, flow, incomeStart, flowStart, margin } = object(input) ?? {};
    const end = parseMarketReportDate(period, cutoff);
    const provider = market === 'MY' ? 'Yahoo Finance' : 'SEC EDGAR';
    const units = market === 'MY' ? 'MYR' : 'USD';
    if (!end || source !== provider || currency !== units) return null;
    const validStart = (value: unknown) => {
        const start = parseMarketReportDate(value, cutoff);
        return start && isAnnualShareSpan(start, end) ? start : null;
    };
    const profitStart = validStart(incomeStart);
    const cashFlowStart = validStart(flowStart);
    const measures = {
        revenue: finite(revenue), income: profitStart || provider === 'Yahoo Finance' ? finite(income) : null,
        flow: cashFlowStart || provider === 'Yahoo Finance' ? finite(flow) : null, margin: finite(margin),
    };
    if (Object.values(measures).every(value => value === null)) return null;
    const { cik, accession } = object(revenueFiling) ?? {};
    return { period: end, source: provider, currency: units, ...measures,
        revenueStart: provider === 'SEC EDGAR' ? parseMarketReportDate(revenueStart, cutoff) : null,
        ...(provider === 'SEC EDGAR' && measures.revenue !== null && typeof cik === 'string' && /^\d{10}$/.test(cik)
            && Number(cik) > 0 && isSecAccessionNumber(accession) && { revenueFiling: { cik, accession } }),
        incomeStart: profitStart, flowStart: cashFlowStart };
}

function readEarnings(input: unknown, market: ResearchMarket): Calendar {
    if (market !== 'US') return undefined;
    if (input === null) return null;
    const { date, source, timing } = object(input) ?? {};
    const day = parseMarketReportDate(date);
    return day && isEarningsSource(source)
        ? { date: day, source, ...(timing === 'pre-market' || timing === 'after-hours' ? { timing } : {}) } : undefined;
}

function readCalendarCheck(input: unknown, market: ResearchMarket, visitAt: string, now: number): CalendarCheck | undefined {
    const { visitedAt, event } = object(input) ?? {};
    const estimate = readEarnings(event, market);
    if (!clock(visitedAt) || estimate === undefined) return undefined;
    const checkedAt = marketClockTime(visitedAt);
    return checkedAt <= marketClockTime(visitAt) && now - checkedAt <= earningsBaselineMaxAge
        ? { visitedAt, event: estimate } : undefined;
}

export function listingVisitReading(snapshot: ResearchSnapshot, equity: boolean, now: number, earnings: Calendar): ListingVisit | null {
    const cutoff = researchEvidenceCutoff(snapshot.fetchedAt, now);
    if (!cutoff) return null;
    const { market, symbol, fetchedAt, quote } = snapshot;
    const latest = equity ? businessQuality(snapshot, now).rows[0] : undefined;
    const annual = latest && latest.row.comparableAnnual !== false ? readAnnual({
        period: latest.row.reportingPeriod, currency: latest.row.currency, source: latest.row.source,
        revenue: latest.row.annualRevenue, margin: latest.row.operatingMarginPercent, income: latest.income, flow: latest.flow,
        revenueStart: latest.row.annualRevenuePeriodStart,
        revenueFiling: {
            cik: latest.row.sourceUrl?.match(/^https:\/\/data\.sec\.gov\/api\/xbrl\/companyfacts\/CIK(\d{10})\.json$/)?.[1],
            accession: latest.row.annualRevenueAccession,
        },
        incomeStart: latest.row.netIncomePeriodStart, flowStart: latest.row.cashFlowInputs?.operatingStart,
    }, market, cutoff) : null;
    const visitedAt = new Date(now).toISOString();
    const estimate = equity ? readEarnings(earnings, market) : undefined;
    return {
        market, symbol, fetchedAt, visitedAt,
        price: readPrice({ value: quote.price, currency: quote.currency, observedAt: quote.observedAt }, cutoff),
        annual, earnings: estimate === undefined ? undefined : { visitedAt, event: estimate },
    };
}

function readOrigin(input: unknown, visit: string) {
    const { visitedAt, fetchedAt } = object(input) ?? {};
    if (!clock(visitedAt) || !clock(fetchedAt) || marketClockTime(visitedAt) > marketClockTime(visit)) return null;
    const cutoff = researchEvidenceCutoff(fetchedAt, marketClockTime(visitedAt));
    return cutoff ? { cutoff, capture: { visitedAt, fetchedAt } } : null;
}

export function readListingVisits(raw: string | null, now: number): ListingVisit[] {
    if (!raw || raw.length > 24_000) return [];
    let input: unknown;
    try { input = JSON.parse(raw); } catch { return []; }
    if (!Array.isArray(input) || input.length > listingVisitLimit) return [];
    return input.flatMap((item): ListingVisit[] => {
        const { market, symbol, fetchedAt, visitedAt, price, annual, earnings, priceOrigin, annualOrigin } = object(item) ?? {};
        if ((market !== 'US' && market !== 'MY') || typeof symbol !== 'string' || !/^[A-Z0-9.-]{1,15}$/.test(symbol)
            || !clock(visitedAt) || marketClockTime(visitedAt) > now || !clock(fetchedAt)) return [];
        const cutoff = researchEvidenceCutoff(fetchedAt, marketClockTime(visitedAt));
        if (!cutoff) return [];
        const quote = readOrigin(priceOrigin, visitedAt);
        const figures = readOrigin(annualOrigin, visitedAt);
        if ((priceOrigin && !quote) || (annualOrigin && !figures)) return [];
        return [{ market, symbol, fetchedAt, visitedAt,
            price: readPrice(price, quote?.cutoff ?? cutoff), annual: readAnnual(annual, market, figures?.cutoff ?? cutoff),
            ...(quote && { priceOrigin: quote.capture }), ...(figures && { annualOrigin: figures.capture }),
            earnings: readCalendarCheck(earnings, market, visitedAt, now) }];
    });
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;
const listingKey = (item: Pick<ListingVisit, 'market' | 'symbol'>) => researchListingKey(item.market, item.symbol);

export function previousListingVisit(storage: Storage, listing: Pick<ListingVisit, 'market' | 'symbol'>, now: number) {
    return readListingVisits(storage.getItem(listingVisitKey), now).find(item => listingKey(item) === listingKey(listing)) ?? null;
}

export function recordListingVisit(storage: Storage, visit: ListingVisit) {
    const now = marketClockTime(visit.visitedAt);
    const validated = readListingVisits(JSON.stringify([visit]), now)[0];
    if (!validated || !(validated.price || validated.annual || validated.earnings)) return;
    const visits = readListingVisits(storage.getItem(listingVisitKey), now);
    const recent = visits.find(item => listingKey(item) === listingKey(visit));
    // These feeds can advance independently. A newer check must not roll back
    // a quote observation or a fiscal period when a provider serves older data.
    const saved: ListingVisit = { ...validated, earnings: validated.earnings ?? recent?.earnings };
    if (recent) {
        const capture = { visitedAt: recent.visitedAt, fetchedAt: recent.fetchedAt };
        const priceOrigin = recent.priceOrigin ?? capture;
        const annualOrigin = recent.annualOrigin ?? capture;
        const fetched = marketClockTime(validated.fetchedAt);
        if (recent.price && (!validated.price || fetched < marketClockTime(priceOrigin.fetchedAt)
            || marketClockTime(validated.price.observedAt) < marketClockTime(recent.price.observedAt))) {
            saved.price = recent.price;
            saved.priceOrigin = priceOrigin;
        }
        if (recent.annual && (!validated.annual || fetched < marketClockTime(annualOrigin.fetchedAt)
            || validated.annual.period < recent.annual.period)) {
            saved.annual = recent.annual;
            saved.annualOrigin = annualOrigin;
        }
    }
    storage.setItem(listingVisitKey, JSON.stringify([saved, ...visits.filter(item => listingKey(item) !== listingKey(visit))]
        .slice(0, listingVisitLimit)));
}

const day = (time: string) => new Date(time).toISOString().slice(0, 10);
const changedAmount = (before: number, after: number) => before !== after
    && (Math.sign(before) !== Math.sign(after) || Math.abs((after - before) / before * 100) >= visitAnnualAmountThreshold);

function revenueObservation(row: Annual | null, observedAt: string) {
    if (!row || row.revenue === null) return 'annual revenue is missing.';
    if (!row.revenueStart || !isAnnualShareSpan(row.revenueStart, row.period)) return 'full-year revenue dates are missing or incomplete.';
    if (!row.revenueFiling) return 'the SEC accession or issuer link is missing or invalid.';
    const { cik, accession } = row.revenueFiling;
    const path = [Number(cik), accession.replaceAll('-', ''), accession + '-index.html'].join('/');
    return { cik, accession, href: 'https://www.sec.gov/Archives/edgar/data/' + path, observedAt,
        start: row.revenueStart, end: row.period, amount: row.revenue };
}

function revenueFilingConflict(before: Annual | null, after: Annual | null) {
    if (!before || !after || before.revenue === null || after.revenue === null) return null;
    const previousFiling = before.revenueFiling;
    const currentFiling = after.revenueFiling;
    if (previousFiling && currentFiling && previousFiling.cik !== currentFiling.cik)
        return 'The SEC issuer changed between visits.';
    const from = before.revenueStart;
    const to = after.revenueStart;
    if (from && to && isAnnualShareSpan(from, before.period) && isAnnualShareSpan(to, after.period)
        && (from !== to || before.period !== after.period) && to <= before.period && from <= after.period)
        return 'The revenue periods overlap but their dates differ.';
    if (previousFiling && currentFiling && previousFiling.accession === currentFiling.accession
        && (before.period !== after.period || before.revenue !== after.revenue))
        return 'Both readings cite the same SEC accession. A different filing cannot be verified.';
    return null;
}

function revenueFilingChange(previous: ListingVisit, current: ListingVisit, annualDelta: number) {
    if (current.market !== 'US') return null;
    const before = revenueObservation(previous.annual, (previous.annualOrigin ?? previous).visitedAt);
    const after = revenueObservation(current.annual, current.visitedAt);
    const gap = (reason: string) => ({ kind: 'gap' as const, reason });
    if (typeof before === 'string') return gap('Previous filing unavailable because ' + before);
    if (typeof after === 'string') return gap('Current filing unavailable because ' + after);
    if (!(marketClockTime(before.observedAt) < marketClockTime(after.observedAt))) return gap('Revenue needs two dated observations.');
    if (current.annualOrigin || annualDelta < 0 || after.end < before.end) return gap('The latest revenue reading is older than the baseline.');
    const samePeriod = before.end === after.end && before.start === after.start;
    if (before.accession === after.accession) return null;
    if (!(annualDelta > 0)) return gap('Different SEC accessions share a retrieval time.');
    return { kind: !samePeriod ? 'period' : before.amount === after.amount ? 'unchanged' : 'revision', before, after } as const;
}

function comparableAnnualPairs(before: Annual, after: Annual) {
    const same = before.period === after.period;
    if (!same && !isAnnualShareSpan(before.period, after.period)) return [];
    const compatibleStarts = (a: string | null, b: string | null) =>
        same ? a === b : (!a && !b) || (!!a && !!b && isAnnualShareSpan(a, b));
    return (['revenue', 'income', 'flow', 'margin'] as const).flatMap(key => {
        const from = before[key], to = after[key];
        if (from === null || to === null
            || (key === 'income' && !compatibleStarts(before.incomeStart, after.incomeStart))
            || (key === 'flow' && !compatibleStarts(before.flowStart, after.flowStart))) return [];
        return [{ key, from, to }];
    });
}

export function listingVisitChanges(previous: ListingVisit, current: ListingVisit, chart: ResearchChart) {
    if (listingKey(previous) !== listingKey(current) || marketClockTime(previous.visitedAt) >= marketClockTime(current.visitedAt)) return null;
    const fetched = marketClockTime(current.fetchedAt);
    const quoteDelta = fetched - marketClockTime((previous.priceOrigin ?? previous).fetchedAt);
    const annualDelta = fetched - marketClockTime((previous.annualOrigin ?? previous).fetchedAt);
    const olderReading = 'The current provider response was retrieved earlier.';
    const before = previous.price, after = current.price;
    let price: { before: Price; after: Price; change: number } | null = null;
    const priceGap = quoteDelta < 0 ? olderReading : (!before || !after ? 'Dated quotes unavailable.' : before.currency !== after.currency ? 'Quote currencies differ.'
        : marketClockTime(after.observedAt) < marketClockTime(before.observedAt) ? 'The current quote is older.'
            : marketClockTime(after.observedAt) === marketClockTime(before.observedAt)
                ? before.value === after.value ? null : 'Different prices share the same observation time.'
                : quoteDelta === 0 ? 'Different quote observations share the same retrieval time.'
                    : splitGap(chart, before.currency, day(before.observedAt), day(after.observedAt)));
    if (!priceGap && before && after && quoteDelta > 0 && marketClockTime(after.observedAt) > marketClockTime(before.observedAt)) {
        const change = (after.value - before.value) / before.value * 100;
        if (Number.isFinite(change) && Math.abs(change) >= visitPriceThreshold) price = { before, after, change };
    }

    const old = previous.annual, latest = current.annual;
    const conflict = current.market === 'US' ? revenueFilingConflict(old, latest) : null;
    const filing = conflict ? { kind: 'gap' as const, reason: conflict } : revenueFilingChange(previous, current, annualDelta);
    const annualReadingGap = conflict ?? (annualDelta < 0 ? olderReading : (!old || !latest ? 'Annual figures unavailable.' : old.source !== latest.source || old.currency !== latest.currency
        ? 'Annual source or currency changed.' : old.period > latest.period ? 'The current annual period is older.' : null));
    const pairs = old && latest && !annualReadingGap ? comparableAnnualPairs(old, latest) : [];
    const annualGap = annualReadingGap ?? (annualDelta === 0 && (old?.period !== latest?.period || pairs.some(({ from, to }) => from !== to))
        ? 'Different annual figures share the same retrieval time.' : pairs.length === 0 ? 'No annual metrics could be matched across visits.' : null);
    const annual = old && latest && !annualReadingGap && annualDelta > 0 ? {
        before: old, after: latest, newPeriod: old.period !== latest.period,
        moves: pairs.filter(({ key, from, to }) =>
            key === 'margin' ? Math.abs(to - from) >= visitMarginThreshold : changedAmount(from, to)),
    } : null;

    const calendarBefore = readCalendarCheck(previous.earnings, previous.market, previous.visitedAt, marketClockTime(current.visitedAt));
    const calendarAfter = current.earnings?.visitedAt === current.visitedAt
        ? readCalendarCheck(current.earnings, current.market, current.visitedAt, marketClockTime(current.visitedAt)) : undefined;
    const earningsBefore = calendarBefore?.event;
    const earningsAfter = calendarAfter?.event;
    const earnings = earningsBefore !== undefined && earningsAfter !== undefined
        && (earningsBefore?.date !== earningsAfter?.date
            || (!!earningsBefore?.timing && !!earningsAfter?.timing && earningsBefore.timing !== earningsAfter.timing))
        ? { before: earningsBefore, after: earningsAfter } : null;
    return {
        price, priceGap, annual, annualGap, earnings, filing,
        calendarCompared: !!calendarBefore && !!calendarAfter,
        lastSuccessfulCalendarVisitAt: calendarBefore?.visitedAt ?? null,
    };
}

export type ListingVisitChanges = NonNullable<ReturnType<typeof listingVisitChanges>>;
