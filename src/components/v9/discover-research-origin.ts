import type { QualityDiscoveryResult } from '../../lib/types/research-discovery';

type Reading = {
    row: Pick<QualityDiscoveryResult, 'symbol' | 'discoveryScore' | 'price' | 'priceObservedAt' | 'reasons'
        | 'momentum3MonthAvailable' | 'momentum3MonthPercent' | 'momentum3MonthBasis'>;
    generatedAt: string;
    list: 'Trending' | 'Early trends' | 'Recovery';
    group: string;
    rankingVersion?: string;
    rank?: number;
    warnings: readonly string[];
    gaps: readonly string[];
    earningsPending: boolean;
    retainedEarnings?: boolean;
};

// Survives the idea handoff's object spread, but stays out of the versioned JSON review file.
export const scanMomentum = Symbol('scanMomentum');

// Keep the displayed evidence, never the live row or the full scan.
export function discoveryOrigin({ row, generatedAt, list, group, rankingVersion, rank, warnings, gaps, earningsPending, retainedEarnings }: Reading) {
    const position = list === 'Recovery' ? 'Unranked' : rank ? `#${rank}` : 'Rank unavailable';
    const coverage = [...gaps];
    if (earningsPending) coverage.push('Earnings were still loading.');
    if (retainedEarnings) coverage.push('The earnings estimate may be stale.');
    const basis = row.momentum3MonthBasis;
    const momentum = row.momentum3MonthAvailable === true && Number.isFinite(row.momentum3MonthPercent)
        && basis && typeof basis.start === 'string' && basis.start.length === 10
        && typeof basis.end === 'string' && basis.end.length === 10 && Number.isFinite(basis.startClose)
        && (basis.endpoint === 'quote' || basis.endpoint === 'close')
        ? { start: basis.start, startClose: basis.startClose, end: basis.end, endpoint: basis.endpoint, percent: row.momentum3MonthPercent }
        : undefined;
    return {
        ...(momentum && { [scanMomentum]: momentum }),
        symbol: row.symbol, generatedAt, group, rankingVersion,
        reasons: [...row.reasons],
        price: row.price, observedAt: row.priceObservedAt,
        summary: `${list} · ${position} · Score ${row.discoveryScore} · ${warnings.length} warning${warnings.length === 1 ? '' : 's'}`,
        warnings: [...warnings], gaps: coverage,
    };
}

export type DiscoveryOrigin = ReturnType<typeof discoveryOrigin> & { concern?: string };

// One navigation in this tab. The URL can select a matching handoff, never supply evidence.
let pendingScan: { scope: string; origin: DiscoveryOrigin } | undefined;

discoveryOrigin.remember = (scope: string, origin?: DiscoveryOrigin) => {
    pendingScan = origin && Number.isFinite(instant(origin.generatedAt)) ? { scope, origin } : undefined;
};

export function researchScan(scope: string, market: string, symbol: string) {
    return market === 'US' && pendingScan?.scope === scope && pendingScan.origin.symbol === symbol
        ? pendingScan.origin : undefined;
}

export function releaseResearchScan(origin: DiscoveryOrigin) {
    if (pendingScan?.origin === origin) pendingScan = undefined;
}

// Store just the visible explanation on this browser history entry. Copied URLs carry no evidence.
type ScanExplanation = Pick<DiscoveryOrigin, 'symbol' | 'generatedAt' | 'group' | 'reasons' | 'concern'>;

export function retainScanExplanation(scope: string, origin: ScanExplanation) {
    const { symbol, generatedAt, group, concern } = origin;
    const explanation = { scope, symbol, generatedAt, group, concern, reasons: origin.reasons.slice(0, 1) };
    try {
        window.history.replaceState({ ...window.history.state, signalScan: explanation }, '');
    } catch { /* The in-memory explanation is still usable. */ }
}

