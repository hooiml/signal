import { researchListingKey } from '../research/listing-identity';
import type { DividendPlanningEvent } from '../types/dividend-cashflow';

// Call once per account and currency. Never resolve conflicting evidence by import order.
export function dividendConflicts(plans: readonly DividendPlanningEvent[]) {
    const terms = new Map<string, string>();
    const conflicts = new Set<string>();
    const dayKey = (plan: DividendPlanningEvent) => researchListingKey(plan.market, plan.symbol) + '/' + plan.paymentDate;
    function record(key: string, value: string) {
        if (terms.has(key) && terms.get(key) !== value) conflicts.add(key);
        terms.set(key, value);
    }
    for (const plan of plans) {
        if (!plan.paymentDate || plan.amountPerShare === null) continue;
        const day = dayKey(plan);
        record(day, String(plan.amountPerShare));
        const source = plan.providerEvidence?.providerEventId;
        if (source) record('provider/' + source, day + '/' + plan.amountPerShare);
    }
    return (plan: DividendPlanningEvent) => conflicts.has(dayKey(plan))
        || conflicts.has('provider/' + (plan.providerEvidence?.providerEventId ?? ''));
}
