import { marketClockTime } from '../market-observation-date';
import type { ResearchRecord } from '../types/research';
import type { ResearchSnapshot } from '../types/research-snapshot';
import { positionPlanPriceContext } from './financial-display';
import { researchListingKey } from './listing-identity';
import { personalReviewAgeDays, personalReviewDate } from './review-lifecycle';
import { watchlistReview } from './watchlist-review';

const positive = (amount: number | null | undefined) =>
    amount != null && Number.isFinite(amount) && amount > 0 ? amount : null;

export function planDistanceLabel(percent: number): string {
    if (percent === 0) return '0% · At level';
    const magnitude = Math.abs(percent);
    if (magnitude < 0.01) return percent > 0 ? '<0.01% above' : '<0.01% below';
    return `${percent > 0 ? '+' : ''}${percent.toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
}

export function watchlistPlanDistances(
    records: readonly ResearchRecord[],
    quotes: ReadonlyMap<string, ResearchSnapshot['quote']>,
    today: string,
) {
    const rows = records.map(record => {
        const { market, symbol, positionPlan: plan } = record;
        const key = researchListingKey(market, symbol);
        const quote = quotes.get(key);
        const observed = marketClockTime(quote?.observedAt);
        const day = Number.isFinite(observed) ? new Date(observed).toISOString().slice(0, 10) : null;
        const quoteDate = day && day <= today ? day : null;
        const price = positive(quote?.price);
        const entry = positive(plan.plannedEntryPrice);
        const invalidation = positive(plan.invalidationPrice);
        // Reuse Research's exact unit check. Here the saved level is the denominator.
        const context = quoteDate ? positionPlanPriceContext(plan, quote) : null;
        const distance = (level: number | null) => {
            if (!context || level === null) return null;
            const percent = (context.currentPrice - level) / level * 100;
            return Number.isFinite(percent) ? percent : null;
        };
        const entryPercent = distance(entry);
        const invalidationPercent = distance(invalidation);
        const nearest = Math.min(Math.abs(entryPercent ?? Infinity), Math.abs(invalidationPercent ?? Infinity));
        const reason = Number.isFinite(nearest) ? null
            : entry === null && invalidation === null ? 'No saved levels'
            : price === null ? 'Quote unavailable'
            : !quoteDate ? 'Quote date unavailable'
            : !context ? 'Currency missing or different' : 'Distance unavailable';
        const reviewed = personalReviewDate(record);
        return {
            key, market, symbol, price, quoteDate, quoteCurrency: quote?.currency, planCurrency: plan.currency,
            entry, invalidation, entryPercent, invalidationPercent, nearest, reason,
            reviewed: personalReviewAgeDays(reviewed, today) === null ? null : reviewed,
            review: watchlistReview(record, today),
        };
    });
    return rows.sort((a, b) => a.nearest - b.nearest || a.symbol.localeCompare(b.symbol) || a.market.localeCompare(b.market));
}
