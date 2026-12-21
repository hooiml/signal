'use client';

import type { MarketMode, MarketRegion } from '@/hooks/use-signal-config';
import type { MarketSignal } from '@/lib/types/signal-v2';
import type { ResearchThemeV6 } from './research-v6';

type SourceToggleImpact = NonNullable<MarketSignal['metadata']['counterfactuals']>['source_toggle'];

export type BriefingStatus = 'loading' | 'updating' | 'available' | 'refresh-failed' | 'unavailable';

const formatSnapshotDateUtc = (value: string) => {
    const timestamp = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value;
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString('en-US', {
        timeZone: 'UTC',
        month: 'short',
        day: 'numeric',
    });
};

type MarketCommandBarV6Props = {
    market: MarketRegion;
    mode: MarketMode;
    enableSocial: boolean;
    onMarketChange: (market: MarketRegion) => void;
    onModeChange: (mode: MarketMode) => void;
    onSocialToggle: (enabled: boolean) => void;
    isLoaded: boolean;
    status: BriefingStatus;
    lastAttemptedAt?: Date | null;
    lastSuccessfulAt?: Date | null;
    onRefresh?: () => void;
    snapshotDate?: string | null;
    sourceToggleImpact?: SourceToggleImpact;
    updateCause?: string | null;
    availableInputCount?: number;
    activeInputCount?: number;
    theme: ResearchThemeV6;
    presentation?: 'v6' | 'v7';
};

