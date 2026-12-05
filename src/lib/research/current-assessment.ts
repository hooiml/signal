import type { ResearchSnapshot } from '../types/research-snapshot';
import { annualAmountComparison, financialPercentage, type AnnualAmount } from './financial-display';

export type ResearchAssessmentMetric = 'revenueGrowthPercent' | 'annualNetIncome' | 'freeCashFlow';

export type ResearchAssessmentFinding = {
    metric: ResearchAssessmentMetric;
    kind: 'supporting' | 'concern';
    text: string;
    comparisonPeriod?: string | null;
};

type ResearchAssessmentLimitation = {
    topic: ResearchAssessmentMetric | 'financial-source' | 'reporting-period' | 'retrieval' | 'provider-notices' | 'scope';
    text: string;
};

export type CurrentResearchAssessment = {
    headline: string;
    status: 'available' | 'partial' | 'outdated' | 'insufficient' | 'unsupported';
    applicable: boolean;
    summary: string;
    supporting: string[];
    concerns: string[];
    gaps: string[];
    findings: ResearchAssessmentFinding[];
    limitations: ResearchAssessmentLimitation[];
    watchNext: string;
    coverage: number;
};

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const DAY = 86_400_000;
/** Server timestamps can lead the browser clock; allow small skew before treating a reading as future-dated. */
const CLOCK_SKEW_TOLERANCE = 10 * 60_000;

function annualTrend(fundamentals: ResearchSnapshot['fundamentals'], field: AnnualAmount, label: string) {
    const comparison = annualAmountComparison(fundamentals, field);
    if (!comparison) return null;
    const direction = comparison.delta > 0 ? 'increased' : comparison.delta < 0 ? 'decreased' : 'was unchanged';
    const rate = comparison.percentage === null ? '' : ` ${financialPercentage(Math.abs(comparison.percentage))}`;
    const text = comparison.delta === 0
        ? `${label} was unchanged year over year.`
        : `${label} ${direction}${rate} year over year.`;
    return { text, comparisonPeriod: comparison.previous.reportingPeriod };
}

