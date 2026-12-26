import { parseMarketReportDate } from '../market-observation-date';
import type { ResearchQuarterly, ResearchSnapshot, SecQuarter } from '../types/research-snapshot';
import { isEntityWide, operatingCashConcepts, revenueConcepts } from './sec-financial-facts';

type Period = ResearchQuarterly['fiscalPeriod'];
type Reading = Omit<SecQuarter, 'revenue' | 'operatingIncome' | 'netIncome'> & {
    concept: string; value: number; fp: Period; fy: number | null;
};

const record = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const interimPeriod = (value: unknown): value is Exclude<Period, 'Q4'> => value === 'Q1' || value === 'Q2' || value === 'Q3';
const interimForm = (value: unknown): value is '10-Q' | '10-Q/A' => value === '10-Q' || value === '10-Q/A';
const yearEndForm = (value: unknown): value is '10-K' | '10-K/A' => value === '10-K' || value === '10-K/A';
const accession = (value: unknown): value is string => typeof value === 'string' && /^\d{10}-\d{2}-\d{6}$/.test(value);
const days = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / 86_400_000;
const quarterSpan = (start: string, end: string) => days(start, end) + 1 >= 84 && days(start, end) + 1 <= 98;
const yearApart = (a: string, b: string) => days(a, b) >= 357 && days(a, b) <= 371;
const comparable = (a: Pick<SecQuarter, 'start' | 'end'>, b: Pick<SecQuarter, 'start' | 'end'>) =>
    yearApart(a.start, b.start) && yearApart(a.end, b.end) && Math.abs(days(a.start, a.end) - days(b.start, b.end)) <= 7;
const ytdSpan = (start: string, current: Pick<SecQuarter, 'start' | 'end'>, fp: Period) => {
    const preceding = days(start, current.start);
    if (fp === 'Q4') return yearApart(start, current.end);
    return fp === 'Q1' ? preceding === 0 : fp === 'Q2' ? preceding >= 84 && preceding <= 98
        : preceding >= 175 && preceding <= 189;
};
const sameFiling = (a: Reading, b: Reading) => a.accession === b.accession && a.form === b.form
    && a.filed === b.filed && a.fp === b.fp && a.fy === b.fy;
const revenueRank = (concept: string) => revenueConcepts.findIndex(name => name === concept);
const timely = (row: Pick<SecQuarter, 'end' | 'filed'>) => days(row.end, row.filed) <= 120;

function selectRevenue(rows: Reading[]) {
    const [first, ...rest] = rows.sort((a, b) => b.filed.localeCompare(a.filed)
        || revenueRank(a.concept) - revenueRank(b.concept));
    if (!first || rest.some(row => row.filed === first.filed && (!sameFiling(row, first)
        || row.start !== first.start || row.end !== first.end
        || (row.concept === first.concept && row.value !== first.value)))) return null;
    return first;
}

function unique(rows: Reading[]) {
    const [first] = rows;
    return first && rows.every(row => row.start === first.start && row.value === first.value) ? first : null;
}

