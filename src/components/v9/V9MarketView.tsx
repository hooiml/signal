'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import { useEffect, useRef, useState } from 'react';
import type { MarketInternalsPayload } from '@/app/api/signals/internals/route';
import { getLivePulseSnapshot, isCompletePulse, socialScoreExplanation } from '@/lib/v9-live-market-pulse';
import type { SavedMarketPulse } from '@/lib/v9-market-pulse';
import { marketTimestampLabel } from '@/lib/market-display';
import { EmbeddedMarketView } from '@/components/shared/MarketView';
import { marketSourceToggleStatus } from '@/components/shared/MarketConnectedData';
import type { MarketExposureWorkspace } from '@/components/shared/MarketExposure';
import type { Market, Mode } from '@/components/shared/market-display';
import { V9MarketTodayPanel } from './V9MarketToday';
import { NextBigEvents, usePulseCalendar } from './NextBigEvents';
import { V9CrossMarketStrip, V9MarketSavedRail, V9MarketSummaryRail } from './V9MarketSummaryRail';
import { V9FearGreedCard } from './V9FearGreedCard';
import { V9CopyMarketBrief } from './V9CopyMarketBrief';
import { V9MarketInternalsGrid } from './V9MarketInternals';
import { V9MarketCompareStrip, type CompareTab } from './V9MarketCompareStrip';
import type { SignalSlot } from './useV9MarketSignal';
import type { V9MarketTodayState } from './useV9MarketToday';
import { V9SegmentedPill } from './V9Primitives';
import styles from './v9-workspace.module.css';
import pulse from './v9-market-pulse.module.css';

