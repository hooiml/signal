import { researchBalanceConcepts } from '../types/research-snapshot';
import type { ResearchBalanceFact, ResearchBalanceGap, ResearchBalanceInputs, ResearchBalanceSheet, ResearchFundamentalProvenance } from '../types/research-snapshot';
import type { ResearchSnapshot } from '../types/research-snapshot';
import { parseMarketReportDate } from '../market-observation-date';

type BalanceReading = Omit<ResearchBalanceFact, 'concept'>;

const alignmentGap = (first: BalanceReading, second: BalanceReading): ResearchBalanceGap | null => {
    if (first.reportingPeriod !== second.reportingPeriod) return 'date';
    if (first.currency !== second.currency) return 'currency';
    if (!first.accession || !/^\d{10}-\d{2}-\d{6}$/.test(first.accession) || first.accession !== second.accession
        || first.form !== second.form || first.filed !== second.filed) return 'basis';
    return null;
};

function resolveDebtComponents({ currentDebt, noncurrentDebt }: ResearchBalanceInputs): {
    fact: BalanceReading | null;
    gap: ResearchBalanceGap | null;
} {
    if (!currentDebt || !noncurrentDebt) return { fact: null, gap: 'missing' };
    const gap = alignmentGap(currentDebt, noncurrentDebt);
    if (gap) return { fact: null, gap };
    const currentIncludesLeases = currentDebt.concept === researchBalanceConcepts.currentDebt[1];
    const noncurrentIncludesLeases = noncurrentDebt.concept === researchBalanceConcepts.noncurrentDebt[1];
    const value = currentDebt.value + noncurrentDebt.value;
    return currentIncludesLeases === noncurrentIncludesLeases && Number.isFinite(value)
        ? { fact: { ...currentDebt, value }, gap: null }
        : { fact: null, gap: 'basis' };
}

function resolveDebt(inputs: ResearchBalanceInputs): ReturnType<typeof resolveDebtComponents> {
    const { cash, currentDebt, noncurrentDebt, reportedDebt } = inputs;
    const components = resolveDebtComponents(inputs);
    if (!reportedDebt || (currentDebt && reportedDebt.reportingPeriod < currentDebt.reportingPeriod)
        || (noncurrentDebt && reportedDebt.reportingPeriod < noncurrentDebt.reportingPeriod)) return components;
    // Let an independently verified pair supply debt on the same date as a total from an incompatible filing or unit.
    if (cash && cash.concept === researchBalanceConcepts.cash[0] && components.fact
        && reportedDebt.reportingPeriod === components.fact.reportingPeriod
        && alignmentGap(cash, reportedDebt) !== null && alignmentGap(cash, components.fact) === null) return components;
    return { fact: reportedDebt, gap: null };
}

export function resolveSecBalanceSheet(inputs: ResearchBalanceInputs): {
    evidence: ResearchBalanceSheet;
    debt: BalanceReading | null;
    metricProvenance: Pick<ResearchFundamentalProvenance, 'cash' | 'debt'>;
} {
    const { cash, currentDebt, noncurrentDebt } = inputs;
    const { fact: debt, gap: debtGap } = resolveDebt(inputs);
    const netCashGap = !cash || !debt ? debtGap ?? 'missing'
        : alignmentGap(cash, debt) ?? (cash.concept === researchBalanceConcepts.cash[0] && Number.isFinite(cash.value - debt.value)
            ? null : 'basis');
    const debtDates = debt ? [debt.reportingPeriod] : [...new Set(
        [currentDebt, noncurrentDebt].flatMap(component => component ? [component.reportingPeriod] : []),
    )].sort();
    return {
        evidence: { ...inputs, debtGap, netCashGap },
        debt,
        metricProvenance: {
            debt: { reportingPeriods: debtDates, currency: debt?.currency ?? null },
            cash: { reportingPeriods: cash ? [cash.reportingPeriod] : [], currency: cash?.currency ?? null },
        },
    };
}

export function alignedBalanceSheet(f: ResearchSnapshot['fundamentals'] | null | undefined) {
    if (!f?.source || f.cash == null || f.debt == null || !Number.isFinite(f.cash - f.debt)) return null;
    // Older SEC snapshots cannot distinguish restricted cash or the debt components' filing basis.
    if (f.source === 'SEC EDGAR') {
        const sheet = f.balanceSheet;
        if (!sheet?.cash || sheet.netCashGap !== null) return null;
        const { evidence, debt } = resolveSecBalanceSheet(sheet);
        if (evidence.netCashGap !== null || sheet.cash.value !== f.cash || debt?.value !== f.debt) return null;
        return { cash: f.cash, debt: f.debt, netCash: f.cash - f.debt, currency: sheet.cash.currency, reportingPeriod: sheet.cash.reportingPeriod };
    }
    const cash = f.metricProvenance?.cash;
    const debt = f.metricProvenance?.debt;
    if (!cash?.currency || cash.currency !== debt?.currency || cash.reportingPeriods.length !== 1
        || debt.reportingPeriods.length !== 1 || cash.reportingPeriods[0] !== debt.reportingPeriods[0]) return null;
    const reportingPeriod = parseMarketReportDate(cash.reportingPeriods[0]);
    return reportingPeriod ? { cash: f.cash, debt: f.debt, netCash: f.cash - f.debt, currency: cash.currency, reportingPeriod } : null;
}
