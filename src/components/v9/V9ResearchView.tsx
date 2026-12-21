'use client';

import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { OwnerAccessNotice } from '@/components/OwnerAccessNotice';
import { ChartProvenance } from '@/components/ResearchChartProvenance';
import type { ResearchThemeV6 } from '@/components/v6/research-v6';
import { ResearchFilingsV8 } from '@/components/shared/ResearchFilings';
import { ResearchPeersV8 } from '@/components/shared/ResearchPeers';
import { FirstVisitCallout, useFirstVisit } from '@/components/shared/FirstVisit';
import { ownerUnlockHref } from '@/lib/owner-access-client';
import type { AcceptedResearchEvidence, ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { SignalConfig } from '@/lib/signal-config';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { verifiedResearchInstrument } from '@/lib/research/instrument-classification';
import { GuestWorkspaceConflictError } from '@/lib/research/guest-workspace';
import type { DecisionPacket } from '@/lib/research/decision-packet';
import { dueReviewReasons } from '@/lib/research/due-review';
import { researchOverlaySymbols } from '@/lib/research/peer-suggestions';
import { isSecAccessionNumber } from '@/lib/research/sec-filing-selection';
import { planInvalidationRuleDraft } from '@/lib/research/structured-triggers';
import { toYahooSymbol } from '@/lib/research/yahoo-research';
import { useReviewDay } from '@/lib/research/use-review-day';
import { useListingEarnings } from '@/lib/research/use-listing-earnings';
import { readResearchChart } from '@/components/shared/read-research-chart';
import { readResearchSnapshot } from '@/components/shared/read-research-snapshot';
import { useV9PeerCharts } from './useV9PeerCharts';
import { useV9PeerSuggestions } from './useV9PeerSuggestions';
import { useV9OwnerResearch } from './useV9OwnerResearch';
import type { V9GuestDrafts } from './useV9GuestDrafts';
import { V9GuestResearchRecovery } from './V9GuestResearchRecovery';
import { V9DecisionPacketExport } from './V9DecisionPacketExport';
import type { V9ResearchDetail } from './V9ResearchDetails';
import { V9DueComparison, V9ResearchDecisionTimeline, V9ReviewPanel } from './V9ResearchReview';
import { V9Navigation } from './v9-navigation';
import { V9ResearchOverview, V9SecurityHeading } from './V9ResearchOverview';
import { ResearchLoadingBody, ResearchLoadingPanel, ResearchLoadingStatus, V9ResearchOverviewLoading } from './V9ResearchLoading';
import { V9ResearchPriceChart } from './V9ResearchPriceChart';
import { V9ResearchThesis } from './V9ResearchThesis';
import type { ChartRange } from './V9PriceChartPlot';
import styles from './v9-workspace.module.css';
import researchStyles from './v9-research.module.css';

const FilingEvidence = dynamic(() => import('./V9FilingEvidence').then(module => module.V9FilingEvidence), {
    loading: () => <ResearchLoadingBody label="Loading cited evidence…" />,
});
const StructuredTriggerEditor = dynamic(() => import('@/components/v6/StructuredTriggerEditorV6').then(module => module.StructuredTriggerEditorV6), {
    loading: () => <ResearchLoadingBody label="Loading monitoring rules…" />,
});
const ResearchDetails = dynamic(() => import('./V9ResearchDetails').then(module => module.V9ResearchDetails), {
    loading: () => <ResearchLoadingPanel label="Loading research tools…" />,
});
const ResearchCompare = dynamic(() => import('./V9ResearchCompare').then(module => module.V9ResearchCompare), {
    loading: () => <><h2>Compare stocks</h2><ResearchLoadingBody label="Loading stock comparison…" /></>,
});

const readingPanels = [ ['overview', 'Overview'], ['technicals', 'Technicals'], ['financials', 'Financials & valuation'], ['filings', 'Filings'], ['peers', 'Peers'], ['compare', 'Compare'] ] as const;
const ownerPanels = [ ['review', 'Review'], ['evidence', 'Cited evidence'], ['monitoring', 'Monitoring rules'] ] as const;
const ownerPreview = {
    review: 'Record your thesis and decisions, and schedule your next review.',
    evidence: 'Save cited filings and excerpts alongside your research.',
    monitoring: 'Set conditions to check when you scan your saved stocks for alerts.',
};
const panels = [...readingPanels.map(([id]) => id), 'valuation', 'sources', ...ownerPanels.map(([id]) => id)] as const;
const detailPanels = ['technicals', 'financials', 'valuation', 'sources'] as const satisfies readonly V9ResearchDetail[];

function compareListing(value: string | null): { readonly market: ResearchMarket; readonly symbol: string } | undefined {
    const [market, symbol, extra] = value?.split(':', 3) ?? [];
    if ((market === 'US' || market === 'MY') && symbol && extra === undefined && /^[A-Z0-9.-]{1,20}$/.test(symbol)) {
        return { market, symbol };
    }
}

const defaultTickers: readonly { symbol: string; market: ResearchMarket }[] = [
    { symbol: 'AAPL', market: 'US' },
    { symbol: 'MSFT', market: 'US' },
    { symbol: 'NVDA', market: 'US' },
    { symbol: '1155', market: 'MY' },
    { symbol: '1295', market: 'MY' },
    { symbol: '5347', market: 'MY' },
];

export function V9ResearchView({
    symbol,
    market,
    records,
    workspace,
    workspaceUnavailable,
    guestDrafts,
    theme,
    marketMode,
    enableSocial,
    packetHistory,
    stagedEvidence,
    onClearStagedEvidence,
    onSelectStock,
    onSavedGuest,
    onSavedOwner,
}: {
    readonly symbol: string;
    readonly market: ResearchMarket;
    readonly records: readonly ResearchRecord[] | null;
    readonly workspace: 'checking' | 'guest' | 'owner';
    readonly workspaceUnavailable: boolean;
    readonly guestDrafts: V9GuestDrafts;
    readonly theme: ResearchThemeV6;
    readonly marketMode: SignalConfig['mode'];
    readonly enableSocial: boolean;
    readonly packetHistory: Readonly<Record<'guest' | 'owner', Map<string, DecisionPacket>>>;
    readonly stagedEvidence: AcceptedResearchEvidence | null;
    readonly onClearStagedEvidence: () => void;
    readonly onSelectStock: (symbol: string, market: ResearchMarket) => void;
    readonly onSavedGuest: () => void;
    readonly onSavedOwner: (record: ResearchRecord) => void;
}) {
    const v9Href = useContext(V9Navigation)!;
    const searchParams = useSearchParams();
    const owner = workspace === 'owner';
    const writer = useV9OwnerResearch(owner, onSavedOwner);
    const tour = useFirstVisit();
    const showTour = searchParams.get('tour') === '1';
    const panel = panels.find(id => id === searchParams.get('tab')) ?? 'overview';
    const detail = detailPanels.find(value => value === panel);
    const activeReadingPanel = panel === 'valuation' ? 'financials' : panel;
    const overlayParam = searchParams.get('overlay');
    const selectedPeers = useMemo(() => researchOverlaySymbols(overlayParam, market, symbol), [market, overlayParam, symbol]);
    const compareFirst = compareListing(searchParams.get('compareFirst'));
    const comparePeer = compareListing(searchParams.get('comparePeer'));
    const panelHref = (tab: typeof panel, overlays = selectedPeers) => v9Href('research', {
        ticker: symbol, market, ...(tab === 'overview' ? {} : { tab }), ...(showTour ? { tour: '1' } : {}),
        ...(overlays.length ? { overlay: overlays.join(',') } : {}),
        ...(compareFirst ? { compareFirst: `${compareFirst.market}:${compareFirst.symbol}` } : {}),
        ...(comparePeer ? { comparePeer: `${comparePeer.market}:${comparePeer.symbol}` } : {}),
    });
    const filingParam = panel === 'evidence' && market === 'US' ? searchParams.get('filing') : null;
    const filingAccession = isSecAccessionNumber(filingParam) ? filingParam : null;
    const filingHref = (filing: string) => v9Href('research', { ticker: symbol, market, tab: 'evidence', filing });
    const [range, setRange] = useState<ChartRange>('3M');
    const [snapshot, setSnapshot] = useState<ResearchSnapshot | null>(null);
    const [assessmentTime, setAssessmentTime] = useState(0);
    const instrument = verifiedResearchInstrument(snapshot?.quote, assessmentTime);
    const equity = instrument === 'EQUITY';
    const earnings = useListingEarnings(panel === 'overview' && equity ? symbol : null, market);
    const [extendedChart, setExtendedChart] = useState<ResearchSnapshot['chart'] | null>(null);
    const [historyError, setHistoryError] = useState(false);
    const [historyAttempt, setHistoryAttempt] = useState(0);
    const [loading, setLoading] = useState(true);
    const [attempt, setAttempt] = useState(0);
    const [error, setError] = useState('');
    const [saveStatus, setSaveStatus] = useState('');
    const [saveError, setSaveError] = useState('');
    const [conflictingNote, setConflictingNote] = useState<string | null>(null);

    const noteRecords = workspace === 'guest' ? guestDrafts.records ?? records : records;
    const savedRecord = useMemo(
        () => (noteRecords ?? []).find(r => r.symbol.toUpperCase() === symbol.toUpperCase() && r.market === market) ?? null,
        [market, noteRecords, symbol],
    );
    const savedNote = savedRecord?.notes ?? null;
    const draftKey = `${market}:${symbol}`;
    const activeDraft = guestDrafts.drafts[draftKey];
    const noteDraft = activeDraft?.text ?? savedNote ?? '';
    const dirtyNote = !!activeDraft && activeDraft.text !== activeDraft.expectedNote;
    const saving = !!guestDrafts.saving[draftKey];

    useEffect(() => {
        const controller = new AbortController();
        readResearchSnapshot(symbol, market, controller.signal)
            .then(result => {
                if (controller.signal.aborted) return;
                setAssessmentTime(Date.now());
                // Keep the old chart during the request. A new snapshot needs matching history.
                setExtendedChart(null);
                setHistoryError(false);
                setSnapshot(previous => {
                    if (!previous) return result;
                    const previousTime = Date.parse(previous.fetchedAt);
                    const nextTime = Date.parse(result.fetchedAt);
                    return Number.isFinite(previousTime) && (!Number.isFinite(nextTime) || nextTime < previousTime) ? previous : result;
                });
            })
            .catch(cause => {
                if (!controller.signal.aborted) {
                    setError(cause instanceof Error ? cause.message : 'Security research could not be loaded.');
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [symbol, market, attempt]);

    useEffect(() => {
        if (panel !== 'overview' || range !== '5Y' || extendedChart !== null || historyError || !snapshot || loading) return;
        const controller = new AbortController();
        readResearchChart(symbol, market, controller.signal)
            .then(chart => { if (!controller.signal.aborted) setExtendedChart(chart); })
            .catch(() => { if (!controller.signal.aborted) setHistoryError(true); });
        return () => controller.abort();
    }, [extendedChart, historyAttempt, historyError, loading, market, panel, range, snapshot, symbol]);

    const pills = useMemo(() => {
        const seen = new Set<string>();
        const list: { symbol: string; market: ResearchMarket }[] = [];
        for (const r of (records ?? []).slice(0, 8)) {
            const key = `${r.market}:${r.symbol.toUpperCase()}`;
            if (!seen.has(key)) { seen.add(key); list.push({ symbol: r.symbol.toUpperCase(), market: r.market }); }
        }
        for (const item of defaultTickers) {
            const key = `${item.market}:${item.symbol}`;
            if (!seen.has(key) && list.length < 8) { seen.add(key); list.push(item); }
        }
        return list;
    }, [records]);

    const livePrice = snapshot?.quote.price ?? null;
    const ready = !loading && !error && livePrice !== null && Number.isFinite(livePrice) && livePrice > 0;

    function editNote(text: string) {
        guestDrafts.edit(symbol, market, text, savedNote);
        setSaveError('');
        setSaveStatus('');
        if (!activeDraft || text === activeDraft.expectedNote) setConflictingNote(null);
    }

    async function handleSaveNote() {
        if (workspace !== 'guest' || saving || !snapshot) return;
        setSaveError('');
        setSaveStatus('');
        setConflictingNote(null);
        const tourAtSave = showTour && ready && tour.progress?.state?.stage === 'save' ? tour.progress.state : null;
        try {
            const saved = await guestDrafts.save(symbol, market, snapshot.quote.name || symbol, savedNote);
            if (!saved) return;
            onSavedGuest();
            setSaveStatus('Saved locally in this browser.');
            if (tourAtSave) await tour.advance(tourAtSave, 'complete');
        } catch (cause) {
            if (cause instanceof GuestWorkspaceConflictError) setConflictingNote(cause.currentRecord.notes);
            else setSaveError(cause instanceof Error ? cause.message : 'Could not save guest note.');
        }
    }

    async function keepNoteDraft() {
        if (conflictingNote === null) return;
        setSaveError('');
        try {
            await guestDrafts.keepDraft(symbol, market, conflictingNote);
            setConflictingNote(null);
        } catch (cause) {
            if (cause instanceof GuestWorkspaceConflictError) setConflictingNote(cause.currentRecord.notes);
            else setSaveError(cause instanceof Error ? cause.message : 'Could not keep your draft.');
        }
    }

    async function discardNote() {
        if (!window.confirm('Discard these unsaved changes? Your saved note will stay as it is.')) return;
        try {
            await guestDrafts.discardActive(symbol, market);
            setSaveError('');
            setSaveStatus('');
            setConflictingNote(null);
        } catch (cause) { setSaveError(cause instanceof Error ? cause.message : 'Could not discard this draft.'); }
    }

    async function saveOwnerStock(verifiedIssuer?: string) {
        if (!owner || savedRecord || !records || (!snapshot && !verifiedIssuer)) return;
        const tourAtSave = showTour && ready && tour.progress?.state?.stage === 'save' ? tour.progress.state : null;
        const saved = await writer.create({ symbol, market, companyName: snapshot?.quote.name || verifiedIssuer || symbol, saveOnly: true });
        if (saved && tourAtSave) await tour.advance(tourAtSave, 'complete');
    }

    function retryReading() {
        if (loading) return;
        setError('');
        setLoading(true);
        setAttempt(value => value + 1);
    }

    const initialError = snapshot ? '' : error;
    const initialLoading = loading && !snapshot;
    const peers = useV9PeerSuggestions(noteRecords, market, symbol, snapshot, !initialError && (panel === 'overview' || panel === 'peers'));
    const displayedChart = range === '5Y' && extendedChart ? extendedChart : snapshot?.chart;
    const chartPoints = displayedChart?.points ?? [];
    const peerCharts = useV9PeerCharts(market, selectedPeers, !initialError && panel === 'overview' && chartPoints.length > 1);
    const chartSuggestions = [...new Map([...peers.suggested.slice(0, 4), ...selectedPeers]
        .map(peer => [toYahooSymbol(peer, market), peer])).values()];
    const setChartOverlays = (next: readonly string[]) => {
        for (const peer of selectedPeers) {
            if (!next.includes(peer)) peerCharts.clearError(peer);
        }
        window.history.replaceState(null, '', panelHref('overview', next));
    };
    const peerOverlayHref = (peer: string) => selectedPeers.includes(peer)
        ? panelHref('peers', selectedPeers.filter(item => item !== peer))
        : `${panelHref('overview', [...selectedPeers.slice(-1), peer])}#research-price-chart`;

    const ownerRecord = owner ? savedRecord : null;
    const tabStrip = useRef<HTMLElement>(null);
    useEffect(() => {
        const strip = tabStrip.current;
        const selected = strip?.querySelector('[aria-current="page"]');
        if (!strip || !selected) return;
        const bounds = strip.getBoundingClientRect();
        const tab = selected.getBoundingClientRect();
        if (tab.left < bounds.left) strip.scrollLeft += tab.left - bounds.left;
        else if (tab.right > bounds.right) strip.scrollLeft += tab.right - bounds.right;
    }, [activeReadingPanel, equity, ownerRecord, snapshot]);
    const ownerPanel = ownerPanels.some(([id]) => id === panel);
    const todayUtc = useReviewDay();
    const latestSession = displayedChart?.provenance?.regularSession;
    const provisionalDay = latestSession ? (latestSession.confirmedAt ? undefined : latestSession.date)
        : chartPoints.at(-1)?.time === todayUtc ? todayUtc : undefined;
    const [dismissedDueVisit, setDismissedDueVisit] = useState<string | null>(null);
    const dueReasons = useMemo(
        () => (ownerRecord ? dueReviewReasons(ownerRecord, todayUtc) : []),
        [ownerRecord, todayUtc],
    );
    const dueVisitKey = ownerRecord ? `${ownerRecord.revision}:${dueReasons.map(r => `${r.kind}:${r.date}`).join(',')}` : '';
    const showDueReview = panel === 'overview' && !!ownerRecord && dueReasons.length > 0 && dismissedDueVisit !== dueVisitKey;

    return (
        <div className={researchStyles.page}>
            <V9SecurityHeading symbol={symbol} market={market} snapshot={snapshot} instrument={instrument} earnings={panel === 'overview' ? earnings : null}
                sourcesHref={panelHref('sources')} watchlistHref={v9Href('research', { market, tab: 'watchlist' })}
                loading={loading} refreshError={snapshot ? error : ''}
                onRefresh={panel === 'overview' || detail || panel === 'compare' || panel === 'peers' ? retryReading : undefined}
                tourSave={showTour && panel === 'overview' && workspace === 'guest' && !savedRecord && ready && (
                    <button type="button" className={styles.ghostBtn} disabled={saving} onClick={handleSaveNote}>Save stock</button>
                )} />
            <div className={researchStyles.quickTickers} role="group" aria-label="Quick tickers">
                {pills.map(item => (
                    <button
                        key={`${item.market}:${item.symbol}`}
                        type="button"
                        className={styles.quickPill}
                        aria-pressed={item.symbol === symbol.toUpperCase() && item.market === market}
                        onClick={() => onSelectStock(item.symbol, item.market)}
                    >
                        {item.market} {item.symbol}
                    </button>
                ))}
            </div>

            <nav ref={tabStrip} className={researchStyles.tabs} aria-label={equity ? 'Company research' : 'Security research'}>
                {[...readingPanels, ...(ownerRecord ? ownerPanels : [])].map(([id, label]) => {
                    if (id === 'financials' && snapshot && !equity) return <Link key="sources" href={panelHref('sources')} aria-current={panel === 'sources' ? 'page' : undefined}>Sources &amp; coverage</Link>;
                    return <Link key={id} href={panelHref(id)} aria-current={activeReadingPanel === id ? 'page' : undefined}>{label}</Link>;
                })}
            </nav>

            {showTour && <FirstVisitCallout tour={tour} surface="research" ready={ready} saved={!!savedRecord}
                marketHref={v9Href('market', { market, tour: '1' })} researchHref={panelHref('overview')} />}
            {workspace === 'guest' && <V9GuestResearchRecovery drafts={guestDrafts} onOpen={onSelectStock} />}
            {initialError && (panel === 'overview' || panel === 'peers') && (
                <div className={styles.card} role="alert">
                    <strong>Could not load {symbol} ({market})</strong>
                    <p style={{ margin: '6px 0 12px', color: 'var(--muted)' }}>{initialError}</p>
                    <button type="button" className={styles.ghostBtn} onClick={retryReading}>Retry research data</button>
                </div>
            )}

            {panel === 'filings' && <div className={`${styles.card} ${researchStyles.detail} ${researchStyles.dataPanel} ${researchStyles.filings}`}>
                <ResearchFilingsV8 symbol={symbol} market={market} record={ownerRecord ?? undefined}
                    reviewContext={{ access: workspaceUnavailable ? 'unavailable' : workspace, todayUtc }}
                    citationAction={workspace === 'checking' || (owner && !records) ? undefined : accession => workspace === 'guest'
                        ? { href: ownerUnlockHref(filingHref(accession)), label: 'Unlock to cite' }
                        : { href: filingHref(accession), label: ownerRecord ? 'Cite this filing' : 'Save stock to cite' }} />
            </div>}
            {panel === 'peers' && initialLoading && <ResearchLoadingPanel title="Peers" label="Loading peer context…" />}
            {panel === 'peers' && !initialLoading && !initialError && <div className={`${styles.card} ${researchStyles.detail}`}><ResearchPeersV8 symbol={symbol} market={market} snapshot={snapshot} saved={noteRecords ?? []}
                suggestions={peers.suggested} defaultPeers={peers.pending || !snapshot ? [] : peers.saved} classificationCoverage={peers.coverage} matches={peers.matches}
                overlaidPeers={selectedPeers} overlayHref={peerOverlayHref} onOpen={onSelectStock} /></div>}
            {panel === 'compare' && <div className={`${styles.card} ${researchStyles.detail} ${researchStyles.dataPanel}`} data-research-panel="compare">
                <ResearchCompare records={noteRecords} subject={{ symbol, market, snapshot, instrument, loading: initialLoading, error: initialError, onRetry: retryReading }}
                    suggestions={peers.suggested} firstChoice={compareFirst} peerChoice={comparePeer} overviewHref={panelHref('overview')} />
            </div>}
            {detail && <ResearchDetails key={detail} detail={detail} symbol={symbol} market={market} snapshot={snapshot} instrument={instrument} ownerRecord={ownerRecord}
                loading={initialLoading} error={initialError} href={panelHref} onRetry={retryReading} />}

            {ownerPanel && !workspaceUnavailable && (workspace === 'checking' || (owner && !records)) && <ResearchLoadingPanel
                title={ownerPanels.find(([id]) => id === panel)?.[1]} label="Loading saved research…" />}
            {ownerPanel && workspace === 'guest' && <div className={styles.card}>
                {ownerPanels.filter(([id]) => id === panel).map(([id, label]) => <div key={id}>
                    <h2>{label}</h2><p>{ownerPreview[id]} Unlock your owner workspace to use this tool.</p>
                </div>)}
                <Link className={styles.ghostBtn} href={ownerUnlockHref(filingAccession ? filingHref(filingAccession) : panelHref(panel))}>Unlock Signal</Link>
            </div>}
            {ownerPanel && owner && records && !ownerRecord && !filingAccession && <div className={styles.card}>
                <p>Save {symbol} ({market}) to your watchlist to use this tool.</p>
                <Link className={styles.ghostBtn} href={panelHref('overview')}>Open {symbol} overview</Link>
            </div>}
            {ownerRecord && panel === 'review' && (
                <>
                    <div className={`${styles.card} ${researchStyles.detail} ${researchStyles.dataPanel} ${researchStyles.journal}`}>
                        {initialLoading ? <ResearchLoadingBody label={`Loading ${symbol} research…`} /> : <V9ReviewPanel record={ownerRecord} snapshot={snapshot} theme={theme} writer={writer} stagedEvidence={stagedEvidence} onClearStagedEvidence={onClearStagedEvidence} />}
                    </div>
                    <V9ResearchDecisionTimeline record={ownerRecord} />
                </>
            )}
            {panel === 'evidence' && (ownerRecord || (owner && records && filingAccession)) && <div className={`${styles.card} ${researchStyles.detail}`}>
                <FilingEvidence key={filingAccession ?? 'manual'} record={ownerRecord} symbol={symbol} accession={filingAccession}
                    filingsHref={panelHref('filings')} evidenceHref={panelHref('evidence')} onSaveStock={saveOwnerStock} theme={theme}
                    saving={writer.saving} saveError={writer.error} onSave={writer.save} onOpen={() => onSelectStock(symbol, market)} />
                {writer.accessIssue && <OwnerAccessNotice issue={writer.accessIssue} resource={ownerRecord ? 'Cited evidence' : 'Saved research'} preserveDraft={!!ownerRecord} saveLabel="Save citations" />}
            </div>}
            {ownerRecord && panel === 'monitoring' && <div className={`${styles.card} ${researchStyles.detail} ${researchStyles.dataPanel}`} data-research-panel="monitoring">
                <div className={researchStyles.detailHeader}><h2>Monitoring rules for {symbol} · {market}</h2></div>
                <StructuredTriggerEditor value={ownerRecord.monitoringRules.structuredTriggers}
                    planDraft={planInvalidationRuleDraft(ownerRecord.positionPlan, snapshot?.quote.currency)}
                    saving={writer.saving} saveError={writer.error} theme={theme}
                    onSave={structuredTriggers => writer.save({ ...ownerRecord, monitoringRules: { ...ownerRecord.monitoringRules, structuredTriggers } }, 'settings')} />
                {writer.accessIssue && <OwnerAccessNotice issue={writer.accessIssue} resource="Monitoring rules" preserveDraft />}
            </div>}

            {panel === 'overview' && initialLoading && <V9ResearchOverviewLoading />}

            {panel === 'overview' && snapshot && (
                <>
                    {showDueReview && ownerRecord && (
                        <V9DueComparison record={ownerRecord} snapshot={snapshot}
                            title={dueReasons.some(r => r.date < todayUtc) ? 'Review overdue · Then vs now' : 'Review due today · Then vs now'}
                            detail={dueReasons.map(r => r.kind === 'scheduled' ? `Scheduled ${r.date} UTC` : `Age deadline passed ${r.date} UTC`).join(' · ')}
                            actions={<>
                                <Link className={styles.primaryBtn} href={panelHref('review')}>Start review →</Link>
                                <button type="button" className={styles.ghostBtn} onClick={() => setDismissedDueVisit(dueVisitKey)}>Later</button>
                            </>} />
                    )}
                    <V9ResearchOverview
                        snapshot={snapshot}
                        splitChart={extendedChart ?? snapshot.chart}
                        workspace={workspace}
                        instrument={instrument}
                        assessmentTime={assessmentTime}
                        earnings={earnings}
                        ownerRecord={ownerRecord}
                        panelHref={panelHref}
                        chart={<>
                            <V9ResearchPriceChart
                                symbol={snapshot.symbol}
                                points={chartPoints}
                                provisionalDay={provisionalDay}
                                currency={displayedChart?.provenance ? displayedChart.provenance.currency : snapshot.quote.currency}
                                range={range}
                                loadingHistory={range === '5Y' && extendedChart === null && !historyError}
                                reviewHistory={ownerRecord?.reviewHistory}
                                peerSuggestions={chartSuggestions}
                                peerMatches={peers.matches}
                                peerCharts={peerCharts.charts}
                                selectedPeers={selectedPeers}
                                onOverlayChange={setChartOverlays}
                                onRangeChange={next => { if (next !== range) setHistoryError(false); setRange(next); }}
                            />
                            <ChartProvenance provenance={displayedChart?.provenance} className={researchStyles.provenance} />
                            {range === '5Y' && extendedChart === null && (historyError
                                ? <div role="alert"><p>Five-year history is unavailable.{snapshot.chart.points.length > 0 ? ' Showing the daily closes supplied with the snapshot.' : ''}</p>
                                    <button type="button" className={styles.ghostBtn} onClick={() => { setHistoryError(false); setHistoryAttempt(value => value + 1); }}>Retry chart history</button></div>
                                : chartPoints.length > 1
                                    ? <p className={researchStyles.provenance} role="status">Loading five-year history. Showing available closes.</p>
                                    : <ResearchLoadingStatus>Loading five-year history…</ResearchLoadingStatus>)}
                        </>}
                    >
                        <V9ResearchThesis
                            workspace={workspace} symbol={snapshot.symbol} savedRecord={savedRecord} equity={equity}
                            loading={loading} recordsLoaded={!!records} dueReasons={dueReasons} todayUtc={todayUtc}
                            panelHref={panelHref} writer={writer} saveOwnerStock={saveOwnerStock}
                            guestNote={{
                                noteDraft, dirtyNote, saving, conflictingNote, saveError, saveStatus,
                                editNote, handleSaveNote, keepNoteDraft, discardNote,
                            }}
                        />
                    </V9ResearchOverview>
                </>
            )}
            {savedRecord && workspace !== 'checking' && <V9DecisionPacketExport key={`${workspace}:${marketMode}:${enableSocial}`} record={savedRecord}
                snapshot={snapshot} history={packetHistory[workspace]}
                guest={workspace === 'guest'} hasGuestDraft={dirtyNote} mode={marketMode} enableSocial={enableSocial} />}
            {workspace === 'guest' && panel === 'overview' && <details className={`${styles.card} ${researchStyles.preview}`}>
                <summary>Preview owner research tools</summary>
                <ul>{ownerPanels.map(([id, label]) => <li key={id}>
                    <Link className={styles.textLink} href={panelHref(id)}>{label}</Link> · {ownerPreview[id]}
                </li>)}</ul>
            </details>}
        </div>
    );
}