export function V9MarketView({
    onOpenBrief,
    market,
    utcDay,
    today,
    mode,
    social,
    activeSlot,
    online,
    savedPulse,
    savedPulses,
    isDark,
    exposureWorkspace,
    onMarketChange,
    onModeChange,
    onSocialChange,
    onReload,
}: {
    readonly market: Market;
    readonly onOpenBrief: () => void;
    readonly utcDay: string;
    readonly today: V9MarketTodayState;
    readonly mode: Mode;
    readonly social: boolean;
    readonly activeSlot: SignalSlot;
    readonly online: boolean;
    readonly savedPulse?: SavedMarketPulse | null;
    readonly savedPulses: SavedMarketPulse[] | null;
    readonly isDark?: boolean;
    readonly exposureWorkspace?: MarketExposureWorkspace;
    readonly onMarketChange: (next: Market) => void;
    readonly onModeChange: (next: Mode) => void;
    readonly onSocialChange: (next: boolean) => void;
    readonly onReload: () => void;
}) {
    const { signal, loading, error, receivedAt } = activeSlot;
    const calendar = usePulseCalendar(online, utcDay);
    const upcomingEvents = online && <NextBigEvents key={market} market={market} workspace={exposureWorkspace} calendar={calendar} />;
    const hasLiveReading = isCompletePulse(signal, { market, mode, enableSocial: social }, savedPulse);
    const socialExplanation = signal && hasLiveReading && !loading && !error ? socialScoreExplanation(signal, social) : null;
    const snapshot = hasLiveReading ? getLivePulseSnapshot(signal) : savedPulse;
    const observation = snapshot?.snapshotDate;
    const age = observation ? (Date.parse(utcDay) - Date.parse(observation)) / 86_400_000 : NaN;
    const ageLabel = age === 0 ? 'Today UTC' : age === 1 ? '1 day ago' : age > 1 ? `${age} days ago` : '';
    const retained = observation ? [`Snapshot ${marketTimestampLabel(observation)}`, ageLabel,
        snapshot?.savedAt ? `Saved ${marketTimestampLabel(snapshot.savedAt)}` : ''].filter(Boolean).join(' · ') : '';
    const [compareTab, setCompareTab] = useState<CompareTab | null>(null);
    const compareTrigger = useRef<HTMLButtonElement>(null);
    const [internalsByMarket, setInternalsByMarket] = useState<Partial<Record<Market, MarketInternalsPayload>>>({});
    const currentInternals = internalsByMarket[market] ?? null;
    const internalsLoading = currentInternals === null;

    useEffect(() => {
        if (currentInternals) return;
        const controller = new AbortController();
        void (async () => {
            try {
                const res = await fetch(`/api/signals/internals?market=${market}`, { signal: controller.signal });
                if (!res.ok) throw new Error('Request failed');
                const body = (await res.json()) as { data?: MarketInternalsPayload };
                if (!controller.signal.aborted) {
                    setInternalsByMarket(prev => ({
                        ...prev,
                        [market]: body?.data ?? { market, available: false, updatedAt: null, items: [] },
                    }));
                }
            } catch {
                if (!controller.signal.aborted) {
                    setInternalsByMarket(prev => ({
                        ...prev,
                        [market]: { market, available: false, updatedAt: null, items: [] },
                    }));
                }
            }
        })();
        return () => controller.abort();
    }, [currentInternals, market]);

    return <EmbeddedMarketView
        onOpenBrief={onOpenBrief}
        config={{ market, mode, enableSocial: social }}
        signal={signal}
        savedPulse={savedPulse}
        loading={loading}
        error={error && retained ? `${error} ${retained}` : error}
        receivedAt={receivedAt}
        isDark={isDark}
        exposureWorkspace={exposureWorkspace}
        todayPanel={<V9MarketTodayPanel market={market} state={today} />}
        upcomingEvents={upcomingEvents}
        onReload={onReload}
        renderBriefAction={snapshot => <V9CopyMarketBrief
            key={`${snapshot.kind}:${snapshot.date}:${snapshot.score}`}
            config={{ market, mode, enableSocial: social }}
            snapshot={snapshot}
            internals={online && !loading && !error ? currentInternals : null}
        />}
        renderSavedSummaryRail={(pulse, refreshing, briefAction) => <V9MarketSavedRail pulse={pulse} loading={refreshing} briefAction={briefAction}
            upcomingEvents={upcomingEvents} ageLabel={ageLabel} online={online} error={error} onRetry={online && error ? onReload : undefined} />}
        renderSummaryRail={({ signal: railSignal, referenceDate, receivedAt: refreshedAt, comparisonNotice, briefAction, onOpenDrivers, onOpenToday, onOpenScenarios, onReviewEvidence }) => (
            <V9MarketSummaryRail
                market={market}
                mode={mode}
                social={social}
                signal={railSignal}
                referenceDate={referenceDate}
                receivedAt={refreshedAt}
                comparisonNotice={comparisonNotice}
                briefAction={briefAction}
                upcomingEvents={upcomingEvents}
                onOpenDrivers={onOpenDrivers}
                onOpenToday={onOpenToday}
                onOpenScenarios={onOpenScenarios}
                onReviewEvidence={onReviewEvidence}
            />
        )}
        renderSecondaryRail={() => !error && online && <V9FearGreedCard showDivergence={market === 'US'} />}
        renderBelowTopStage={({ assessmentScore, onOpenContext }) => !error && online && (
            <V9CrossMarketStrip
                market={market}
                assessmentScore={assessmentScore}
                internals={currentInternals}
                internalsLoading={internalsLoading}
                onOpenContext={onOpenContext}
            />
        )}
        renderContextExtra={assessmentScore => !error && online && (
            <V9MarketInternalsGrid
                market={market}
                signalScore={assessmentScore}
                internals={currentInternals}
                loading={internalsLoading}
            />
        )}
        renderToolbar={(advanced, toggleAdvanced, rewound) => (<>
            {!rewound && !online && <p className={pulse.trustNotice} data-state="offline" role="status">{hasLiveReading || savedPulse
                ? <>Offline reading · {retained || 'Observation date unavailable'}</>
                : 'Offline · No reading loaded for this configuration.'}</p>}
            {!rewound && compareTab && <V9MarketCompareStrip
                tab={compareTab}
                onTabChange={setCompareTab}
                market={market}
                mode={mode}
                social={social}
                activeSlot={activeSlot}
                online={online}
                savedPulses={savedPulses}
                onSelectMarket={onMarketChange}
                onSelectMode={onModeChange}
                onClose={() => { setCompareTab(null); compareTrigger.current?.focus(); }}
            />}
            <div className={`${styles.marketToolbar} ${pulse.toolbar}`}>
                <div className={styles.marketControlGroup}>
                    <V9SegmentedPill
                        ariaLabel="Select market"
                        size="sm"
                        value={market}
                        onChange={onMarketChange}
                        options={[
                            { value: 'US', label: 'US Market' },
                            { value: 'MY', label: 'Malaysia · Bursa' },
                        ]}
                    />
                    <V9SegmentedPill
                        ariaLabel="Interpretation lens"
                        size="sm"
                        value={mode}
                        onChange={onModeChange}
                        options={[
                            { value: 'standard', label: 'Momentum' },
                            { value: 'contrarian', label: 'Contrarian' },
                        ]}
                    />
                    <span className={styles.v9ToggleWithStatus}>
                        <label className={styles.v9LiquidSwitch} data-checked={social ? 'true' : 'false'}>
                            <input type="checkbox" className={styles.v9LiquidInput} aria-label={market === 'MY' ? 'Include news in score' : 'Include social in score'} aria-describedby={!rewound && socialExplanation ? 'v9-social-comparison' : undefined} checked={social} onChange={event => onSocialChange(event.target.checked)} />
                            <span className={styles.v9LiquidTrack} aria-hidden="true">
                                <span className={styles.v9LiquidThumb} />
                            </span>
                            <span className={styles.v9LiquidLabel}>{market === 'MY' ? 'Include news' : 'Include social'}</span>
                        </label>
                        {!rewound && social && !loading && signal && (market === 'US' ? !signal.components.social : !signal.components.news) && (
                            <span className={styles.v9MissingToolbarPill}>unavailable</span>
                        )}
                    </span>
                    <details className={styles.marketSettingsHelp}>
                        <summary>About these settings</summary>
                        <div>
                            <p>{mode === 'standard' ? 'Momentum reads higher scores as stronger trend confirmation.' : 'Contrarian reads higher scores as crowding risk and lower scores as potential opportunity.'}</p>
                            {!rewound && (socialExplanation
                                ? <p id="v9-social-comparison">{socialExplanation}</p>
                                : <p>{marketSourceToggleStatus(market, social, signal, loading, error)}</p>)}
                        </div>
                    </details>
                </div>
                {!rewound && <div className={`${styles.marketControlGroup} ${pulse.toolbarActions}`}>
                    <button
                        ref={compareTrigger}
                        type="button"
                        className={`${styles.ghostBtn} ${pulse.compareAction}`}
                        aria-expanded={compareTab !== null}
                        onClick={() => setCompareTab(tab => tab === null ? 'markets' : null)}
                    >
                        Compare
                    </button>
                    <button type="button" className={styles.ghostBtn} aria-label="Advanced Market" aria-pressed={advanced} onClick={toggleAdvanced}>Advanced</button>
                    <ActionIconButton icon="refresh" label={loading ? 'Refreshing…' : 'Reload data'} className={styles.ghostBtn}
                        onClick={onReload} disabled={loading || !online} busy={loading} />
                </div>}
            </div>
        </>)}
    />;
}
