import { discoveryTechnicalRiskKeys, type DiscoveryResult, type DiscoveryTechnicalRiskKey } from '../types/research-discovery';
import { discoveryTechnicalRiskEvidence } from './discovery-score';

type SessionQuote = {
    readonly observedAt?: string | null;
    readonly chartDate?: string;
    readonly previousDate?: string;
};

type WarningChecks = Readonly<Record<DiscoveryTechnicalRiskKey, boolean>>;

export type DiscoverySession = {
    readonly date: string;
    readonly previousDate: string;
    readonly alignedSymbols: readonly string[];
    readonly checks: readonly { readonly symbol: string; readonly flags: WarningChecks }[];
};

const eastern = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

const isSessionDate = (value: unknown): value is string =>
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export function validSessionDates<T extends { date?: unknown; previousDate?: unknown }>(value: T, generatedAt: string):
    value is T & { date: string; previousDate: string } {
    if (!isSessionDate(value.date) || !isSessionDate(value.previousDate) || value.previousDate >= value.date
        || !Number.isFinite(Date.parse(generatedAt))) return false;
    const scanDate = eastern.format(Date.parse(generatedAt));
    // Allow a long weekend. Never derive a missing trading date from this age bound.
    return value.date <= scanDate && Date.parse(scanDate) - Date.parse(value.date) <= 4 * 86_400_000;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    !!value && typeof value === 'object' && !Array.isArray(value);

const isChecks = (value: unknown): value is WarningChecks =>
    isRecord(value) && discoveryTechnicalRiskKeys.every(key => typeof value[key] === 'boolean');

export function recordedTradingChecks(row: DiscoveryResult): WarningChecks | undefined {
    const evidence = discoveryTechnicalRiskEvidence(row);
    if (!evidence.coverageRecorded || evidence.checks.some(check => check.status === 'missing')) return undefined;
    const flags = Object.fromEntries(evidence.checks.map(check => [check.key, check.status === 'flagged']));
    return isChecks(flags) ? flags : undefined;
}

export function captureDiscoverySession(generatedAt: string, quotes: ReadonlyMap<string, SessionQuote>,
    ranked: readonly DiscoveryResult[]): DiscoverySession | undefined {
    const dates = [...quotes].flatMap(([symbol, { observedAt, chartDate, previousDate }]) => {
        if (!observedAt || !(Date.parse(observedAt) <= Date.parse(generatedAt))) return [];
        const pair = { date: eastern.format(Date.parse(observedAt)), previousDate };
        return validSessionDates(pair, generatedAt) ? [{ symbol, chartDate, ...pair }] : [];
    });
    // Require the quote and both chart endpoints to agree. An older chart must
    // neither set the baseline for the universe nor establish a stock's absence.
    const latest = dates.sort((a, b) => b.date.localeCompare(a.date) || b.previousDate.localeCompare(a.previousDate))[0];
    if (!latest) return undefined;
    const { date, previousDate } = latest;
    const alignedSymbols = dates.filter(row => row.date === date && row.chartDate === date && row.previousDate === previousDate)
        .map(row => row.symbol);
    if (!alignedSymbols.length) return undefined;
    const unique = new Map(ranked.map(row => [row.symbol, row]));
    const checks = [...unique].flatMap(([symbol, row]) => {
        if (!alignedSymbols.includes(symbol)) return [];
        const flags = recordedTradingChecks(row);
        return flags ? [{ symbol, flags }] : [];
    });
    return { date, previousDate, alignedSymbols, checks };
}

export function parseDiscoverySession(value: unknown, generatedAt: string, scanned?: readonly string[]): DiscoverySession | undefined {
    if (!isRecord(value) || !scanned || !validSessionDates(value, generatedAt)) return undefined;
    const { date, previousDate, alignedSymbols, checks } = value;
    if (!Array.isArray(alignedSymbols)
        || !alignedSymbols.length || !alignedSymbols.every(symbol => scanned.includes(symbol))
        || new Set(alignedSymbols).size !== alignedSymbols.length) return undefined;
    const rows = Array.isArray(checks) ? checks.filter((row): row is DiscoverySession['checks'][number] =>
        isRecord(row) && alignedSymbols.includes(row.symbol) && isChecks(row.flags)) : [];
    const unique = new Set(rows.map(row => row.symbol)).size === rows.length;
    return { date, previousDate, alignedSymbols, checks: unique ? rows : [] };
}