export function previousScanExplanation(scope: string, market: string, symbol: string) {
    if (typeof window === 'undefined' || !scope || market !== 'US') return;
    const s = window.history.state?.signalScan;
    if (!s || s.scope !== scope || s.symbol !== symbol || typeof s.generatedAt !== 'string'
        || !Number.isFinite(instant(s.generatedAt)) || typeof s.group !== 'string'
        || !Array.isArray(s.reasons) || s.reasons.length > 1 || s.reasons.some((r: unknown) => typeof r !== 'string')
        || (s.concern !== undefined && typeof s.concern !== 'string')) return;
    return s as ScanExplanation;
}

export type DiscoveryReview = { rationale: string; assessment: string };

export function instant(value?: string) {
    if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return NaN;
    const time = Date.parse(value);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value.slice(0, 10) ? time : NaN;
}

function datedPrice(reading: DiscoveryOrigin) {
    return Number.isFinite(reading.price) && reading.price > 0 && instant(reading.observedAt) <= instant(reading.generatedAt);
}

export function discoveryPriceChange(origin: DiscoveryOrigin, current?: DiscoveryOrigin) {
    if (!current || current.symbol !== origin.symbol || !datedPrice(origin) || !datedPrice(current)
        || !(instant(current.generatedAt) > instant(origin.generatedAt))
        || !(instant(current.observedAt) > instant(origin.generatedAt))) return null;
    const change = (current.price / origin.price - 1) * 100;
    if (!Number.isFinite(change)) return null;
    return `Quoted price change ${change > 0 ? '+' : ''}${change.toFixed(2)}% · USD ${origin.price} (${origin.observedAt}) → USD ${current.price} (${current.observedAt}). Excludes dividends and may reflect splits.`;
}

export function comparisonNotes(origin: DiscoveryOrigin, current?: DiscoveryOrigin) {
    if (current?.symbol !== origin.symbol || !(instant(current.generatedAt) > instant(origin.generatedAt))) return [];
    const notes = [];
    if (!origin.rankingVersion || origin.rankingVersion !== current.rankingVersion) {
        notes.push('Ranking versions differ or are unknown. Compare ranks and scores with caution.');
    }
    notes.push(discoveryPriceChange(origin, current) ?? 'No comparable price observed after the original scan.');
    return notes;
}

export function scanLines(scan: DiscoveryOrigin) {
    return [
        `Scan · ${scan.generatedAt}`, scan.summary, `Group · ${scan.group}`,
        `Ranking version · ${scan.rankingVersion || 'Unknown'}`,
        datedPrice(scan) ? `Price · USD ${scan.price} observed ${scan.observedAt}` : 'Dated price unavailable',
        ...scan.reasons.map(line => `Screen reason · ${line}`),
        ...scan.warnings.map(line => `Warning · ${line}`),
        ...scan.gaps.map(line => `Data gap · ${line}`),
    ];
}

export function discoveryReviewText(origin: DiscoveryOrigin, current: DiscoveryOrigin | undefined, review: DiscoveryReview) {
    const lines = [`Signal Discover · US · ${origin.symbol}`, '', 'Original scan at Research open', ...scanLines(origin)];
    const comparison = comparisonNotes(origin, current);
    if (current && comparison.length) lines.push('', 'Later preview', ...scanLines(current), ...comparison);
    lines.push('', `My thesis assessment · ${review.assessment || 'Not assessed'}`);
    if (review.rationale.trim()) lines.push('My rationale', review.rationale);
    return lines.join('\n') + '\n';
}

export function downloadDiscoveryReview(origin: DiscoveryOrigin, text: string, format: 'txt' | 'json' = 'txt') {
    const link = document.createElement('a');
    const type = format === 'json' ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8';
    const url = URL.createObjectURL(new Blob([text], { type }));
    try {
        link.href = url;
        link.download = `signal-discovery-US-${origin.symbol}-${origin.generatedAt.slice(0, 10)}.${format}`;
        link.click();
    } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
}
