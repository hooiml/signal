import { marketClockTime } from '../market-observation-date';
import type { ResearchReviewSnapshot } from '../types/research';
import type { ResearchChart, ResearchSnapshot } from '../types/research-snapshot';
import { splitGap } from './business-quality';
import { isAnnualShareSpan } from './metric-provenance';
import { freezeReviewFinancials } from './review-financials';

const gap = (reason: string) => ({ reason } as const);

export function financialChanges(review: ResearchReviewSnapshot, snapshot: ResearchSnapshot, now: number, chart: ResearchChart) {
    const saved = review.reviewFinancials;
    if (!saved) return gap('No annual figures frozen at review. Cash flow, debt, cash, share change, P/E and net income need a saved baseline.');
    const reviewed = marketClockTime(review.reviewedAt);
    if (saved.market !== snapshot.market || saved.symbol !== snapshot.symbol
        || !(marketClockTime(saved.retrieved) <= reviewed && reviewed < marketClockTime(snapshot.fetchedAt)))
        return gap('No matching snapshot retrieved after this review.');
    const current = freezeReviewFinancials(snapshot, now);
    if (!current) return gap('Current annual evidence unavailable.');
    if (saved.source !== current.source || saved.currency !== current.currency)
        return gap('Statement source or currency changed.');
    const same = saved.period === current.period;
    if (!same && !isAnnualShareSpan(saved.period, current.period)) return gap('Fiscal years are not consecutive.');
    const aligned = (a: string | null, b: string | null) => same ? a === b : (!a && !b) || (!!a && !!b && isAnnualShareSpan(a, b));
    const a = saved.shares, b = current.shares;
    const shareGap = a && b && (a.basis !== b.basis || !aligned(a.previous, b.previous)
        ? 'Share basis or period changed' : splitGap(chart, saved.currency, a.previous, current.period));
    const oldPE = saved.valuation, newPE = current.valuation;
    const incomeGap = aligned(saved.incomeStart, current.incomeStart) ? null : 'Income periods differ';
    const peGap = oldPE && newPE && (oldPE.basis !== newPE.basis ? 'Share basis changed'
        : marketClockTime(oldPE.observedAt) > reviewed || marketClockTime(newPE.observedAt) <= reviewed
            ? 'No later quote' : incomeGap ?? splitGap(chart, saved.currency, oldPE.observedAt.slice(0, 10), newPE.observedAt.slice(0, 10)));
    const currency = saved.currency;
    function metric(label: string, before: number | null, after: number | null, issue: string | null, unit = currency) {
        const reason = before === null ? 'Missing at review' : after === null ? 'Current value unavailable' : issue;
        const delta = before !== null && after !== null && !reason ? after - before : null;
        return { label, before, after, unit, reason, delta: delta !== null && Number.isFinite(delta) ? delta : null };
    }
    return { reason: null, saved, current, same, metrics: [
        metric('Free cash flow', saved.flow, current.flow, aligned(saved.flowStart, current.flowStart) ? null : 'Cash flow periods differ'),
        metric('Debt', saved.debt, current.debt, saved.debtBasis === current.debtBasis ? null : 'Debt definition changed'),
        metric('Cash', saved.cash, current.cash, null),
        metric('Share change', a?.change ?? null, b?.change ?? null, shareGap, '%'),
        metric('P/E', oldPE?.pe ?? null, newPE?.pe ?? null, peGap, '×'),
        metric('Net income', saved.income, current.income, incomeGap),
    ] };
}