/** Describes reported facts only. Never consumes authored records or generates a trade decision. */
export function assessCurrentResearch(snapshot: ResearchSnapshot | null, now: number): CurrentResearchAssessment {
    const findings: ResearchAssessmentFinding[] = [];
    const limitations: ResearchAssessmentLimitation[] = [];
    const f = snapshot?.fundamentals;
    const period = f?.reportingPeriod ? Date.parse(f.reportingPeriod) : NaN;
    const validPeriod = Number.isFinite(period) && period <= now;
    const sourced = !!f?.source && validPeriod;
    const latestPeriod = f?.history.find(row => row.reportingPeriod === f.reportingPeriod);
    const growthComparable = latestPeriod?.comparableAnnual !== false;
    const coverage = sourced ? [growthComparable ? f?.revenueGrowthPercent : null, f?.annualNetIncome, f?.freeCashFlow].filter(finite).length : 0;
    const oldPeriod = validPeriod && now - period > 548 * DAY;
    const retrieved = snapshot ? Date.parse(snapshot.fetchedAt) : NaN;
    const oldSnapshot = !!snapshot && (!Number.isFinite(retrieved) || retrieved > now + CLOCK_SKEW_TOLERANCE || now - retrieved > 2 * DAY);

    if (!sourced) limitations.push({ topic: 'financial-source', text: 'Financial source or reporting period is unavailable. Company performance cannot be assessed from the price alone.' });
    else {
        if (growthComparable && finite(f?.revenueGrowthPercent)) {
            const growth = f.revenueGrowthPercent;
            const comparisonPeriod = latestPeriod && latestPeriod.source === f.source && latestPeriod.revenueGrowthPercent === growth
                ? latestPeriod.comparisonPeriod : null;
            findings.push({
                metric: 'revenueGrowthPercent', kind: growth < 0 ? 'concern' : 'supporting', comparisonPeriod,
                text: growth === 0 ? 'Reported revenue was unchanged year over year.' : `Reported revenue ${growth > 0 ? 'grew' : 'fell'} ${financialPercentage(Math.abs(growth))} year over year.`,
            });
        } else limitations.push({
            topic: 'revenueGrowthPercent',
            text: growthComparable ? 'Revenue growth is unavailable.' : 'Comparable annual revenue periods are unavailable. This assessment excludes year-over-year revenue growth.',
        });
        if (finite(f?.annualNetIncome)) {
            const trend = annualTrend(f, 'annualNetIncome', 'Annual net income');
            findings.push({
                metric: 'annualNetIncome', kind: f.annualNetIncome > 0 ? 'supporting' : 'concern', comparisonPeriod: trend?.comparisonPeriod,
                text: `${f.annualNetIncome > 0 ? 'The latest annual period reported a net profit.' : f.annualNetIncome < 0 ? 'The latest annual period reported a net loss.' : 'The latest annual period reported no net profit.'}${trend ? ` ${trend.text}` : ''}`,
            });
        } else limitations.push({ topic: 'annualNetIncome', text: 'Annual net income is unavailable.' });
        if (finite(f?.freeCashFlow)) {
            const trend = annualTrend(f, 'freeCashFlow', 'Annual free cash flow');
            findings.push({
                metric: 'freeCashFlow', kind: f.freeCashFlow > 0 ? 'supporting' : 'concern', comparisonPeriod: trend?.comparisonPeriod,
                text: `${f.freeCashFlow > 0 ? 'Reported free cash flow was positive.' : f.freeCashFlow < 0 ? 'Reported free cash flow was negative.' : 'Reported free cash flow was zero.'}${trend ? ` ${trend.text}` : ''}`,
            });
        } else limitations.push({ topic: 'freeCashFlow', text: 'Free cash flow is unavailable.' });
    }
    if (oldPeriod) limitations.push({ topic: 'reporting-period', text: 'The financial reporting period ended more than 18 months ago. These figures may no longer describe the business.' });
    if (oldSnapshot) limitations.push({ topic: 'retrieval', text: 'The provider response is older than two days or its retrieval date cannot be verified. Refresh before relying on it.' });
    if (snapshot?.warnings.length) limitations.push({ topic: 'provider-notices', text: 'Provider coverage is limited. Source notices below explain which data could not be supplied.' });
    limitations.push({ topic: 'scope', text: 'These figures do not establish fair value, debt safety, or suitability. Company measures may not apply to funds or some sectors.' });
    const gaps = limitations.map(item => item.text);

    const type = snapshot?.quote.instrumentType?.toUpperCase();
    const classification = snapshot?.quote.classification;
    const classifiedAt = classification ? Date.parse(classification.retrievedAt) : NaN;
    const knownSector = new Set(['Basic Materials', 'Communication Services', 'Consumer Cyclical',
        'Consumer Defensive', 'Energy', 'Healthcare', 'Industrials', 'Real Estate', 'Technology', 'Utilities']);
    const classificationCurrent = classification?.source === 'Yahoo Finance' && Number.isFinite(classifiedAt)
        && classifiedAt <= now + CLOCK_SKEW_TOLERANCE && now - classifiedAt <= 2 * DAY;
    const applicable = type === 'EQUITY' && classificationCurrent && classification?.instrumentType === type
        && knownSector.has(classification.sector ?? '') && !!classification.industry && !/^REIT(?:\W|$)/i.test(classification.industry);
    if (snapshot && !applicable) return {
        status: 'unsupported',
        applicable: !!applicable, headline: 'Assessment not supported for this security',
        summary: type !== 'EQUITY' ? 'Company checks require provider identification as an equity.' : !classificationCurrent || !classification?.sector || !classification.industry || classification.instrumentType !== type ? 'Current sector and industry classification could not be verified for this listing.' : 'This listing’s provider classification falls outside the supported company checks, which exclude financial businesses and REITs.',
        supporting: [], concerns: [], gaps, coverage, findings: [], limitations,
        watchNext: 'Inspect the sourced facts and issuer report using measures appropriate to this instrument.',
    };
    const supporting = findings.filter(item => item.kind === 'supporting').map(item => item.text);
    const concerns = findings.filter(item => item.kind === 'concern').map(item => item.text);
    const limited = coverage < 3;
    return {
        applicable: !!applicable,
        status: !snapshot || coverage === 0 ? 'insufficient' : oldSnapshot || oldPeriod ? 'outdated' : limited ? 'partial' : 'available',
        headline: !snapshot || coverage === 0 ? 'Not enough financial data' : oldSnapshot || oldPeriod ? 'Older data · assessment limited' : limited ? 'Partial financial picture' : concerns.length ? 'Reported financial pressures' : f?.revenueGrowthPercent === 0 ? 'Stable revenue and positive earnings reported' : 'Growth and positive earnings reported',
        summary: !snapshot ? 'An assessment will appear when provider data is available. No notes or checklist are required.' : 'A rules-based summary of the latest returned annual figures. This is evidence about the business, not a buy or sell decision.',
        supporting, concerns, gaps, coverage, findings, limitations,
        watchNext: limited || oldPeriod || oldSnapshot ? 'Check the latest issuer report and refresh the available data before drawing a conclusion.' : concerns.length ? 'In the next company report, check whether the weaker figures improve and what management says caused them.' : 'In the next company report, check whether revenue, profit and cash flow remain consistent.',
    };
}

/** Compare only this session's returned assessment evidence, never saved personal research. */
export function compareResearchEvidence(previous: ResearchSnapshot | null, current: ResearchSnapshot | null, now: number): string | null {
    if (!previous || !current || previous.symbol !== current.symbol || previous.market !== current.market) return null;
    const before = assessCurrentResearch(previous, now);
    const after = assessCurrentResearch(current, now);
    if (after.status === 'unsupported') return 'Assessment unsupported. A refreshed quote does not make these company checks applicable.';
    if (after.status === 'insufficient') return 'Insufficient financial evidence returned. No unchanged-business conclusion can be drawn.';
    if (after.status === 'outdated') return 'Older or unverifiable data returned. A successful refresh does not establish current financial evidence.';
    if (before.status !== after.status) return 'Assessment coverage or availability changed. Review the evidence and limitations below.';
    if (JSON.stringify(previous.quote.classification && { sector: previous.quote.classification.sector, industry: previous.quote.classification.industry }) !== JSON.stringify(current.quote.classification && { sector: current.quote.classification.sector, industry: current.quote.classification.industry })) return 'Provider classification changed. Review assessment applicability and source details.';
    const a = previous.fundamentals, b = current.fundamentals;
    if (a.source !== b.source || a.reportingPeriod !== b.reportingPeriod) return 'Financial source or reporting period changed. Review the returned figures; this does not by itself show improvement.';
    if ([a.revenueGrowthPercent !== b.revenueGrowthPercent, a.annualNetIncome !== b.annualNetIncome, a.freeCashFlow !== b.freeCashFlow].some(Boolean)) return 'Financial summary inputs changed since the previous successful read in this session.';
    if (JSON.stringify([...previous.warnings].sort()) !== JSON.stringify([...current.warnings].sort())) return 'Provider notices changed. The available financial summary inputs are unchanged.';
    return 'No new financial evidence returned for this summary. The available inputs, source and reporting period are unchanged since the previous read in this session; quote changes are separate.';
}
