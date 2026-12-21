import { isResearchCalendarDate } from '@/lib/research/calendar-input';
import { addUtcDays, inRange, utcDate } from '@/lib/research/calendar-reviews';
import type { ResearchAssessmentMetric } from '@/lib/research/current-assessment';
import { classifyDiscoveryTrend, classifyEarlyTrend } from '@/lib/research/discovery-opportunity';
import { discoveryTechnicalRiskEvidence } from '@/lib/research/discovery-score';
import { hasDiscoveryTrend } from '@/lib/research/discovery-screen';
import { compactFinancialAmount } from '@/lib/research/financial-display';
import type { overviewAccountingEvidence } from '@/lib/research/overview-evidence';
import { researchPriceCurrency } from '@/lib/research/price-format';
import { researchEvidenceCutoff } from '@/lib/research/retrieval-time';
import { isEarningsSource, type DiscoveryRankedList, type QualityDiscoveryResult } from '@/lib/types/research-discovery';

export const metricLabels: Record<ResearchAssessmentMetric, string> = {
    revenueGrowthPercent: 'Revenue growth',
    annualNetIncome: 'Annual net income',
    freeCashFlow: 'Free cash flow',
};

export function earningsCheckpoint(date: string | undefined, source: unknown, now: number, days: 30 | 90) {
    const today = utcDate(new Date(now));
    return date && isEarningsSource(source) && isResearchCalendarDate(date) && inRange(date, today, addUtcDays(today, days))
        ? `Earnings estimate · ${date} (unconfirmed, ${source}).` : null;
}

// Keep a small nonzero reading on the correct side of the sign check.
function percent(value: number) {
    return `${value.toLocaleString('en-US', Math.abs(value) < 0.01
        ? { maximumSignificantDigits: 2 } : { maximumFractionDigits: 2 })}%`;
}

export function discoveryConditions(row: QualityDiscoveryResult, list: DiscoveryRankedList, generatedAt: string | undefined, now: number) {
    if (!generatedAt || !researchEvidenceCutoff(generatedAt, now)) {
        return ['Scan time unavailable. Check the next dated scan before comparing readings.'];
    }
    const lines: string[] = [];
    if (now - Date.parse(generatedAt) > 3_600_000) lines.push('This scan is over an hour old. Check for a newer scan.');
    const { checks, coverageRecorded } = discoveryTechnicalRiskEvidence(row);
    const missing = checks.find(check => check.status === 'missing');
    const trend = classifyDiscoveryTrend(row);
    const stage = classifyEarlyTrend(row);
    if (!coverageRecorded) {
        lines.push('This scan did not record trading coverage. Verify the inputs on the next scan.');
    } else if (missing) {
        lines.push(`${missing.label} is unavailable. A complete scan is needed to verify eligibility.`);
    } else if (!hasDiscoveryTrend(row.momentum3MonthPercent, row.momentum3MonthAvailable)
        || !hasDiscoveryTrend(row.momentum6MonthPercent, row.momentum6MonthAvailable)) {
        lines.push('Both 3M and 6M returns are needed to verify the trend.');
    } else if (trend === 'recovery') {
        lines.push(`6M return was ${percent(row.momentum6MonthPercent)}. Price was ${row.aboveMa200 ? 'above' : 'at or below'} the 200-day average. Trending needs both a positive 6M return and price above that average.`);
    } else if (trend === 'trending') {
        const screen = list === 'earlyCandidates' && (stage === 'emerging' || stage === 'confirmed') ? 'Early trends' : 'Trending';
        lines.push(`6M return was ${percent(row.momentum6MonthPercent)}. At 0% or below, it would qualify for Recovery instead of ${screen} if other checks held.`);
    } else {
        lines.push('The supplied readings cannot confirm trend eligibility. Check both returns and moving averages on the next scan.');
    }
    const risk = checks.find(check => check.status === 'flagged') ?? checks.find(check => check.status === 'clear');
    if (risk && coverageRecorded) {
        // Recheck the displayed precision without the scan's saved flags. A strict limit can look equal after rounding.
        const value = row[risk.key];
        const rounded = Number(value.toFixed(risk.key === 'averageDollarVolume' ? 0 : 2));
        const crossed = rounded !== value && discoveryTechnicalRiskEvidence({ ...row, flags: undefined, [risk.key]: rounded })
            .checks.find(check => check.key === risk.key)?.status !== risk.status;
        const reading = crossed ? `just ${value > rounded ? 'above' : 'below'} ${risk.value}` : risk.value;
        const action = risk.status === 'flagged' ? 'Leaving that range clears this flag' : 'Crossing into that range adds a risk penalty';
        lines.push(`${risk.label} was ${reading}. Flag rule · ${risk.rule}. ${action}.`);
    }
    if (row.qualityScore === null) lines.push('Quality is unscored. New SEC figures could change the score.');
    return lines;
}

export function accountingConditions({ assessment, fundamentals }: ReturnType<typeof overviewAccountingEvidence>) {
    if (!assessment.applicable) return [];
    const limits = assessment.limitations.filter(({ topic }) => topic !== 'scope' && topic !== 'provider-notices');
    if (assessment.status === 'outdated' || assessment.status === 'insufficient') {
        return limits.map(limit => limit.text);
    }
    const periods = fundamentals.history.filter(row => row.reportingPeriod === fundamentals.reportingPeriod && row.source === fundamentals.source);
    const annual = periods.length === 1 ? periods[0] : null;
    const lines = assessment.findings.map(({ metric, kind }) => {
        const value = fundamentals[metric]!;
        const growth = metric === 'revenueGrowthPercent';
        const currency = annual?.[metric] === value ? researchPriceCurrency(annual.currency) : null;
        const reading = growth ? percent(value) : value !== 0 && Math.abs(value) < 0.01
            ? `${currency ?? 'Currency not supplied'} ${value}` : compactFinancialAmount(value, currency);
        const change = kind === 'supporting'
            ? `becomes a concern ${growth ? 'below 0%' : 'at zero or below'}`
            : `becomes support ${growth ? 'at 0% or above' : 'above zero'}`;
        return `${metricLabels[metric]} (${reading}) ${change}.`;
    });
    return [...lines, ...limits.map(limit => limit.text)];
}
