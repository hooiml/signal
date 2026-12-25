import type { ResearchStructuredTriggerEvaluation } from '@/lib/research/structured-triggers';
import type { ResearchAlert, ResearchAlertsResponse } from '@/lib/types/research-alert';

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const isListing = (value: Record<string, unknown>) =>
    (value.market === 'US' || value.market === 'MY')
    && typeof value.symbol === 'string' && /^[A-Z0-9.-]{1,20}$/.test(value.symbol);

const isTriggerRule = (value: unknown) => isRecord(value)
    && typeof value.id === 'string'
    && typeof value.enabled === 'boolean'
    && (value.purpose === 'thesis-invalidation' || value.purpose === 'opportunity-review' || value.purpose === 'scheduled-evidence-review')
    && typeof value.metric === 'string'
    && (value.operator === 'above' || value.operator === 'below' || value.operator === 'within')
    && typeof value.threshold === 'number' && Number.isFinite(value.threshold);

const isTriggerEvaluation = (value: unknown): value is ResearchStructuredTriggerEvaluation => {
    if (!isRecord(value) || !isListing(value) || !isTriggerRule(value.rule)
        || (value.status !== 'matched' && value.status !== 'not-matched' && value.status !== 'unavailable' && value.status !== 'disabled')
        || (value.severity !== 'opportunity' && value.severity !== 'watch' && value.severity !== 'risk')
        || typeof value.title !== 'string' || typeof value.detail !== 'string') return false;
    if (value.observed === null) return true;
    return isRecord(value.observed)
        && (value.observed.value === null || typeof value.observed.value === 'number' && Number.isFinite(value.observed.value))
        && typeof value.observed.label === 'string'
        && (value.observed.observedAt === null || typeof value.observed.observedAt === 'string')
        && typeof value.observed.source === 'string'
        && typeof value.observed.freshness === 'string';
};

const isAlert = (value: unknown): value is ResearchAlert => {
    if (!isRecord(value)) return false;
    return typeof value.id === 'string'
        && isListing(value)
        && (value.kind === 'market-condition' || value.kind === 'structured-trigger')
        && typeof value.title === 'string' && value.title.length > 0 && value.title.length <= 160
        && typeof value.detail === 'string' && value.detail.length <= 700
        && (value.severity === 'opportunity' || value.severity === 'watch' || value.severity === 'risk')
        && (value.structuredTrigger === null || (isTriggerEvaluation(value.structuredTrigger)
            && value.structuredTrigger.market === value.market && value.structuredTrigger.symbol === value.symbol));
};

class InvalidAlertResponse extends Error {}
class InvalidResearchAlertCount extends Error {}

export function researchAlertsErrorMessage(error: unknown) {
    if (error instanceof InvalidResearchAlertCount) return error.message;
    if (error instanceof InvalidAlertResponse || error instanceof SyntaxError) return 'We couldn’t read the alert results.';
    return 'Couldn’t check alerts. Please try again.';
}

export const parseResearchAlertsResponse = (payload: unknown, requestedCount: number): ResearchAlertsResponse => {
    if (isRecord(payload) && payload.success === false) throw new Error('Alert request failed.');
    if (!isRecord(payload) || payload.success !== true || !isRecord(payload.data)) throw new InvalidAlertResponse('Invalid research alerts response.');
    const data = payload.data;
    const { monitoredCount } = data;
    if (typeof monitoredCount !== 'number' || !Number.isSafeInteger(monitoredCount) || monitoredCount < 0 || monitoredCount > requestedCount) {
        throw new InvalidResearchAlertCount('We couldn’t verify how many stocks were checked.');
    }
    if (typeof data.generatedAt !== 'string'
        || !Array.isArray(data.alerts) || data.alerts.length > 300 || !data.alerts.every(isAlert)
        || !Array.isArray(data.triggerCoverage) || data.triggerCoverage.length > 500 || !data.triggerCoverage.every(isTriggerEvaluation)
        || !Array.isArray(data.warnings) || !data.warnings.every((warning) => typeof warning === 'string')) {
        throw new InvalidAlertResponse('Invalid research alerts data.');
    }
    return {
        generatedAt: data.generatedAt,
        monitoredCount,
        alerts: data.alerts,
        triggerCoverage: data.triggerCoverage,
        warnings: data.warnings,
    };
};
