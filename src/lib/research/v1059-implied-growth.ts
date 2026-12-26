import { marketClockTime, parseMarketReportDate } from '../market-observation-date';
import { secClassIssuers, type ResearchSnapshot } from '../types/research-snapshot';
import { businessQuality, splitGap } from './business-quality';
import { verifiedResearchInstrument } from './instrument-classification';
import { annualReportingDates } from './metric-provenance';
import { calculateValuation } from './valuation';

const positive = (n: number | null | undefined): n is number => n != null && Number.isFinite(n) && n > 0;

// Use the parsed snapshot's dated valuation count throughout, never the fiscal
// year's weighted average shares or an undated quote fallback.
export function impliedGrowthBasis(snapshot: ResearchSnapshot, now: number) {
    const { market, symbol, quote, fundamentals: f, valuation: v } = snapshot;
    if (verifiedResearchInstrument(quote, now) !== 'EQUITY')
        return 'A current equity classification matching the quote is required.';
    if ((market === 'US' && (Object.hasOwn(secClassIssuers, symbol) || /[.-]/.test(symbol)))
        || /\b(class [a-z]|preferred|adr|ads|depositary|warrants?)\b/i.test(quote.name ?? ''))
        return 'The quoted security may have different rights from the reported shares.';

    const observed = marketClockTime(quote.observedAt);
    if (!positive(quote.price) || !(observed <= Math.min(now, marketClockTime(snapshot.fetchedAt)))
        || Math.floor(now / 86_400_000) - Math.floor(observed / 86_400_000) > 4)
        return 'A positive quote no more than four UTC days old is required.';
    const day = new Date(observed).toISOString().slice(0, 10);
    const [latest, prior] = businessQuality(snapshot, now).rows;
    if (!latest || latest.row.reportingPeriod !== annualReportingDates(f).at(-1)
        || latest.row.reportingPeriod > day || v.reportingPeriod !== latest.row.reportingPeriod
        || (market === 'MY' && (!prior || latest.row.comparableAnnual === false
            || (latest.row.comparisonPeriod !== undefined && latest.row.comparisonPeriod !== prior.row.reportingPeriod))))
        return 'A comparable latest fiscal year with matching valuation and reporting dates is required.';
    const { row, income } = latest;
    if (quote.currency !== row.currency || f.annualCurrencyMismatches?.some(item =>
        item.reportingPeriod === row.reportingPeriod && item.field === 'annualNetIncome'))
        return 'The quote and annual earnings must use the same currency.';
    if (!positive(income) || income !== f.annualNetIncome)
        return 'Positive net income for the latest full fiscal year is required.';

    const shares = v.shareCount;
    const shareDate = v.shareDate;
    if (!positive(shares) || !Number.isSafeInteger(shares) || !shareDate || !parseMarketReportDate(shareDate, day)
        || shareDate < row.reportingPeriod || v.shareSource !== row.source)
        return 'A share count dated between the fiscal year end and the quote is required.';
    if (market === 'US') {
        const sec = v.secShare;
        if (v.source !== 'Yahoo Finance + SEC EDGAR' || v.shareBasis !== 'SEC outstanding shares'
            || !sec || sec.inline || sec.basis !== 'outstanding' || sec.reportingDate !== shareDate
            || !parseMarketReportDate(sec.filedDate, day) || sec.filedDate < shareDate
            || f.shares !== shares || f.metricProvenance?.shares.secShare?.accession !== sec.accession)
            return 'SEC outstanding shares must match the filing available on the quote date.';
    } else if (v.source !== 'Yahoo Finance' || v.shareBasis !== 'Yahoo dated ordinary shares' || v.secShare) {
        return 'Dated ordinary shares from Yahoo Finance are required.';
    }
    const gap = splitGap(snapshot.chart, row.currency, shareDate, day);
    if (gap) return `${gap}. The share count must be comparable through the quote date.`;
    const expected = calculateValuation({ price: quote.price, shares, annualNetIncome: income,
        annualRevenue: null, freeCashFlow: null, netCash: null });
    if (!positive(expected.marketCap) || expected.marketCap !== v.marketCap
        || !positive(expected.priceEarnings) || expected.priceEarnings !== v.priceEarnings)
        return 'The valuation does not match the quoted price, share count and earnings.';

    return { price: quote.price, day, shares, shareDate, basis: v.shareBasis, income,
        currency: row.currency, period: row.reportingPeriod, source: row.source, marketCap: expected.marketCap };
}

export function requiredEarningsGrowth(marketCap: number, income: number, multiple: number, years: number) {
    if (!positive(marketCap) || !positive(income) || !Number.isFinite(multiple) || multiple < 1 || multiple > 100
        || !Number.isInteger(years) || years < 1 || years > 10) return null;
    const requiredIncome = marketCap / multiple;
    const annualPercent = Math.expm1(Math.log(requiredIncome / income) / years) * 100;
    return positive(requiredIncome) && Number.isFinite(annualPercent) && annualPercent > -100
        ? { requiredIncome, annualPercent } : null;
}
