import { parseMarketReportDate } from '../market-observation-date';
import type { ResearchFundamentalPeriod, ResearchQuarterly, ResearchSnapshot, SecQuarter } from '../types/research-snapshot';
import { annualMarginComparison } from './financial-display';
import { annualReportingDates, isAnnualShareSpan } from './metric-provenance';
import { researchEvidenceCutoff } from './retrieval-time';
import { isSecAccessionNumber } from './sec-filing-selection';
import { validQuarterly } from './v1063-quarterly';

function comparison(quarter: number | null, annual: number | null) {
    // Compare at display precision so a rounded zero never signals a reversal.
    const rounded = (value: number | null) => value !== null && Number.isFinite(value)
        ? Number(value.toFixed(2)) || 0 : null;
    const q = rounded(quarter), y = rounded(annual);
    const direction = !q || !y ? null : Math.sign(q) !== Math.sign(y) ? 'Reversal' : q > 0 ? 'Both up' : 'Both down';
    return { quarter: q, annual: y, direction };
}

function growth(current: number, prior: number) {
    return prior > 0 && current >= 0 ? (current - prior) / prior * 100 : null;
}

function margin(row: SecQuarter) {
    return row.revenue > 0 && row.operatingIncome !== null ? row.operatingIncome / row.revenue * 100 : null;
}

function annualEvidence(row: ResearchFundamentalPeriod, q: ResearchQuarterly, quarter: SecQuarter, cutoff: string) {
    const { reportingPeriod: end, annualRevenuePeriodStart: start, annualRevenueAccession: accession } = row;
    if (row.source !== 'SEC EDGAR' || row.currency !== 'USD'
        || row.sourceUrl !== `https://data.sec.gov/api/xbrl/companyfacts/CIK${q.cik}.json`
        || !isSecAccessionNumber(accession) || !parseMarketReportDate(end, cutoff)
        || !start || !parseMarketReportDate(start, end) || !isAnnualShareSpan(start, end)
        || row.annualRevenue === null || !Number.isFinite(row.annualRevenue)) return null;

    // Each interim quarter must belong to the fiscal year immediately following
    // its annual baseline. Q4 is part of that year's filing, including revisions.
    const offset = (Date.parse(quarter.start) - Date.parse(end)) / 86_400_000 - 1;
    if (q.fiscalPeriod === 'Q4') {
        if (quarter.end !== end || quarter.accession !== accession) return null;
    } else if (accession === q.current.accession || accession === q.prior?.accession
        || (q.fiscalPeriod === 'Q1' ? offset !== 0 : q.fiscalPeriod === 'Q2'
            ? offset < 84 || offset > 98 : offset < 175 || offset > 189)) return null;
    return { start, end, accession, revenue: row.annualRevenue };
}

export function quarterTrend(snapshot: ResearchSnapshot, now: number) {
    const { quarterly: q, fundamentals: f } = snapshot;
    const cutoff = researchEvidenceCutoff(snapshot.fetchedAt, now);
    if (!cutoff || !validQuarterly(q, snapshot) || !q.prior || !parseMarketReportDate(q.current.filed, cutoff))
        return { issue: 'A comparable quarter from last year is unavailable.' } as const;

    const [end, previous] = annualReportingDates(f).reverse();
    const latest = f.history.filter(row => row.reportingPeriod === end);
    const earlier = f.history.filter(row => row.reportingPeriod === previous);
    if (latest.length !== 1 || earlier.length !== 1 || f.reportingPeriod !== end
        || f.history.some(row => !parseMarketReportDate(row.reportingPeriod, cutoff)))
        return { issue: 'Two consecutive annual reports are needed for this comparison.' } as const;
    const [current] = latest, [prior] = earlier;
    if (current.annualRevenueConcept !== q.revenueConcept || prior.annualRevenueConcept !== q.revenueConcept)
        return { issue: 'The quarter and both years need the same sales definition.' } as const;

    const year = annualEvidence(current, q, q.current, cutoff);
    const lastYear = annualEvidence(prior, q, q.prior, cutoff);
    if (!year || !lastYear || Date.parse(year.start) - Date.parse(lastYear.end) !== 86_400_000
        || current.comparableAnnual === false || current.annualRevenue !== f.annualRevenue
        || (current.comparisonPeriod !== undefined && current.comparisonPeriod !== previous)
        || (current.comparisonRevenue !== undefined && current.comparisonRevenue !== lastYear.revenue))
        return { issue: 'Annual dates, sales or filing evidence are incomplete or inconsistent.' } as const;

    // A revised baseline can disagree with the snapshot's one-decimal SEC growth figure.
    const annualGrowth = growth(year.revenue, lastYear.revenue);
    if (annualGrowth !== null && [current.revenueGrowthPercent, f.revenueGrowthPercent].some(value =>
        value != null && value !== Number(annualGrowth.toFixed(1))))
        return { issue: 'Reported sales growth conflicts with the annual sales figures.' } as const;

    const latestMargin = margin(q.current), priorMargin = margin(q.prior);
    const annualMargin = year.revenue > 0 && lastYear.revenue > 0
        ? annualMarginComparison(f, 'operatingMarginPercent')?.deltaPercentagePoints ?? null : null;
    return {
        issue: null, year, lastYear,
        sales: comparison(growth(q.current.revenue, q.prior.revenue), annualGrowth),
        margin: comparison(latestMargin === null || priorMargin === null ? null : latestMargin - priorMargin, annualMargin),
    } as const;
}
