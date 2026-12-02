import type { ResearchFundamentalProvenance, ResearchSnapshot } from '../types/research-snapshot';
import { isResearchCalendarDate } from './calendar-input';

type Fundamentals = ResearchSnapshot['fundamentals'] | null | undefined;

// SEC Company Facts can include partial-year comparisons in an FY filing.
export const isAnnualFactDuration = (start: string | null, end: string): boolean =>
    start !== null && (Date.parse(end) - Date.parse(start)) / 86_400_000 >= 300;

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

export const netCashCurrency = (fundamentals: Fundamentals): string | null => {
    const debtCurrency = fundamentals?.metricProvenance?.debt.currency;
    const cashCurrency = fundamentals?.metricProvenance?.cash.currency;
    return debtCurrency && debtCurrency === cashCurrency ? debtCurrency : null;
};

export const formatResearchTimestamp = (timestamp: string | null | undefined): string => {
    if (!timestamp || !Number.isFinite(Date.parse(timestamp))) return 'Unavailable';
    return `${new Intl.DateTimeFormat('en-GB', {
        year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
    }).format(new Date(timestamp))} UTC`;
};
