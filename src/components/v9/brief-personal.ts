import { marketClockTime, parseMarketReportDate } from '@/lib/market-observation-date';
import { portfolioHoldingIdentity } from '@/lib/portfolio/holdings';
import { parseBuyZone } from '@/lib/research/alerts';
import { researchFactorDirectionLabels } from '@/lib/research/factor-exposure';
import { researchListingKey } from '@/lib/research/listing-identity';
import { isAnnualShareSpan } from '@/lib/research/metric-provenance';
import { validReviewFinancials } from '@/lib/research/review-financials';
import type { ResearchRecord } from '@/lib/types/research';
import type { BriefWorkspace } from './useBriefEvidence';
import type { V9QuoteBatchState } from './useV9QuoteBatch';

type Change = {
    symbol: string;
    tab: 'holdings' | 'financials' | 'range' | 'fx';
    title: string;
    reason: string;
    date: string;
    source: string;
    priority: number;
};

// Compare the same imported accounts only. A missing row may be a partial import.
function quantityChange(record: ResearchRecord, holdings: BriefWorkspace['holdings'], now: number) {
    if (holdings?.status !== 'ready' || !holdings.previous || holdings.invalidPrevious) return null;
    const { previous, snapshot } = holdings;
    const start = marketClockTime(previous.updatedAt), end = marketClockTime(snapshot.updatedAt);
    if (!(start < end && end <= now)) return null;
    const key = researchListingKey(record.market, record.symbol);
    const matching = (rows: typeof snapshot.holdings) => rows.filter(row => researchListingKey(row.market, row.symbol) === key);
    const before = matching(previous.holdings), after = matching(snapshot.holdings);
    if (!after.length || before.length !== after.length) return null;
    const old = new Map(before.map(row => [portfolioHoldingIdentity(row), row]));
    let prior = 0, current = 0;
    for (const row of after) {
        const original = old.get(portfolioHoldingIdentity(row));
        if (!original || original.currency !== row.currency) return null;
        prior += original.quantity;
        current += row.quantity;
    }
    const percent = (current - prior) / prior * 100;
    if (!Number.isFinite(percent)) return null;
    const stamp = (time: number) => new Date(time).toISOString().slice(0, 19).replace('T', ' ');
    return { percent, start: stamp(start), end: stamp(end) };
}

// Only the two latest reviews can establish this comparison. Never substitute a live estimate.
function annualChanges(record: ResearchRecord, now: number) {
    const [latest, prior] = record.reviewHistory;
    const a = prior?.reviewFinancials, b = latest?.reviewFinancials;
    if (!validReviewFinancials(a) || !validReviewFinancials(b)
        || [a, b].some(row => row.market !== record.market || row.symbol !== record.symbol)
        || a.source !== b.source || a.currency !== b.currency || !isAnnualShareSpan(a.period, b.period)
        || !(marketClockTime(a.retrieved) <= marketClockTime(prior.reviewedAt)
            && marketClockTime(prior.reviewedAt) < marketClockTime(b.retrieved)
            && marketClockTime(b.retrieved) <= marketClockTime(latest.reviewedAt)
            && marketClockTime(latest.reviewedAt) <= now)) return null;
    const aligned = (start: string | null, end: string | null) =>
        start && end ? isAnnualShareSpan(start, end) && Date.parse(end) === Date.parse(a.period) + 86_400_000
            : start === end;
    const declines: string[] = [];
    let comparable = false;
    function check(label: string, before: number | null, after: number | null, rising = false) {
        if (before === null || after === null) return;
        comparable = true;
        if (rising ? after > before : after < before) declines.push(`${label} ${before} → ${after}`);
    }
    if (aligned(a.flowStart, b.flowStart)) check('Free cash flow', a.flow, b.flow);
    if (aligned(a.incomeStart, b.incomeStart)) check('Net income', a.income, b.income);
    if (a.debtBasis === b.debtBasis) check(b.debtBasis, a.debt, b.debt, true);
    return comparable ? { a, b, declines } : null;
}

function openingRange(record: ResearchRecord, batch: V9QuoteBatchState, today: string) {
    const quote = batch.quotes.get(researchListingKey(record.market, record.symbol));
    const gap = quote?.openingGap;
    // Validated adjacent bars from the existing batch. Age again across midnight.
    if (!gap || !quote.currency || gap.openDate > today || Date.parse(today) - Date.parse(gap.openDate) > 4 * 86_400_000
        || !(marketClockTime(record.updatedAt) < Date.parse(gap.openDate))) return null;
    const text = record.targetBuyZone.trim();
    const match = /^(?:([A-Z]{3})\s*)?\d+(?:\.\d+)?\s*(?:[-–—]|to)\s*\d+(?:\.\d+)?(?:\s*([A-Z]{3}))?$/.exec(text);
    if (!match || [match[1], match[2]].some(code => code && code !== quote.currency)) return null;
    const zone = parseBuyZone(text);
    if (!zone) return null;
    const [low, high] = zone;
    const inside = (price: number) => price >= low && price <= high;
    return { gap, entered: !inside(gap.close) && inside(gap.open), range: `${low}–${high} ${quote.currency}` };
}

export function briefPersonalChanges(listings: readonly ResearchRecord[], holdings: BriefWorkspace['holdings'],
    batch: V9QuoteBatchState, today: string, now: number) {
    const changes: Change[] = [];
    let quantities = 0, annual = 0, ranges = 0, fx = 0;
    for (const record of listings) {
        const { symbol } = record;
        const quantity = quantityChange(record, holdings, now);
        if (quantity) {
            quantities++;
            const amount = Math.abs(quantity.percent);
            if (amount > 0) changes.push({
                symbol, tab: 'holdings', priority: 2, date: quantity.end,
                title: `Imported units ${quantity.percent > 0 ? 'up' : 'down'} ${amount < 0.01 ? '<0.01' : amount.toFixed(2)}%`,
                reason: `Compared with ${quantity.start} UTC across matching accounts.`,
                source: 'Holdings import (UTC)',
            });
        }
        const financials = annualChanges(record, now);
        if (financials) {
            annual++;
            const { a, b, declines } = financials;
            if (declines.length) changes.push({
                symbol, tab: 'financials', priority: 2, title: 'Annual figures to review',
                reason: `From ${a.period} · ${b.currency} · ${declines.join(' · ')}`,
                source: `Saved reviews · ${b.source} · Year ended`, date: b.period,
            });
        }
        const range = batch.status === 'ready' && openingRange(record, batch, today);
        if (range) {
            ranges++;
            if (range.entered) changes.push({
                symbol, tab: 'range', priority: 2, title: `Opened inside target range · ${range.range}`,
                reason: `${range.gap.closeDate} close ${range.gap.close} → open ${range.gap.open}`,
                source: 'Saved buy zone · Open (UTC)', date: range.gap.openDate,
            });
        }
        const assumption = record.factorAssumptions.assumptions.find(item => item.factor === 'usd-myr-fx');
        if (assumption && parseMarketReportDate(assumption.evidenceDate) && assumption.evidenceDate <= today) {
            fx++;
            changes.push({
                symbol, tab: 'fx', priority: 5, title: 'USD/MYR sensitivity',
                reason: `${researchFactorDirectionLabels[assumption.direction]} · ${assumption.materiality} impact`,
                source: 'Saved assumption · Evidence dated', date: assumption.evidenceDate,
            });
        }
    }
    return { changes, quantities, annual, ranges, fx };
}
