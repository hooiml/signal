import { dueReviewReasons } from '../research/due-review';
import { hasPersonalReview } from '../research/review-lifecycle';
import type { PortfolioCurrency } from '../types/portfolio-holdings';
import { groupPortfolioHoldingsByStock, type PortfolioReconciledHolding } from './holdings';

type CurrencyResearchReadiness = {
    currency: PortfolioCurrency;
    pricedValue: number;
    neverReviewed: number;
    due: number;
    current: number;
    unsavedListings: number;
    unpricedListings: number;
};

export function portfolioResearchReadiness(rows: readonly PortfolioReconciledHolding[], today: string) {
    const byCurrency = new Map<PortfolioCurrency, CurrencyResearchReadiness>();
    for (const positions of groupPortfolioHoldingsByStock(rows).values()) {
        const { holding: { currency }, researchRecord } = positions[0];
        let summary = byCurrency.get(currency);
        if (!summary) {
            summary = { currency, pricedValue: 0, neverReviewed: 0, due: 0, current: 0, unsavedListings: 0, unpricedListings: 0 };
            byCurrency.set(currency, summary);
        }
        if (!researchRecord) {
            summary.unsavedListings++;
            continue;
        }
        if (positions.every(position => position.marketValue === null)) {
            summary.unpricedListings++;
            continue;
        }

        const value = positions.reduce((sum, position) => sum + (position.marketValue ?? 0), 0);
        summary.pricedValue += value;
        if (!hasPersonalReview(researchRecord)) summary.neverReviewed += value;
        else if (dueReviewReasons(researchRecord, today).length) summary.due += value;
        else summary.current += value;
    }
    return [...byCurrency.values()].sort((left, right) => left.currency.localeCompare(right.currency));
}
