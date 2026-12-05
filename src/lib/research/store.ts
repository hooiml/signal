import { sql } from '@/lib/db';
import {
    parsePersistedResearchMonitoringRules,
    parseResearchCreateInput,
    parseResearchRecord,
    parseResearchUpdateInput,
} from './input';
import { applyResearchUpdate, createResearchRecord, prepareStoredResearchRecord } from './records';
import type { ResearchMarket, ResearchRecord, ResearchUpdateInput, ResearchUpdateMode } from '../types/research';
import {
    buildPersistedResearchEvidenceBundle,
    migrateResearchDocumentEvidenceSet,
    splitPersistedResearchEvidence,
} from './document-evidence';
import { migrateResearchFactorAssumptionSet } from './factor-exposure';

const ensureResearchTable = async () => {
    await sql`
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
        )
    `;
    await sql`
        ALTER TABLE research_records
            ADD COLUMN IF NOT EXISTS accepted_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
            ADD COLUMN IF NOT EXISTS review_history JSONB NOT NULL DEFAULT '[]'::jsonb,
            ADD COLUMN IF NOT EXISTS monitoring_rules JSONB NOT NULL DEFAULT '{}'::jsonb,
            ADD COLUMN IF NOT EXISTS decision_journal JSONB NOT NULL DEFAULT '{}'::jsonb,
            ADD COLUMN IF NOT EXISTS position_plan JSONB NOT NULL DEFAULT '{}'::jsonb
    `;
    await sql`ALTER TABLE research_records ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 1`;
    await sql`
        CREATE TABLE IF NOT EXISTS research_archived_symbols (
            user_id VARCHAR(255) NOT NULL DEFAULT 'default',
            symbol VARCHAR(20) NOT NULL,
            archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (user_id, symbol)
        )
    `;
};

export class ResearchConflictError extends Error {
    constructor(symbol: string) {
        super(`${symbol} is already in the research watchlist.`);
        this.name = 'ResearchConflictError';
    }
}

export class ResearchStaleWriteError extends Error {
    constructor(symbol: string) {
        super(`${symbol} changed in another session. Reload it before saving again.`);
        this.name = 'ResearchStaleWriteError';
    }
}

export class ResearchAmbiguousListingError extends Error {
    constructor(symbol: string) {
        super(`${symbol} is saved in multiple markets. This request must identify one listing.`);
        this.name = 'ResearchAmbiguousListingError';
    }
}

