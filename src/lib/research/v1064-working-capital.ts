import { parseMarketReportDate } from '../market-observation-date';
import type { AnnualWorkingCapital, ResearchBalanceFact, ResearchFundamentalPeriod as Period } from '../types/research-snapshot';
import { isAnnualShareSpan, isSecAnnualShareFilingForm } from './metric-provenance';

// Do not substitute gross, noncurrent, combined or component balances.
export const closingConcepts = ['AccountsReceivableNetCurrent', 'InventoryNet'] as const;
type Candidate = { annual: boolean; reading: ResearchBalanceFact };
type Sales = { start: string; end: string; filed: string; accession: string | null; form: string };

function issuer(url?: string | null) {
    return typeof url === 'string' && Number(/^https:\/\/data\.sec\.gov\/api\/xbrl\/companyfacts\/CIK(\d{10})\.json$/.exec(url)?.[1]);
}

const amount = (value: unknown): value is number =>
    typeof value === 'number' && value >= 0 && value <= Number.MAX_SAFE_INTEGER;

export function annualWorkingCapital(candidates: Candidate[], sales: Sales | null | undefined, url?: string, cik?: unknown): AnnualWorkingCapital | undefined {
    const id = issuer(url);
    if (!id || (cik !== undefined && cik !== id) || !sales?.accession || !isAnnualShareSpan(sales.start, sales.end)) return;
    const matching = candidates.filter(({ annual, reading }) => annual && reading.currency === 'USD'
        && reading.reportingPeriod === sales.end && reading.accession === sales.accession
        && reading.form === sales.form && reading.filed === sales.filed && amount(reading.value));
    function read(concept: string) {
        const values = new Set(matching.filter(({ reading }) => reading.concept === concept).map(({ reading }) => reading.value));
        return values.size > 1 ? 'conflict' as const : values.values().next().value;
    }
    const receivables = read(closingConcepts[0]), inventory = read(closingConcepts[1]);
    if (receivables === undefined && inventory === undefined) return;
    return {
        reportingPeriod: sales.end, currency: 'USD', accession: sales.accession, form: sales.form, filed: sales.filed,
        ...(receivables !== undefined && { receivables }), ...(inventory !== undefined && { inventory }),
    };
}

export function validWorkingCapital(row: Period, cutoff: string) {
    const data = row.workingCapital;
    const supported = (v: unknown) => v === undefined || v === 'conflict' || amount(v);
    return !!data && typeof data === 'object' && !Array.isArray(data)
        && Object.keys(data).every(key => ['reportingPeriod', 'currency', 'accession', 'form', 'filed', 'receivables', 'inventory'].includes(key))
        && row.source === 'SEC EDGAR' && !!issuer(row.sourceUrl) && row.currency === 'USD' && data.currency === row.currency
        && data.reportingPeriod === row.reportingPeriod && !!parseMarketReportDate(data.filed, cutoff)
        && !!parseMarketReportDate(row.reportingPeriod, data.filed) && typeof data.form === 'string' && isSecAnnualShareFilingForm(data.form)
        && typeof data.accession === 'string' && /^\d{10}-\d{2}-\d{6}$/.test(data.accession) && data.accession === row.annualRevenueAccession
        && !!row.annualRevenuePeriodStart && !!parseMarketReportDate(row.annualRevenuePeriodStart)
        && isAnnualShareSpan(row.annualRevenuePeriodStart, row.reportingPeriod) && Number.isFinite(row.annualRevenue)
        && (data.receivables !== undefined || data.inventory !== undefined) && supported(data.receivables) && supported(data.inventory);
}

export function closingBalances(row: Period, local: { receivables?: number; inventory?: number }, cutoff: string) {
    const data = validWorkingCapital(row, cutoff) ? row.workingCapital : undefined;
    const accession = row.annualRevenueAccession;
    const cik = issuer(row.sourceUrl);
    const filing = cik && accession && /^\d{10}-\d{2}-\d{6}$/.test(accession) && row.source === 'SEC EDGAR' ? {
        label: data ? `SEC ${data.form} filed ${data.filed}` : 'SEC annual filing',
        href: `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replaceAll('-', '')}/${accession}-index.htm`,
    } : null;
    function resolve(field: 'receivables' | 'inventory') {
        const sec = data?.[field], manual = local[field];
        const conflict = sec === 'conflict' || (sec !== undefined && manual !== undefined && sec !== manual);
        return { sec, manual, conflict, value: conflict ? undefined : sec ?? manual };
    }
    return { filing, receivables: resolve('receivables'), inventory: resolve('inventory') };
}

function salesAligned(row: Period, previous?: Period) {
    if (row.source === 'Yahoo Finance') return true;
    // Older snapshots only carry the income period used by the original local checks.
    const start = row.annualRevenuePeriodStart ?? row.netIncomePeriodStart;
    return !!start && isAnnualShareSpan(start, row.reportingPeriod)
        && (!previous || Date.parse(start) - Date.parse(previous.reportingPeriod) === 86_400_000);
}

export function comparableSalesGrowthInputs(row: Period, prior: Period, opening?: Period) {
    if ((row.workingCapital || prior.workingCapital) && (!row.annualRevenuePeriodStart || !prior.annualRevenuePeriodStart
        || !row.annualRevenueConcept || row.annualRevenueConcept !== prior.annualRevenueConcept
        || row.sourceUrl !== prior.sourceUrl)) return false;
    return salesAligned(row, prior) && salesAligned(prior, opening)
        && (row.comparisonRevenue === undefined || row.comparisonRevenue === prior.annualRevenue);
}
