'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import { useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { WorkspaceNavigation } from '@/components/navigation/WorkspaceNavigation';
import { useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { createTodayMarketContinuation } from '@/lib/research/since-last-visit';
import { writeTodayContinuation } from '@/lib/research/since-last-visit-client';
import { V8Settings } from './Settings';
import { V8CommandPalette } from './CommandPalette';
import { V8FirstVisit } from './FirstVisit';
import type { SignalConfig } from '@/lib/signal-config';
import { readData as read, ReadFailure, readPolicies } from './read-data';
import type { MarketSignal } from '@/lib/types/signal-v2';
import type { SavedMarketPulse } from '@/lib/v9-market-pulse';
import { getLivePulseSnapshot, getLongerTermComparison, isCompletePulse } from '@/lib/v9-live-market-pulse';
import { pulseScoreChange, pulseWaterfall } from '@/lib/v9-pulse-context';
import { V10DataNotice } from '@/components/v9/V10DataNotice';
import { parseMarketReplayIndex, parseMarketReplaySnapshot, type MarketReplaySnapshot, type MarketReplaySummary } from '@/lib/types/market-replay';
import { getIndicatorBaseWeights, getIndicatorDisplayName } from '@/lib/indicator-registry';
import { MarketChart, ScoreTrendToggle, type BenchmarkOverlaySeries, type ScoreHistoryView } from './MarketChart';
import { MARKET_SCORE_TIER_THRESHOLDS } from '@/lib/market-score-thresholds';
import type { HistoryState } from './MarketConnectedHistory';
import { MarketCoverageNotices, MarketCurrentAssessment } from './MarketCoverage';
import { MarketV81Hero } from './MarketAssessmentHero';
import { MarketContextSummary } from './MarketContextSummary';
import { MarketIndicatorEvidence, type IndicatorSeriesPoint } from './MarketIndicatorEvidence';
import layout from './market-connected.module.css';
import { MarketV8Exposure, type MarketExposureWorkspace } from './MarketExposure';
import { MarketV8Outcomes } from './MarketOutcomes';
import { ScoreHistoryTurningPointCallouts, useScoreHistoryTurningPoints } from './ScoreHistoryTurningPoints';
import { MarketMobileSection } from './MarketMobileSection';
import { marketEvidenceCoverage, marketEvidenceDay } from '@/lib/market-evidence-coverage';
import { buildMarketBrief } from '@/lib/market-brief';
import type { DisplayedMarketSnapshot } from '@/lib/market-brief-markdown';
import { marketReadingLabel, marketTimestampLabel } from '@/lib/market-display';
import { ConnectedIndicator, ConnectedPanels, emptyScenario } from './MarketConnectedPanels';
import { aaiiSurveySeries, archivedSeries, fullDate, formatMarketDates, marketSourceToggleStatus, overviewHistory, parseConnectedSignal, recordedModelComparison } from './MarketConnectedData';
import { signed, tabs, type InvestigationTab, type Market, type Mode, type Point } from './market-display';
import styles from './market.module.css';
import { MetricGlossary } from './MetricGlossary';
import { metricForIndicator } from '@/lib/learn/metric-links';
import { MarketUnscored, V8Card, V8Disclosure } from './Primitives';
import { V8SegmentedControl } from './SegmentedControl';
import { V9Navigation, workspaceHref } from '@/components/v9/v9-navigation';
import { V9SegmentedPill } from '@/components/v9/V9Primitives';
import { pulseHeadlines, V9PulseBreakdown, V9PulseContext, V9PulseFooter, V9PulseIndicatorSlots, V9PulsePendingChart, V9PulsePendingRail, V9PulseProvenance, V9PulseTicker } from '@/components/v9/V9MarketPulse';
import pulseStyles from '@/components/v9/v9-market-pulse.module.css';
import { V10MarketArchiveTools, V10MarketSections } from '@/components/v9/V10MarketTools';
import { V10HistoryEvidence } from '@/components/v9/V10HistoryEvidence';
import { V10ScoreRegimeHistory } from '@/components/v9/V10ScoreRegimeHistory';
import { V10ScoreSimulator } from '@/components/v9/V10ScoreSimulator';
import v10Styles from '@/components/v9/v10-market.module.css';

const defaultHistory = (): HistoryState => ({ view: 'Timeline', days: 7, zone: 'mixed', observedOnly: false, negativeOnly: false });
const ConnectedHistory = dynamic(() => import('./MarketConnectedHistory'), {
    loading: () => <p role="status">Loading history…</p>,
});
const MarketAlertsV6 = dynamic(() => import('@/components/v6/MarketAlertsV6').then(module => module.MarketAlertsV6), {
    loading: () => <p role="status">Loading market alerts…</p>,
});
const MarketSnapshotEvidence = dynamic(() => import('./MarketSnapshotEvidence').then(module => module.MarketSnapshotEvidence), {
    loading: () => <p role="status">Loading snapshot evidence…</p>,
});
const MarketSameScoreComparison = dynamic(() => import('./MarketSameScoreComparison').then(module => module.MarketSameScoreComparison), {
    loading: () => <p role="status">Comparing past readings…</p>,
});

type ResponseState = { key: string; signal: MarketSignal | null; loading: boolean; error: string; received: string };
type ArchiveState = { key: string; summaries: readonly MarketReplaySummary[]; samples: readonly MarketReplaySummary[]; snapshots: Record<string, MarketReplaySnapshot>; loading: boolean; error: string; states?: Record<string, 'pending' | 'loaded' | 'failed' | 'unavailable'> };
type MarketTab = InvestigationTab | 'Alerts' | 'Today';
const marketTabs: readonly MarketTab[] = ['Today', ...tabs, 'Alerts'];
const tabQueries: Record<MarketTab, string> = {
    Today: 'today', 'What changed': 'changes', Evidence: 'evidence', Context: 'context', History: 'history', Scenarios: 'scenarios', Alerts: 'alerts',
};
const RANGE_MONTHS: Readonly<Record<string, number>> = {
    '1M': 1,
    '3M': 3,
    '6M': 6,
    '1Y': 12,
    '3Y': 36,
    '5Y': 60,
};
const V9_CHART_RANGES = ['1M', '3M', '6M', '1Y', '3Y', '5Y', 'All'] as const;
const V8_CHART_RANGES = ['1M', '3M', 'All'] as const;
function historyCutoff(latest: string | undefined, range: string) {
    const months = RANGE_MONTHS[range];
    if (!months || !latest) return -Infinity;
    const cutoff = new Date(`${latest}T00:00:00Z`);
    return cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
}
// V9's trend is a display-only trailing average, sized for the selected calendar range.
// Keep the raw scores available through the presentation toggle and point inspection.
const V9_TREND_WINDOW_DAYS: Readonly<Record<string, number>> = {
    '1M': 7, '3M': 14, '6M': 28, '1Y': 42, '3Y': 90, '5Y': 120, All: 140,
};

const isDetailedTab = (name: MarketTab) => name !== 'Today' && name !== 'What changed' && name !== 'Context';
function focusInvestigation() {
    const panel = document.getElementById('investigation-panel');
    panel?.scrollIntoView({ block: 'start' });
    panel?.focus({ preventScroll: true });
}
type EmbeddedMarket = {
    config: SignalConfig;
    marketReady: boolean;
    v10?: boolean;
    signal: MarketSignal | null;
    otherMarketHistory?: MarketSignal['metadata']['score_history'];
    savedPulse?: SavedMarketPulse | null;
    loading: boolean;
    error: string;
    receivedAt?: string;
    isDark?: boolean;
    exposureWorkspace?: MarketExposureWorkspace;
    todayPanel: ReactNode;
    upcomingEvents?: ReactNode;
    onReload: () => void;
    renderToolbar: (advanced: boolean, toggleAdvanced: () => void, rewound: boolean) => ReactNode;
    renderBriefAction?: (snapshot: DisplayedMarketSnapshot) => ReactNode;
    onOpenBrief?: () => void;
    renderSavedSummaryRail?: (pulse: SavedMarketPulse, loading: boolean, briefAction: ReactNode) => ReactNode;
    renderSummaryRail?: (args: {
        readonly signal: MarketSignal;
        readonly referenceDate?: string;
        readonly receivedAt?: string;
        readonly comparisonNotice?: string | null;
        readonly briefAction: ReactNode;
        readonly onOpenDrivers: () => void;
        readonly onOpenToday: () => void;
        readonly onOpenScenarios: () => void;
        readonly onReviewEvidence: () => void;
    }) => ReactNode;
    renderBelowTopStage?: (args: {
        readonly assessmentScore: number | null;
        readonly onOpenContext: () => void;
    }) => ReactNode;
    renderSecondaryRail?: () => ReactNode;
    renderContextExtra?: (assessmentScore: number | null) => ReactNode;
};
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Data could not be loaded.';
const tierClasses: Record<MarketSignal['tier'], string> = {
    'strong-buy': styles.tierStrongBuy, buy: styles.tierBuy, neutral: styles.tierNeutral,
    sell: styles.tierSell, 'strong-sell': styles.tierStrongSell,
};

// Match the breakpoint where the V9 score and chart stack in market-connected.module.css.
const stackedMarketQuery = '(max-width: 960px)';
function subscribeMarketLayout(onChange: () => void) {
    const media = window.matchMedia(stackedMarketQuery);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
}

export function EmbeddedMarketView(props: EmbeddedMarket) {
    const { config } = props;
    const desktopToolbar = useSyncExternalStore(subscribeMarketLayout, () => !window.matchMedia(stackedMarketQuery).matches, () => false);
    return <MarketView key={`${config.market}-${config.mode}-${config.enableSocial}`} initialConfig={config} initialPreferenceError="" embedded={props} toolbarFirst={props.v10 || desktopToolbar} />;
}

export function MarketView({ initialConfig, initialPreferenceError, embedded, toolbarFirst = false }: { initialConfig: SignalConfig; initialPreferenceError: string; embedded?: EmbeddedMarket; toolbarFirst?: boolean }) {
    const params = useSearchParams();
    const v9Href = useContext(V9Navigation);
    const returnsToToday = !embedded && params.get('returnTo') === 'today';
    useEffect(() => {
        if (returnsToToday) writeTodayContinuation(createTodayMarketContinuation(new Date().toISOString()));
    }, [returnsToToday]);
    const [preferenceError, setPreferenceError] = useState(initialPreferenceError);
    const requestedTab = embedded ? marketTabs.find(name => tabQueries[name] === params.get('tab')) : undefined;
    const [advancedState, setAdvanced] = useState(false);
    const advanced = embedded
        ? params.get('advanced') === '1' || (requestedTab !== undefined && isDetailedTab(requestedTab))
        : advancedState;
    const [archiveRequested, setArchiveRequested] = useState(false);
    const indicatorsRef = useRef<HTMLDivElement>(null);
    const tabToFocus = useRef(requestedTab);
    // Basic view: the indicator list beside the chart already shows the inputs, so the Evidence tab is advanced-only.
    const [market, setMarketState] = useState<Market>(initialConfig.market);
    const [mode, setMode] = useState<Mode>(initialConfig.mode);
    const [social, setSocial] = useState(initialConfig.enableSocial);
    const [revision, setRevision] = useState(0);
    const [archiveRevision, setArchiveRevision] = useState(0);
    const [replayRevision, setReplayRevision] = useState(0);
    const [tabState, setTabState] = useState<MarketTab>('What changed');
    const [standaloneInvestigationOpen, setStandaloneInvestigationOpen] = useState(false);
    const requestedInvestigation = params.get('investigation');
    const investigationOpen = embedded
        ? requestedInvestigation === 'open' || (requestedInvestigation !== 'closed' && requestedTab !== undefined)
        : standaloneInvestigationOpen;
    const [selected, setSelected] = useState<string | null>(null);
    const [historical, setHistorical] = useState<Point | null>(null);
    const [currentPoint, setCurrentPoint] = useState<Point | null>(null);
    const [replayPoint, setReplayPoint] = useState<Point | null>(null);
    const chartPanel = useRef<HTMLElement>(null);
    const [topPane, setTopPane] = useState<'history' | 'breakdown'>('history');
    const [range, setRange] = useState('3M');
    const [showBenchmarkOverlay, setShowBenchmarkOverlay] = useState(true);
    const [benchmarkState, setBenchmarkState] = useState<{
        key: string;
        points: readonly { readonly date: string; readonly close: number }[];
    }>({ key: '', points: [] });
    const [historyView, setHistoryView] = useState<ScoreHistoryView>();
    const [scenario, setScenario] = useState(emptyScenario);
    const [historyState, setHistoryState] = useState(defaultHistory);
    const [resetNotice, setResetNotice] = useState('');
    const priorView = useRef<{ tab: MarketTab; selected: string | null; point: Point | null; scroll: number }>({ tab: 'What changed', selected: null, point: null, scroll: 0 });
    const [response, setResponse] = useState<ResponseState>({ key: '', signal: null, loading: true, error: '', received: '' });
    const [archive, setArchive] = useState<ArchiveState>({ key: '', summaries: [], samples: [], snapshots: {}, loading: true, error: '' });
    const [replay, setReplay] = useState<{ date: string; snapshot: MarketReplaySnapshot | null; loading: boolean; error: string }>({ date: '', snapshot: null, loading: false, error: '' });
    const modal = useRef<HTMLDialogElement>(null);
    const rail = useRef<HTMLElement>(null);
    const trigger = useRef<HTMLButtonElement | null>(null);
    const inspectorScroll = useRef(0);
    const key = `${market}-${mode}-${social}`;
    const query = `market=${market}&mode=${mode}&enableSocial=${social}`;
    const data = embedded ? embedded.signal : response.key === key ? response.signal : null;
    const archiveData = archive.key === key ? archive : null;
    const loading = embedded ? embedded.loading : response.key !== key || response.loading;
    const loadError = embedded ? embedded.error : response.key === key ? response.error : '';
    const receivedAt = embedded ? embedded.receivedAt : response.received;
    const savedPulse = embedded?.savedPulse;
    const matchingSavedPulse = savedPulse?.config.market === market && savedPulse.config.mode === mode
        && savedPulse.config.enableSocial === social ? savedPulse : undefined;
    const snapshotDate = embedded ? getLivePulseSnapshot(data)?.snapshotDate : data?.metadata.score_delta?.snapshot_date;
    const snapshotDay = marketEvidenceDay(snapshotDate);
    const hasScore = embedded ? isCompletePulse(data, embedded.config, matchingSavedPulse) : !!data && Object.keys(data.components).length > 0;
    const savedPreview = hasScore ? undefined : matchingSavedPulse;
    const visibleTabs = (embedded ? hasScore ? marketTabs : ['Today'] as const : tabs).filter(name => advanced || !isDetailedTab(name));
    const tab = embedded ? hasScore ? requestedTab ?? 'What changed' : 'Today' : tabState;
    const isEmbedded = !!embedded;
    const v10 = embedded?.v10 === true;
    const reload = embedded?.onReload ?? (() => setRevision(value => value + 1));
    const MarketContent = embedded ? 'div' : 'main';
    const isV9Rail = Boolean(embedded?.renderSummaryRail);
    const benchmarkSymbol = market === 'MY' ? 'KLCI' : 'VOO';
    const benchmarkLabel = market === 'MY' ? 'FBM KLCI' : 'VOO (S&P 500)';
    const benchmarkShortLabel = market === 'MY' ? 'KLCI' : 'VOO';
    const benchmarkUnitPrefix = market === 'MY' ? '' : '$';
    const benchmarkKey = `${market}:${benchmarkSymbol}`;

    function researchHref(symbol?: string) {
        if (!embedded) return `/research-v8?${symbol ? `ticker=${encodeURIComponent(symbol)}&` : ''}market=${market}`;
        const query: Record<string, string> = symbol ? { ticker: symbol, market } : { market };
        return v9Href?.('research', query) ?? workspaceHref('research', embedded.config, query);
    }

    function discoverHref(discover: string, targetMarket: Market) {
        if (!embedded) return `/research-v8?market=${targetMarket}&discover=${discover}#discover`;
        const query = { market: targetMarket, discover };
        return v9Href?.('discover', query) ?? workspaceHref('discover', embedded.config, query);
    }

    function setMarket(next: Market) {
        const url = new URL(window.location.href);
        url.searchParams.set('market', next);
        window.history.replaceState(null, '', url);
        setMarketState(next);
    }

    useEffect(() => {
        if (isEmbedded) return;
        const controller = new AbortController();
        setResponse(previous => ({ key, signal: previous.key === key ? previous.signal : null, loading: true, error: '', received: previous.key === key ? previous.received : '' }));
        void (async () => {
            try {
                const signal = parseConnectedSignal(await read(`/api/signals/v2?${query}`, controller.signal), market, mode);
                if (controller.signal.aborted) return;
                setResponse({ key, signal, loading: false, error: '', received: new Date().toISOString() });
            } catch (error) {
                if (!controller.signal.aborted) setResponse(previous => ({ ...previous, loading: false, error: errorText(error) }));
            }
        })();
        return () => controller.abort();
    }, [isEmbedded, key, query, market, mode, social, revision]);

    useEffect(() => {
        if (!tabToFocus.current || tabToFocus.current !== requestedTab || !investigationOpen || (!hasScore && requestedTab !== 'Today') || loading) return;
        tabToFocus.current = undefined;
        focusInvestigation();
    }, [hasScore, investigationOpen, loading, requestedTab]);

    useEffect(() => {
        if (!isEmbedded) return;
        const dismissOverlays = () => {
            tabToFocus.current = undefined;
            modal.current?.close();
            setSelected(null);
            setHistorical(null);
            setReplayPoint(null);
        };
        window.addEventListener('popstate', dismissOverlays);
        return () => window.removeEventListener('popstate', dismissOverlays);
    }, [isEmbedded]);

    useEffect(() => {
        if (!data || loading) return;
        const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setArchiveRequested(true); });
        if (indicatorsRef.current) observer.observe(indicatorsRef.current);
        return () => observer.disconnect();
    }, [data, loading]);

    useEffect(() => {
        if (loading || (!advanced && !archiveRequested)) return;
        const controller = new AbortController();
        setArchive(previous => previous.key === key ? { ...previous, loading: true, error: '' } : { key, summaries: [], samples: [], snapshots: {}, loading: true, error: '' });
        void (async () => {
            const archiveController = new AbortController();
            const cancelArchive = () => archiveController.abort();
            controller.signal.addEventListener('abort', cancelArchive, { once: true });
            const deadline = setTimeout(() => archiveController.abort(), 60000);
            try {
                const index = parseMarketReplayIndex(await read(`/api/signals/replay?${query}`, archiveController.signal, readPolicies.archive));
                if (index.market !== market || index.mode !== mode || index.enableSocial !== social) throw new Error('The archive returned a different configuration.');
                const samples = [...index.summaries].sort((a,b) => b.date.localeCompare(a.date)).slice(0,12);
                const snapshots: Record<string, MarketReplaySnapshot> = {};
                const states: NonNullable<ArchiveState['states']> = Object.fromEntries(samples.map(row => [row.date, row.hasFullEvidence ? 'pending' : 'unavailable']));
                const publish = (loading: boolean) => {
                    if (!controller.signal.aborted) setArchive(previous => ({ key, summaries: index.summaries, samples, snapshots: { ...(previous.key === key ? previous.snapshots : {}), ...snapshots }, states: { ...states }, loading, error: failures ? `${failures} archived records failed. Available evidence is retained with gaps.` : '' }));
                };
                let failures = 0;
                publish(true);
                for (let offset = 0; offset < samples.length; offset += 4) {
                    await Promise.all(samples.slice(offset, offset + 4).map(async summary => {
                        if (!summary.hasFullEvidence) return;
                        const cached = archiveData?.snapshots[summary.date];
                        if (cached) { snapshots[summary.date] = cached; states[summary.date] = 'loaded'; return; }
                        try {
                            const snapshot = parseMarketReplaySnapshot(await read(`/api/signals/replay?${query}&date=${summary.date}`, archiveController.signal, readPolicies.archive));
                            if (snapshot.summary.date !== summary.date) throw new Error('Archive date mismatch.');
                            snapshots[summary.date] = snapshot;
                            states[summary.date] = 'loaded';
                        } catch { failures++; states[summary.date] = 'failed'; }
                        publish(true);
                    }));
                    if (controller.signal.aborted) return;
                }
                publish(false);
            } catch (error) {
                if (!controller.signal.aborted) setArchive(previous => ({ ...previous, loading: false, error: errorText(error) }));
            } finally { clearTimeout(deadline); controller.signal.removeEventListener('abort', cancelArchive); }
        })();
        return () => controller.abort();
    // Archive progress must not restart its own batch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, query, market, mode, social, revision, archiveRevision, advanced, archiveRequested, loading]);

    useEffect(() => {
        if (!historical) return;
        const controller = new AbortController();
        const date = historical.date;
        const cached = archiveData?.snapshots[date];
        const scoreOnly = (isEmbedded ? historical.origin !== 'observed' : historical.origin === 'reconstructed')
            || archiveData?.summaries.some(row => row.date === date && !row.hasFullEvidence);
        if (scoreOnly) {
            setReplay({ date, snapshot: null, loading: false, error: '' });
            return;
        }
        setReplay({ date, snapshot: null, loading: true, error: '' });
        void (async () => {
            try {
                const snapshot = cached?.summary.score === historical.value && !replayRevision ? cached : parseMarketReplaySnapshot(await read(`/api/signals/replay?${query}&date=${encodeURIComponent(date)}`, controller.signal, readPolicies.archive));
                if (snapshot.summary.date !== date || snapshot.summary.origin !== 'observed' || snapshot.summary.score !== historical.value) throw new Error('The archived record does not match the selected score.');
                if (historical.modelVersion && snapshot.metadata.scoring_model_version && historical.modelVersion !== snapshot.metadata.scoring_model_version) throw new Error('The archived record uses a different scoring model.');
                if (!snapshot.summary.hasFullEvidence || !snapshot.components.length) {
                    if (!controller.signal.aborted) setReplay({ date, snapshot: null, loading: false, error: '' });
                    return;
                }
                if (!controller.signal.aborted) setReplay({ date, snapshot, loading: false, error: '' });
            } catch (error) {
                if (!controller.signal.aborted) setReplay({ date, snapshot: null, loading: false, error: error instanceof ReadFailure && error.status === 404 ? '' : errorText(error) });
            }
        })();
        return () => controller.abort();
    // Archive progress must not restart a replay read or erase its loading/error state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [historical, isEmbedded, query, replayRevision]);

    useEffect(() => {
        if (!isV9Rail || !embedded?.marketReady || !showBenchmarkOverlay || historical) return;
        if (benchmarkState.key === benchmarkKey) return;
        const controller = new AbortController();
        void (async () => {
            try {
                const res = await fetch(`/api/research/chart/${encodeURIComponent(benchmarkSymbol)}?market=${market}`, { signal: controller.signal });
                if (!res.ok) throw new Error('Benchmark unavailable');
                const body = await res.json() as {
                    data?: {
                        chart?: Array<{ time?: unknown; close?: unknown }> | { points?: Array<{ time?: unknown; close?: unknown }> };
                    };
                };
                if (controller.signal.aborted) return;
                const chartField = body?.data?.chart;
                const chartRows = Array.isArray(chartField)
                    ? chartField
                    : Array.isArray(chartField?.points)
                        ? chartField.points
                        : [];
                const parsed = chartRows.flatMap(row => (
                    typeof row?.time === 'string' && typeof row?.close === 'number' && Number.isFinite(row.close) && row.close > 0
                        ? [{ date: row.time, close: row.close }]
                        : []
                ));
                setBenchmarkState({ key: benchmarkKey, points: parsed });
            } catch {
                if (!controller.signal.aborted) setBenchmarkState({ key: benchmarkKey, points: [] });
            }
        })();
        return () => controller.abort();
    }, [benchmarkKey, benchmarkState.key, benchmarkSymbol, embedded?.marketReady, historical, isV9Rail, market, showBenchmarkOverlay]);

    function closeInspector() {
        modal.current?.close(); setSelected(null);
        requestAnimationFrame(() => {
            (trigger.current?.isConnected ? trigger.current : document.getElementById('market-content'))?.focus({ preventScroll: true });
            window.scrollTo({ top: inspectorScroll.current });
        });
    }
    function writeInvestigation(
        nextTab: MarketTab | undefined,
        nextAdvanced: boolean,
        options: { replace?: boolean; open?: boolean } = {},
    ) {
        const url = new URL(window.location.href);
        url.searchParams.set('view', 'market');
        url.searchParams.set('market', market);
        url.searchParams.set('mode', mode);
        url.searchParams.set('enableSocial', String(social));
        if (nextTab) url.searchParams.set('tab', tabQueries[nextTab]);
        else url.searchParams.delete('tab');
        if (nextAdvanced && (!nextTab || !isDetailedTab(nextTab))) url.searchParams.set('advanced', '1');
        else url.searchParams.delete('advanced');
        if (options.open !== undefined && options.open !== (nextTab !== undefined)) {
            url.searchParams.set('investigation', options.open ? 'open' : 'closed');
        } else url.searchParams.delete('investigation');
        if (url.href === window.location.href) return;
        if (options.replace) window.history.replaceState(null, '', url);
        else window.history.pushState(null, '', url);
    }
    function setTab(name: MarketTab) {
        if (!embedded) setTabState(name);
        else if (requestedTab !== name || !investigationOpen) writeInvestigation(name, advanced || isDetailedTab(name));
    }
    function setInvestigationOpen(open: boolean) {
        if (!embedded) setStandaloneInvestigationOpen(open);
        else if (open !== investigationOpen) writeInvestigation(requestedTab, advanced, { replace: true, open });
    }
    function resetView() { modal.current?.close(); setSelected(null); setHistorical(null); setReplayPoint(null); setCurrentPoint(null); setTabState('What changed'); setScenario(emptyScenario()); setHistoryState(defaultHistory()); setResetNotice('Market configuration changed. Temporary investigation settings and scenario assumptions were reset.'); }
    function enterReplay(point: Point) {
        if (!historical) priorView.current = { tab, selected, point: currentPoint, scroll: window.scrollY };
        if (isEmbedded) setArchiveRequested(true);
        setSelected(null);
        modal.current?.close();
        setHistorical(point);
        setReplayPoint(point);
    }
    function returnCurrent() { setHistorical(null); if (!embedded) setTabState(priorView.current.tab); setSelected(priorView.current.selected); setCurrentPoint(priorView.current.point); requestAnimationFrame(() => window.scrollTo({ top: priorView.current.scroll })); }
    function openIndicator(indicatorKey: string, element: HTMLButtonElement) {
        trigger.current = element;
        inspectorScroll.current = window.scrollY;
        setSelected(indicatorKey); setArchiveRequested(true);
        requestAnimationFrame(() => {
            if (matchMedia('(min-width: 901px)').matches && rail.current) {
                rail.current.focus({ preventScroll: true });
                const box = rail.current.getBoundingClientRect();
                if (box.top < 0 || box.top >= window.innerHeight) rail.current.scrollIntoView({ block: 'start' });
            }
        });
    }
    function openTab(name: MarketTab) {
        if (embedded && (requestedTab !== name || !investigationOpen)) tabToFocus.current = name;
        else requestAnimationFrame(focusInvestigation);
        setTab(name);
        if (!embedded) setStandaloneInvestigationOpen(true);
    }
    function toggleAdvanced() {
        if (embedded) {
            if (!advanced) { openTab('Evidence'); return; }
            if (historical) returnCurrent();
            writeInvestigation(isDetailedTab(tab) ? undefined : requestedTab, false);
            return;
        }
        if (advanced) {
            if (historical) returnCurrent();
            if (isDetailedTab(tab) || historical) setTab('What changed');
            setAdvanced(false);
        } else setAdvanced(true);
    }
    function reviewEvidence() {
        if (embedded || advanced) { openTab('Evidence'); return; }
        requestAnimationFrame(() => { indicatorsRef.current?.scrollIntoView({ block: 'start' }); indicatorsRef.current?.focus({ preventScroll: true }); });
    }
    function retryArchive() { setArchiveRequested(true); setArchiveRevision(value => value + 1); }
    useEffect(() => {
        if (!selected) return;
        const media = matchMedia('(max-width: 900px)');
        const previous = document.body.style.overflow;
        const sync = () => {
            if (media.matches) { if (!modal.current?.open) modal.current?.showModal(); document.body.style.overflow = 'hidden'; }
            else {
                const wasModal = modal.current?.open;
                modal.current?.close(); document.body.style.overflow = previous;
                if (wasModal) (trigger.current?.isConnected ? trigger.current : rail.current)?.focus({ preventScroll: true });
            }
        };
        sync(); media.addEventListener('change', sync);
        return () => { media.removeEventListener('change', sync); document.body.style.overflow = previous; };
    }, [selected]);

    const hasHistoryViews = isEmbedded && market === 'US' && mode === 'standard' && !social;
    const history: Point[] = savedPreview
        ? savedPreview.history.map(({ date, score, origin }) => ({ date, value: score, origin }))
        : data ? overviewHistory(data) : [];
    const modelComparison = hasHistoryViews && data && !savedPreview ? recordedModelComparison(data, history) : null;
    const comparisonNotice = modelComparison?.notice;
    const comparisonData = comparisonNotice && data ? {
        ...data,
        metadata: {
            ...data.metadata,
            score_delta: data.metadata.score_delta && { ...data.metadata.score_delta, previous_score: null, delta: null, label: 'Scoring model comparison' },
            driver_changes: [],
            driver_changes_available: false,
            change_reconciliation: null,
            change_reconciliation_note: comparisonNotice,
        },
    } : data;
    const latest = history.at(-1)?.date;
    const cutoff = historyCutoff(latest, range);
    const windowHistory = range === 'All' ? history : history.filter(point => Date.parse(point.date) >= cutoff);
    const defaultHistoryView = matchingSavedPulse && !windowHistory.some(point => point.recalculatedV220) ? 'recorded' : 'recalculated';
    const chartView = hasHistoryViews && !savedPreview ? historical ? 'recorded' : historyView ?? defaultHistoryView : undefined;
    const recalculated = chartView === 'recalculated';
    const chartPoints = recalculated ? windowHistory.flatMap((point, index) => {
        if (!point.recalculatedV220) return [];
        return [{ ...point, value: point.recalculatedV220.score, breakBefore: index > 0 && !windowHistory[index - 1].recalculatedV220 }];
    }) : windowHistory;
    const missingDates = windowHistory.length - chartPoints.length;
    const hasModelChange = chartView === 'recorded' && chartPoints.some((point, index) => {
        const previousVersion = chartPoints[index - 1]?.modelVersion;
        return !!point.modelVersion && !!previousVersion && point.modelVersion !== previousVersion;
    });
    const preview = chartPoints.find(point => point.date === (historical ? replayPoint?.date ?? historical.date : currentPoint?.date)) ?? (embedded ? chartPoints.at(-1) : undefined);
    const savedCoverageNote = savedPreview?.history.find(point => point.date === preview?.date)?.coverageNote;
    const requestedChartDate = windowHistory.find(point => point.date === currentPoint?.date) ?? windowHistory.at(-1);
    const unavailableChartDate = recalculated && requestedChartDate && !requestedChartDate.recalculatedV220 ? requestedChartDate.date : null;
    const previewArchive = !recalculated && (!chartView || preview?.origin === 'observed')
        ? archiveData?.summaries.find(row => row.date === preview?.date) : undefined;
    const vixValue = data?.components.vix?.enabled === true && Number.isFinite(data.components.vix.value) ? data.components.vix.value : undefined;
    const configured = data ? getIndicatorBaseWeights(market, {
        vixValue,
        highVolatilityOverride: market === 'US' && (vixValue ?? 0) > 25,
        enableSocial: data.metadata.source_included ?? social,
    }) : {};
    const inputKeys = [...new Set([...Object.keys(configured).filter(input => configured[input] > 0), ...Object.keys(data?.components ?? {})])];
    // Freshness reference only: keep archive/snapshot labels tied to snapshotDate.
    const assessmentReference = snapshotDate ?? receivedAt ?? '';
    const referenceLabel = snapshotDay ? fullDate(snapshotDay) : !snapshotDate && marketEvidenceDay(receivedAt) ? `Retrieved ${marketTimestampLabel(receivedAt)}` : 'Snapshot date unavailable';
    const currentCoverage = data ? marketEvidenceCoverage(data, assessmentReference) : null;
    const currentBrief = data ? buildMarketBrief(data, assessmentReference) : null;
    const currentAccountingVerified = currentBrief?.accountingVerified ?? false;
    const assessmentScore = data && currentBrief && currentBrief.status !== 'unavailable' ? data.composite_score : null;
    const previewCoverage = !preview || recalculated ? null : snapshotDay && preview.date === snapshotDay && preview.origin === 'observed' && currentAccountingVerified && currentCoverage?.observedPct !== null && currentCoverage?.observedPct !== undefined
        ? `Scored weight ${currentCoverage.observedPct.toFixed(1)}% (${currentCoverage.scoredCount}/${currentCoverage.configuredCount}) · ${currentCoverage.verifiedPartition ? 'Freshness partition verified' : 'Fresh/stale split not fully verifiable'}`
        : 'Historical source-weight percentage unavailable for this point.';
    const archived = historical && replay.date === historical.date ? replay.snapshot : null;
    const archivedCoverageNote = historical
        ? savedPreview?.history.find(point => point.date === historical.date)?.coverageNote ?? data?.metadata.score_history?.find(point => point.date === historical.date)?.coverage_note
        : null;
    const replayLoading = historical && historical.origin !== 'reconstructed' && (replay.date !== historical.date || replay.loading);
    const archivedEvidence = historical && <MarketSnapshotEvidence date={historical.date} snapshot={archived}
        pulse={isEmbedded}
        loading={Boolean(replayLoading)}
        error={replay.date === historical.date ? replay.error : ''}
        coverageNote={archivedCoverageNote}
        onRetry={() => setReplayRevision(value => value + 1)} />;
    const score = historical ? archived?.summary.score ?? historical.value : data?.composite_score;
    const liveBriefScore = data && (snapshotDay || currentBrief?.status !== 'unavailable') ? data.composite_score : null;
    const displayedSnapshot: DisplayedMarketSnapshot | null = historical && score !== undefined
        ? { kind: 'archive', date: historical.date, score, snapshot: archived, coverageNote: archivedCoverageNote, loading: Boolean(replayLoading) }
        : savedPreview ? { kind: 'saved', date: savedPreview.snapshotDate, score: savedPreview.score, pulse: savedPreview }
            : hasScore && data && currentCoverage && currentBrief
                ? { kind: 'live', date: snapshotDay, score: liveBriefScore, signal: comparisonData ?? data, coverage: currentCoverage, brief: currentBrief }
                : null;
    const briefAction = displayedSnapshot && embedded?.renderBriefAction?.(displayedSnapshot);
    const scoreDelta = embedded && comparisonData && currentBrief
        ? pulseScoreChange(comparisonData, currentBrief, embedded.config) : comparisonData?.metadata.score_delta;
    const changeSummary = comparisonNotice ?? (typeof scoreDelta?.delta === 'number' && Number.isFinite(scoreDelta.delta)
        ? `${Math.abs(scoreDelta.delta) < 0.005 ? 'Score unchanged' : `${signed(scoreDelta.delta)} score points`} · ${scoreDelta.previous_date ? `since ${fullDate(scoreDelta.previous_date)}` : 'prior date unavailable'}`
        : 'Score comparison unavailable');
    const useV9TopStage = isV9Rail;
    const briefNews = useV9TopStage && data ? pulseHeadlines(data, receivedAt).slice(0, 2) : [];
    const usNews = market === 'US' ? data?.metadata.news_evidence : undefined;
    const pulsePending = useV9TopStage && loading && !loadError && !data && !savedPreview;
    const awaitingCurrentInputs = pulsePending || Boolean(savedPreview && loading && !loadError);
    const hasBreakdown = useV9TopStage && data && hasScore && !historical;
    const showingBreakdown = Boolean(hasBreakdown && topPane === 'breakdown');
    const longerTermChange = useV9TopStage && hasScore && data && !historical && embedded
        ? getLongerTermComparison(data, embedded.config, chartPoints, chartView ?? 'recorded') : null;
    const canRewind = useV9TopStage && !recalculated && Boolean(hasScore || savedPreview);
    const turns = useScoreHistoryTurningPoints(chartPoints, { market, mode, enableSocial: social },
        canRewind && !savedPreview && (range === '1M' || range === '3M'), archiveData?.snapshots);
    const activeBenchmarkOverlay: BenchmarkOverlaySeries | undefined =
        useV9TopStage && !historical && !savedPreview && showBenchmarkOverlay && benchmarkState.key === benchmarkKey && benchmarkState.points.length >= 2
            ? {
                label: benchmarkLabel,
                shortLabel: benchmarkShortLabel,
                points: benchmarkState.points,
                unitPrefix: benchmarkUnitPrefix,
            }
            : undefined;
    const chartRanges = useV9TopStage ? V9_CHART_RANGES : V8_CHART_RANGES;
    const averageDays = V9_TREND_WINDOW_DAYS[range] ?? 14;
    const rangeControl = useV9TopStage ? (
        <V9SegmentedPill
            ariaLabel="Chart range"
            size="sm"
            className={pulseStyles.chartRange}
            value={range}
            onChange={setRange}
            options={V9_CHART_RANGES.filter(value => !historical || Date.parse(historical.date) >= historyCutoff(latest, value))
                .map(value => ({ value, label: value }))}
        />
    ) : (
        <div className={styles.range} role="group" aria-label="Chart range">
            {chartRanges.map(value => <button type="button" key={value} aria-pressed={range === value} onClick={() => setRange(value)}>{value}</button>)}
        </div>
    );
    const chartOverlays = useV9TopStage && (chartPoints.length > 0 || (!historical && !savedPreview))
        ? <div className={pulseStyles.chartOverlays}>
            {chartPoints.length > 0 && <ScoreTrendToggle days={averageDays} className={layout.v9OverlayToggle} />}
            {!historical && !savedPreview && <label className={layout.v9OverlayToggle}>
                <input type="checkbox" aria-label={`Overlay ${benchmarkLabel}`} checked={showBenchmarkOverlay}
                    onChange={event => setShowBenchmarkOverlay(event.target.checked)} />
                <span>{benchmarkShortLabel}</span>
            </label>}
        </div>
        : undefined;
    const chart = <>
        <div className={useV9TopStage ? `${styles.chartHeader} ${layout.v9ChartHeader}` : styles.chartHeader}>
            <div className={layout.v9ChartTitleRow}>
                {hasBreakdown || pulsePending || (v10 && savedPreview) ? <div className={pulseStyles.chartTabs} role="group" aria-label="Market score view">
                    <h2><button type="button" aria-pressed={!showingBreakdown} onClick={() => setTopPane('history')}>
                        Score history
                    </button></h2>
                    <button type="button" aria-pressed={showingBreakdown} disabled={!hasBreakdown} onClick={() => setTopPane('breakdown')}>
                        Breakdown
                    </button>
                </div> : <h2>{useV9TopStage ? 'Score history' : 'Market condition score'}</h2>}
                {useV9TopStage && !pulsePending && (
                    <details className={layout.v9ChartInfo}>
                        <summary aria-label="Score model details">i</summary>
                        <div className={layout.v9ChartInfoCard}>
                            <div className={layout.v9ChartInfoHead}>
                                <b>{savedPreview ? 'Saved history' : historical ? 'Archived history' : market === 'US' ? 'Model v2.2.0' : 'Malaysia v2'}</b>
                                <span>{chartView ? (recalculated ? 'Consistent model view' : 'Historical recorded view') : 'Score history'}</span>
                            </div>
                            {chartView && !historical ? (
                                <>
                                    <div className={styles.range} role="group" aria-label="Chart score history">
                                        <button type="button" aria-pressed={!recalculated} onClick={() => setHistoryView('recorded')}>As recorded</button>
                                        <button type="button" aria-pressed={recalculated} onClick={() => setHistoryView('recalculated')}>Recalculated with v2.2.0</button>
                                    </div>
                                    <p>
                                        {recalculated
                                            ? `Historical inputs scored with v2.2.0.${missingDates > 0 ? ` ${missingDates} ${missingDates === 1 ? 'date has' : 'dates have'} no recalculated score in this range.` : ''}`
                                            : hasModelChange
                                                ? 'Scoring model changed in this range. Lines break between models and sources.'
                                                : 'Observed and backfilled scores retain their original values.'}
                                    </p>
                                </>
                            ) : !savedPreview && !historical && (
                                <p>Scores in this view use {market === 'US' ? 'US Model v2.2.0' : 'Malaysia v2'}.</p>
                            )}
                            <p>Daily scores stay visible. The {averageDays}-day average smooths short swings and can lag sudden changes.</p>
                            <p>Solid score lines use observed data. Dashed score lines use reconstructed inputs. Gaps indicate missing or non-comparable readings.</p>
                            <p>{mode === 'contrarian' ? 'Crowding risk becomes extreme' : 'Momentum becomes strongly positive'} at {MARKET_SCORE_TIER_THRESHOLDS.strongPositive} or above.</p>
                            <p>{v10 ? 'Hover, drag horizontally on touch, or use the arrow keys to inspect a date.' : 'Hover or use the arrow keys to inspect a date.'}
                                {canRewind && ' Click or press Enter to rewind.'}</p>
                            {v10 && chartOverlays}
                        </div>
                    </details>
                )}
            </div>
            {(!useV9TopStage || !showingBreakdown) && rangeControl}
        </div>
        {!useV9TopStage && chartView && !historical && <div className={layout.historyViewControls}>
            <div className={styles.range} role="group" aria-label="Chart score history">
                <button type="button" aria-pressed={!recalculated} onClick={() => setHistoryView('recorded')}>As recorded</button>
                <button type="button" aria-pressed={recalculated} onClick={() => setHistoryView('recalculated')}>Recalculated with v2.2.0</button>
            </div>
            <p>{recalculated
                ? `Historical inputs scored with v2.2.0.${missingDates > 0 ? ` ${missingDates} ${missingDates === 1 ? 'date has' : 'dates have'} no recalculated score in this range.` : ''}`
                : hasModelChange ? 'Scoring model changed in this range. Lines break between models and sources.'
                    : 'Observed and backfilled scores retain their original values.'}</p>
            {unavailableChartDate && <p role="status">No recalculated score on {fullDate(unavailableChartDate)}.{preview && ` Showing ${fullDate(preview.date)}.`}</p>}
        </div>}
        {showingBreakdown && data && <V9PulseBreakdown signal={data} verified={currentAccountingVerified} social={social} />}
        {v10 && showingBreakdown && data && <V10ScoreSimulator key={receivedAt ?? snapshotDay} signal={data} date={snapshotDay}
            ready={!loading && !loadError && currentAccountingVerified && assessmentScore !== null} limited={currentBrief?.status === 'limited'} />}
        <div className={useV9TopStage ? pulseStyles.historyPlot : undefined} hidden={showingBreakdown}>
        {pulsePending ? <>{!v10 && <div className={pulseStyles.pendingOverlays}>{chartOverlays}</div>}<V9PulsePendingChart v10={v10} /></> : <>
        {useV9TopStage && unavailableChartDate && (
            <p className={layout.v9ChartStatus} role="status">
                No recalculated score on {fullDate(unavailableChartDate)}.{preview && ` Showing ${fullDate(preview.date)}.`}
            </p>
        )}
        {savedPreview && !v10 && <p className={layout.v9ChartStatus}>Saved score history · {chartPoints.length} {chartPoints.length === 1 ? 'snapshot' : 'snapshots'}</p>}
        <MarketChart key={`${key}-${range}-${latest}-${chartView}`} points={chartPoints} sourced compactLegend={isEmbedded}
            historyView={chartView} replayAvailable={!savedPreview && advanced && !recalculated} benchmarkOverlay={activeBenchmarkOverlay} enableTrend={isEmbedded}
            trendWindowDays={averageDays} pulse={useV9TopStage} contrarian={mode === 'contrarian'} v10={v10}
            controls={v10 ? undefined : chartOverlays}
            policyMarket={useV9TopStage ? market : undefined}
            dateLabels={recalculated && windowHistory.length > 0 ? [windowHistory[0].date, windowHistory[Math.floor(windowHistory.length / 2)].date, windowHistory.at(-1)!.date] : undefined}
            selectedDate={embedded ? preview?.date : historical ? replayPoint?.date ?? historical.date : currentPoint?.date}
            onRewind={canRewind ? enterReplay : undefined}
            turningDates={turns.turningPoints.map(point => point.date)}
            onSelect={point => historical ? setReplayPoint(point) : setCurrentPoint(point)} />
        {savedCoverageNote && <div className={styles.chartFoot}><span>{savedCoverageNote}</span></div>}
        </>}
        </div>
    </>;
    const archiveStates = Object.values(archiveData?.states ?? {});
    const indicatorHistoryState = {
        loading: !archiveData || archiveData.loading, error: archiveData?.error ?? '',
        loaded: archiveStates.filter(state => state === 'loaded').length,
        pending: archiveStates.filter(state => state === 'pending').length,
        failed: archiveStates.filter(state => state === 'failed').length,
        unavailable: archiveStates.filter(state => state === 'unavailable').length,
        total: archiveData?.samples.length ?? 0,
    };
    const inspector = selected && data ? <ConnectedIndicator signal={data} indicatorKey={selected} onClose={closeInspector} sourceEnabled={social} advanced={advanced} freshnessReference={assessmentReference} showFreshnessClock={useV9TopStage} history={archivedSeries(selected, archiveData?.samples ?? [], archiveData?.snapshots ?? {}, data.components[selected]?.display_name, data.components[selected]?.metadata?.unit)} historyState={indicatorHistoryState} onRetryHistory={retryArchive} /> : null;
    const indicatorSeriesByKey: Record<string, readonly IndicatorSeriesPoint[]> | undefined =
        isEmbedded && data
            ? Object.fromEntries(
                inputKeys.map(itemKey => {
                    const groups = archivedSeries(
                        itemKey,
                        archiveData?.samples ?? [],
                        archiveData?.snapshots ?? {},
                        data.components[itemKey]?.display_name,
                        data.components[itemKey]?.metadata?.unit,
                    );
                    const runs = itemKey === 'aaii' ? aaiiSurveySeries(groups, archiveData?.snapshots ?? {}) : groups;
                    const flat: IndicatorSeriesPoint[] = runs.flatMap((group, index) =>
                        group.map(point => ({ date: point.date, raw: point.value, score: null, group: index })),
                    );
                    return [itemKey, flat];
                }),
            )
            : undefined;
    const scorePanelBody = (
        <>
            {!isEmbedded && historical && data ? <div className={styles.scoreStrip}><div className={styles.score}><strong data-testid="connected-score">{score}</strong><span>/100</span></div><span className={`${styles.zone} ${tierClasses[(historical ? archived?.summary.tier : data.tier) ?? 'neutral']}`}>{archived?.summary.tier ? marketReadingLabel(archived.summary.tier) : 'Stored reading'}</span><div className={`${styles.scoreMeta} ${styles.scoreDelta}`}><b>{!historical && data.metadata.score_delta?.delta != null ? signed(data.metadata.score_delta.delta) : '—'} <small>points</small></b><span>{!historical ? `vs ${fullDate(data.metadata.score_delta?.previous_date)}` : 'Current comparison withheld'}</span></div><div className={styles.scoreMeta}><b>{historical ? archived ? `${archived.agreementPercent.toFixed(0)}%` : '—' : `${data.confidence.agreement_pct.toFixed(0)}%`} <small>agreement</small></b><span>Not forecast accuracy</span></div><button className={styles.coverageButton} disabled={!!historical} onClick={() => openTab('Evidence')}><b>{historical ? archived?.components.length ?? '—' : `${Object.keys(data.components).length}/${inputKeys.length}`} <small>scored inputs</small></b><span>{!historical ? `${Math.round((data.metadata.coverage_adjustment?.active_weight ?? Object.values(data.components).reduce((sum, item) => sum + item.weight, 0)) * 100)}% included weight ↗` : 'Archived evidence only'}</span></button></div> : null}
            {chart}
            {data && !savedPreview && !showingBreakdown && <>
                {recalculated ? !useV9TopStage && <div className={styles.chartFoot}><span>Snapshot replay is available from observed points in As recorded.</span></div>
                : !(isEmbedded && historical) && (!useV9TopStage || advanced) && <div className={styles.chartFoot}>{!embedded && <span>{preview ? `${fullDate(preview.date)} · ${preview.value}/100 · ${preview.origin ?? 'Origin unavailable'}` : 'Select a point to preview its evidence.'}</span>}{!useV9TopStage && previewCoverage && <span className={styles.v81PreviewCoverage}>{previewCoverage}</span>}{advanced && <button className={styles.textButton} disabled={!preview || !previewArchive?.hasFullEvidence} onClick={() => preview && enterReplay(preview)}>Open historical snapshot</button>}<span>{advanced && preview && (!archiveData || archiveData.loading) ? 'Checking snapshot availability…' : advanced && preview && !previewArchive?.hasFullEvidence ? 'No full archived snapshot is available for this point.' : ''}</span></div>}
            <details className={layout.historyDetails}>
                <summary>{v10 ? 'History table' : 'History and comparison details'}</summary>
                {v10 && !historical && <V10HistoryEvidence points={chartPoints} recalculated={recalculated}
                    currentHistory={data.metadata.score_history} otherMarketHistory={embedded?.otherMarketHistory} enableSocial={social}
                    market={market} mode={mode} calibration={data.metadata.historical_validation} />}
                {v10 && <V10ScoreRegimeHistory points={historical ? chartPoints.filter(point => point.date <= historical.date) : chartPoints}
                    mode={mode} recalculated={recalculated} missingDates={missingDates}
                    benchmark={activeBenchmarkOverlay} requireNewsVersion={market === 'MY' && social}
                    archive={archiveData?.states ? archiveData : undefined} />}
                {v10 && chartPoints.length > 0 && <div className={v10Styles.historyTable}>
                    <table><caption>{chartPoints.length > 12 ? 'Latest 12 readings in the selected range' : 'Readings in the selected range'}</caption>
                        <thead><tr><th scope="col">Date</th><th scope="col">Score</th><th scope="col">Origin</th></tr></thead>
                        <tbody>{chartPoints.slice(-12).reverse().map(point => <tr key={point.date}>
                            <td>{canRewind ? <button type="button" onClick={() => enterReplay(point)}>{fullDate(point.date)}</button> : fullDate(point.date)}</td>
                            <td>{point.value}/100</td><td>{recalculated ? 'Recalculated' : point.origin ?? 'Unavailable'}</td>
                        </tr>)}</tbody>
                    </table>
                </div>}
                {canRewind && <ScoreHistoryTurningPointCallouts pulse turningPoints={v10 ? turns.turningPoints.slice(1) : turns.turningPoints} unavailable={!v10 && turns.unavailable}
                    onRetry={turns.retry} retrying={turns.retrying} onSelect={date => {
                        const point = chartPoints.find(item => item.date === date);
                        if (point) enterReplay(point);
                    }} />}
                <div className={styles.chartFoot}><span>{recalculated ? `${chartPoints.length} recalculated scores shown (${range})` : `${chartPoints.length} snapshots shown (${range}) · ${history.length} in returned history · observed and ${chartView ? 'backfilled' : 'reconstructed'}`}</span>{advanced && <button className={styles.textButton} disabled={!!historical} onClick={() => openTab('History')}>Historical calibration →</button>}{!recalculated && <span>{historical ? `Selected snapshot ${fullDate(historical.date)}` : snapshotDay ? `Snapshot ${fullDate(snapshotDay)}` : referenceLabel}</span>}</div>
                {useV9TopStage && <div className={styles.seriesSummary}>
                    {recalculated && <span>Switch to As recorded to replay an observed snapshot.</span>}
                    {previewCoverage && <span>{previewCoverage}</span>}
                    {activeBenchmarkOverlay && <span>{benchmarkShortLabel} uses the right axis and shows percentage change from the first available close.</span>}
                </div>}
                {longerTermChange && <div className={styles.seriesSummary}>
                    <span>Longer-term change · {signed(longerTermChange.delta, 0)} pts since {fullDate(longerTermChange.date)} · {recalculated ? 'Recalculated' : 'Recorded'} daily scores</span>
                </div>}
                {!historical && !recalculated && (comparisonNotice
                    ? <div className={styles.seriesSummary}><span>{comparisonNotice}</span></div>
                    : data.metadata.trend_context && <div className={styles.seriesSummary}><span>{formatMarketDates(data.metadata.trend_context.score_trend)}</span><span>{formatMarketDates(data.metadata.trend_context.last_signal_change)}</span></div>)}
                </details>
            </>}
        </>
    );
    const archiveDetails = (
        <details className={layout.archiveNote}><summary>About indicator history{archiveData?.error ? ' · some history unavailable' : ''}</summary><p>History is available inside each indicator. Archive {archiveData ? archiveData.loading ? 'loading; partial history' : 'loaded' : archiveRequested ? 'loading' : 'not requested yet'} · {Object.values(archiveData?.states ?? {}).filter(state => state === 'loaded').length} loaded / {Object.values(archiveData?.states ?? {}).filter(state => state === 'pending').length} pending / {Object.values(archiveData?.states ?? {}).filter(state => state === 'failed').length} failed / {Object.values(archiveData?.states ?? {}).filter(state => state === 'unavailable').length} unavailable. The latest {archiveData?.samples.length ?? 0} archived snapshot dates retain gaps. Raw readings stored in snapshots are not continuous provider histories. {archiveData?.error} {!!archiveData?.error && <button disabled={indicatorHistoryState.loading} onClick={retryArchive}>Retry archive</button>}</p></details>
    );
    const outcomeSection = data && <MarketV8Outcomes signal={data} onHistory={() => { setAdvanced(true); openTab('History'); }}
        compactWhenEmpty={isEmbedded && !advanced} showDistribution={isEmbedded} pulse={useV9TopStage} />;

    const investigationSection = !historical && (hasScore || embedded) ? (
        <MarketMobileSection name="investigation" title={embedded ? 'Market investigation' : 'What changed'} summary={embedded && tab !== 'What changed' ? tab : changeSummary} className={`${styles.investigation} ${layout.mobileInvestigation}`} id="investigation" open={investigationOpen} onOpenChange={setInvestigationOpen}>
            <div className={styles.tabs} role="tablist" aria-label="Market investigation">{visibleTabs.map((name,index)=><button key={name} id={`tab-${index}`} role="tab" aria-selected={tab===name} aria-controls="investigation-panel" tabIndex={tab===name?0:-1} onClick={()=>setTab(name)} onKeyDown={event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?visibleTabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+visibleTabs.length)%visibleTabs.length;document.getElementById(`tab-${next}`)?.focus();}}>{name}</button>)}</div>
            <V8Card as="div" id="investigation-panel" className={isEmbedded ? pulseStyles.investigation : undefined} role="tabpanel" tabIndex={-1} aria-labelledby={`tab-${visibleTabs.indexOf(tab)}`} key={`${key}-${tab}`}>
                {tab === 'Today' ? embedded?.todayPanel : data && (
                    tab === 'History' ? <ConnectedHistory signal={data} state={historyState} setState={setHistoryState} pulse={isEmbedded} />
                        : tab === 'Alerts' ? <MarketAlertsV6 signal={data} enableSocial={social} theme={embedded?.isDark ? 'dark' : 'light'} />
                            : <ConnectedPanels advanced={advanced} signal={tab === 'What changed' ? comparisonData ?? data : data} tab={tab} onSelect={openIndicator} scenario={scenario} setScenario={setScenario} explainSnapshotComparison={isEmbedded} contextExtra={embedded?.renderContextExtra?.(assessmentScore)} freshnessReference={assessmentReference} showFreshnessClock={useV9TopStage} />
                )}
            </V8Card>
        </MarketMobileSection>
    ) : null;

    const marketSettings = embedded && <div key="market-settings" id="market-settings" className={`${layout.v9Settings} ${pulseStyles.toolbarSlot}`} tabIndex={-1}>{embedded.renderToolbar(advanced, toggleAdvanced, Boolean(historical))}</div>;
    const noSavedForMarket = Boolean(
        isEmbedded
        && !advanced
        && embedded?.exposureWorkspace?.status === 'ready'
        && embedded.exposureWorkspace.records.filter(r => r.market === market).length === 0,
    );

    return <>
      <div className={embedded ? `${styles.app} ${styles.embedded}${v10 ? ` ${v10Styles.market}` : ''}` : styles.app} data-market-version={v10 ? '10' : undefined} onKeyDown={event => { if (event.key === 'Escape' && selected) closeInspector(); }}>
        {!embedded && <>
            <a className={styles.skip} href="#market-content">Skip to market conditions</a>
            <header className={styles.header}><a className={styles.logo} href="/main-v8">∿ Signal</a><nav aria-label="Primary"><a href="/main-v8" aria-current="page">Market</a><a href={`/research-v8?market=${market}`}>Research</a></nav><V8CommandPalette market={market} /><V8Settings onDefaultsSaved={() => setPreferenceError('')} /></header>
            {preferenceError && <p role="status" className={styles.canvas}>{preferenceError}</p>}
        </>}
        <div className={embedded ? undefined : styles.canvas}>
            {(!embedded || params.get('tour') === '1') && <V8FirstVisit surface="market" mode={mode} ready={!!data && Number.isFinite(data.composite_score) && hasScore && !loading && !loadError && !historical} researchHref={embedded ? `${researchHref()}&tour=1` : undefined} />}
            {returnsToToday && <nav className={layout.todayReturn} aria-label="Today continuation" data-testid="today-return-context"><span>Opened from Today</span><a className={styles.textButton} href="/research?workspace=today">Back to Today</a></nav>}
            {!embedded && <div className={styles.toolbar}><div className={styles.marketControls}><label className={styles.visuallyHidden} htmlFor="market-select">Market</label><select id="market-select" value={market} onChange={event => { setMarket(event.target.value as Market); resetView(); }}><option value="US">US Market</option><option value="MY">Malaysia</option></select><V8SegmentedControl kind="pressed" label="Interpretation mode" className={styles.segment} legendClassName={styles.visuallyHidden} value={mode} onChange={value => { setMode(value); resetView(); }} options={[{ value: 'standard', label: 'Momentum' }, { value: 'contrarian', label: 'Contrarian' }]} /><label className={styles.sourceToggle}><input type="checkbox" checked={social} onChange={event => { setSocial(event.target.checked); resetView(); }} />{market==='MY'?'Include news in score':'Include social in score'}</label><V8Disclosure className={`${styles.muted} ${layout.controlHelp}`} summary="About these settings"><div><p data-testid="mode-explanation">{mode === 'standard' ? 'Momentum: high scores read as trend confirmation' : 'Contrarian: high scores read as crowding risk, low scores as opportunity'}</p><p data-testid="social-inclusion-status">{marketSourceToggleStatus(market, social, data, loading, loadError)}</p></div></V8Disclosure></div><div className={styles.depthActions}><button className={styles.secondaryButton} aria-pressed={advanced} onClick={toggleAdvanced}><>Detailed<span className={layout.longLabel}> view</span></></button><ActionIconButton icon="refresh" label={loading ? 'Loading…' : 'Reload data'} className={styles.secondaryButton} disabled={loading} busy={loading} onClick={reload} /></div></div>}
            <MarketContent id="market-content" tabIndex={-1} className={`${styles.workspace} ${layout.layout}`}>
                <div className={styles.mainColumn}>
                    {toolbarFirst && marketSettings}
                    {v10 && !historical && <V10MarketSections key={key} hasReading={hasScore} hasHistory={hasScore || pulsePending || Boolean(savedPreview)}
                        advanced={advanced} onContext={() => openTab('Context')} onAdvanced={toggleAdvanced} onHistory={() => {
                            setTopPane('history');
                            chartPanel.current?.scrollIntoView({ block: 'start' });
                            chartPanel.current?.focus({ preventScroll: true });
                        }} />}
                    {resetNotice && <p role="status">{resetNotice}</p>}
                    {selected && <div className={styles.inspectorAccess}><span role="status"><MetricGlossary metric={metricForIndicator(selected)}>{data?.components[selected]?.display_name ?? getIndicatorDisplayName(selected)}</MetricGlossary> detail updated.</span><button onClick={() => rail.current?.focus({ preventScroll: true })}>Move to indicator detail</button></div>}
                    {!pulsePending && !savedPreview && (!data || !hasScore || (!isEmbedded && historical)) && <div className={styles.hero} id={v10 ? 'v10-market-reading' : undefined} tabIndex={v10 ? -1 : undefined}><div className={styles.heroKicker}><span>{market==='US'?'United States':'Malaysia'} / {historical?'Historical snapshot':'Market conditions'}</span><span className={styles.fixtureBadge}>{historical ? `Snapshot ${fullDate(historical.date)}` : snapshotDay ? `Snapshot ${fullDate(snapshotDay)}` : data ? referenceLabel : "Awaiting source data"}</span></div><h1>{historical ? `Reading on ${fullDate(historical.date)}` : !data ? loading?'Market conditions':'Market data unavailable.' : !hasScore?'No observations. No market call.':data.metadata.interpretation_context?.regime ?? data.interpretation.action}</h1><p>{historical?'Archived scores and evidence are kept separate from the current reading.':data && !hasScore ? 'No current component observations were returned. Stored history remains separate.' : data?.interpretation.reasoning ?? 'Current values will appear when the service returns. No demo values are substituted.'}</p></div>}
                    {!savedPreview && !(useV9TopStage && hasScore && !historical) && loadError && (v10
                        ? <V10DataNotice title="Could not refresh Market Pulse" action="Retry" onAction={reload}>{loadError} {data ? 'The previous response is retained for this same configuration.' : 'No replacement score has been inferred.'}</V10DataNotice>
                        : <div className={isEmbedded ? pulseStyles.trustNotice : styles.warning} data-state={isEmbedded ? 'error' : undefined} role="alert"><b>{loadError}</b><span>{data?'The previous response is retained for this same configuration.':'No replacement score has been inferred.'}</span>{embedded && <button type="button" className={styles.secondaryButton} onClick={reload}>Retry</button>}</div>)}
                    {!pulsePending && !savedPreview && loading && !data && <div className={styles.loadingSkeleton} role="status" aria-label="Loading current scores, evidence coverage and score history"><div><span>Composite reading</span><span className={styles.skeletonLine} /></div><div><span>Evidence coverage</span><span className={styles.skeletonLine} /></div><div><span>Score history</span><span className={styles.skeletonLine} /></div></div>}{!savedPreview && !(useV9TopStage && hasScore && !historical) && loading && data && <p className={isEmbedded ? pulseStyles.trustNotice : undefined} data-state={isEmbedded ? 'loading' : undefined} role="status">Reloading this configuration; the previous response remains visible with its original date.</p>}
                    {!v10 && useV9TopStage && (hasScore || pulsePending) && !historical && <V9PulseTicker market={market} signal={hasScore ? data : undefined} pending={pulsePending} />}
                    {useV9TopStage && (hasScore || savedPreview || pulsePending) && (
                        <div className={`${layout.v9TopStage} ${!historical ? pulseStyles.stage : ''}`} data-testid={pulsePending ? 'v9-pulse-loading' : 'v9-top-stage'} data-rewound={Boolean(historical)} data-pending={pulsePending || undefined} data-saved={Boolean(savedPreview && !historical) || undefined}>
                            {historical ? <section className={`${styles.historyBanner} ${layout.rewindBanner} ${pulseStyles.rewind}`} aria-label="Historical snapshot">
                                <div><h2>Reading on {fullDate(historical.date)}</h2>
                                    <span>{market} · {mode === 'standard' ? 'Momentum' : 'Contrarian'} · {market === 'MY' ? 'News' : 'Social'} {social ? 'on' : 'off'} · {historical.origin ?? 'Origin unavailable'}</span></div>
                                <strong><span data-testid="connected-score">{score}</span> / 100</strong>
                                <button type="button" onClick={() => {
                                    returnCurrent();
                                    requestAnimationFrame(() => chartPanel.current?.querySelector<SVGSVGElement>('[role="slider"]')?.focus({ preventScroll: true }));
                                }}>Return to latest</button>
                                {briefAction}
                            </section> : <div className={layout.v9LeftRail} id={v10 ? 'v10-market-reading' : undefined} tabIndex={v10 ? -1 : undefined}>
                                {pulsePending ? <V9PulsePendingRail v10={v10} mode={mode} upcomingEvents={embedded?.upcomingEvents} /> : savedPreview
                                    ? embedded?.renderSavedSummaryRail?.(savedPreview, loading, briefAction)
                                    : data && embedded?.renderSummaryRail?.({
                                        signal: comparisonData ?? data,
                                        referenceDate: assessmentReference,
                                        receivedAt,
                                        comparisonNotice,
                                        briefAction,
                                        onOpenDrivers: () => openTab('What changed'),
                                        onOpenToday: () => openTab('Today'),
                                        onOpenScenarios: () => openTab('Scenarios'),
                                        onReviewEvidence: () => indicatorsRef.current?.focus(),
                                    })}
                            </div>}
                            <section id={v10 ? 'v10-market-history' : undefined} className={`${styles.scorePanel} ${!historical ? pulseStyles.scorePanel : pulseStyles.replayChart}`} aria-label="Market score and history" aria-busy={pulsePending || undefined} ref={chartPanel} tabIndex={v10 ? -1 : undefined}>
                                {scorePanelBody}
                                {pulsePending ? <div className={pulseStyles.stageFoot} role="status">Loading current scores, evidence coverage and score history…</div>
                                    : !historical && data && hasScore ? <V9PulseFooter signal={data} verified={currentAccountingVerified && assessmentScore !== null} social={social} loading={loading} error={loadError} onRetry={reload} onScenarios={() => openTab('Scenarios')} v10={v10}
                                        waterfall={v10 && comparisonData && currentBrief ? pulseWaterfall(comparisonData, currentBrief) : null} />
                                    : !historical && savedPreview ? <div className={pulseStyles.stageFoot}>{v10
                                        ? `Saved score history · ${chartPoints.length} ${chartPoints.length === 1 ? 'snapshot' : 'snapshots'}`
                                        : 'Archived score history · Saved snapshot'}</div> : null}
                                {v10 && embedded && !historical && !showingBreakdown && !pulsePending && <V10MarketArchiveTools key={key}
                                    summaries={archiveData?.states ? archiveData.summaries : undefined} previewDate={preview?.date}
                                    loading={!archiveData || archiveData.loading} error={archiveData?.error ?? ''}
                                    onRequest={() => setArchiveRequested(true)} onRetry={retryArchive}
                                    onIntraday={() => openTab('Today')} onAlerts={hasScore ? () => openTab('Alerts') : undefined}
                                    onReplay={(row, outcomes) => {
                                        enterReplay({ date: row.date, value: row.score, origin: row.origin });
                                        requestAnimationFrame(() => {
                                            const target = outcomes ? document.getElementById('v10-same-score') : chartPanel.current;
                                            target?.scrollIntoView({ block: 'start' });
                                            target?.focus({ preventScroll: true });
                                        });
                                    }}>
                                    {canRewind && <ScoreHistoryTurningPointCallouts pulse v10 turningPoints={turns.turningPoints.slice(0, 1)} unavailable={turns.unavailable}
                                        onRetry={turns.retry} retrying={turns.retrying} onSelect={date => {
                                            const point = chartPoints.find(item => item.date === date);
                                            if (point) enterReplay(point);
                                        }} />}
                                </V10MarketArchiveTools>}
                            </section>
                            {historical && embedded && <div id={v10 ? 'v10-same-score' : undefined} tabIndex={v10 ? -1 : undefined}>
                                <MarketSameScoreComparison key={historical.date} point={historical} snapshot={archived} v10={v10} calibration={v10 ? data?.metadata.historical_validation : undefined}
                                    loadingSnapshot={historical.origin === 'observed' && (replay.date !== historical.date || replay.loading)}
                                    config={embedded.config} summaries={archiveData?.states ? archiveData.summaries : undefined}
                                    snapshots={archiveData?.snapshots} states={archiveData?.states}
                                    indexError={archiveData?.error ?? ''} retryIndex={retryArchive} />
                                {archivedEvidence}
                            </div>}
                        </div>
                    )}
                    {!toolbarFirst && marketSettings}
                    {!historical && !pulsePending && !hasScore && !savedPreview && embedded?.upcomingEvents}
                    {!historical && (pulsePending || savedPreview) && useV9TopStage && <V9PulseIndicatorSlots v10={v10} market={market} social={social} pending={awaitingCurrentInputs} saved={savedPreview} />}
                    {data && hasScore && !(useV9TopStage && historical) && <>
                        {historical && <div className={styles.historyBanner}><span>{fullDate(historical.date)} · {archived?.summary.origin ?? data.metadata.score_history?.find(point=>point.date===historical.date)?.origin ?? 'Origin unavailable'}</span><button onClick={returnCurrent}>Return to current ↗</button></div>}
                        {useV9TopStage ? (
                            <>
                                <div ref={indicatorsRef} tabIndex={-1} id={v10 ? 'v10-market-inputs' : undefined} className={layout.v9EvidenceRow} data-inspecting={!!selected}>
                                    <div className={layout.v9EvidenceCol}>
                                        <MarketIndicatorEvidence
                                            key={key}
                                            signal={data}
                                            inputKeys={inputKeys}
                                            configured={configured}
                                            referenceLabel={referenceLabel}
                                            freshnessReference={assessmentReference}
                                            sourceEnabled={social}
                                            seriesByKey={indicatorSeriesByKey}
                                            compactCards
                                            onReviewEvidence={v10 ? reviewEvidence : undefined}
                                            historyLoading={indicatorHistoryState.loading}
                                            onMethodology={() => { document.getElementById('market-assessment-methodology')?.setAttribute('open', ''); document.getElementById('market-assessment-methodology')?.focus(); }}
                                            neutralFallbackScore={currentAccountingVerified ? data.metadata.coverage_adjustment?.neutral_baseline : undefined}
                                            onSelect={openIndicator}
                                        />
                                        {archiveDetails}
                                    </div>
                                    {selected && <aside className={`${styles.rail} ${layout.inspector} ${layout.desktopInspector} ${pulseStyles.inspector}`} ref={rail} tabIndex={-1} id="indicator-inspector" aria-label="Selected indicator">{inspector}</aside>}
                                </div>
                                <div className={pulseStyles.contextPair}>
                                    <V9PulseContext signal={data} onExplore={() => openTab('Context')} />
                                    <aside className={`${layout.v9HeadlinesRail} ${pulseStyles.headlines}`} aria-label="Market headlines">
                                        <div className={layout.v9HeadlinesHead}>
                                            <h2>What is moving {market === 'MY' ? 'Malaysia · Bursa' : 'US markets'}</h2>
                                            {usNews?.headline_sentiment_score == null && <div><MarketUnscored /></div>}
                                            <button type="button" className={styles.textButton} onClick={embedded?.onOpenBrief}>All headlines →</button>
                                        </div>
                                        {usNews?.headline_sentiment_score !== undefined && (
                                            <p className={layout.v9NewsSentiment}>
                                                {usNews.headline_sentiment_score === null
                                                    ? 'News sentiment unavailable. No verified headlines in the last 24 hours.'
                                                    : <><strong>News sentiment {usNews.headline_sentiment_score}/100</strong>
                                                        {' · '}{usNews.within_24h_count} {usNews.within_24h_count === 1 ? 'headline' : 'headlines'} in 24h
                                                        {' · '}50 is neutral. Excluded from the market score.</>}
                                            </p>
                                        )}
                                        {briefNews.length > 0 ? (
                                            <div className={layout.v9HeadlinesList}>
                                                {briefNews.map((article, idx) => {
                                                    const safeHref = article.link;
                                                    return (
                                                        <article key={`${article.title}-${idx}`} className={layout.v9HeadlineItem}>
                                                            <div className={layout.v9HeadlineTitle}>
                                                                {safeHref ? (
                                                                    <a href={safeHref} target="_blank" rel="noreferrer">{article.title}</a>
                                                                ) : (
                                                                    <span>{article.title}</span>
                                                                )}
                                                            </div>
                                                            <div className={layout.v9HeadlineMeta}>
                                                                <span><b>{article.source}</b>{article.pubDate && Number.isFinite(Date.parse(article.pubDate)) && <> · <time dateTime={article.pubDate}>{fullDate(article.pubDate)}</time></>}</span>
                                                                {safeHref ? <a className={styles.textButton} href={safeHref} target="_blank" rel="noreferrer">Read →</a> : <span className={styles.muted}>Context</span>}
                                                            </div>
                                                        </article>
                                                    );
                                                })}
                                            </div>
                                        ) : (
                                            <p className={layout.v9HeadlinesEmpty}>
                                                No recent market headlines returned for this snapshot.
                                            </p>
                                        )}
                                    </aside>
                                </div>
                                <div className={pulseStyles.contextPair}>
                                    {embedded?.renderBelowTopStage?.({ assessmentScore, onOpenContext: () => openTab('Context') })}
                                    {embedded?.renderSecondaryRail?.()}
                                </div>
                                {investigationSection && <div className={layout.v9InvestigationSlot}>{investigationSection}</div>}
                                {outcomeSection}
                            </>
                        ) : (
                            <>
                                {!historical && <MarketV81Hero signal={comparisonData ?? data} snapshotDate={snapshotDate} receivedAt={receivedAt} tierClass={tierClasses[data.tier]} onEvidence={reviewEvidence} onDrivers={()=>openTab('What changed')} onSelect={openIndicator} sourceEnabled={embedded ? social : undefined} advanced={advanced} comparisonNotice={comparisonNotice} recordedModelVersion={modelComparison ? modelComparison.current : undefined} />}
                                <div className={layout.analysisGrid}>
                                    <section className={`${styles.scorePanel} ${layout.history}`} aria-label="Market score and history">
                                        {scorePanelBody}
                                    </section>
                                    {historical ? archivedEvidence : <div ref={indicatorsRef} tabIndex={-1} className={layout.evidenceSlot} data-inspecting={!!selected}>
                                        <div className={layout.evidenceList}>
                                            <MarketIndicatorEvidence key={key} signal={data} inputKeys={inputKeys} configured={configured} freshnessReference={assessmentReference} referenceLabel={referenceLabel} sourceEnabled={social} onSelect={openIndicator} />
                                        </div>
                                        {selected && <aside className={`${styles.rail} ${layout.inspector} ${layout.desktopInspector}`} ref={rail} tabIndex={-1} id="indicator-inspector" aria-label="Selected indicator">{inspector}</aside>}
                                        {archiveDetails}
                                    </div>}
                                    {!historical && <MarketContextSummary signal={data} onExplore={()=>openTab('Context')} />}
                                </div>
                            </>
                        )}
                        {!historical && <>
                            {!useV9TopStage && isEmbedded && (data.metadata.articles?.length ?? 0) > 0 && (
                                <section className={styles.panel} aria-label="Market headlines">
                                    <div className={styles.sectionHeading}>
                                        <div>
                                            <span className={styles.eyebrow}>Market headlines · Context (not scored)</span>
                                            <h2>What is moving {market === 'MY' ? 'Malaysia · Bursa' : 'US markets'}</h2>
                                        </div>
                                    </div>
                                    <div className={styles.contextList}>
                                        {(data.metadata.articles ?? []).slice(0, 5).map((article, idx) => {
                                            let safeHref: string | null = null;
                                            if (article.url) {
                                                try {
                                                    const parsed = new URL(article.url);
                                                    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') safeHref = parsed.toString();
                                                } catch { safeHref = null; }
                                            }
                                            return (
                                                <div key={`${article.title}-${idx}`} className={styles.evidenceButton}>
                                                    <span>
                                                        <b>{article.title}</b>
                                                        <small>{article.source}{article.pubDate ? ` · ${fullDate(article.pubDate)}` : ''}</small>
                                                    </span>
                                                    {safeHref ? <a className={styles.textButton} href={safeHref} target="_blank" rel="noreferrer">Read →</a> : <span className={styles.muted}>Context</span>}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </section>
                            )}
                            {!useV9TopStage && outcomeSection}
                            {!noSavedForMarket && (
                                <MarketV8Exposure key={market} signal={data} researchHref={embedded ? researchHref : undefined} savedWorkspace={embedded?.exposureWorkspace} pulse={isEmbedded} />
                            )}
                            {(!isEmbedded || market === 'US') ? (
                                <nav className={`${layout.researchLinks}${isEmbedded ? ` ${pulseStyles.researchLinks}` : ''}`} aria-label={isV9Rail ? 'Search stocks in Research' : 'Find stocks in Research'}>
                                    <div>
                                        <b>{noSavedForMarket ? 'Next: from market to stocks' : 'From market to stocks'}</b>
                                        <span>
                                            {noSavedForMarket
                                                ? `Save a ticker in Research to see driver connections, or browse screens.${market === 'MY' ? ' The trend scan covers US stocks only.' : ''}`
                                                : `US large caps with sustained momentum, a rule-based shortlist, and upcoming earnings.${market === 'MY' ? ' The trend scan covers US stocks only.' : ''}`}
                                        </span>
                                    </div>
                                    {noSavedForMarket && <a href={researchHref()}>Open Research →</a>}
                                    <a href={discoverHref('trending', 'US')}>Trending · Top 20 →</a>
                                    <a href={discoverHref('picker', 'US')}>Stock Picker →</a>
                                    <a href={discoverHref('calendar', market)}>Earnings calendar →</a>
                                </nav>
                            ) : (
                                <nav className={`${layout.researchLinks} ${pulseStyles.researchLinks}`} aria-label={isV9Rail ? 'Search stocks in Research' : 'Find stocks in Research'}>
                                    <div>
                                        <b>{noSavedForMarket ? 'Next: from market to stocks' : 'From market to stocks'}</b>
                                        <span>
                                            {noSavedForMarket
                                                ? 'Save a ticker in Research to see driver connections, or inspect Bursa Malaysia stocks.'
                                                : 'Inspect Bursa Malaysia stocks in Research or check upcoming market events.'}
                                        </span>
                                    </div>
                                    {noSavedForMarket && <a href={researchHref()}>Open Research →</a>}
                                    <a href={researchHref('1155')}>Inspect Bursa stocks →</a>
                                    <a href={discoverHref('calendar', 'MY')}>Calendar →</a>
                                </nav>
                            )}
                            <details id={useV9TopStage ? 'market-assessment-methodology' : undefined} tabIndex={useV9TopStage ? -1 : undefined} className={`${layout.readingDetails}${isEmbedded ? ` ${pulseStyles.methodology}` : ''}`}><summary>How to read this assessment · methodology and limits</summary><div><MarketCurrentAssessment signal={comparisonData ?? data} date={assessmentReference} onSelect={openIndicator} showLeadingEvidence={false} /><MarketCoverageNotices signal={data} inputKeys={inputKeys} date={assessmentReference} sourceEnabled={social} onReview={reviewEvidence} /></div></details>
                            {useV9TopStage && <V9PulseProvenance signal={data} />}
                        </>}
                    </>}
                    {!savedPreview && data && !hasScore && <section className={styles.empty}><h2>No usable observations returned.</h2><p>The service supplied no current components. A neutral placeholder is not shown as market evidence.</p>{hasHistoryViews ? chart : history.length>0&&<><h3>Stored history only</h3><MarketChart points={history} sourced name="Stored score history"/><details><summary>Stored score records</summary><table className={styles.zoneTable}><thead><tr><th>Date</th><th>Score</th></tr></thead><tbody>{history.map(point=><tr key={point.date}><td>{fullDate(point.date)}</td><td>{point.value}</td></tr>)}</tbody></table></details></>}</section>}
                    {(!savedPreview || requestedTab === 'Today') && !(useV9TopStage && data && hasScore) && investigationSection}
                </div>

            </MarketContent>
            {!embedded && <>{/* The optional install offer docks here instead of floating over the page. */}<div id="signal-install-slot" /><footer className={styles.footer}><span>Market conditions · dated evidence</span><details><summary>Data scope & limitations</summary><p>Scores, raw inputs, context and calibration come from the existing service. Provider availability and old source dates are not repaired in the UI. Historical reconstructed records remain labelled; mini-charts use bounded archived snapshots. The existing service manages its own cache and snapshot storage. Scenarios are local assumptions. Research uses existing saved records.</p><a className={styles.textButton} href="/main-v8?demo=1">Open representative demo →</a></details><WorkspaceNavigation placement="footer" context={{ market, mode, enableSocial: String(social) }} /></footer></>}
        </div>
        <dialog className={`${styles.mobileInspector}${isEmbedded ? ` ${pulseStyles.inspector}` : ''}`} ref={modal} onCancel={event=>{event.preventDefault();closeInspector();}} onKeyDown={event=>{
            if(event.key!=='Tab')return;
            const controls=Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')).filter(el=>el.getClientRects().length&&!el.hasAttribute('disabled'));
            const first=controls[0],last=controls.at(-1);
            if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
            else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
        }} aria-label="Indicator detail"><div className={styles.mobileInspectorTop}><button onClick={closeInspector}>← Back to Market</button><span>Service-supplied evidence</span></div>{inspector}</dialog>
      </div>
    </>;
}
