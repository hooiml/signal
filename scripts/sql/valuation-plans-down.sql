-- Stop valuation traffic before restoring the old application and its pre-upgrade data.
-- Preserve every post-upgrade plan in the rollback archive, including unresolved rows.
DO $rollback$
BEGIN
    PERFORM pg_advisory_xact_lock(35001, 35);
    DROP VIEW research_valuation_plans;
    DROP VIEW research_valuation_single_listings;
    ALTER TABLE research_listing_valuation_plans RENAME TO research_listing_valuation_plans_rollback;
    ALTER TABLE research_valuation_plans_before_market RENAME TO research_valuation_plans;
END
$rollback$;
