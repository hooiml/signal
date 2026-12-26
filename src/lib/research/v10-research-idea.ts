import { parseMarketReportDate } from '../market-observation-date';
import type { ResearchChartPoint, ResearchSnapshot } from '../types/research-snapshot';
import { businessQuality } from './business-quality';
import { annualReportingDates } from './metric-provenance';
import { researchEvidenceCutoff } from './retrieval-time';

import type { Idea } from './discovery-questions';
export { ideaQuestions, selectedResearchIdea } from './discovery-questions';
type Evidence = { period: string; answer: string };
const amount = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 4 });

function priceReading(point: ResearchChartPoint) {
    const { close, ma50, sma200 } = point;
    if (ma50 == null || sma200 == null || ![close, ma50, sma200].every(n => Number.isFinite(n) && n > 0)) return null;
    const count = Number(close > ma50) + Number(close > sma200);
    const levels = [close, ma50, sma200].map(n => n.toLocaleString('en-US', { maximumSignificantDigits: 6 }));
    return { count, text: `${point.time} · close ${levels[0]}, 50-day SMA ${levels[1]}, 200-day SMA ${levels[2]}` };
}

function priceEvidence(snapshot: ResearchSnapshot, now: number): Evidence {
    const { points, provenance } = snapshot.chart;
    const latest = points.at(-1), prior = points.at(-2);
    const cutoff = researchEvidenceCutoff(snapshot.fetchedAt, now);
    const period = 'Yahoo Finance · Daily prices';
    if (!cutoff || !latest || !parseMarketReportDate(latest.time, cutoff) || provenance?.currency !== 'USD'
        || points.slice(1).some((point, i) => point.time <= points[i].time)) {
        return { period: 'Daily prices', answer: 'A dated USD price history with a verified source is unavailable.' };
    }
    const session = provenance.regularSession;
    if (session ? !session.confirmedAt || session.confirmedAt > cutoff : latest.time === cutoff.slice(0, 10)) {
        return { period, answer: `The ${latest.time} close is unconfirmed. The trend comparison needs a completed session.` };
    }
    if (!prior || !parseMarketReportDate(prior.time, cutoff) || Date.parse(latest.time) - Date.parse(prior.time) > 7 * 86_400_000) {
        return { period, answer: `The prior trading session is missing or too far from ${latest.time} to compare.` };
    }
    const before = priceReading(prior), after = priceReading(latest);
    if (!before || !after) {
        const missing = [!before && prior.time, !after && latest.time].filter(Boolean).join(' and ');
        return { period, answer: `Missing close, 50-day SMA or 200-day SMA for ${missing}. Both sessions need all three prices.` };
    }
    const change = after.count > before.count ? 'broadened' : after.count < before.count ? 'narrowed' : 'was unchanged';
    return {
        period: 'Yahoo Finance · USD · ' + before.text + ' → ' + after.text,
        answer: `Support across time frames ${change}. The close was above ${before.count} of 2 moving averages, then ${after.count} of 2.`,
    };
}

export function researchIdeaEvidence(idea: Idea, snapshot: ResearchSnapshot, now: number, equity: boolean): Evidence {
    if (idea === 'emerging') return priceEvidence(snapshot, now);
    const period = 'Annual results';
    if (!equity) return { period, answer: 'Company reporting periods require a verified equity listing.' };
    const f = snapshot.fundamentals;
    const [current, previous] = businessQuality(snapshot, now).rows;
    const dates = annualReportingDates(f);
    if (!current || current.row.reportingPeriod !== dates.at(-1)) {
        return { period, answer: 'The latest SEC reporting period is missing or unverified. No annual comparison is available.' };
    }
    const end = current.row.reportingPeriod;
    if (!previous || previous.row.reportingPeriod !== dates.at(-2) || current.row.comparableAnnual === false
        || (current.row.comparisonPeriod !== undefined && current.row.comparisonPeriod !== previous.row.reportingPeriod)) {
        return { period: `SEC EDGAR · Year ended ${end}`, answer: 'The preceding annual period is missing or not comparable.' };
    }
    const start = previous.row.reportingPeriod;
    const basis = `SEC EDGAR · USD · Years ended ${start} → ${end}`;
    const priorIncome = previous.income, income = current.income;
    const invalidStart = current.row.netIncomePeriodStart !== new Date(Date.parse(start) + 86_400_000).toISOString().slice(0, 10);
    const gap = (label: string, prior: boolean, latest: boolean) =>
        `${label} is missing or misaligned for ${[prior && start, latest && end].filter(Boolean).join(' and ')}.`;
    const movement = (label: string, before: number, after: number) =>
        `${label} ${after > before ? 'rose' : after < before ? 'fell' : 'was flat'} (${amount.format(before)} → ${amount.format(after)}).`;
    const incomeGap = income == null || income !== f.annualNetIncome || invalidStart;
    const earnings = priorIncome == null || income == null || incomeGap
        ? gap('Net income', priorIncome == null, incomeGap) : movement('Net income', priorIncome, income);
    if (idea === 'improving') {
        const revenue = current.row.annualRevenue, priorRevenue = previous.row.annualRevenue;
        const revenueGap = revenue == null || revenue !== f.annualRevenue
            || (current.row.comparisonRevenue !== undefined && current.row.comparisonRevenue !== priorRevenue);
        const sales = priorRevenue == null || revenue == null || revenueGap
            ? gap('Revenue', priorRevenue == null, revenueGap) : movement('Revenue', priorRevenue, revenue);
        return { period: basis, answer: `${sales} ${earnings}` };
    }
    if (priorIncome == null || income == null || incomeGap) return { period: basis, answer: earnings };
    const alignedFlow = (item: typeof current) => item.row.cashFlowInputs
        && item.row.cashFlowInputs.operatingStart === item.row.netIncomePeriodStart
        && item.row.cashFlowInputs.capitalExpenditure >= 0 ? item.flow : null;
    const priorFlow = alignedFlow(previous), flow = alignedFlow(current);
    if (flow == null || priorFlow == null || flow !== f.freeCashFlow) {
        return { period: basis, answer: `${earnings} ${gap('Free cash flow', priorFlow == null, flow == null || flow !== f.freeCashFlow)}` };
    }
    const figures = `${movement('Free cash flow', priorFlow, flow)} ${earnings}`;
    if (priorIncome <= 0 || income <= 0 || !Number.isFinite(flow / income) || !Number.isFinite(priorFlow / priorIncome)) {
        return { period: basis, answer: `${figures} Comparing cash per dollar of earnings needs positive earnings in both years.` };
    }
    const before = priorFlow / priorIncome, after = flow / income;
    const pace = after > before ? 'rose' : after < before ? 'fell' : 'held steady';
    return { period: basis, answer: `Free cash flow per dollar of earnings ${pace} (${amount.format(before)} → ${amount.format(after)}). ${figures}` };
}
