import { parseMarketReportDate } from '../market-observation-date';
import type { ResearchFundamentalPeriod, ResearchSnapshot } from '../types/research-snapshot';
import { isAnnualShareSpan, isSecAnnualShareFilingForm } from './metric-provenance';
import { isSecAccessionNumber, type SecFilingDiscoveryResult } from './sec-filing-selection';
import type { SecDiscoveryFiling } from './sec-filings';

function filingIndex(cik: number, accession: string) {
    return `https://www.sec.gov/Archives/edgar/data/${cik}/${accession.replaceAll('-', '')}/${accession}-index.html`;
}

function annualRevenue(snapshot: ResearchSnapshot, row: ResearchFundamentalPeriod | undefined,
    cik: number, filings: readonly SecDiscoveryFiling[]) {
    const { fundamentals: f, quarterly } = snapshot;
    if (!cik || !row || row.source !== 'SEC EDGAR' || f.source !== row.source || row.currency !== 'USD'
        || row.comparableAnnual === false || !Number.isFinite(row.annualRevenue) || row.annualRevenue !== f.annualRevenue
        || !row.annualRevenuePeriodStart || !isAnnualShareSpan(row.annualRevenuePeriodStart, row.reportingPeriod)
        || !parseMarketReportDate(row.reportingPeriod, snapshot.fetchedAt)
        || !isSecAccessionNumber(row.annualRevenueAccession)) return null;

    const accession = row.annualRevenueAccession;
    const end = row.reportingPeriod;
    // Both sources are validated on snapshot input. A Q4 may use a different annual accession.
    const q4 = quarterly?.fiscalPeriod === 'Q4' && quarterly.current.accession === accession
        && quarterly.current.end === end && Number(quarterly.cik) === cik ? quarterly.current : null;
    const known = row.workingCapital ?? q4;
    if (known && q4 && (known.form !== q4.form || known.filed !== q4.filed)) return null;
    const matches = filings.filter(item => item.accessionNumber === accession);
    const [match] = matches;
    if (!match) return { end, href: filingIndex(cik, accession), form: known?.form, filed: known?.filed };
    if (matches.length !== 1 || !isSecAnnualShareFilingForm(match.form) || match.reportingPeriod !== end
        || !parseMarketReportDate(match.filingDate, snapshot.fetchedAt) || match.filingDate < end
        || (known && (match.form !== known.form || match.filingDate !== known.filed))) return null;
    return { end, href: match.sourceUrl, form: match.form, filed: match.filingDate };
}

// Inputs come from the validated snapshot and recent filings readers. Calendar
// dates and 8-K report dates are never keys for selecting a financial statement.
export function earningsFilings(snapshot: ResearchSnapshot, discovery: SecFilingDiscoveryResult | null, checkedAt: string) {
    const { fundamentals, quarterly } = snapshot;
    const annual = fundamentals.history.find(row => row.reportingPeriod === fundamentals.reportingPeriod);
    const cik = Number(annual?.sourceUrl?.match(/^https:\/\/data\.sec\.gov\/api\/xbrl\/companyfacts\/CIK(\d{10})\.json$/)?.[1]);
    const ready = discovery?.status === 'ready' ? discovery : null;
    const mismatch = !!ready && (ready.symbol !== snapshot.symbol || snapshot.market !== 'US'
        || (!!cik && Number(ready.cik) !== cik) || (!!quarterly && Number(ready.cik) !== Number(quarterly.cik)));
    const filings = ready && !mismatch ? ready.filings : [];
    const results = filings.filter(row => (row.form === '8-K' || row.form === '8-K/A') && row.items?.includes('2.02')
        && parseMarketReportDate(row.filingDate, checkedAt)
        && (!row.reportingPeriod || row.reportingPeriod <= row.filingDate)
        && row.accessionNumber !== quarterly?.current.accession && row.accessionNumber !== annual?.annualRevenueAccession
        && filings.filter(item => item.accessionNumber === row.accessionNumber).length === 1)
        .sort((a, b) => b.filingDate.localeCompare(a.filingDate));
    return {
        mismatch,
        original: results.find(row => row.form === '8-K'),
        amendment: results.find(row => row.form === '8-K/A'),
        quarter: quarterly && { ...quarterly.current, href: filingIndex(Number(quarterly.cik), quarterly.current.accession) },
        annual: annualRevenue(snapshot, annual, cik, filings),
    };
}