// Company Facts tags comparatives with the filing's fp and fy. A comparative
// may supply last year's column, but cannot by itself establish a new quarter.
export function parseSecQuarterly(gaap: Record<string, unknown>, issuer: unknown, sourceUrl?: string): ResearchQuarterly | null {
    const cik = /^https:\/\/data\.sec\.gov\/api\/xbrl\/companyfacts\/CIK(\d{10})\.json$/.exec(sourceUrl ?? '')?.[1];
    if (!cik || !Number(cik) || issuer !== Number(cik)) return null;
    const rows: Reading[] = [];
    let latest = '';
    let annual = '';
    const today = new Date().toISOString();
    const concepts = [...revenueConcepts, 'OperatingIncomeLoss', 'NetIncomeLoss', ...operatingCashConcepts, 'Assets', 'Liabilities'];
    for (const concept of concepts) {
        const data = gaap[concept];
        if (!record(data) || !record(data.units)) continue;
        for (const [unit, entries] of Object.entries(data.units)) {
            if (!/^[A-Z]{3}$/.test(unit) || !Array.isArray(entries)) continue;
            for (const item of entries) {
                if (!record(item) || !isEntityWide(item) || (item.cik != null && item.cik !== issuer)) continue;
                const { form, fp, fy, accn, val } = item;
                const filed = parseMarketReportDate(item.filed, today);
                const end = filed && parseMarketReportDate(item.end, filed);
                if (!filed || !end || typeof form !== 'string') continue;
                if (/^(10-K|10-KT|20-F|40-F)(\/A)?$/.test(form) && end > annual) annual = end;
                if (interimForm(form) && end > latest) latest = end;
                const start = parseMarketReportDate(item.start, end);
                if (unit !== 'USD' || !start || !accession(accn) || !finite(val)
                    || (fy != null && (!finite(fy) || !Number.isInteger(fy)))) continue;
                if (interimForm(form) && interimPeriod(fp)) {
                    rows.push({ concept, value: val, start, end, filed, form, fp, fy: fy ?? null, accession: accn });
                } else if (yearEndForm(form) && fp === 'FY' && fy != null) {
                    rows.push({ concept, value: val, start, end, filed, form, fp: 'Q4', fy, accession: accn });
                }
            }
        }
    }
    // Annual filings can repeat comparative facts. A distinct quarter must
    // end on the fiscal year end evidenced by full-year revenue in that filing.
    const annualRevenues = rows.filter(row => row.fp === 'Q4' && revenueRank(row.concept) >= 0 && yearApart(row.start, row.end));
    const annualStart = (row: Reading) => {
        const starts = new Set(annualRevenues.filter(full => full.end === row.end && sameFiling(full, row)).map(full => full.start));
        return starts.size === 1 ? [...starts][0] : null;
    };
    const revenues = rows.filter(row => revenueRank(row.concept) >= 0 && quarterSpan(row.start, row.end)
        && (row.fp !== 'Q4' || annualStart(row) !== null));
    const current = selectRevenue(revenues.filter(row => timely(row)
        && (annual >= latest ? row.fp === 'Q4' && row.end === annual : row.fp !== 'Q4' && row.end === latest)));
    if (!current) return null;

    // Prefer the restated comparison from the same report. Otherwise require
    // an independently dated filing for the same fiscal quarter and concept.
    const comparisons = revenues.filter(row => comparable(row, current) && row.fp === current.fp
        && (current.fp !== 'Q4' || row.concept === current.concept));
    const presented = comparisons.filter(row => sameFiling(row, current));
    const originals = comparisons.filter(row => row.accession !== current.accession && timely(row)
        && row.filed < current.filed && (row.fy === null || current.fy === null || current.fy === row.fy + 1));
    const prior = selectRevenue(presented.length ? presented : originals);
    const aligned = (anchor: Reading, concept: string) => rows.filter(row =>
        row.concept === concept && row.end === anchor.end && sameFiling(row, anchor));
    const read = (anchor: Reading): SecQuarter => {
        const metric = (concept: string) => unique(aligned(anchor, concept).filter(row => row.start === anchor.start))?.value ?? null;
        const { start, end, filed, form, accession } = anchor;
        return { start, end, filed, form, accession, revenue: anchor.value,
            operatingIncome: metric('OperatingIncomeLoss'), netIncome: metric('NetIncomeLoss') };
    };
    const cash = unique(aligned(current, operatingCashConcepts[0]).filter(row =>
        current.fp === 'Q4' ? row.start === annualStart(current)
            : ytdSpan(row.start, current, current.fp) && (!annual || days(annual, row.start) === 1)));
    return {
        cik, currency: 'USD', fiscalPeriod: current.fp, revenueConcept: current.concept,
        current: read(current), prior: prior?.concept === current.concept ? read(prior) : null,
        operatingCashYtd: cash ? { start: cash.start, value: cash.value } : null,
    };
}

function validQuarter(row: unknown, fetchedAt: string, fiscalPeriod: Period): row is SecQuarter {
    return record(row) && (fiscalPeriod === 'Q4' ? yearEndForm(row.form) : interimForm(row.form)) && accession(row.accession)
        && typeof row.filed === 'string' && !!parseMarketReportDate(row.filed, fetchedAt)
        && typeof row.end === 'string' && !!parseMarketReportDate(row.end, row.filed)
        && typeof row.start === 'string' && !!parseMarketReportDate(row.start) && quarterSpan(row.start, row.end)
        && finite(row.revenue) && (row.operatingIncome === null || finite(row.operatingIncome))
        && (row.netIncome === null || finite(row.netIncome));
}

export function validQuarterly(value: unknown, snapshot: ResearchSnapshot): value is ResearchQuarterly {
    const { fundamentals, fetchedAt } = snapshot;
    if (snapshot.market !== 'US' || fundamentals.source !== 'SEC EDGAR' || !record(value)
        || value.currency !== 'USD' || typeof value.cik !== 'string' || !/^\d{10}$/.test(value.cik) || !Number(value.cik)
        || (value.fiscalPeriod !== 'Q4' && !interimPeriod(value.fiscalPeriod))
        || typeof value.revenueConcept !== 'string' || revenueRank(value.revenueConcept) < 0) return false;
    const { current, prior, operatingCashYtd: cash, fiscalPeriod } = value;
    const source = `https://data.sec.gov/api/xbrl/companyfacts/CIK${value.cik}.json`;
    if (!validQuarter(current, fetchedAt, fiscalPeriod) || !timely(current)) return false;
    const yearEnd = fiscalPeriod === 'Q4';
    const annualStart = yearEnd ? fundamentals.history.find(row => row.reportingPeriod === current.end)?.annualRevenuePeriodStart : null;
    if (yearEnd ? current.end !== fundamentals.reportingPeriod || !annualStart || !yearApart(annualStart, current.end)
        : current.end <= (fundamentals.reportingPeriod ?? '')) return false;
    if (fundamentals.history.some(row => (yearEnd ? row.reportingPeriod > current.end : row.reportingPeriod >= current.end)
        || (row.sourceUrl && row.sourceUrl !== source))) return false;
    if (prior !== null && (!validQuarter(prior, fetchedAt, fiscalPeriod) || !comparable(prior, current)
        || (prior.accession === current.accession ? prior.form !== current.form || prior.filed !== current.filed
            : !timely(prior) || prior.filed >= current.filed))) return false;
    return cash === null || (record(cash) && finite(cash.value) && typeof cash.start === 'string'
        && !!parseMarketReportDate(cash.start) && ytdSpan(cash.start, current, fiscalPeriod)
        && (yearEnd ? cash.start === annualStart
            : !fundamentals.reportingPeriod || days(fundamentals.reportingPeriod, cash.start) === 1));
}