const readString = (row: Record<string, unknown>, key: string) => typeof row[key] === 'string' ? row[key] : '';
const readBoolean = (row: Record<string, unknown>, key: string) => row[key] === true;
const readDate = (row: Record<string, unknown>, key: string) => {
    const value = row[key];
    if (typeof value === 'string') return value.slice(0, 10);
    if (value instanceof Date) {
        const year = value.getFullYear();
        const month = String(value.getMonth() + 1).padStart(2, '0');
        const day = String(value.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }
    throw new Error(`Invalid ${key} returned by database.`);
};
const readTimestamp = (row: Record<string, unknown>, key: string) => {
    const value = row[key];
    if (typeof value === 'string' && !Number.isNaN(Date.parse(value))) return new Date(value).toISOString();
    if (value instanceof Date) return value.toISOString();
    throw new Error(`Invalid ${key} returned by database.`);
};

const mapRow = (raw: unknown): ResearchRecord => {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('Invalid research record returned by database.');
    const row = Object.fromEntries(Object.entries(raw));
    const identity = parseResearchCreateInput({
        symbol: row.symbol,
        market: row.market_type,
        companyName: row.company_name,
    });
    const persistedEvidence = splitPersistedResearchEvidence(row.accepted_evidence);
    const update = parseResearchUpdateInput({
        positionState: row.position_state,
        inBuyZone: readBoolean(row, 'in_buy_zone'),
        status: row.research_status,
        targetBuyZone: readString(row, 'target_buy_zone'),
        valuationState: row.valuation_state,
        thesisStrength: row.thesis_strength,
        whyInterested: readString(row, 'why_interested'),
        bullCase: readString(row, 'bull_case'),
        bearCase: readString(row, 'bear_case'),
        buyTrigger: readString(row, 'buy_trigger'),
        sellTrigger: readString(row, 'sell_trigger'),
        thesisBreak: readString(row, 'thesis_break'),
        notes: readString(row, 'notes'),
        checklist: row.checklist,
        monitoringRules: parsePersistedResearchMonitoringRules(row.monitoring_rules),
        acceptedEvidence: persistedEvidence.acceptedEvidence,
        decisionJournal: row.decision_journal,
        positionPlan: row.position_plan,
    });
    const documentEvidence = migrateResearchDocumentEvidenceSet(persistedEvidence.documentEvidence, identity);
    return parseResearchRecord({
        ...applyResearchUpdate(createResearchRecord(identity), update),
        documentEvidence,
        factorAssumptions: migrateResearchFactorAssumptionSet(
            persistedEvidence.factorAssumptions,
        ),
        reviewHistory: row.review_history,
        lastReviewedAt: readDate(row, 'last_reviewed_at'),
        updatedAt: readTimestamp(row, 'updated_at'),
        revision: Number.isInteger(Number(row.revision)) && Number(row.revision) > 0 ? Number(row.revision) : 1,
    });
};

const saveRecord = async (record: ResearchRecord, replaceExisting = false): Promise<ResearchRecord | null> => {
    const rows = await sql`
        INSERT INTO research_records (
            user_id, symbol, market_type, company_name, position_state, in_buy_zone,
            research_status, target_buy_zone, valuation_state, thesis_strength,
            why_interested, bull_case, bear_case, buy_trigger, sell_trigger,
            thesis_break, notes, checklist, monitoring_rules, accepted_evidence, decision_journal, position_plan, review_history, last_reviewed_at
        ) VALUES (
            'default', ${record.symbol}, ${record.market}, ${record.companyName},
            ${record.positionState}, ${record.inBuyZone}, ${record.status}, ${record.targetBuyZone},
            ${record.valuationState}, ${record.thesisStrength}, ${record.whyInterested},
            ${record.bullCase}, ${record.bearCase}, ${record.buyTrigger}, ${record.sellTrigger},
            ${record.thesisBreak}, ${record.notes}, ${JSON.stringify(record.checklist)},
            ${JSON.stringify(record.monitoringRules)}, ${JSON.stringify(buildPersistedResearchEvidenceBundle(record.acceptedEvidence, record.documentEvidence, record.factorAssumptions))},
            ${JSON.stringify(record.decisionJournal)}, ${JSON.stringify(record.positionPlan)}, ${JSON.stringify(record.reviewHistory)}, ${record.lastReviewedAt}
        )
        ON CONFLICT (user_id, symbol, market_type) DO UPDATE SET
            company_name = EXCLUDED.company_name,
            position_state = EXCLUDED.position_state,
            in_buy_zone = EXCLUDED.in_buy_zone,
            research_status = EXCLUDED.research_status,
            target_buy_zone = EXCLUDED.target_buy_zone,
            valuation_state = EXCLUDED.valuation_state,
            thesis_strength = EXCLUDED.thesis_strength,
            why_interested = EXCLUDED.why_interested,
            bull_case = EXCLUDED.bull_case,
            bear_case = EXCLUDED.bear_case,
            buy_trigger = EXCLUDED.buy_trigger,
            sell_trigger = EXCLUDED.sell_trigger,
            thesis_break = EXCLUDED.thesis_break,
            notes = EXCLUDED.notes,
            checklist = EXCLUDED.checklist,
            monitoring_rules = EXCLUDED.monitoring_rules,
            accepted_evidence = EXCLUDED.accepted_evidence,
            decision_journal = EXCLUDED.decision_journal,
            position_plan = EXCLUDED.position_plan,
            review_history = EXCLUDED.review_history,
            last_reviewed_at = EXCLUDED.last_reviewed_at,
            updated_at = NOW(),
            revision = research_records.revision + 1
        WHERE ${replaceExisting}
        RETURNING *
    `;
    return rows[0] ? mapRow(rows[0]) : null;
};

const updateRecord = async (record: ResearchRecord, expectedRevision: number): Promise<ResearchRecord | null> => {
    const rows = await sql`
        UPDATE research_records SET
            company_name = ${record.companyName}, position_state = ${record.positionState},
            in_buy_zone = ${record.inBuyZone}, research_status = ${record.status},
            target_buy_zone = ${record.targetBuyZone}, valuation_state = ${record.valuationState},
            thesis_strength = ${record.thesisStrength}, why_interested = ${record.whyInterested},
            bull_case = ${record.bullCase}, bear_case = ${record.bearCase},
            buy_trigger = ${record.buyTrigger}, sell_trigger = ${record.sellTrigger},
            thesis_break = ${record.thesisBreak}, notes = ${record.notes},
            checklist = ${JSON.stringify(record.checklist)}, monitoring_rules = ${JSON.stringify(record.monitoringRules)},
            accepted_evidence = ${JSON.stringify(buildPersistedResearchEvidenceBundle(record.acceptedEvidence, record.documentEvidence, record.factorAssumptions))}, decision_journal = ${JSON.stringify(record.decisionJournal)},
            position_plan = ${JSON.stringify(record.positionPlan)}, review_history = ${JSON.stringify(record.reviewHistory)},
            last_reviewed_at = ${record.lastReviewedAt}, updated_at = NOW(), revision = revision + 1
        WHERE user_id = 'default' AND symbol = ${record.symbol} AND market_type = ${record.market}
            AND revision = ${expectedRevision}
        RETURNING *
    `;
    return rows[0] ? mapRow(rows[0]) : null;
};

type ResearchReadStage = 'records' | 'archived' | 'mapping';

export const listResearchState = async (
    onTiming?: (stage: ResearchReadStage, durationMs: number) => void,
): Promise<{ readonly records: ResearchRecord[]; readonly archivedSymbols: string[] }> => {
    // Required schema is provisioned before deployment; normal reads never run DDL.
    const timedRead = async <T>(stage: 'records' | 'archived', read: () => Promise<T>): Promise<T> => {
        const started = performance.now();
        const result = await read();
        onTiming?.(stage, performance.now() - started);
        return result;
    };
    const [rows, archivedRows] = await Promise.all([
        timedRead('records', () => sql`SELECT * FROM research_records WHERE user_id = 'default' ORDER BY updated_at DESC`),
        timedRead('archived', () => sql`SELECT symbol FROM research_archived_symbols WHERE user_id = 'default' ORDER BY archived_at DESC`),
    ]);
    const started = performance.now();
    const state = {
        records: rows.map(mapRow),
        archivedSymbols: archivedRows.flatMap((raw) => {
            if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return [];
            const symbol = Object.fromEntries(Object.entries(raw)).symbol;
            return typeof symbol === 'string' ? [symbol] : [];
        }),
    };
    onTiming?.('mapping', performance.now() - started);
    return state;
};

export const createStoredResearchRecord = async (input: unknown): Promise<ResearchRecord> => {
    await ensureResearchTable();
    const record = createResearchRecord(parseResearchCreateInput(input));
    const saved = await saveRecord(record);
    if (!saved) throw new ResearchConflictError(record.symbol);
    await sql`DELETE FROM research_archived_symbols WHERE user_id = 'default' AND symbol = ${record.symbol}`;
    return saved;
};

export const restoreStoredResearchRecords = async (
    records: readonly ResearchRecord[],
    conflictPolicy: 'add-only' | 'replace-existing',
): Promise<{
    readonly records: readonly ResearchRecord[];
    readonly added: number;
    readonly replaced: number;
    readonly skipped: number;
}> => {
    await ensureResearchTable();
    const restored: ResearchRecord[] = [];
    let added = 0;
    let replaced = 0;
    let skipped = 0;
    for (const record of records) {
        const saved = await saveRecord(record, conflictPolicy === 'replace-existing');
        if (!saved) {
            skipped += 1;
            continue;
        }
        await sql`DELETE FROM research_archived_symbols WHERE user_id = 'default' AND symbol = ${record.symbol}`;
        restored.push(saved);
        // Inserts start at revision 1. The upsert increments the stored revision on replacement.
        if (saved.revision === 1) added += 1;
        else replaced += 1;
    }
    return { records: restored, added, replaced, skipped };
};

const findStoredResearchRow = async (symbol: string, market?: ResearchMarket) => {
    const rows = market
        ? await sql`SELECT * FROM research_records WHERE user_id = 'default' AND symbol = ${symbol} AND market_type = ${market}`
        : await sql`SELECT * FROM research_records WHERE user_id = 'default' AND symbol = ${symbol} LIMIT 2`;
    if (rows.length > 1) throw new ResearchAmbiguousListingError(symbol);
    return rows[0];
};

export const updateStoredResearchNote = async (symbol: string, preview: {
    market: ResearchMarket; revision: number; updatedAt: string; notes: string;
}): Promise<ResearchRecord> => {
    // A deleted and recreated listing can have the same revision as an old preview.
    const rows = await sql`
        UPDATE research_records SET notes = ${preview.notes}, revision = revision + 1, updated_at = NOW()
        WHERE user_id = 'default' AND symbol = ${symbol} AND market_type = ${preview.market}
            AND revision = ${preview.revision} AND date_trunc('milliseconds', updated_at) = ${preview.updatedAt}::timestamptz
        RETURNING *
    `;
    if (!rows[0]) throw new ResearchStaleWriteError(symbol);
    return mapRow(rows[0]);
};

export const updateStoredResearchRecord = async (symbol: string, input: ResearchUpdateInput, mode: ResearchUpdateMode, expectedRevision: number, market?: ResearchMarket): Promise<ResearchRecord | null> => {
    await ensureResearchTable();
    const row = await findStoredResearchRow(symbol, market);
    if (!row) return null;
    const current = mapRow(row);
    const updated = prepareStoredResearchRecord(current, input, mode);
    const saved = await updateRecord(updated, expectedRevision);
    if (!saved) {
        const exists = await sql`SELECT 1 FROM research_records WHERE user_id = 'default' AND symbol = ${symbol} AND market_type = ${current.market}`;
        if (exists[0]) throw new ResearchStaleWriteError(symbol);
    }
    return saved;
};

export const deleteStoredResearchRecord = async (symbol: string): Promise<boolean> => {
    await ensureResearchTable();
    const row = await findStoredResearchRow(symbol);
    if (row) {
        await sql`DELETE FROM research_records WHERE user_id = 'default' AND symbol = ${symbol} AND market_type = ${readString(row, 'market_type')}`;
    }
    await sql`
        INSERT INTO research_archived_symbols (user_id, symbol)
        SELECT 'default', ${symbol} WHERE NOT EXISTS (
            SELECT 1 FROM research_records WHERE user_id = 'default' AND symbol = ${symbol}
        )
        ON CONFLICT (user_id, symbol) DO UPDATE SET archived_at = NOW()
    `;
    return true;
};
