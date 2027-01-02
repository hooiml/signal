'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { MarketInternalsPayload } from '@/app/api/signals/internals/route';
import { getLivePulseSnapshot, isCompletePulse, socialScoreExplanation } from '@/lib/v9-live-market-pulse';
import type { SavedMarketPulse } from '@/lib/v9-market-pulse';
import { marketTimestampLabel } from '@/lib/market-display';
import { EmbeddedMarketView } from '@/components/shared/MarketView';
import { marketSourceToggleStatus } from '@/components/shared/MarketConnectedData';
import type { MarketExposureWorkspace } from '@/components/shared/MarketExposure';
import type { Market, Mode } from '@/components/shared/market-display';
import { V9MarketTodayPanel } from './V9MarketToday';
import { V9PulseTicker } from './V9MarketPulse';
import { V10MarketIcon } from './V10MarketTools';
import { useHiddenMarketWidgets } from './V10WorkspaceLayout';
import { useV10 } from '@/components/v9/v9-navigation';
import { NextBigEvents, usePulseCalendar } from './NextBigEvents';
import { V9CrossMarketStrip, V9MarketSavedRail, V9MarketSummaryRail } from './V9MarketSummaryRail';
import { V9FearGreedCard } from './V9FearGreedCard';
import { V9CopyMarketBrief } from './V9CopyMarketBrief';
import { V9MarketInternalsGrid } from './V9MarketInternals';
import { marketInternals } from './v10-market-internals';
import type { CompareTab } from './V9MarketCompareStrip';
import type { SignalSlot } from './useV9MarketSignal';
import type { V9MarketTodayState } from './useV9MarketToday';
import { V9SegmentedPill } from './V9Primitives';
import styles from './v9-workspace.module.css';
import pulse from './v9-market-pulse.module.css';
import v10Styles from './v10-market.module.css';

const V9MarketCompareStrip = dynamic(() => import('./V9MarketCompareStrip').then(module => module.V9MarketCompareStrip), {
    loading: () => <p role="status">Loading comparison…</p>,
});

const skipSubscription = () => () => {};
const noReading = () => null;

