import { secClassIssuers, type ResearchFundamentalProvenance, type ResearchSnapshot } from '../types/research-snapshot';
import { parseMarketReportDate } from '../market-observation-date';
import { isResearchCalendarDate } from './calendar-input';

type Fundamentals = ResearchSnapshot['fundamentals'] | null | undefined;

// SEC Company Facts can include partial-year comparisons in an FY filing.
export const isAnnualFactDuration = (start: string | null, end: string): boolean =>
    start !== null && (Date.parse(end) - Date.parse(start)) / 86_400_000 >= 300;

export const isSecShareFilingForm = (form: unknown): form is string =>
    typeof form === 'string' && /^(?:10-[KQ]T?|20-F|40-F|8-K|6-K)(?:\/A)?$/.test(form);

export const isSecAnnualShareFilingForm = (form: string): boolean =>
    /^(?:10-K|20-F|40-F)(?:\/A)?$/.test(form);

export function isAnnualShareSpan(start: string, end: string): boolean {
    const days = (Date.parse(end) - Date.parse(start)) / 86_400_000;
    return days >= 350 && days <= 380;
}

export const isSecShareCount = (value: unknown): value is number =>
    typeof value === 'number' && value >= 0 && value <= Number.MAX_SAFE_INTEGER;

const positiveInteger = (value: unknown): value is number => isSecShareCount(value) && Number.isSafeInteger(value) && value > 0;

export function inlineShareCount(share: Record<string, unknown>): number | null {
    if (!share.inline || typeof share.inline !== 'object' || Array.isArray(share.inline)
        || (share.form !== '10-Q' && share.form !== '10-K') || share.source !== 'SEC EDGAR' || share.unit !== 'shares'
        || typeof share.sourceUrl !== 'string' || typeof share.accession !== 'string' || !/^\d{10}-\d{2}-\d{6}$/.test(share.accession)
        || share.periodStart !== undefined || typeof share.reportingDate !== 'string') return null;
    const { symbol, millions, classA, classB } = share.inline as Record<string, unknown>;
    if (symbol !== 'MA' && symbol !== 'UPS' && symbol !== 'V') return null;
    const path = `https://www.sec.gov/Archives/edgar/data/${Number(secClassIssuers[symbol])}/${share.accession.replaceAll('-', '')}/${symbol.toLowerCase()}-`;
    const date = /^(\d{4})(\d{2})(\d{2})\.htm$/.exec(share.sourceUrl.slice(path.length));
    if (!share.sourceUrl.startsWith(path) || !date) return null;
    const period = parseMarketReportDate(date.slice(1).join('-'), share.reportingDate);
    if (!period) return null;
    if (symbol === 'V') return share.namespace === 'v' && share.concept === 'SharesOutstandingAsConvertedBasis'
        && share.basis === 'as-converted' && period === share.reportingDate && Object.keys(share.inline).length === 2
        && positiveInteger(millions) && positiveInteger(millions * 1_000_000) ? millions * 1_000_000 : null;
    return share.namespace === 'dei' && share.concept === 'EntityCommonStockSharesOutstanding' && share.basis === 'outstanding'
        && Object.keys(share.inline).length === 3 && positiveInteger(classA) && positiveInteger(classB)
        && positiveInteger(classA + classB) ? classA + classB : null;
}

export function annualReportingDates(fundamentals: Fundamentals): string[] {
    if (!fundamentals) return [];
    const observations = [...fundamentals.history, ...(fundamentals.annualCurrencyMismatches ?? [])];
    return [...new Set(observations.map(row => row.reportingPeriod).filter(isResearchCalendarDate))].sort();
}

export const financialPeriodLabel = (period: string | null | undefined): string =>
    period ? `Year ended ${period}` : 'Annual reporting period unavailable';

export const researchMetricPeriodLabel = (fundamentals: Fundamentals, metric: keyof ResearchFundamentalProvenance): string => {
    const periods = fundamentals?.metricProvenance?.[metric].reportingPeriods ?? [];
    if (!periods.length) return 'Reporting date unavailable';
    if (metric === 'shareChange') return periods.length === 2
        ? `Annual comparison: ${periods[0]} to ${periods[1]}`
        : 'Comparison dates unavailable';
    if (metric === 'debt' && periods.length > 1) return `Components reported ${periods.join(' and ')}; dates differ`;
    if (metric === 'shares' && fundamentals?.source === 'Yahoo Finance') return financialPeriodLabel(periods[0]);
    return `Reported ${periods[0]}`;
};

export const formatResearchTimestamp = (timestamp: string | null | undefined): string => {
    if (!timestamp || !Number.isFinite(Date.parse(timestamp))) return 'Unavailable';
    return `${new Intl.DateTimeFormat('en-GB', {
        year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
    }).format(new Date(timestamp))} UTC`;
};
