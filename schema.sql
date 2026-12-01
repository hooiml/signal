-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- TABLE: market_signals
-- Purpose: Store daily AI-generated market aura summaries
-- ============================================
CREATE TABLE IF NOT EXISTS market_signals (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    
    -- Market identification
    market_type VARCHAR(10) NOT NULL CHECK (market_type IN ('US', 'MY')),
    
    -- Signal data
    aura_level VARCHAR(20) NOT NULL CHECK (aura_level IN (
        'EXTREME_FEAR', 'FEAR', 'NEUTRAL', 'GREED', 'EXTREME_GREED'
    )),
    aura_score INTEGER NOT NULL CHECK (aura_score BETWEEN 0 AND 100),
    
    -- AI-generated content
    summary TEXT NOT NULL,           -- Main narrative (2-3 paragraphs)
    key_drivers JSONB NOT NULL,      -- Array of key market movers
    outlook TEXT,                    -- Forward-looking 1-sentence statement
    
    -- Raw metrics snapshot
    vix_value DECIMAL(10,2),         -- VIX index value (US only)
    market_index_value DECIMAL(12,2),-- SPY/KLCI value
    social_sentiment_score DECIMAL(5,2), -- -1 to 1 scale
    
    -- Metadata
    data_sources JSONB NOT NULL,     -- Sources used for this signal
    model_version VARCHAR(50) NOT NULL,
    
    -- Timestamps
    signal_date DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    
    -- Ensure one signal per market per day
    CONSTRAINT unique_daily_signal UNIQUE (market_type, signal_date)
);

-- Index for fast lookups
CREATE INDEX IF NOT EXISTS idx_signals_market_date ON market_signals(market_type, signal_date DESC);

-- ============================================
-- TABLE: watchlist
-- Purpose: Store user watchlist tickers (US + MY)
-- ============================================
CREATE TABLE IF NOT EXISTS watchlist (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    
    -- Ticker info
    ticker VARCHAR(20) NOT NULL,
    market_type VARCHAR(10) NOT NULL CHECK (market_type IN ('US', 'MY')),
    company_name VARCHAR(255),
    sector VARCHAR(100),
    
    -- User tracking (for future multi-user support)
    user_id VARCHAR(255) DEFAULT 'default',
    
    -- Status
    is_active BOOLEAN NOT NULL DEFAULT true,
    
    -- Timestamps
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    
    -- Prevent duplicate tickers per user
    CONSTRAINT unique_user_ticker UNIQUE (user_id, ticker, market_type)
);

-- Index for fast user lookups
CREATE INDEX IF NOT EXISTS idx_watchlist_user ON watchlist(user_id, market_type) WHERE is_active = true;

CREATE TABLE IF NOT EXISTS research_records (
    user_id VARCHAR(255) NOT NULL DEFAULT 'default',
    symbol VARCHAR(20) NOT NULL,
    market_type VARCHAR(10) NOT NULL CHECK (market_type IN ('US', 'MY')),
    company_name VARCHAR(120) NOT NULL,
    position_state VARCHAR(20) NOT NULL DEFAULT 'not-owned',
    in_buy_zone BOOLEAN NOT NULL DEFAULT false,
    research_status VARCHAR(20) NOT NULL DEFAULT 'watch',
    target_buy_zone VARCHAR(120) NOT NULL DEFAULT '',
    valuation_state VARCHAR(20) NOT NULL DEFAULT 'unknown',
    thesis_strength VARCHAR(20) NOT NULL DEFAULT 'medium',
    why_interested TEXT NOT NULL DEFAULT '',
    bull_case TEXT NOT NULL DEFAULT '',
    bear_case TEXT NOT NULL DEFAULT '',
    buy_trigger TEXT NOT NULL DEFAULT '',
    sell_trigger TEXT NOT NULL DEFAULT '',
    thesis_break TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    checklist JSONB NOT NULL DEFAULT '{}'::jsonb,
    monitoring_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
    accepted_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
    decision_journal JSONB NOT NULL DEFAULT '{}'::jsonb,
    position_plan JSONB NOT NULL DEFAULT '{}'::jsonb,
    review_history JSONB NOT NULL DEFAULT '[]'::jsonb,
    last_reviewed_at DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revision INTEGER NOT NULL DEFAULT 1 CHECK (revision > 0),
    PRIMARY KEY (user_id, symbol, market_type)
);

