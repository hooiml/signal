import type { MarketSignal } from '@/lib/types/signal-v2';

export type Market = 'US' | 'MY';
export type Mode = MarketSignal['mode'];
export type InvestigationTab = 'What changed' | 'Evidence' | 'Context' | 'History' | 'Scenarios';
export const tabs: InvestigationTab[] = ['What changed', 'Evidence', 'Context', 'History', 'Scenarios'];
export type Point = {
    date: string;
    value: number;
    origin?: 'observed' | 'reconstructed';
    modelVersion?: string | null;
    newsEligibilityVersion?: number;
    recalculatedV220?: { score: number; missing_inputs: readonly string[] };
    breakBefore?: boolean;
};
export const signed = (n: number, digits = 2) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(digits)}`;
