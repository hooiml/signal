import type { AlertTickerInput } from './research-alert';
import type { EarningsSource } from './research-discovery';

export type ResearchInboxInput = AlertTickerInput;

export type ResearchInboxKind = 'risk' | 'opportunity' | 'catalyst' | 'stale' | 'expectation' | 'valuation' | 'decision';
export type ResearchInboxUrgency = 'action' | 'upcoming';

export type ResearchInboxItem = {
    readonly id: string;
    readonly symbol: string;
    readonly market?: ResearchInboxInput['market'];
    readonly kind: ResearchInboxKind;
    readonly urgency: ResearchInboxUrgency;
    readonly title: string;
    readonly detail: string;
    readonly proximity: string;
    readonly source: 'Yahoo Finance' | EarningsSource | 'Research journal' | 'Structured trigger' | 'Expectation journal' | 'Valuation plan' | 'Decision review';
    readonly eventDate: string | null;
    readonly structuredTriggerRuleId: string | null;
};

export type ResearchInboxResponse = {
    readonly generatedAt: string;
    readonly monitoredCount: number;
    readonly items: readonly ResearchInboxItem[];
    readonly warnings: readonly string[];
};