-- BEGIN VALUATION PLAN PROVISIONING
DO $migration$
BEGIN
    PERFORM pg_advisory_xact_lock(35001, 35);
    IF to_regclass('research_listing_valuation_plans_rollback') IS NOT NULL THEN
        RAISE EXCEPTION 'Reconcile the archived listing plans and rollback-period edits before upgrading again.';
    END IF;
    IF to_regclass('research_listing_valuation_plans') IS NOT NULL THEN RETURN; END IF;

    CREATE TABLE IF NOT EXISTS research_valuation_plans (
        user_id VARCHAR(255) NOT NULL DEFAULT 'default', ticker VARCHAR(20) NOT NULL,
        payload JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, ticker)
    );
    ALTER TABLE research_valuation_plans RENAME TO research_valuation_plans_before_market;
    LOCK TABLE research_records IN SHARE MODE;
    CREATE TABLE research_listing_valuation_plans (
        user_id VARCHAR(255) NOT NULL DEFAULT 'default',
        market_type VARCHAR(10) NOT NULL CHECK (market_type IN ('US', 'MY', 'UNASSIGNED')),
        ticker VARCHAR(20) NOT NULL,
        payload JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, ticker, market_type)
    );
    INSERT INTO research_listing_valuation_plans (user_id, ticker, market_type, payload, updated_at)
        SELECT p.user_id, p.ticker, COALESCE((
            SELECT MIN(r.market_type) FROM research_records r
            WHERE r.user_id = p.user_id AND r.symbol = p.ticker
            HAVING COUNT(DISTINCT r.market_type) = 1
        ), 'UNASSIGNED'), p.payload, p.updated_at
        FROM research_valuation_plans_before_market p;

    CREATE VIEW research_valuation_single_listings AS
        SELECT user_id, ticker, MIN(market_type) AS market_type FROM (
            SELECT user_id, symbol AS ticker, market_type FROM research_records
            UNION ALL
            SELECT user_id, ticker, market_type FROM research_listing_valuation_plans
            WHERE market_type <> 'UNASSIGNED'
        ) listings GROUP BY user_id, ticker HAVING COUNT(DISTINCT market_type) = 1;

    -- Old binaries can read uniquely identified plans. Their ticker-only upsert fails closed.
    CREATE VIEW research_valuation_plans AS
        SELECT p.user_id, p.ticker, p.payload, p.updated_at FROM research_listing_valuation_plans p
        JOIN research_valuation_single_listings s USING (user_id, ticker, market_type);
END
$migration$;
-- END VALUATION PLAN PROVISIONING

CREATE TABLE IF NOT EXISTS research_archived_symbols (
    user_id VARCHAR(255) NOT NULL DEFAULT 'default',
    symbol VARCHAR(20) NOT NULL,
    archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, symbol)
);

CREATE TABLE IF NOT EXISTS discovery_snapshots (
    snapshot_hour TIMESTAMPTZ PRIMARY KEY,
    generated_at TIMESTAMPTZ NOT NULL,
    candidates JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_discovery_snapshots_generated
    ON discovery_snapshots(generated_at DESC);

-- ============================================
-- TABLE: research_push_subscriptions
-- Purpose: Store encrypted, opt-in Web Push capabilities for the private default user
-- ============================================
CREATE TABLE IF NOT EXISTS research_push_subscriptions (
    user_id TEXT NOT NULL DEFAULT 'default',
    endpoint_hash CHAR(64) NOT NULL,
    encrypted_subscription TEXT,
    expiration_at TIMESTAMPTZ,
    disabled_at TIMESTAMPTZ,
    disabled_reason TEXT,
    last_digest_key CHAR(64),
    delivered_digest_key CHAR(64),
    last_delivery_outcome TEXT CHECK (last_delivery_outcome IN ('delivered', 'ambiguous')),
    attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 5),
    next_attempt_at TIMESTAMPTZ,
    claimed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, endpoint_hash)
);