export function V9MarketView({
    onOpenBrief,
    market,
    marketReady,
    utcDay,
    today,
    mode,
    social,
    otherSource,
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
    readonly marketReady: boolean;
    readonly onOpenBrief: () => void;
    readonly utcDay: string;
    readonly today: V9MarketTodayState;
    readonly mode: Mode;
    readonly social: boolean;
    readonly otherSource?: boolean;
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
    const v10 = useV10();
    const hidden = useHiddenMarketWidgets(v10);
    const { signal, loading, error, receivedAt } = activeSlot;
    const showEvents = online && !hidden.includes('events');
    const calendar = usePulseCalendar(online, utcDay);
    const upcomingEvents = showEvents && <NextBigEvents key={market} market={market} workspace={exposureWorkspace} calendar={calendar} v10={v10} />;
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
    const reader = v10 && marketReady && online ? marketInternals[market] : null;
    const reading = useSyncExternalStore(reader?.subscribe ?? skipSubscription, () => reader?.snapshot() ?? null, noReading);
    const currentInternals = v10 ? reading?.data ?? null : internalsByMarket[market] ?? null;
    const internalsLoading = v10 ? !reading || reading.status === 'loading' : currentInternals === null;
    const retainedInternals = v10 && reading?.status !== 'ready';
    const internalsNotice = reading && reader && (reading.data || reading.status === 'failed') && (
        <div className={pulse.briefLinks}>
            {reading.data && <small className={pulse.provenance} role="status">
                {reading.status === 'loading' && 'Refreshing stale checks… '}
                {reading.status === 'failed' && 'Refresh failed · Stale · '}
                {reading.status === 'stale' && 'Stale · '}
                Feed checked {marketTimestampLabel(reading.data.updatedAt)} · {reading.data.items.length} of 3 series
            </small>}
            {(reading.status === 'failed' || reading.status === 'stale') && (
                <button type="button" className={pulse.link} onClick={() => void reader.load()}>
                    {reading.status === 'failed' ? 'Retry checks' : 'Refresh checks'}
                </button>
            )}
        </div>
    );

    useEffect(() => {
        if (reader) void reader.load();
    }, [reader]);

    useEffect(() => {
        if (v10 || !marketReady || !online || currentInternals) return;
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
    }, [currentInternals, market, marketReady, online, v10]);

    const comparison = compareTab && <V9MarketCompareStrip
        tab={compareTab}
        onTabChange={setCompareTab}
        market={market}
        mode={mode}
        social={social}
        otherSource={otherSource}
        activeSlot={activeSlot}
        online={online}
        savedPulses={savedPulses}
        onSelectMarket={onMarketChange}
        onSelectMode={onModeChange}
        onClose={() => { setCompareTab(null); compareTrigger.current?.focus(); }}
    />;

    return <EmbeddedMarketView
        v10={v10}
        marketReady={marketReady}
        onOpenBrief={onOpenBrief}
        config={{ market, mode, enableSocial: social }}
        signal={signal}
        otherMarketHistory={v10 ? activeSlot.otherMarketHistory : undefined}
        savedPulse={savedPulse}
        loading={loading}
        error={error && retained ? `${error} ${retained}` : error}
        receivedAt={receivedAt}
        isDark={isDark}
        exposureWorkspace={exposureWorkspace}
        todayPanel={<V9MarketTodayPanel market={market} state={today} v10={v10} online={online} />}
        upcomingEvents={upcomingEvents}
        onReload={onReload}
        renderBriefAction={snapshot => <V9CopyMarketBrief
            key={`${snapshot.kind}:${snapshot.date}:${snapshot.score}`}
            config={{ market, mode, enableSocial: social }}
            snapshot={snapshot}
            getInternals={() => {
                if (!online || loading || error) return null;
                return reader ? reader.freshData() : currentInternals;
            }}
        />}
        renderSavedSummaryRail={(pulse, refreshing, briefAction) => <V9MarketSavedRail pulse={pulse} loading={refreshing} briefAction={briefAction}
            upcomingEvents={upcomingEvents} ageLabel={ageLabel} online={online} error={error} onRetry={online && error ? onReload : undefined} />}
        renderSummaryRail={({ signal: railSignal, referenceDate, receivedAt: refreshedAt, comparisonNotice, briefAction, onOpenDrivers, onOpenToday, onOpenScenarios, onReviewEvidence }) => (
            <V9MarketSummaryRail
                market={market}
                v10={v10}
                mode={mode}
                social={social}
                signal={railSignal}
                referenceDate={referenceDate}
                receivedAt={refreshedAt}
                refreshStatus={v10 && online && (loading || error) ? (
                    <div className={v10Styles.refreshStatus} role={loading ? 'status' : 'alert'}>
                        <p><b>{loading ? 'Refreshing…' : 'Refresh failed.'}</b> Showing the previous reading.
                            {!loading && error && <small>{error}</small>}
                            {retained && <small>{retained}</small>}
                        </p>
                        <button type="button" aria-disabled={loading} aria-busy={loading} onClick={() => {
                            if (loading) return;
                            document.getElementById('v10-market-reading')?.focus({ preventScroll: true });
                            onReload();
                        }}>{loading ? 'Updating…' : 'Retry'}</button>
                    </div>
                ) : null}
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
        renderBelowTopStage={({ assessmentScore, onOpenContext }) => !error && online && !hidden.includes('checks') && (
            <V9CrossMarketStrip
                market={market}
                assessmentScore={retainedInternals ? null : assessmentScore}
                notice={internalsNotice}
                internals={currentInternals}
                internalsLoading={internalsLoading}
                onOpenContext={onOpenContext}
            />
        )}
        renderContextExtra={assessmentScore => !error && online && (
            <V9MarketInternalsGrid
                market={market}
                signalScore={retainedInternals ? null : assessmentScore}
                notice={internalsNotice}
                internals={currentInternals}
                loading={internalsLoading}
            />
        )}
        renderToolbar={(advanced, toggleAdvanced, rewound) => (<>
            {!rewound && !online && <p className={pulse.trustNotice} data-state="offline" role="status">{hasLiveReading || savedPulse
                ? <>Offline reading · {retained || 'Observation date unavailable'}</>
                : 'Offline · No reading loaded for this configuration.'}</p>}
            {!v10 && !rewound && comparison}
            <div className={`${styles.marketToolbar} ${pulse.toolbar} ${v10 ? v10Styles.toolbar : ''}`}>
                <div className={styles.marketControlGroup}>
                    <V9SegmentedPill
                        ariaLabel="Select market"
                        size="sm"
                        className={v10 ? v10Styles.marketControl : undefined}
                        value={market}
                        onChange={onMarketChange}
                        options={[
                            { value: 'US', label: 'US Market' },
                            { value: 'MY', label: v10 ? 'Malaysia' : 'Malaysia · Bursa' },
                        ]}
                    />
                    {v10 && <V9SegmentedPill ariaLabel="Select market" size="sm" className={v10Styles.mobileMarket} value={market}
                        onChange={onMarketChange} options={[{ value: 'US', label: 'US' }, { value: 'MY', label: 'MY' }]} />}
                    <V9SegmentedPill
                        ariaLabel="Interpretation lens"
                        size="sm"
                        className={v10 ? v10Styles.lensControl : undefined}
                        value={mode}
                        onChange={onModeChange}
                        options={[
                            { value: 'standard', label: 'Momentum' },
                            { value: 'contrarian', label: 'Contrarian' },
                        ]}
                    />
                    {v10 && <select className={v10Styles.mobileLens} aria-label="Interpretation lens" value={mode} onChange={event => onModeChange(event.target.value as Mode)}>
                        <option value="standard">Momentum</option><option value="contrarian">Contrarian</option>
                    </select>}
                    <span className={`${styles.v9ToggleWithStatus} ${v10 ? v10Styles.sourceControl : ''}`}>
                        <label className={styles.v9LiquidSwitch} data-checked={social ? 'true' : 'false'}>
                            <input type="checkbox" className={styles.v9LiquidInput} aria-label={market === 'MY' ? 'Include news in score' : 'Include social in score'} aria-describedby={!rewound && socialExplanation ? 'v9-social-comparison' : undefined} checked={social} onChange={event => onSocialChange(event.target.checked)} />
                            <span className={styles.v9LiquidTrack} aria-hidden="true">
                                <span className={styles.v9LiquidThumb} />
                            </span>
                            <span className={styles.v9LiquidLabel}>{v10 ? <><span className={v10Styles.desktopLabel}>Include </span>{market === 'MY' ? 'news' : 'social'}</> : market === 'MY' ? 'Include news' : 'Include social'}</span>
                        </label>
                        {!rewound && social && !loading && signal && (market === 'US' ? !signal.components.social : !signal.components.news) && (
                            <span className={styles.v9MissingToolbarPill}>unavailable</span>
                        )}
                    </span>
                    {!v10 && <details className={styles.marketSettingsHelp}>
                        <summary>About these settings</summary>
                        <div>
                            <p>{mode === 'standard' ? 'Momentum reads higher scores as stronger trend confirmation.' : 'Contrarian reads higher scores as crowding risk and lower scores as potential opportunity.'}</p>
                            {!rewound && (socialExplanation
                                ? <p id="v9-social-comparison">{socialExplanation}</p>
                                : <p>{marketSourceToggleStatus(market, social, signal, loading, error)}</p>)}
                        </div>
                    </details>}
                </div>
                {!rewound && <div className={`${styles.marketControlGroup} ${pulse.toolbarActions}`}>
                    <button
                        ref={compareTrigger}
                        type="button"
                        className={`${styles.ghostBtn} ${pulse.compareAction}`}
                        aria-expanded={compareTab !== null}
                        onClick={() => setCompareTab(tab => tab === null ? 'markets' : null)}
                    >
                        {v10 && <V10MarketIcon name="compare" />}Compare
                    </button>
                    <button type="button" className={`${styles.ghostBtn} ${v10 ? v10Styles.advancedControl : ''}`} aria-label="Advanced Market" aria-pressed={advanced} onClick={toggleAdvanced}>{v10 && <V10MarketIcon name="settings" />}Advanced</button>
                    <ActionIconButton icon="refresh" label={loading ? 'Refreshing…' : 'Reload data'} className={`${styles.ghostBtn} ${v10 ? v10Styles.reloadControl : ''}`}
                        onClick={onReload} disabled={loading || !online} busy={loading} />
                </div>}
                {v10 && !rewound && <V9PulseTicker market={market} signal={hasLiveReading ? signal : undefined} savedPulse={savedPulse} pending={loading && !signal} v10 actions={<div>
                    <p>{mode === 'standard' ? 'Momentum reads higher scores as stronger trend confirmation.' : 'Contrarian reads higher scores as crowding risk and lower scores as potential opportunity.'}</p>
                    <p id="v9-social-comparison">{socialExplanation ?? marketSourceToggleStatus(market, social, signal, loading, error)}</p>
                    <button type="button" onClick={onReload} disabled={loading || !online}>{loading ? 'Refreshing…' : 'Reload data'}</button>
                </div>} />}
            </div>
            {v10 && !rewound && comparison}
        </>)}
    />;
}
