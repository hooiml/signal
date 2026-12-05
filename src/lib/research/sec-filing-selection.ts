import { secFormToResearchDocumentSourceKind } from './document-evidence';
import type { SecDiscoveryFiling } from './sec-filings';

export type SecFilingDiscoveryResult =
    | { readonly status: 'ready'; readonly issuer: string; readonly filings: readonly SecDiscoveryFiling[]; readonly hasInvalidRows: boolean }
    | { readonly status: 'degraded'; readonly message: string; readonly retryable: boolean };

export const isSecAccessionNumber = (value: unknown): value is string =>
    typeof value === 'string' && /^\d{10}-\d{2}-\d{6}$/.test(value);

const asObject = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

function isFilingDate(value: unknown): value is string {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function parseFiling(payload: unknown, cik: string): SecDiscoveryFiling | null {
    const { accessionNumber, form, filingDate, reportingPeriod, title, sourceUrl } = asObject(payload);
    if (!isSecAccessionNumber(accessionNumber) || typeof form !== 'string' || !isFilingDate(filingDate)
        || (reportingPeriod !== null && !isFilingDate(reportingPeriod)) || typeof title !== 'string' || !title.trim()
        || typeof sourceUrl !== 'string') return null;

    const officialPath = /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/(\d{1,10})\/(\d{18})\/[A-Za-z0-9][A-Za-z0-9._-]{0,199}$/;
    const source = officialPath.exec(sourceUrl);
    if (source?.[1] !== cik || source[2] !== accessionNumber.replaceAll('-', '')) return null;
    try {
        return { accessionNumber, form: form as SecDiscoveryFiling['form'], sourceKind: secFormToResearchDocumentSourceKind(form),
            filingDate, reportingPeriod, title, sourceUrl, providerLabel: 'SEC EDGAR' };
    } catch {
        return null;
    }
}

export async function readRecentSecFilings(symbol: string, signal: AbortSignal): Promise<SecFilingDiscoveryResult> {
    const fallback = 'SEC filing discovery is temporarily unavailable.';
    try {
        const response = await fetch(`/api/research/filings/${encodeURIComponent(symbol)}`, { signal });
        const body = asObject(await response.json());
        if (!response.ok || body.success !== true) {
            return { status: 'degraded', message: typeof body.error === 'string' ? body.error : fallback, retryable: body.reason !== 'configuration' };
        }
        const data = asObject(body.data);
        if (data.symbol !== symbol || typeof data.cik !== 'string' || !/^\d{10}$/.test(data.cik) || !Array.isArray(data.filings)) {
            return { status: 'degraded', message: 'SEC filing discovery returned an invalid response.', retryable: true };
        }
        const cik = String(Number(data.cik));
        const filings = data.filings.map(value => parseFiling(value, cik)).filter((filing): filing is SecDiscoveryFiling => filing !== null);
        return { status: 'ready', issuer: typeof data.issuer === 'string' ? data.issuer : '', filings,
            hasInvalidRows: filings.length !== data.filings.length };
    } catch {
        return { status: 'degraded', message: fallback, retryable: true };
    }
}