CREATE INDEX IF NOT EXISTS research_push_subscriptions_active_idx
    ON research_push_subscriptions (user_id, updated_at DESC)
    WHERE disabled_at IS NULL;

-- ============================================
-- TABLE: institutional_data
-- Purpose: Store slower-moving survey/manual indicators such as AAII
-- ============================================
CREATE TABLE IF NOT EXISTS institutional_data (
    id SERIAL PRIMARY KEY,
    indicator_name VARCHAR(50) NOT NULL,
    value DECIMAL(10, 4) NOT NULL,
    report_date DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_institutional_indicator_date UNIQUE (indicator_name, report_date)
);

CREATE INDEX IF NOT EXISTS idx_institutional_indicator_date
    ON institutional_data(indicator_name, report_date DESC);

-- ============================================
-- TABLE: signal_snapshots
-- Purpose: Store daily full signal vectors for deltas, sparklines, and future backtesting
-- ============================================
CREATE TABLE IF NOT EXISTS signal_snapshots (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    market_type VARCHAR(10) NOT NULL CHECK (market_type IN ('US', 'MY')),
    mode VARCHAR(20) NOT NULL CHECK (mode IN ('standard', 'contrarian')),
    enable_social BOOLEAN NOT NULL DEFAULT true,
    snapshot_date DATE NOT NULL,
    composite_score INTEGER NOT NULL CHECK (composite_score BETWEEN 0 AND 100),
    tier VARCHAR(20) NOT NULL,
    confidence_level VARCHAR(20) NOT NULL,
    agreement_pct INTEGER NOT NULL,
    majority_signal VARCHAR(20) NOT NULL,
    components JSONB NOT NULL,
    score_drivers JSONB NOT NULL,
    index_trend JSONB NOT NULL,
    signal_quality JSONB NOT NULL,
    interpretation_context JSONB NOT NULL,
    metadata_snapshot JSONB NOT NULL,
    origin VARCHAR(20) NOT NULL DEFAULT 'observed',
    coverage_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_signal_snapshot UNIQUE (market_type, mode, enable_social, snapshot_date)
);

CREATE INDEX IF NOT EXISTS idx_signal_snapshots_lookup
    ON signal_snapshots(market_type, mode, enable_social, snapshot_date DESC);

