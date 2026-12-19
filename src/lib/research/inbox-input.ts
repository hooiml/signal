import type { ResearchInboxItem, ResearchInboxResponse } from '../types/research-inbox';
import { earningsSources } from '../types/research-discovery';

const kinds = ['risk', 'opportunity', 'catalyst', 'stale', 'expectation', 'valuation', 'decision'] as const;
const urgencies = ['action', 'upcoming'] as const;
const sources = ['Yahoo Finance', ...earningsSources, 'Research journal', 'Structured trigger', 'Expectation journal', 'Valuation plan', 'Decision review'] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isInboxItem = (value: unknown): value is ResearchInboxItem => {
    if (!isRecord(value)) return false;
    return typeof value.id === 'string' && typeof value.symbol === 'string'
        && (value.market === undefined || value.market === 'US' || value.market === 'MY')
        && kinds.some((kind) => kind === value.kind)
        && urgencies.some((urgency) => urgency === value.urgency)
        && typeof value.title === 'string' && typeof value.detail === 'string' && typeof value.proximity === 'string'
        && sources.some((source) => source === value.source)
        && (value.eventDate === null || typeof value.eventDate === 'string')
        && (value.structuredTriggerRuleId === null || typeof value.structuredTriggerRuleId === 'string');
};

export const parseResearchInboxResponse = (payload: unknown): ResearchInboxResponse => {
    if (!isRecord(payload) || payload.success !== true || !isRecord(payload.data)) throw new Error('Invalid research inbox response.');
    const data = payload.data;
    if (typeof data.generatedAt !== 'string' || typeof data.monitoredCount !== 'number'
        || !Array.isArray(data.items) || !data.items.every(isInboxItem)
        || !Array.isArray(data.warnings) || !data.warnings.every((warning) => typeof warning === 'string')) {
        throw new Error('Invalid research inbox data.');
    }
    return { generatedAt: data.generatedAt, monitoredCount: data.monitoredCount, items: data.items, warnings: data.warnings };
};
