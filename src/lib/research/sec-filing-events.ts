import { secFormToResearchDocumentSourceKind } from './document-evidence';
import type { SecDiscoveryFiling } from './sec-filings';

export const SEC_DISCOVERY_FORMS = ['10-K', '10-Q', '8-K', '20-F', '6-K',
    '10-K/A', '10-Q/A', '8-K/A', '20-F/A', '6-K/A'] as const;
export type SecDiscoveryForm = typeof SEC_DISCOVERY_FORMS[number];

export const isDiscoveryForm = (value: unknown): value is SecDiscoveryForm =>
    typeof value === 'string' && SEC_DISCOVERY_FORMS.some(form => form === value);

// Keep the exact amendment on the filing and its title, while using the existing citation categories.
export const filingSourceKind = (form: SecDiscoveryForm) => secFormToResearchDocumentSourceKind(form.replace(/\/A$/, ''));

export function filingItems(form: SecDiscoveryForm, value: unknown): string[] | null {
    if (form !== '8-K' && form !== '8-K/A') return null;
    if (!Array.isArray(value) || !value.length || value.length > 50
        || !value.every(item => typeof item === 'string' && /^\d\.\d{2}$/.test(item))) return null;
    return [...new Set<string>(value)];
}

const itemLabels = new Map([
    ['4.02', 'Non-reliance notice'],
    ['2.02', 'Earnings results'],
    ['4.01', 'Auditor change'],
    ['5.01', 'Change of control'],
    ['5.02', 'Directors, officers or compensation'],
]);

export function filingHighlights(filing: SecDiscoveryFiling) {
    const labels = filing.form.endsWith('/A') ? ['Amendment'] : [];
    for (const [code, label] of itemLabels) {
        if (filing.items?.includes(code)) labels.push(`${label} · Item ${code}`);
    }
    return labels;
}

// Current reports can describe unrelated events on the same date.
export function earlierPeriodicReport(filing: SecDiscoveryFiling, filings: readonly SecDiscoveryFiling[]) {
    if (!filing.reportingPeriod || !['10-K/A', '10-Q/A', '20-F/A'].includes(filing.form)) return null;
    const matches = filings.filter(row => row.form === filing.form.slice(0, -2)
        && row.reportingPeriod === filing.reportingPeriod
        && row.accessionNumber !== filing.accessionNumber);
    return matches.length === 1 && matches[0].filingDate < filing.filingDate ? matches[0] : null;
}
