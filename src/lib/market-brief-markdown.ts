import type { MarketInternalsPayload } from '../app/api/signals/internals/route';
import type { MarketBrief } from './market-brief';
import type { MarketEvidenceCoverage } from './market-evidence-coverage';
import { marketClockTime, parseMarketReportDate } from './market-observation-date';
import type { SignalConfig } from './signal-config';
import type { MarketReplaySnapshot } from './types/market-replay';
import type { MarketSignal } from './types/signal-v2';
import type { SavedMarketPulse } from './v9-market-pulse';

export type DisplayedMarketSnapshot =
    | { kind: 'live'; date: string | null; score: number | null; signal: MarketSignal; coverage: MarketEvidenceCoverage; brief: MarketBrief }
    | { kind: 'archive'; date: string; score: number; snapshot: MarketReplaySnapshot | null; coverageNote?: string | null; loading: boolean }
    | { kind: 'saved'; date: string; score: number; pulse: SavedMarketPulse };

type DriverTimes = {
    lastUpdated?: unknown;
    basis?: 'observed' | 'retrieved' | null;
    retrievedAt?: unknown;
    evaluatedAt?: unknown;
};

function markdownText(value: string): string {
    return value.replace(/\s+/g, ' ').trim().replace(/[\\`*_{}\[\]<>|]/g, '\\$&');
}

function reportTime(value: unknown): string | null {
    const date = parseMarketReportDate(value);
    const time = marketClockTime(value);
    return date ?? (Number.isFinite(time) ? new Date(time).toISOString() : null);
}

function formatDriver(name: string, contribution: unknown, clocks: DriverTimes): string {
    const time = reportTime(clocks.lastUpdated);
    const retrieved = reportTime(clocks.retrievedAt);
    const evaluated = reportTime(clocks.evaluatedAt);
    const timeLabel = clocks.basis === 'observed' ? 'Observed' : clocks.basis === 'retrieved' ? 'Retrieved' : 'Recorded time (basis unavailable)';
    const points = typeof contribution === 'number' && Number.isFinite(contribution) ? ` · ${contribution.toFixed(2)} points` : '';
    return `- ${markdownText(name)}${points} · ${time ? `${timeLabel} ${time}` : 'Observation time unavailable'}`
        + (retrieved && (clocks.basis !== 'retrieved' || retrieved !== time) ? ` · Retrieved ${retrieved}` : '')
        + (evaluated ? ` · Evaluated ${evaluated}` : '');
}

function liveCoverage(coverage: MarketEvidenceCoverage): string {
    const { observedPct, freshPct, stalePct, fallbackPct, configuredWeightsVerified, scoredCount, configuredCount } = coverage;
    const weight = configuredWeightsVerified && observedPct !== null ? `${Math.round(observedPct)}% of weight` : 'Weight unavailable';
    const partition = freshPct !== null && stalePct !== null && fallbackPct !== null
        ? ` · ${Math.round(freshPct)}% fresh, ${Math.round(stalePct)}% stale, ${Math.round(fallbackPct)}% fallback`
        : configuredWeightsVerified && fallbackPct !== null
            ? ` · ${Math.round(fallbackPct)}% fallback · Freshness breakdown unavailable` : '';
    return `${weight} · ${scoredCount} of ${configuredCount} inputs${partition}`;
}

export function buildDisplayedMarketBrief(
    config: SignalConfig, displayed: DisplayedMarketSnapshot, internals?: MarketInternalsPayload | null,
): string {
    let assessment = 'Unavailable';
    let coverage = 'Unavailable';
    let drivers: string[] = [];

    if (displayed.kind === 'live') {
        const { signal, brief } = displayed;
        assessment = { available: 'Available', limited: 'Limited evidence', unavailable: 'Unavailable' }[brief.status];
        coverage = liveCoverage(displayed.coverage);
        drivers = (signal.metadata.score_drivers ?? []).slice(0, 3).map(driver => {
            const component = signal.components[driver.key];
            return formatDriver(driver.name, driver.contribution, {
                lastUpdated: component?.last_updated ?? driver.last_updated,
                basis: component?.metadata?.timestamp_basis,
                retrievedAt: component?.metadata?.retrieved_at,
                evaluatedAt: component?.metadata?.evaluated_at,
            });
        });
    } else if (displayed.kind === 'archive') {
        const { snapshot, coverageNote } = displayed;
        const sourceCoverage = snapshot?.signalQuality.source_coverage;
        const note = snapshot?.summary.coverageNote ?? coverageNote;
        const recordedCoverage = sourceCoverage === 'strong' || sourceCoverage === 'moderate' || sourceCoverage === 'limited'
            ? `${sourceCoverage} (recorded source coverage)` : null;
        coverage = [recordedCoverage, note && markdownText(note)].filter(Boolean).join(' · ') || 'Unavailable';
        drivers = (snapshot?.scoreDrivers ?? []).flatMap(driver => {
            if (typeof driver.key !== 'string' || typeof driver.name !== 'string' || !driver.name.trim()) return [];
            const component = snapshot?.components.find(item => item.key === driver.key);
            return [formatDriver(driver.name, driver.contribution, {
                lastUpdated: component?.lastUpdated ?? driver.last_updated,
                basis: component?.timestampBasis,
                retrievedAt: component?.retrievedAt,
                evaluatedAt: component?.evaluatedAt,
            })];
        }).slice(0, 3);
    } else {
        const note = displayed.pulse.history.find(point => point.date === displayed.date)?.coverageNote;
        if (note?.trim()) coverage = markdownText(note);
    }

    const lines = [
        '# Market Brief',
        '',
        `- Snapshot: ${displayed.date ?? 'Unavailable'} · ${{ live: 'Current', archive: 'Archived', saved: 'Saved' }[displayed.kind]}`,
        `- Market: ${config.market === 'US' ? 'United States (US)' : 'Malaysia (MY)'}`,
        `- Mode: ${config.mode === 'standard' ? 'Momentum' : 'Contrarian'}`,
        `- ${config.market === 'US' ? 'Social' : 'News'}: ${config.enableSocial ? 'On' : 'Off'}`,
        `- Score: ${displayed.score === null ? 'Unavailable' : `${displayed.score}/100`}`,
        `- Assessment: ${assessment}`,
        `- Coverage: ${coverage}`,
        '',
        '## Top score drivers',
        '',
        ...(drivers.length ? drivers : ['Unavailable']),
    ];

    if (displayed.kind === 'live' && internals?.available && internals.market === config.market) {
        const dated = internals.items.flatMap(item => {
            const date = parseMarketReportDate(item.points.at(-1)?.date);
            return date ? [`- ${markdownText(item.name)} · ${markdownText(item.latestLabel)} · ${date}`] : [];
        });
        if (dated.length) lines.push('', '## Cross-Market Internals (unscored)', '', ...dated);
    }
    return lines.join('\n');
}
