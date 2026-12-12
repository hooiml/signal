import { normalizeCurrencyCode, researchPriceCurrency } from './price-format';
import { validReviewFinancials } from './review-financials';
import {
    defaultResearchMonitoringRules,
    positionStates,
    researchFindingTargets,
    researchFindingTones,
    researchMarkets,
    researchStatuses,
    researchSynthesisModes,
    researchUpdateModes,
    researchDecisionConfidences,
    researchDecisionOutcomes,
    thesisStrengths,
    valuationStates,
    type AcceptedResearchEvidence,
    type InvestmentChecklist,
    type ResearchCreateInput,
    type ResearchEvidence,
    type ResearchMarket,
    type ResearchUpdateInput,
    type ResearchMonitoringRules,
    type ResearchUpdateMode,
    type ResearchRecord,
    type ResearchReviewSnapshot,
    type ResearchDecisionJournal,
    type ResearchPositionPlan,
    type ResearchDocumentEvidenceSet,
    type ResearchFactorAssumptionSet,
} from '../types/research';
import { createResearchRecord, emptyChecklist, emptyDecisionJournal, emptyPositionPlan } from './records';
import {
    migrateResearchStructuredTriggerSet,
    parseResearchStructuredTriggerSet,
    ResearchStructuredTriggerError,
} from './structured-triggers';
import {
    defaultResearchDocumentEvidenceSet,
    migrateResearchDocumentEvidenceSet,
    parseResearchDocumentEvidenceSet,
    ResearchDocumentEvidenceError,
} from './document-evidence';
import {
    defaultResearchFactorAssumptionSet,
    migrateResearchFactorAssumptionSet,
    parseResearchFactorAssumptionSet,
    ResearchFactorAssumptionError,
} from './factor-exposure';

const checklistKeys = [
    'understandBusiness', 'revenueGrowingOrStable', 'marginsHealthyOrImproving',
    'debtManageable', 'freeCashFlowPositiveOrImproving', 'valuationReasonable',
    'catalystOrCompoundingReason', 'downsideAcceptable', 'betterThanCashOrIndex',
] as const satisfies readonly (keyof InvestmentChecklist)[];

export class ResearchInputError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'ResearchInputError';
    }
}

const objectValue = (value: unknown, label: string): Record<string, unknown> => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new ResearchInputError(`${label} must be an object.`);
    return Object.fromEntries(Object.entries(value));
};

const stringValue = (value: unknown, label: string, maxLength: number): string => {
    if (typeof value !== 'string') throw new ResearchInputError(`${label} must be a string.`);
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > maxLength) throw new ResearchInputError(`${label} must contain 1-${maxLength} characters.`);
    return trimmed;
};

const optionalString = (value: unknown, label: string, maxLength: number): string | undefined => {
    if (value === undefined) return undefined;
    if (typeof value !== 'string') throw new ResearchInputError(`${label} must be a string.`);
    const trimmed = value.trim();
    if (trimmed.length > maxLength) throw new ResearchInputError(`${label} must be at most ${maxLength} characters.`);
    return trimmed;
};

const boundedString = (value: unknown, label: string, maxLength: number): string => {
    if (typeof value !== 'string') throw new ResearchInputError(`${label} must be a string.`);
    const trimmed = value.trim();
    if (trimmed.length > maxLength) throw new ResearchInputError(`${label} must be at most ${maxLength} characters.`);
    return trimmed;
};

const optionValue = <T extends string>(value: unknown, values: readonly T[], label: string): T => {
    if (typeof value === 'string') {
        for (const item of values) {
            if (item === value) return item;
        }
    }
    throw new ResearchInputError(`${label} is invalid.`);
};

const timestampValue = (value: unknown, label: string): string => {
    const timestamp = stringValue(value, label, 40);
    if (Number.isNaN(Date.parse(timestamp))) throw new ResearchInputError(`${label} must be an ISO timestamp.`);
    return timestamp;
};