export const MarketCommandBarV6 = ({
    market,
    mode,
    enableSocial,
    onMarketChange,
    onModeChange,
    onSocialToggle,
    isLoaded,
    status,
    lastAttemptedAt = null,
    lastSuccessfulAt = null,
    onRefresh,
    snapshotDate,
    sourceToggleImpact,
    updateCause = null,
    availableInputCount,
    activeInputCount,
    theme,
    presentation = 'v6',
}: MarketCommandBarV6Props) => {
    const isLight = theme === 'light';
    const tone = isLight
        ? {
            secondary: 'text-[var(--text-secondary)]',
            muted: 'text-[var(--text-muted)]',
            switchOff: 'bg-slate-300',
        }
        : {
            secondary: 'text-[var(--text-secondary)]',
            muted: 'text-[var(--text-muted)]',
            switchOff: 'bg-slate-700',
        };
    const focusClass = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500';
    const sourceToggleLabel = sourceToggleImpact?.source_label || (market === 'MY' ? 'News Sentiment' : 'Social Sentiment');
    const compactSourceLabel = sourceToggleLabel.replace(/\s+sentiment$/i, '');
    const sourceImpactText = sourceToggleImpact
        ? (sourceToggleImpact.with_source_score !== null && sourceToggleImpact.without_source_score !== null
            ? `Without ${sourceToggleImpact.source_label.toLowerCase()}: ${sourceToggleImpact.without_source_score} (${sourceToggleImpact.delta_without_source === null ? 'n/a' : `${sourceToggleImpact.delta_without_source > 0 ? '+' : ''}${sourceToggleImpact.delta_without_source}`})`
            : sourceToggleImpact.summary)
        : (enableSocial ? `${compactSourceLabel} is included in these market conditions.` : `${compactSourceLabel} is excluded from these market conditions.`);
    const sourceImpactLabel = sourceToggleImpact
        ? (sourceToggleImpact.with_source_score !== null && sourceToggleImpact.without_source_score !== null ? sourceImpactText : 'No comparison data')
        : 'No comparison data';
    const hasSourceComparison = sourceImpactLabel !== 'No comparison data';
    const formatRequestTime = (value: Date | null) => value
        ? `${value.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' })} UTC`
        : undefined;
    const attemptedLabel = formatRequestTime(lastAttemptedAt);
    const successfulLabel = formatRequestTime(lastSuccessfulAt);
    const statusContent = getBriefingStatusContent(status, attemptedLabel, successfulLabel, updateCause);
    const v7TouchTarget = presentation === 'v7' ? 'min-h-11 min-w-11' : 'min-h-8';
    const segmentClass = (active: boolean) => `${v7TouchTarget} rounded-[6px] px-3 text-sm font-semibold transition-colors active:scale-[0.98] ${focusClass} ${active ? 'bg-[var(--fill-success)] text-[var(--on-success)]' : 'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--border)] hover:text-[var(--text-primary)]'}`;
    const inputAvailability = typeof availableInputCount === 'number' && typeof activeInputCount === 'number'
        ? availableInputCount === activeInputCount
            ? `All ${activeInputCount} inputs available`
            : `${availableInputCount} of ${activeInputCount} inputs available`
        : null;
    const compactMetadata = [
        snapshotDate ? formatCompactSnapshotDateUtc(snapshotDate) : null,
        successfulLabel ? `Retrieved ${successfulLabel}` : null,
        inputAvailability,
    ].filter(Boolean).join(' · ');

    return (
        <div data-market-controls={presentation} className={`research-scrollbar overflow-x-auto transition-opacity duration-300 ${isLoaded ? 'opacity-100' : 'opacity-80'}`} aria-label="Market conditions controls">
            <div data-market-controls-layout className="flex min-w-max items-center gap-8 whitespace-nowrap min-[1200px]:min-w-0 min-[1200px]:justify-between">
                <div data-market-control-cluster="primary" className="flex items-center gap-4">
                    <div className="flex items-center gap-2" role="group" aria-label="Region">
                        <span className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${tone.muted}`}>Region</span>
                        <div className={`flex items-center rounded-[var(--radius)] border-[0.5px] border-[var(--border)] p-0.5 ${presentation === 'v7' ? 'min-h-11' : 'min-h-9'}`}>
                            <button type="button" aria-pressed={market === 'US'} onClick={() => onMarketChange('US')} className={segmentClass(market === 'US')}>US</button>
                            <button type="button" aria-pressed={market === 'MY'} onClick={() => onMarketChange('MY')} className={segmentClass(market === 'MY')}>MY</button>
                        </div>
                    </div>

                    <SignalHeaderDivider />

                    <div className="flex items-center gap-2" role="group" aria-label="Interpretation mode">
                        <span className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${tone.muted}`}>Mode</span>
                        <div className={`flex items-center rounded-[var(--radius)] border-[0.5px] border-[var(--border)] p-0.5 ${presentation === 'v7' ? 'min-h-11' : 'min-h-9'}`}>
                            <button type="button" aria-pressed={mode === 'standard'} onClick={() => onModeChange('standard')} className={segmentClass(mode === 'standard')}>Momentum</button>
                            <button type="button" aria-pressed={mode === 'contrarian'} onClick={() => onModeChange('contrarian')} className={segmentClass(mode === 'contrarian')}>Contrarian</button>
                        </div>
                    </div>

                    <SignalHeaderDivider />

                    <div role="group" aria-label="Data source" className="relative flex min-w-0 items-center gap-x-2.5">
                        <SignalHeaderIcon name="source" />
                        <span className={`text-sm font-semibold ${tone.secondary}`}>{compactSourceLabel}</span>
                        <label className={`relative inline-flex cursor-pointer select-none items-center rounded-md focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-emerald-500 ${presentation === 'v7' ? 'min-h-11' : 'min-h-9'}`}>
                            <input
                                type="checkbox"
                                checked={enableSocial}
                                onChange={(event) => onSocialToggle(event.target.checked)}
                                aria-label={'Toggle ' + sourceToggleLabel}
                                aria-describedby="market-source-description"
                                className="peer sr-only"
                            />
                            <span aria-hidden="true" className={`relative h-5 w-9 rounded-full transition-colors ${enableSocial ? 'bg-[var(--fill-success)]' : tone.switchOff}`}>
                                <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${enableSocial ? 'translate-x-4' : ''}`} />
                            </span>
                        </label>
                        <span id="market-source-description" className="sr-only">{sourceImpactText}</span>
                        {hasSourceComparison ? <span data-market-source-impact title={sourceImpactText} className={`text-xs leading-5 ${tone.muted}`}>{sourceImpactLabel}</span> : null}
                    </div>
                </div>

                <div data-market-control-cluster="status" className="flex min-w-0 items-center gap-4">
                    <SignalHeaderDivider />

                    {presentation === 'v6' ? (
                        <>
                            <MetaItemV6 label="Conditions as of" value={snapshotDate ? `Conditions as of ${formatSnapshotDateUtc(snapshotDate)} (UTC)` : 'Conditions date unavailable'} tone={tone} icon="clock" />
                            <SignalHeaderDivider />
                        </>
                    ) : null}

                    <div className="flex min-h-10 min-w-0 items-center gap-2">
                        <div data-market-freshness-metadata={presentation === 'v7' ? 'compact' : undefined}>
                            <MetaItemV6
                                label="Status"
                                value={statusContent.value}
                                tone={tone}
                                status={status}
                                icon={presentation === 'v7' ? 'clock' : undefined}
                                secondary={presentation === 'v7' && status === 'available' && compactMetadata ? compactMetadata : statusContent.secondary}
                            />
                        </div>
                        {onRefresh ? (
                            <button
                                type="button"
                                onClick={onRefresh}
                                disabled={!isLoaded || status === 'loading' || status === 'updating'}
                                aria-label={status === 'loading' || status === 'updating' ? 'Refreshing market conditions' : `Refresh market conditions${successfulLabel ? `, last retrieved ${successfulLabel}` : ''}`}
                                className={`grid shrink-0 place-items-center rounded-full border-[0.5px] border-[var(--border)] text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] ${focusClass} disabled:cursor-not-allowed disabled:opacity-55 ${presentation === 'v7' ? 'h-11 w-11' : 'h-8 w-8'}`}
                            >
                                <SignalHeaderIcon name="refresh" />
                            </button>
                        ) : null}
                    </div>
                </div>
            </div>
        </div>
    );
};

type CommandTone = {
    secondary: string;
    muted: string;
};

const getBriefingStatusContent = (status: BriefingStatus, attemptedLabel?: string, successfulLabel?: string, updateCause?: string | null) => {
    if (status === 'loading') return { value: 'Loading conditions', secondary: undefined };
    if (status === 'updating') return { value: updateCause ? `Updating for ${updateCause}` : 'Updating conditions', secondary: successfulLabel ? `Previous conditions retained · Retrieved ${successfulLabel}` : 'Retrieving latest market conditions' };
    if (status === 'refresh-failed') return { value: 'Refresh failed', secondary: `Previous conditions retained${attemptedLabel ? ` · Attempted ${attemptedLabel}` : ''}` };
    if (status === 'available') return { value: 'Conditions available', secondary: successfulLabel ? `Retrieved ${successfulLabel}` : undefined };
    return { value: 'Conditions unavailable', secondary: attemptedLabel ? `Attempted ${attemptedLabel}` : undefined };
};

const formatCompactSnapshotDateUtc = (value: string) => {
    const timestamp = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value;
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
};

const MetaItemV6 = ({ label, value, tone, status, icon, secondary }: { label: string; value: string; tone: CommandTone; status?: BriefingStatus; icon?: 'clock'; secondary?: string }) => (
    <div className="flex min-h-10 min-w-0 items-center gap-2">
        {icon ? <SignalHeaderIcon name={icon} /> : null}
        <p aria-live={label === 'Status' ? 'polite' : undefined} className={`flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold ${tone.secondary}`}>
            {status ? <span aria-hidden="true" className={`h-2 w-2 rounded-full ${status === 'loading' || status === 'updating' ? 'animate-pulse bg-sky-400' : status === 'available' ? 'bg-emerald-500' : 'bg-rose-500'}`} /> : null}
            <span>{value}</span>
            {secondary ? <span data-status-detail className={`text-[13px] font-medium ${tone.muted}`}>{secondary}</span> : null}
        </p>
    </div>
);

const SignalHeaderDivider = () => <span aria-hidden="true" className="h-5 w-px shrink-0 bg-[var(--border)]" />;

const SignalHeaderIcon = ({ name }: { name: 'source' | 'clock' | 'refresh' }) => {
    const path = {
        source: (
            <>
                <circle cx="6" cy="12" r="2" />
                <circle cx="18" cy="7" r="2" />
                <circle cx="18" cy="17" r="2" />
                <path d="M8 11l8 -3" />
                <path d="M8 13l8 3" />
            </>
        ),
        clock: (
            <>
                <path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0" />
                <path d="M12 7v5l3 3" />
            </>
        ),
        refresh: (
            <>
                <path d="M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4" />
                <path d="M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4" />
            </>
        ),
    }[name];

    return (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[15px] w-[15px] shrink-0 text-[var(--text-muted)]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {path}
        </svg>
    );
};