-- BEGIN MARKET INTRADAY PROVISIONING
DO $market_intraday_migration$
BEGIN
    CREATE TABLE IF NOT EXISTS signal_intraday_observations (
        id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        market_type VARCHAR(10) NOT NULL CHECK (market_type IN ('US', 'MY')),
        mode VARCHAR(20) NOT NULL CHECK (mode IN ('standard', 'contrarian')),
        enable_social BOOLEAN NOT NULL,
        snapshot_date DATE NOT NULL,
        recorded_at TIMESTAMPTZ NOT NULL,
        composite_score INTEGER NOT NULL CHECK (composite_score BETWEEN 0 AND 100),
        tier VARCHAR(20) NOT NULL,
        components JSONB NOT NULL CHECK (jsonb_typeof(components) = 'object' AND components <> '{}'::jsonb),
        metadata_snapshot JSONB NOT NULL CHECK (jsonb_typeof(metadata_snapshot) = 'object'),
        CONSTRAINT signal_intraday_utc_day CHECK (snapshot_date = (recorded_at AT TIME ZONE 'UTC')::date)
    );
    CREATE INDEX IF NOT EXISTS idx_signal_intraday_lookup
        ON signal_intraday_observations(market_type, mode, enable_social, snapshot_date, id DESC);

    CREATE OR REPLACE FUNCTION capture_signal_intraday_observation()
    RETURNS trigger
    LANGUAGE plpgsql VOLATILE
    SET search_path = pg_catalog
    AS $capture$
    DECLARE
        captured_at timestamptz := clock_timestamp();
        captured_components jsonb;
        captured_model jsonb;
        previous record;
        comparison_fields text[] := ARRAY['last_updated', 'timestamp_basis', 'retrieved_at', 'display_name', 'signal'];
        changed boolean;
    BEGIN
        -- The originating write holds the daily row lock. A fresh read in this volatile
        -- trigger sees the previous capture once the preceding writer has committed.
        IF NEW.origin <> 'observed' OR NEW.snapshot_date <> (captured_at AT TIME ZONE 'UTC')::date
            OR jsonb_typeof(NEW.components) <> 'object' OR NEW.components = '{}'::jsonb THEN
            RETURN NEW;
        END IF;

        SELECT jsonb_object_agg(key, jsonb_build_object(
            'raw_value', value -> 'raw_value',
            'score', value -> 'score',
            'weight', value -> 'weight',
            'last_updated', value -> 'last_updated',
            'timestamp_basis', value -> 'timestamp_basis',
            'retrieved_at', value -> 'retrieved_at',
            'unit', value -> 'unit',
            'display_name', value -> 'display_name',
            'signal', value -> 'signal'
        )) INTO captured_components
        FROM jsonb_each(NEW.components);
        captured_model := jsonb_strip_nulls(jsonb_build_object(
            'scoring_model_version', NEW.metadata_snapshot -> 'scoring_model_version',
            'my_news_eligibility_version', NEW.metadata_snapshot -> 'my_news_eligibility_version'
        ));

        EXECUTE format(
            'SELECT id, composite_score, tier, components, metadata_snapshot
               FROM %I.signal_intraday_observations
              WHERE market_type = $1 AND mode = $2 AND enable_social = $3 AND snapshot_date = $4
              ORDER BY id DESC LIMIT 1', TG_TABLE_SCHEMA
        ) INTO previous USING NEW.market_type, NEW.mode, NEW.enable_social, NEW.snapshot_date;

        changed := previous.id IS NULL OR
            (NEW.composite_score, NEW.tier, captured_model) IS DISTINCT FROM
            (previous.composite_score, previous.tier, previous.metadata_snapshot);
        IF NOT changed THEN
            -- Retrieval or provenance-only edits do not create additional captures.
            SELECT current_readings.value IS DISTINCT FROM previous_readings.value INTO changed
            FROM (SELECT jsonb_object_agg(key, value - comparison_fields) AS value
                    FROM jsonb_each(captured_components)) current_readings
            CROSS JOIN (SELECT jsonb_object_agg(key, value - comparison_fields) AS value
                          FROM jsonb_each(previous.components)) previous_readings;
        END IF;

        IF changed THEN
            EXECUTE format(
                'INSERT INTO %I.signal_intraday_observations
                    (market_type, mode, enable_social, snapshot_date, recorded_at,
                     composite_score, tier, components, metadata_snapshot)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)', TG_TABLE_SCHEMA
            ) USING NEW.market_type, NEW.mode, NEW.enable_social, NEW.snapshot_date,
                captured_at, NEW.composite_score, NEW.tier, captured_components, captured_model;
        END IF;
        RETURN NEW;
    END;
    $capture$;

    DROP TRIGGER IF EXISTS capture_signal_intraday ON signal_snapshots;
    CREATE TRIGGER capture_signal_intraday
        AFTER INSERT OR UPDATE ON signal_snapshots
        FOR EACH ROW EXECUTE FUNCTION capture_signal_intraday_observation();
END;
$market_intraday_migration$;
-- END MARKET INTRADAY PROVISIONING

-- ============================================
-- TABLE: data_fetch_log
-- Purpose: Track data fetch history and errors
-- ============================================
CREATE TABLE IF NOT EXISTS data_fetch_log (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    fetch_type VARCHAR(50) NOT NULL, -- 'vix', 'reddit', 'news'
    status VARCHAR(20) NOT NULL,     -- 'success', 'partial', 'failed'
    records_fetched INTEGER DEFAULT 0,
    error_message TEXT,
    duration_ms INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