const sourceUrlValue = (value: unknown, label: string): string => {
    const sourceUrl = stringValue(value, label, 1000);
    let parsed: URL;
    try {
        parsed = new URL(sourceUrl);
    } catch {
        throw new ResearchInputError(`${label} must be a valid URL.`);
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new ResearchInputError(`${label} must use HTTP or HTTPS.`);
    return sourceUrl;
};

const parseEvidenceSource = (value: unknown, label: string): ResearchEvidence => {
    const source = objectValue(value, label);
    const reportingPeriod = source.reportingPeriod === null
        ? null
        : boundedString(source.reportingPeriod, `${label}.reportingPeriod`, 40);
    return {
        id: stringValue(source.id, `${label}.id`, 120),
        label: stringValue(source.label, `${label}.label`, 160),
        value: stringValue(source.value, `${label}.value`, 500),
        source: stringValue(source.source, `${label}.source`, 160),
        sourceUrl: sourceUrlValue(source.sourceUrl, `${label}.sourceUrl`),
        reportingPeriod,
    };
};

const parseAcceptedEvidence = (value: unknown, label: string): readonly AcceptedResearchEvidence[] => {
    if (!Array.isArray(value)) throw new ResearchInputError(`${label} must be an array.`);
    if (value.length > 50) throw new ResearchInputError(`${label} must contain at most 50 findings.`);
    return value.map((item, index) => {
        const itemLabel = `${label}[${index}]`;
        const evidence = objectValue(item, itemLabel);
        if (!Array.isArray(evidence.sources) || evidence.sources.length === 0 || evidence.sources.length > 12) {
            throw new ResearchInputError(`${itemLabel}.sources must contain 1-12 items.`);
        }
        return {
            id: stringValue(evidence.id, `${itemLabel}.id`, 180),
            title: stringValue(evidence.title, `${itemLabel}.title`, 200),
            summary: stringValue(evidence.summary, `${itemLabel}.summary`, 2000),
            target: optionValue(evidence.target, researchFindingTargets, `${itemLabel}.target`),
            tone: optionValue(evidence.tone, researchFindingTones, `${itemLabel}.tone`),
            mode: optionValue(evidence.mode, researchSynthesisModes, `${itemLabel}.mode`),
            acceptedAt: timestampValue(evidence.acceptedAt, `${itemLabel}.acceptedAt`),
            sources: evidence.sources.map((source, sourceIndex) => parseEvidenceSource(source, `${itemLabel}.sources[${sourceIndex}]`)),
        };
    });
};

const parseChecklist = (value: unknown, label: string): Partial<InvestmentChecklist> => {
    const checklistBody = objectValue(value, label);
    let checklist: Partial<InvestmentChecklist> = {};
    for (const key of checklistKeys) {
        const item = checklistBody[key];
        if (item !== undefined) {
            if (typeof item !== 'boolean') throw new ResearchInputError(`${label}.${key} must be boolean.`);
            checklist = { ...checklist, [key]: item };
        }
    }
    return checklist;
};

const thresholdValue = (value: unknown, label: string, minimum: number, maximum: number): number | null => {
    if (value === null) return null;
    if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum || value > maximum) {
        throw new ResearchInputError(`${label} must be null or an integer from ${minimum}-${maximum}.`);
    }
    return value;
};

const nullableNumberValue = (value: unknown, label: string, minimum: number, maximum: number): number | null => {
    if (value === null) return null;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) {
        throw new ResearchInputError(`${label} must be null or a number from ${minimum}-${maximum}.`);
    }
    return value;
};

const nullableStringValue = (value: unknown, label: string, maxLength: number): string | null => {
    if (value === null) return null;
    return boundedString(value, label, maxLength) || null;
};

