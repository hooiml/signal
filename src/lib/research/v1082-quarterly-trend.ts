import { parseMarketReportDate } from '../market-observation-date';
import type { ResearchQuarterly, ResearchQuarterlyTrend, ResearchSnapshot, SecQuarter } from '../types/research-snapshot';
import { readSecQuarter, timely, validQuarterPair, type SecQuarterFacts } from './v1063-quarterly';

type Slot = ResearchQuarterlyTrend['quarters'][number];
const periods = ['Q1', 'Q2', 'Q3', 'Q4'] as const;
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;
const inWindow = (end: string, through: string, offset: number) =>
    days(end, through) >= 84 * offset && days(end, through) <= 98 * offset;

function labels(year: number, period: Slot['fiscalPeriod']) {
    const last = periods.indexOf(period);
    return periods.map((_, i) => ({
        fiscalYear: year - (last + i < 3 ? 1 : 0),
        fiscalPeriod: periods[(last + i + 1) % 4],
    }));
}

export function parseQuarterlyTrend(facts: SecQuarterFacts | null, latest: ResearchQuarterly | null): ResearchQuarterlyTrend | null {
    if (!facts) return null;
    const yearEnd = facts.annual >= facts.latest;
    const through = yearEnd ? facts.annual : facts.latest;
    // Even a cumulative filing can date the last slot. Only readSecQuarter
    // can populate it, so an annual report without a distinct Q4 leaves a gap.
    const anchors = facts.rows.filter(row => row.end === through && (row.fp === 'Q4') === yearEnd
        && row.fy !== null && timely(row));
    const [anchor] = anchors;
    if (!anchor?.fy || Math.abs(anchor.fy - Number(through.slice(0, 4))) > 1
        || anchors.some(row => row.fp !== anchor.fp || row.fy !== anchor.fy)) return null;

    const quarters = labels(anchor.fy, anchor.fp).map((label, i): Slot => {
        const candidates = facts.revenues.filter(row => row.fp === label.fiscalPeriod && row.fy === label.fiscalYear
            && timely(row) && inWindow(row.end, through, 3 - i));
        const ends = new Set(candidates.map(row => row.end));
        const quarter = i === 3 ? latest : ends.size === 1
            ? readSecQuarter(facts, candidates[0].end, label.fiscalPeriod === 'Q4') : null;
        if (!quarter || quarter.fiscalPeriod !== label.fiscalPeriod
            || !candidates.some(row => row.accession === quarter.current.accession && row.filed === quarter.current.filed
                && row.form === quarter.current.form && row.concept === quarter.revenueConcept
                && row.start === quarter.current.start && row.value === quarter.current.revenue)) return { ...label, comparison: null };
        const { cik, currency, fiscalPeriod, revenueConcept, current, prior } = quarter;
        return { ...label, comparison: { cik, currency, fiscalPeriod, revenueConcept, current, prior } };
    });
    // A lone latest reading is already covered by the reported-quarter card.
    return quarters.slice(0, 3).some(slot => slot.comparison) ? { through, quarters } : null;
}

export function quarterlyChanges(comparison: Slot['comparison']) {
    const { current, prior } = comparison ?? {};
    const sales = current && prior && prior.revenue > 0
        ? (current.revenue - prior.revenue) / prior.revenue * 100 : null;
    const margin = current && prior && current.revenue > 0 && prior.revenue > 0
        && current.operatingIncome !== null && prior.operatingIncome !== null
        ? (current.operatingIncome / current.revenue - prior.operatingIncome / prior.revenue) * 100 : null;
    return { sales: Number.isFinite(sales) ? sales : null, margin: Number.isFinite(margin) ? margin : null };
}

const record = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
const sameReading = (a: SecQuarter | null, b: SecQuarter | null) => a === b || (a && b
    && a.accession === b.accession && a.form === b.form && a.filed === b.filed && a.start === b.start && a.end === b.end
    && a.revenue === b.revenue && a.operatingIncome === b.operatingIncome && a.netIncome === b.netIncome);

export function validQuarterlyTrend(value: unknown, snapshot: ResearchSnapshot): value is ResearchQuarterlyTrend {
    if (!record(value) || !Array.isArray(value.quarters) || value.quarters.length !== 4) return false;
    const { through, quarters } = value;
    const last = quarters[3];
    if (typeof through !== 'string' || !parseMarketReportDate(through, snapshot.fetchedAt)
        || through < (snapshot.fundamentals.reportingPeriod ?? '')
        || !last || !periods.includes(last.fiscalPeriod) || !Number.isInteger(last.fiscalYear)
        || Math.abs(last.fiscalYear - Number(through.slice(0, 4))) > 1) return false;
    const latest = snapshot.quarterly;
    if (latest && (through !== latest.current.end || last.fiscalPeriod !== latest.fiscalPeriod)) return false;
    const expected = labels(last.fiscalYear, last.fiscalPeriod);
    let cik = latest?.cik;
    let history = false;
    for (const [i, slot] of quarters.entries()) {
        if (!record(slot) || slot.fiscalYear !== expected[i].fiscalYear || slot.fiscalPeriod !== expected[i].fiscalPeriod) return false;
        const pair = slot.comparison;
        if (pair === null) continue;
        if (!validQuarterPair(pair, snapshot) || 'cashComparison' in pair || 'operatingCashYtd' in pair
            || pair.fiscalPeriod !== slot.fiscalPeriod
            || !inWindow(pair.current.end, through, 3 - i) || (cik && pair.cik !== cik)) return false;
        cik = pair.cik;
        if (i < 3) history = true;
        else if (!latest || pair.revenueConcept !== latest.revenueConcept
            || !sameReading(pair.current, latest.current) || !sameReading(pair.prior, latest.prior)) return false;
    }
    return history;
}
