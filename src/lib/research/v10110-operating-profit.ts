import type { ResearchQuarterly } from '../types/research-snapshot';

// The snapshot already matches both SEC quarters by issuer, period and revenue concept.
export function operatingProfitBreakdown({ current, prior }: Pick<ResearchQuarterly, 'current' | 'prior'>) {
    if (!prior || prior.revenue <= 0 || current.revenue <= 0
        || prior.operatingIncome === null || current.operatingIncome === null
        || ![prior.revenue, current.revenue, prior.operatingIncome, current.operatingIncome].every(Number.isFinite)) return null;

    const start = prior.operatingIncome;
    const end = current.operatingIncome;
    const priorMargin = start / prior.revenue;
    const currentMargin = end / current.revenue;
    const sales = (current.revenue - prior.revenue) * priorMargin;
    const margin = (currentMargin - priorMargin) * current.revenue;
    const afterSales = start + sales;
    const change = end - start;
    const reconciled = afterSales + margin;
    if (![sales, margin, afterSales, change, reconciled].every(Number.isFinite)) return null;

    // Allow floating-point noise only, never a discrepancy of half a cent or more.
    const tolerance = 8 * Number.EPSILON * Math.max(Math.abs(start), Math.abs(sales), Math.abs(margin), Math.abs(end));
    const difference = Math.abs(reconciled - end);
    if (difference > tolerance || difference >= 0.005) return null;
    return { start, sales, afterSales, margin, end, change };
}