const nullableDateValue = (value: unknown, label: string): string | null => {
    const date = nullableStringValue(value, label, 10);
    if (date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ResearchInputError(`${label} must use YYYY-MM-DD.`);
    if (date !== null) {
        const parsed = new Date(`${date}T00:00:00Z`);
        if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new ResearchInputError(`${label} must be a valid calendar date.`);
    }
    return date;
};

const nullableCurrencyValue = (value: unknown, label: string): string | null => {
    if (value === null) return null;
    if (typeof value !== 'string') throw new ResearchInputError(`${label} must be a string or null.`);
    if (value.trim() === '') return null;
    const currency = normalizeCurrencyCode(value);
    if (currency === null) throw new ResearchInputError(`${label} must be a three-letter currency code.`);
    return currency;
};

const researchActions = ['Not recorded', 'Ready', 'DCA', 'Wait for price', 'Watch', 'Avoid'] as const;

const unrecordedReviewDecision: ResearchDecisionJournal = {
    ...emptyDecisionJournal,
    decision: 'Not recorded',
    confidence: 'unrecorded',
};

const parseDecisionJournal = (value: unknown, label: string, defaults = emptyDecisionJournal): ResearchDecisionJournal => {
    const journal = objectValue(value, label);
    return {
        decision: journal.decision === undefined ? defaults.decision : optionValue(journal.decision, researchActions, `${label}.decision`),
        confidence: journal.confidence === undefined ? defaults.confidence : optionValue(journal.confidence, researchDecisionConfidences, `${label}.confidence`),
        observedPrice: journal.observedPrice === undefined ? null : nullableNumberValue(journal.observedPrice, `${label}.observedPrice`, 0, 1_000_000_000),
        ...(journal.observedCurrency === undefined ? {} : { observedCurrency: researchPriceCurrency(journal.observedCurrency) }),
        benchmarkLabel: journal.benchmarkLabel === undefined ? null : nullableStringValue(journal.benchmarkLabel, `${label}.benchmarkLabel`, 120),
        benchmarkReturnPercent: journal.benchmarkReturnPercent === undefined ? null : nullableNumberValue(journal.benchmarkReturnPercent, `${label}.benchmarkReturnPercent`, -100, 100_000),
        nextReviewAt: journal.nextReviewAt === undefined ? null : nullableDateValue(journal.nextReviewAt, `${label}.nextReviewAt`),
        priorReviewId: journal.priorReviewId === undefined ? null : nullableStringValue(journal.priorReviewId, `${label}.priorReviewId`, 80),
        priorOutcome: journal.priorOutcome === undefined ? emptyDecisionJournal.priorOutcome : optionValue(journal.priorOutcome, researchDecisionOutcomes, `${label}.priorOutcome`),
        outcomeNote: journal.outcomeNote === undefined ? '' : boundedString(journal.outcomeNote, `${label}.outcomeNote`, 1000),
    };
};

const parsePositionPlan = (value: unknown, label: string): ResearchPositionPlan => {
    const plan = objectValue(value, label);
    return {
        plannedAllocationPercent: plan.plannedAllocationPercent === undefined ? null : nullableNumberValue(plan.plannedAllocationPercent, `${label}.plannedAllocationPercent`, 0, 100),
        averageCost: plan.averageCost === undefined ? null : nullableNumberValue(plan.averageCost, `${label}.averageCost`, 0, 1_000_000_000),
        plannedEntryPrice: plan.plannedEntryPrice === undefined ? null : nullableNumberValue(plan.plannedEntryPrice, `${label}.plannedEntryPrice`, 0, 1_000_000_000),
        invalidationPrice: plan.invalidationPrice === undefined ? null : nullableNumberValue(plan.invalidationPrice, `${label}.invalidationPrice`, 0, 1_000_000_000),
        ...(plan.currency === undefined ? {} : { currency: nullableCurrencyValue(plan.currency, `${label}.currency`) }),
    };
};

export const parseResearchMonitoringRules = (value: unknown): ResearchMonitoringRules => {
    const rules = objectValue(value, 'monitoringRules');
    const buyZone = rules.buyZone ?? defaultResearchMonitoringRules.buyZone;
    const belowMa200 = rules.belowMa200 ?? defaultResearchMonitoringRules.belowMa200;
    if (typeof buyZone !== 'boolean' || typeof belowMa200 !== 'boolean') throw new ResearchInputError('monitoringRules buyZone and belowMa200 must be boolean.');
    let structuredTriggers;
    try {
        structuredTriggers = rules.structuredTriggers === undefined
            ? migrateResearchStructuredTriggerSet(undefined)
            : parseResearchStructuredTriggerSet(rules.structuredTriggers);
    } catch (error) {
        if (error instanceof ResearchStructuredTriggerError) throw new ResearchInputError(error.message);
        throw error;
    }
    return {
        buyZone,
        belowMa200,
        rsiBelow: thresholdValue(rules.rsiBelow === undefined ? defaultResearchMonitoringRules.rsiBelow : rules.rsiBelow, 'monitoringRules.rsiBelow', 1, 50),
        rsiAbove: thresholdValue(rules.rsiAbove === undefined ? defaultResearchMonitoringRules.rsiAbove : rules.rsiAbove, 'monitoringRules.rsiAbove', 50, 99),
        earningsWithinDays: thresholdValue(rules.earningsWithinDays === undefined ? defaultResearchMonitoringRules.earningsWithinDays : rules.earningsWithinDays, 'monitoringRules.earningsWithinDays', 1, 21),
        reviewAgeDays: thresholdValue(rules.reviewAgeDays === undefined ? defaultResearchMonitoringRules.reviewAgeDays : rules.reviewAgeDays, 'monitoringRules.reviewAgeDays', 1, 365),
        structuredTriggers,
    };
};

export const parsePersistedResearchMonitoringRules = (value: unknown): ResearchMonitoringRules => {
    try {
        const rules = objectValue(value, 'monitoringRules');
        const parsed = parseResearchMonitoringRules({
            ...rules,
            structuredTriggers: migrateResearchStructuredTriggerSet(rules.structuredTriggers),
        });
        return parsed;
    } catch {
        return {
            ...defaultResearchMonitoringRules,
            structuredTriggers: { version: 1, migrationState: 'invalid-recovered', rules: [] },
        };
    }
};

const parseReviewHistory = (value: unknown): readonly ResearchReviewSnapshot[] => {
    if (!Array.isArray(value)) throw new ResearchInputError('reviewHistory must be an array.');
    if (value.length > 25) throw new ResearchInputError('reviewHistory must contain at most 25 reviews.');
    return value.map((item, index) => {
        const label = `reviewHistory[${index}]`;
        const review = objectValue(item, label);
        const inBuyZone = review.inBuyZone;
        if (typeof inBuyZone !== 'boolean') throw new ResearchInputError(`${label}.inBuyZone must be boolean.`);
        const acceptedEvidence = parseAcceptedEvidence(review.acceptedEvidence, `${label}.acceptedEvidence`);
        const documentEvidence = migrateResearchDocumentEvidenceSet(review.documentEvidence);
        const checklist = parseChecklist(review.checklist ?? {}, `${label}.checklist`);
        return {
            ...(validReviewFinancials(review.reviewFinancials) && { reviewFinancials: review.reviewFinancials }),
            id: stringValue(review.id, `${label}.id`, 80),
            reviewedAt: timestampValue(review.reviewedAt, `${label}.reviewedAt`),
            positionState: optionValue(review.positionState, positionStates, `${label}.positionState`),
            inBuyZone,
            status: optionValue(review.status, researchStatuses, `${label}.status`),
            targetBuyZone: boundedString(review.targetBuyZone, `${label}.targetBuyZone`, 120),
            valuationState: optionValue(review.valuationState, valuationStates, `${label}.valuationState`),
            thesisStrength: optionValue(review.thesisStrength, thesisStrengths, `${label}.thesisStrength`),
            whyInterested: boundedString(review.whyInterested, `${label}.whyInterested`, 2000),
            bullCase: boundedString(review.bullCase, `${label}.bullCase`, 2000),
            bearCase: boundedString(review.bearCase, `${label}.bearCase`, 2000),
            buyTrigger: boundedString(review.buyTrigger, `${label}.buyTrigger`, 2000),
            sellTrigger: boundedString(review.sellTrigger, `${label}.sellTrigger`, 2000),
            thesisBreak: boundedString(review.thesisBreak, `${label}.thesisBreak`, 2000),
            notes: boundedString(review.notes, `${label}.notes`, 5000),
            checklist: { ...emptyChecklist, ...checklist },
            ...(review.checklistEvidenceIncomplete === true || checklistKeys.some(key => checklist[key] === undefined)
                ? { checklistEvidenceIncomplete: true as const } : {}),
            monitoringRules: review.monitoringRules === undefined
                ? { ...defaultResearchMonitoringRules, structuredTriggers: { version: 1, migrationState: 'migrated-empty', rules: [] } }
                : parsePersistedResearchMonitoringRules(review.monitoringRules),
            acceptedEvidence,
            documentEvidence,
            factorAssumptions: migrateResearchFactorAssumptionSet(
                review.factorAssumptions,
            ),
            decisionJournal: review.decisionJournal === undefined ? { ...unrecordedReviewDecision }
                : parseDecisionJournal(review.decisionJournal, `${label}.decisionJournal`, unrecordedReviewDecision),
            positionPlan: review.positionPlan === undefined ? { ...emptyPositionPlan } : parsePositionPlan(review.positionPlan, `${label}.positionPlan`),
        };
    });
};

export const parseResearchCreateInput = (value: unknown): ResearchCreateInput => {
    const body = objectValue(value, 'Request body');
    if (body.saveOnly !== undefined && typeof body.saveOnly !== 'boolean') throw new ResearchInputError('saveOnly must be boolean.');
    const symbol = stringValue(body.symbol, 'symbol', 20).toUpperCase();
    if (!/^[A-Z0-9.-]+$/.test(symbol)) throw new ResearchInputError('symbol contains unsupported characters.');
    return {
        symbol,
        market: optionValue(body.market, researchMarkets, 'market'),
        companyName: stringValue(body.companyName, 'companyName', 120),
        ...(body.saveOnly === true ? { saveOnly: true } : {}),
        ...(body.saveOnly === true && body.notes !== undefined ? { notes: boundedString(body.notes, 'notes', 5000) } : {}),
    };
};

export const parseResearchUpdateInput = (value: unknown): ResearchUpdateInput => {
    const body = objectValue(value, 'Request body');
    if (body.reviewFinancials !== undefined && !validReviewFinancials(body.reviewFinancials))
        throw new ResearchInputError('Invalid review financials.');
    const checklist = body.checklist === undefined ? undefined : parseChecklist(body.checklist, 'checklist');
    const booleanField = (key: 'inBuyZone'): boolean | undefined => {
        const item = body[key];
        if (item !== undefined && typeof item !== 'boolean') throw new ResearchInputError(`${key} must be boolean.`);
        return item;
    };
    let documentEvidence: ResearchDocumentEvidenceSet | undefined;
    if (body.documentEvidence !== undefined) {
        try {
            documentEvidence = parseResearchDocumentEvidenceSet(body.documentEvidence);
        } catch (error) {
            if (error instanceof ResearchDocumentEvidenceError) throw new ResearchInputError(error.message);
            throw error;
        }
    }
    let factorAssumptions: ResearchFactorAssumptionSet | undefined;
    if (body.factorAssumptions !== undefined) {
        try {
            factorAssumptions = parseResearchFactorAssumptionSet(body.factorAssumptions);
        } catch (error) {
            if (error instanceof ResearchFactorAssumptionError) throw new ResearchInputError(error.message);
            throw error;
        }
    }
    return {
        ...(body.reviewFinancials && { reviewFinancials: body.reviewFinancials }),
        companyName: optionalString(body.companyName, 'companyName', 120),
        positionState: body.positionState === undefined ? undefined : optionValue(body.positionState, positionStates, 'positionState'),
        inBuyZone: booleanField('inBuyZone'),
        status: body.status === undefined ? undefined : optionValue(body.status, researchStatuses, 'status'),
        targetBuyZone: optionalString(body.targetBuyZone, 'targetBuyZone', 120),
        valuationState: body.valuationState === undefined ? undefined : optionValue(body.valuationState, valuationStates, 'valuationState'),
        thesisStrength: body.thesisStrength === undefined ? undefined : optionValue(body.thesisStrength, thesisStrengths, 'thesisStrength'),
        whyInterested: optionalString(body.whyInterested, 'whyInterested', 2000),
        bullCase: optionalString(body.bullCase, 'bullCase', 2000),
        bearCase: optionalString(body.bearCase, 'bearCase', 2000),
        buyTrigger: optionalString(body.buyTrigger, 'buyTrigger', 2000),
        sellTrigger: optionalString(body.sellTrigger, 'sellTrigger', 2000),
        thesisBreak: optionalString(body.thesisBreak, 'thesisBreak', 2000),
        notes: optionalString(body.notes, 'notes', 5000),
        checklist,
        monitoringRules: body.monitoringRules === undefined ? undefined : parseResearchMonitoringRules(body.monitoringRules),
        acceptedEvidence: body.acceptedEvidence === undefined ? undefined : parseAcceptedEvidence(body.acceptedEvidence, 'acceptedEvidence'),
        documentEvidence,
        factorAssumptions,
        decisionJournal: body.decisionJournal === undefined ? undefined : parseDecisionJournal(body.decisionJournal, 'decisionJournal'),
        positionPlan: body.positionPlan === undefined ? undefined : parsePositionPlan(body.positionPlan, 'positionPlan'),
    };
};

export const parseResearchRecord = (value: unknown): ResearchRecord => {
    const body = objectValue(value, 'Research record');
    const identity = parseResearchCreateInput(body);
    const update = parseResearchUpdateInput({
        ...body,
        reviewFinancials: undefined,
        documentEvidence: undefined,
        factorAssumptions: undefined,
    });
    const lastReviewedAt = stringValue(body.lastReviewedAt, 'lastReviewedAt', 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(lastReviewedAt)) throw new ResearchInputError('lastReviewedAt must use YYYY-MM-DD.');
    const acceptedEvidence = update.acceptedEvidence ?? [];
    const documentEvidence = body.documentEvidence === undefined
        ? { ...defaultResearchDocumentEvidenceSet, migrationState: 'migrated-empty' as const }
        : migrateResearchDocumentEvidenceSet(body.documentEvidence, identity);
    const factorAssumptions = body.factorAssumptions === undefined
        ? { ...defaultResearchFactorAssumptionSet, migrationState: 'migrated-empty' as const }
        : migrateResearchFactorAssumptionSet(
            body.factorAssumptions,
        );
    return {
        ...createResearchRecord(identity),
        ...update,
        checklist: { ...emptyChecklist, ...update.checklist },
        monitoringRules: update.monitoringRules ?? defaultResearchMonitoringRules,
        acceptedEvidence,
        documentEvidence,
        factorAssumptions,
        decisionJournal: update.decisionJournal ?? { ...emptyDecisionJournal },
        positionPlan: update.positionPlan ?? { ...emptyPositionPlan },
        reviewHistory: body.reviewHistory === undefined ? [] : parseReviewHistory(body.reviewHistory),
        lastReviewedAt,
        updatedAt: body.updatedAt === undefined ? new Date().toISOString() : timestampValue(body.updatedAt, 'updatedAt'),
        revision: body.revision === undefined ? 0 : thresholdValue(body.revision, 'revision', 0, 2_147_483_647) ?? 0,
    };
};

export const parseResearchExpectedRevision = (value: unknown): number => {
    const body = objectValue(value, 'Request body');
    const revision = thresholdValue(body.revision, 'revision', 1, 2_147_483_647);
    if (revision === null) throw new ResearchInputError('revision must be an integer from 1-2147483647.');
    return revision;
};

export const parseResearchUpdateMode = (value: unknown): ResearchUpdateMode => {
    const body = objectValue(value, 'Request body');
    return body.mode === undefined ? 'review' : optionValue(body.mode, researchUpdateModes, 'mode');
};

export const parseResearchNoteUpdate = (value: unknown) => {
    const body = objectValue(value, 'Request body');
    if (body.mode !== 'notes') return null;
    return {
        market: optionValue(body.market, researchMarkets, 'market'),
        revision: parseResearchExpectedRevision(body),
        updatedAt: new Date(timestampValue(body.updatedAt, 'updatedAt')).toISOString(),
        notes: boundedString(body.notes, 'notes', 5000),
    };
};

export const parseResearchUpdateMarket = (value: unknown): ResearchMarket | undefined => {
    const body = objectValue(value, 'Request body');
    return body.market === undefined ? undefined : optionValue(body.market, researchMarkets, 'market');
};
