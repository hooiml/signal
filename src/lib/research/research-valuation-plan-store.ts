import { sql } from '@/lib/db';
import type { ResearchMarket } from '../types/research';
import { normalizeResearchMemoryTicker } from './research-memory';
import { createResearchValuationPlan, parseResearchValuationPlan, type ResearchValuationPlan } from './research-valuation-plan';

export class ValuationConflictError extends Error {
    constructor(message: string, readonly pendingPlan?: ResearchValuationPlan) { super(message); }
}

export class ValuationInputError extends Error {}

const validateInput = <T>(parse: () => T): T => {
    try { return parse(); }
    catch (error) { throw new ValuationInputError(error instanceof Error ? error.message : 'Invalid valuation input.'); }
};

// All owner routes use the authenticated single-owner workspace ('default').
// Resolve old ticker-only requests in the same database snapshot as the read or write.
const resolvedPlan = (row: Record<string, unknown>): ResearchValuationPlan | null => {
    if (row.pending != null) {
        throw new ValuationConflictError('Assign the existing valuation plan to a market before saving.', parseResearchValuationPlan(row.pending));
    }
    if (!row.market) throw new ValuationConflictError('Specify a market for this ticker.');
    return row.payload == null ? null : parseResearchValuationPlan(row.payload);
};

export const findStoredResearchValuationPlan = async (tickerInput: string, market?: ResearchMarket): Promise<ResearchValuationPlan | null> => {
    const ticker = validateInput(() => normalizeResearchMemoryTicker(tickerInput));
    const [row] = await sql`
        WITH target AS (SELECT COALESCE(${market ?? null}::text, (
            SELECT market_type FROM research_valuation_single_listings WHERE user_id = 'default' AND ticker = ${ticker}
        )) AS market)
        SELECT target.market, p.payload, pending.payload AS pending FROM target
        LEFT JOIN research_listing_valuation_plans p ON p.user_id = 'default' AND p.ticker = ${ticker} AND p.market_type = target.market
        LEFT JOIN research_listing_valuation_plans pending ON pending.user_id = 'default' AND pending.ticker = ${ticker} AND pending.market_type = 'UNASSIGNED'
    `;
    return resolvedPlan(row);
};

export const getStoredResearchValuationPlan = async (ticker: string, market?: ResearchMarket): Promise<ResearchValuationPlan> =>
    (await findStoredResearchValuationPlan(ticker, market)) ?? createResearchValuationPlan(ticker);

export const saveStoredResearchValuationPlan = async (input: unknown, market?: ResearchMarket): Promise<ResearchValuationPlan> => {
    const plan = { ...validateInput(() => parseResearchValuationPlan(input)), assumptionsStatus: 'authored' as const };
    // An explicit object can clear provenance. Keep this check on the conflicting row so old writes cannot race a provenance save.
    const includesProvenance = typeof input === 'object' && input !== null && 'epsProvenance' in input && input.epsProvenance != null;
    const [row] = await sql`
        WITH target AS (SELECT COALESCE(${market ?? null}::text, (
            SELECT market_type FROM research_valuation_single_listings WHERE user_id = 'default' AND ticker = ${plan.ticker}
        )) AS market), pending AS (
            SELECT payload FROM research_listing_valuation_plans
            WHERE user_id = 'default' AND ticker = ${plan.ticker} AND market_type = 'UNASSIGNED'
        ), saved AS (
            INSERT INTO research_listing_valuation_plans (user_id, market_type, ticker, payload)
            SELECT 'default', market, ${plan.ticker}, ${JSON.stringify(plan)}::jsonb FROM target
            WHERE market IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pending)
            ON CONFLICT (user_id, ticker, market_type) DO UPDATE SET payload = EXCLUDED.payload, updated_at = NOW()
            WHERE ${includesProvenance} OR COALESCE(
                jsonb_strip_nulls(research_listing_valuation_plans.payload->'epsProvenance') IN ('{}'::jsonb, 'null'::jsonb),
                TRUE
            )
            RETURNING payload
        )
        SELECT market, (SELECT payload FROM pending) AS pending, (SELECT payload FROM saved) AS payload FROM target
    `;
    const saved = resolvedPlan(row);
    if (!saved) throw new ValuationConflictError('This plan has recorded EPS provenance. Reload the listing before saving.');
    return saved;
};

export const assignStoredResearchValuationPlan = async (tickerInput: string, market: ResearchMarket): Promise<ResearchValuationPlan> => {
    const ticker = validateInput(() => normalizeResearchMemoryTicker(tickerInput));
    const [row] = await sql`
        UPDATE research_listing_valuation_plans SET market_type = ${market}
        WHERE user_id = 'default' AND ticker = ${ticker} AND market_type = 'UNASSIGNED'
        RETURNING payload
    `;
    if (!row) throw new ValuationConflictError('The legacy plan has already been assigned. Reload the listing.');
    return parseResearchValuationPlan(row.payload);
};
