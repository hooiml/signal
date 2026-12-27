'use client';

import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { OwnerAccessNotice } from '@/components/OwnerAccessNotice';
import { ChartProvenance } from '@/components/ResearchChartProvenance';
import type { ResearchThemeV6 } from '@/components/v6/research-v6';
import { FirstVisitCallout, useFirstVisit } from '@/components/shared/FirstVisit';
import { ownerUnlockHref } from '@/lib/owner-access-client';
import type { AcceptedResearchEvidence, ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { SignalConfig } from '@/lib/signal-config';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { verifiedResearchInstrument } from '@/lib/research/instrument-classification';
import { selectedResearchIdea, researchIdeaEvidence } from '@/lib/research/v10-research-idea';
import { nextResearchReading, type ResearchReading } from '@/lib/research/v10-research-reading';
import { comparisonListingKey } from '@/lib/research/comparison-pins';
import { researchListingKey, toYahooSymbol } from '@/lib/research/listing-identity';
import { GuestWorkspaceConflictError } from '@/lib/research/guest-workspace';
import type { DecisionPacket } from '@/lib/research/decision-packet';
import { dueReviewReasons } from '@/lib/research/due-review';
import { researchOverlaySymbols } from '@/lib/research/peer-suggestions';
import { isSecAccessionNumber } from '@/lib/research/sec-filing-selection';
import { planInvalidationRuleDraft } from '@/lib/research/structured-triggers';
import { useReviewDay } from '@/lib/research/use-review-day';
import { positionPlanPriceContext } from '@/lib/research/financial-display';
import { useListingEarnings } from '@/lib/research/use-listing-earnings';
import { readResearchChart } from '@/components/shared/read-research-chart';
import { readResearchSnapshot } from '@/components/shared/read-research-snapshot';
import { useV9PeerCharts } from './useV9PeerCharts';
import { useV9PeerSuggestions } from './useV9PeerSuggestions';
import { useV9OwnerResearch } from './useV9OwnerResearch';
import { useV10ListingVisit } from './useV10ListingVisit';
import type { V9GuestDrafts } from './useV9GuestDrafts';
import { V9GuestResearchRecovery } from './V9GuestResearchRecovery';
import type { V9ResearchDetail } from './V9ResearchDetails';
import { V9DueComparison, V9ResearchDecisionTimeline, V9ReviewPanel } from './V9ResearchReview';
import { useV10, V9Navigation } from './v9-navigation';
import { V9ResearchOverview, V9SecurityHeading } from './V9ResearchOverview';
import { ResearchLoadingBody, ResearchLoadingPanel, ResearchLoadingStatus, V9ResearchOverviewLoading } from './V9ResearchLoading';
import { V9ResearchPriceChart } from './V9ResearchPriceChart';
import { V9ResearchThesis } from './V9ResearchThesis';
import { V10DataNotice } from './V10DataNotice';
import { V10ResearchInbox } from './V10ResearchInbox';
import { V10ResearchQuestions } from './V10ResearchQuestions';
import { scanControls } from './discover-scan-navigation';
import { previousScanExplanation, releaseResearchScan, researchScan, retainScanExplanation } from './discover-research-origin';
import { matchScanDates } from './match-scan-dates';
import type { ChartRange } from './V9PriceChartPlot';
import styles from './v9-workspace.module.css';
import researchStyles from './v9-research.module.css';

const ResearchFilingsV8 = dynamic(() => import('@/components/shared/ResearchFilings').then(module => module.ResearchFilingsV8), {
    loading: () => <ResearchLoadingBody label="Loading filings…" />,
});
const ResearchPeersV8 = dynamic(() => import('@/components/shared/ResearchPeers').then(module => module.ResearchPeersV8), {
    loading: () => <ResearchLoadingBody label="Loading peers…" />,
});
const V9DecisionPacketExport = dynamic(() => import('./V9DecisionPacketExport').then(module => module.V9DecisionPacketExport), {
    loading: () => <ResearchLoadingBody label="Loading decision packet…" />,
});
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

type PanelId = typeof panels[number];
type Section = readonly [PanelId, string];

function ResearchSections({ panel, href, equity, showFinancials, savedOwner }: {
    panel: PanelId;
    href: (tab: PanelId) => string;
    equity: boolean;
    showFinancials: boolean;
    savedOwner: boolean;
}) {
    const v10 = useV10();
    const nav = useRef<HTMLElement>(null);
    const strip = useRef<HTMLDivElement>(null);
    const sizing = useRef<HTMLDivElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const sheet = useRef<HTMLDialogElement>(null);
    const readingPosition = useRef<number | null>(null);
    const restoreFocus = useRef(false);
    const id = useId();
    // null means the full desktop strip fits.
    const [directCount, setDirectCount] = useState<number | null>(null);
    const [open, setOpen] = useState(false);
    const compact = directCount !== null;

    useLayoutEffect(() => {
        const container = nav.current!;
        const row = strip.current!;
        const labels = sizing.current!;
        const header = container.closest('main')?.parentElement?.querySelector('header');
        function measure() {
            const padding = v10 ? getComputedStyle(container) : null;
            const width = container.clientWidth - (padding ? parseFloat(padding.paddingLeft) + parseFloat(padding.paddingRight) : 0);
            if (header) container.style.setProperty('--research-top', header.getBoundingClientRect().height + 'px');
            let count: number | null = null;
            // Keep More available in the single-column layout, even for shorter guest menus.
            if (v10 || window.matchMedia('(max-width: 1023px)').matches || row.getBoundingClientRect().width > width) {
                // Reserve More first, then fill the remaining space in reading order.
                const [more, ...tabs] = Array.from(labels.children);
                let used = more.getBoundingClientRect().width;
                count = 0;
                for (const tab of tabs) {
                    if (v10 && window.matchMedia('(max-width: 720px)').matches && count >= (showFinancials ? 3 : 2)) break;
                    used += tab.getBoundingClientRect().width;
                    if (used > width) break;
                    count++;
                }
            }
            if (directCount === count) return;
            const focused = document.activeElement;
            restoreFocus.current = container.contains(focused) && !sheet.current?.contains(focused);
            if (count === null && sheet.current?.open) {
                restoreFocus.current = true;
                sheet.current.close();
                setOpen(false);
            }
            setDirectCount(count);
        }
        const observer = new ResizeObserver(measure);
        for (const node of [container, row, labels, header]) if (node) observer.observe(node);
        measure();
        if (restoreFocus.current) {
            restoreFocus.current = false;
            if (!container.contains(document.activeElement)) {
                (trigger.current ?? row.querySelector<HTMLAnchorElement>('a[aria-current]') ?? row.querySelector('a'))?.focus({ preventScroll: true });
            }
        }
        return () => observer.disconnect();
    }, [directCount, showFinancials, v10]);

    function closeForNavigation() {
        readingPosition.current = null;
        if (sheet.current?.open) sheet.current.close();
    }

    useLayoutEffect(closeForNavigation, [panel]);

    function preservePosition() {
        const top = readingPosition.current;
        if (top !== null && top !== window.scrollY) window.scrollTo({ top, behavior: 'instant' });
    }

    useLayoutEffect(() => {
        if (!open) return;
        // Mobile Chrome can move the page behind a focused dialog on rotation.
        window.addEventListener('resize', preservePosition);
        return () => window.removeEventListener('resize', preservePosition);
    }, [open]);

    const sources = ['sources', 'Sources & coverage'] as const;
    const row: Section[] = [];
    const sections: Section[] = [];
    const unavailable = !showFinancials && (panel === 'financials' || panel === 'valuation');
    for (const item of readingPanels) {
        if (item[0] !== 'financials') {
            row.push(item);
            sections.push(item);
        } else if (showFinancials) {
            row.push(item);
            sections.push(['financials', 'Financials'], ['valuation', 'Valuation']);
        } else {
            if (unavailable) {
                const disabled: Section = [panel, panel === 'valuation' ? 'Valuation unavailable' : 'Financials unavailable'];
                row.push(disabled);
                sections.push(disabled);
            }
            row.push(sources);
            sections.push(sources);
        }
    }
    if (showFinancials) sections.push(sources);
    if (savedOwner) {
        row.push(...ownerPanels);
        sections.push(...ownerPanels);
    }
    const primary = sections.slice(0, v10 && showFinancials ? 6 : showFinancials ? 3 : 2);
    const direct = primary.slice(0, directCount ?? 0);
    const current = sections.find(([key]) => key === panel)?.[1] ?? ownerPanels.find(([key]) => key === panel)?.[1];
    const inMore = !direct.some(([key]) => key === panel);
    const active = !v10 && panel === 'valuation' && showFinancials ? 'financials' : panel;
    return <nav ref={nav} className={researchStyles.sections} aria-label={equity ? 'Company research' : 'Security research'}>
        <div ref={strip} className={researchStyles.tabs} aria-hidden={compact || undefined}>
            {row.map(([key, label]) => compact || (unavailable && key === panel)
                ? <span key={key} aria-current={!compact && key === panel ? 'page' : undefined}>{label}</span> :
                <Link key={key} href={href(key)} aria-current={active === key ? 'page' : undefined}>{label}</Link>)}
        </div>
        <div ref={sizing} className={researchStyles.sizing} aria-hidden="true">
            <span>More</span>{primary.map(([key, label]) => <span key={key}>{label}</span>)}
        </div>
        {compact && <>
            <div className={researchStyles.directTabs}>
                {direct.map(([key, label]) => unavailable && key === panel
                    ? <span key={key} aria-current="page">{label}</span>
                    : <Link key={key} href={href(key)}
                        aria-current={panel === key ? 'page' : undefined}>{label}</Link>)}
                <button ref={trigger} type="button" aria-label="More research sections" aria-haspopup="dialog"
                    aria-expanded={open} aria-controls={id} data-active={inMore} onClick={() => {
                        readingPosition.current = window.scrollY;
                        sheet.current?.showModal();
                        setOpen(true);
                    }}>More</button>
            </div>
            {inMore && current && <strong className={researchStyles.currentSection}>{current}</strong>}
            <dialog ref={sheet} id={id} aria-labelledby={id + '-heading'} className={researchStyles.sectionSheet}
                onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
                onClose={event => {
                    if (event.currentTarget.open) return;
                    preservePosition();
                    readingPosition.current = null;
                    setOpen(false);
                    trigger.current?.focus({ preventScroll: true });
                }}>
                <div className={researchStyles.sheetHead}>
                    <h2 id={id + '-heading'}>Research sections</h2>
                    <button type="button" aria-label="Close research sections" onClick={() => sheet.current?.close()}>×</button>
                </div>
                <div className={researchStyles.sectionLinks}>
                    {sections.map(([key, label]) => unavailable && key === panel
                        ? <span key={key} aria-current="page">{label}</span>
                        : <Link key={key} href={href(key)} aria-current={panel === key ? 'page' : undefined}
                            data-owner-start={key === 'review' || undefined}
                            onNavigate={closeForNavigation}>{label}</Link>)}
                </div>
            </dialog>
        </>}
    </nav>;
}

function compareListing(value: string | null): { readonly market: ResearchMarket; readonly symbol: string } | undefined {
    const [market, symbol, extra] = value?.split(':', 3) ?? [];
    if ((market === 'US' || market === 'MY') && symbol && extra === undefined && /^[A-Z0-9.-]{1,20}$/.test(symbol)) {
        return { market, symbol };
    }
}

const subscribeOnce = () => () => {};
const defaultTickers: readonly { symbol: string; market: ResearchMarket }[] = [
    { symbol: 'AAPL', market: 'US' },
    { symbol: 'MSFT', market: 'US' },
    { symbol: 'NVDA', market: 'US' },
    { symbol: '1155', market: 'MY' },
    { symbol: '1295', market: 'MY' },
    { symbol: '5347', market: 'MY' },
];

// Keep the loading layout in the research chunk. The listing hooks must wait
// until the saved market is known when a direct link omits it.
export function V9ResearchView({ marketReady, ...props }: ComponentProps<typeof ResearchListing> & { readonly marketReady: boolean }) {
    return marketReady ? <ResearchListing {...props} /> : <V9ResearchOverviewLoading />;
}

function ResearchListing({
    compact,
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
    readonly compact?: boolean;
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
    const v10 = useV10();
    const v9Href = useContext(V9Navigation)!;
    const searchParams = useSearchParams();
    const scanScope = v10 && searchParams.get('scanRow') === symbol
        ? JSON.stringify([searchParams.get('scanMarket'), searchParams.get('fromScan'), scanControls(searchParams)]) : '';
    const [selectedScan] = useState(() => {
        const incoming = researchScan(scanScope, market, symbol);
        return { scope: scanScope, incoming, origin: incoming ?? previousScanExplanation(scanScope, market, symbol) };
    });
    const hydrated = useSyncExternalStore(subscribeOnce, () => true, () => false);
    const origin = hydrated && selectedScan.scope === scanScope && selectedScan.origin?.symbol === symbol && market === 'US'
        ? selectedScan.origin : undefined;
    useEffect(() => {
        if (!origin) return;
        retainScanExplanation(scanScope, origin);
        if (selectedScan.incoming) releaseResearchScan(selectedScan.incoming);
    }, [origin, scanScope, searchParams, selectedScan]);
    const owner = workspace === 'owner';
    const writer = useV9OwnerResearch(owner, onSavedOwner);
    const tour = useFirstVisit();
    const showTour = searchParams.get('tour') === '1';
    const panel = panels.find(id => id === searchParams.get('tab')) ?? 'overview';
    const detail = detailPanels.find(value => value === panel);
    const overlayParam = searchParams.get('overlay');
    const selectedPeers = useMemo(() => researchOverlaySymbols(overlayParam, market, symbol), [market, overlayParam, symbol]);
    const compareFirst = compareListing(searchParams.get('compareFirst'));
    const comparePeer = compareListing(searchParams.get('comparePeer'));
    const comparisonParams = {
        ...(compareFirst && { compareFirst: researchListingKey(compareFirst.market, compareFirst.symbol) }),
        ...(comparePeer && { comparePeer: researchListingKey(comparePeer.market, comparePeer.symbol) }),
    };
    const returnToPair = v10 && compareFirst && comparePeer && comparisonListingKey(compareFirst) !== comparisonListingKey(comparePeer);
    const panelHref = (tab: typeof panel, overlays = selectedPeers) => v9Href('research', {
        ticker: symbol, market, ...(tab === 'overview' ? {} : { tab }), ...(showTour ? { tour: '1' } : {}),
        ...(overlays.length ? { overlay: overlays.join(',') } : {}),
        ...comparisonParams,
    });
    const filingParam = panel === 'evidence' && market === 'US' ? searchParams.get('filing') : null;
    const filingAccession = isSecAccessionNumber(filingParam) ? filingParam : null;
    const filingHref = (filing: string) => v9Href('research', { ticker: symbol, market, tab: 'evidence', filing, ...(v10 && comparisonParams) });
    const [range, setRange] = useState<ChartRange>('3M');
    const [reading, setReading] = useState<ResearchReading>({ snapshot: null, checkedAt: 0 });
    const { snapshot, checkedAt: assessmentTime, issue, lastVerified } = reading;
    const instrument = verifiedResearchInstrument(snapshot?.quote, assessmentTime);
    const equity = instrument === 'EQUITY';
    const earnings = useListingEarnings(panel === 'overview' && equity ? symbol : null, market);
    const [extendedChart, setExtendedChart] = useState<ResearchSnapshot['chart'] | null>(null);
    const listingVisit = useV10ListingVisit(v10, panel === 'overview', symbol, market, snapshot, equity, assessmentTime,
        earnings, extendedChart ?? snapshot?.chart);
    const [historyError, setHistoryError] = useState(false);
    const [historyAttempt, setHistoryAttempt] = useState(0);
    const [loading, setLoading] = useState(true);
    const [attempt, setAttempt] = useState({ retryClassification: false });
    const [cooldown, setCooldown] = useState(false);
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
        readResearchSnapshot(symbol, market, controller.signal, attempt.retryClassification)
            .then(result => {
                if (controller.signal.aborted) return;
                const now = Date.now();
                // Keep the old chart during the request. A new snapshot needs matching history.
                setExtendedChart(null);
                setHistoryError(false);
                setReading(previous => nextResearchReading(previous, result, now, v10));
            })
            .catch(cause => {
                if (!controller.signal.aborted) {
                    const now = Date.now();
                    if (v10) setReading(previous => nextResearchReading(previous, null, now, true));
                    setError(cause instanceof Error ? cause.message : 'Security research could not be loaded.');
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [symbol, market, attempt, v10]);

    useEffect(() => {
        if (!cooldown) return;
        const timer = window.setTimeout(() => setCooldown(false), 30_000);
        return () => window.clearTimeout(timer);
    }, [cooldown]);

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
        if (loading || (issue && cooldown)) return;
        setError('');
        setLoading(true);
        if (issue) setCooldown(true);
        setAttempt({ retryClassification: !!issue });
    }

    const initialError = snapshot ? '' : error;
    const initialLoading = loading && !snapshot;
    const peers = useV9PeerSuggestions(noteRecords, market, symbol, snapshot, !initialError && (panel === 'overview' || panel === 'peers' || (v10 && panel === 'compare')));
    const displayedChart = range === '5Y' && extendedChart ? extendedChart : snapshot?.chart;
    const scanMatch = useMemo(() => origin && snapshot ? matchScanDates(origin, snapshot, assessmentTime) : undefined,
        [origin, snapshot, assessmentTime]);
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
    const overdue = dueReasons.some(r => r.date < todayUtc);
    const dueDetail = showDueReview && ownerRecord ? (
        <V9DueComparison record={ownerRecord} snapshot={snapshot}
            title={overdue ? 'Review overdue · Then vs now' : 'Review due today · Then vs now'}
            detail={dueReasons.map(r => r.kind === 'scheduled' ? `Scheduled ${r.date} UTC` : `Age deadline passed ${r.date} UTC`).join(' · ')}
            actions={<>
                <Link className={styles.primaryBtn} href={panelHref('review')}>Start review →</Link>
                <button type="button" className={styles.ghostBtn} onClick={() => setDismissedDueVisit(dueVisitKey)}>Later</button>
            </>} />
    ) : null;
    const watchlistHref = v9Href('research', { market, tab: 'watchlist' });
    const compare = panel === 'compare' && <ResearchCompare records={noteRecords}
        subject={{ symbol, market, snapshot, instrument, loading: initialLoading, error: initialError, onRetry: retryReading }}
        suggestions={peers.suggested} firstChoice={compareFirst} peerChoice={comparePeer}
        overviewHref={panelHref('overview')} watchlistHref={watchlistHref} />;
    const entryTarget = ownerRecord && snapshot && displayedChart?.provenance?.currency
        && displayedChart.provenance.currency === snapshot.quote.currency
        ? positionPlanPriceContext(ownerRecord.positionPlan, snapshot.quote, snapshot.technicals)?.markers.find(marker => marker.id === 'entry')?.price
        : null;
    const leadPills = v10 && !pills.slice(0, 4).some(item => item.symbol === symbol.toUpperCase() && item.market === market)
        ? [{ symbol: symbol.toUpperCase(), market }, ...pills.filter(item => item.symbol !== symbol.toUpperCase() || item.market !== market)]
        : pills;

    const context = <>
        {origin && <div data-research-scan="" style={{ color: 'var(--muted)', overflowWrap: 'anywhere' }}>
            <strong>Discover scan · {symbol} · <time dateTime={origin.generatedAt}>{origin.generatedAt.slice(0, 10)} UTC</time></strong>
            {' · '}{origin.reasons[0] || origin.group}
            {origin.concern && <> · <strong>Concern</strong> {origin.concern}</>}
        </div>}
        {issue && <V10DataNotice title={error ? 'Could not refresh. Showing the previous snapshot.' : 'Listing check incomplete'}
            action={loading || cooldown ? undefined : error ? 'Retry refresh' : 'Retry listing check'} onAction={retryReading}>
            {issue} Company ratios are hidden.
            {lastVerified && ` Last verified classification · ${lastVerified} UTC.`}
            {loading ? ' Checking again…' : cooldown && ' Retry available within 30 seconds.'}
        </V10DataNotice>}
    </>;

    if (v10 && panel === 'compare') return <div className={researchStyles.page} data-research-panel="compare">
        {context}
        {workspace === 'guest' && <V9GuestResearchRecovery drafts={guestDrafts} onOpen={onSelectStock} />}
        {compare}
    </div>;

    return (
        <div className={researchStyles.page} data-compact={v10 && compact && panel === 'overview' || undefined}>
            <V9SecurityHeading symbol={symbol} market={market} snapshot={snapshot} instrument={instrument} earnings={panel === 'overview' ? earnings : null}
                sourcesHref={panelHref('sources')} watchlistHref={watchlistHref}
                saved={!!savedRecord}
                loading={loading} refreshError={snapshot && !issue ? error : ''}
                onRefresh={!issue && (panel === 'overview' || detail || panel === 'compare' || panel === 'peers') ? retryReading : undefined}
                tourSave={showTour && panel === 'overview' && workspace === 'guest' && !savedRecord && ready && (
                    <button type="button" className={styles.ghostBtn} disabled={saving} onClick={handleSaveNote}>Save stock</button>
                )}
                researchActions={snapshot && workspace !== 'checking' && <Link className={researchStyles.addNote}
                    href={ownerRecord ? panelHref('review') : panel === 'overview' ? '#v10-my-research' : `${panelHref('overview')}#v10-my-research`}
                    onClick={event => {
                        if (ownerRecord || panel !== 'overview' || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                        const note = document.getElementById('v10-my-research');
                        if (!note) return;
                        event.preventDefault();
                        if (window.location.hash !== '#v10-my-research') window.history.pushState(null, '', '#v10-my-research');
                        const tools = note.closest('details');
                        if (tools) tools.open = true;
                        note.scrollIntoView({ block: 'start' });
                        (note.querySelector('textarea') ?? note).focus({ preventScroll: true });
                    }}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                        <path d="M10 5H5v15h15v-6m-11 2 1-4 8-8 3 3-8 8z" />
                    </svg>
                    {savedRecord?.notes ? 'Edit note' : 'Add note'}
                </Link>} />
            {context}
            {returnToPair && <Link className={researchStyles.returnCompare} href={panelHref('compare')}>Return to comparison</Link>}
            <div className={researchStyles.quickTickers} role="group" aria-label="Quick tickers">
                {(v10 ? leadPills.slice(0, 4) : pills).map(item => (
                    <button
                        key={`${item.market}:${item.symbol}`}
                        type="button"
                        className={styles.quickPill}
                        aria-pressed={item.symbol === symbol.toUpperCase() && item.market === market}
                        onClick={() => onSelectStock(item.symbol, item.market)}
                    >
                        {v10 ? <><small>{item.market}</small>{' '}<span>{item.symbol}</span></> : `${item.market} ${item.symbol}`}
                    </button>
                ))}
            </div>

            <ResearchSections panel={panel} href={panelHref} equity={equity}
                showFinancials={!snapshot || equity} savedOwner={!!ownerRecord} />

            {showTour && <FirstVisitCallout tour={tour} surface="research" ready={ready} saved={!!savedRecord}
                marketHref={v9Href('market', { market, tour: '1' })} researchHref={panelHref('overview')} />}
            {workspace === 'guest' && <V9GuestResearchRecovery drafts={guestDrafts} onOpen={onSelectStock} />}
            {initialError && (panel === 'overview' || panel === 'peers') && (
                v10 ? <>
                    <V10DataNotice title={`Could not load ${symbol} (${market})`} action="Retry research data" onAction={retryReading}>{initialError}</V10DataNotice>
                    {panel === 'overview' && <div className={styles.card}>
                        <V10ResearchQuestions key={`${market}:${symbol}`} current={null} listing={{ market, symbol }}
                            financialsHref={`${panelHref('financials')}#v10-financial-evidence`} />
                        <V10ResearchInbox current={null} />
                    </div>}
                </> :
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
            {compare && <div className={`${styles.card} ${researchStyles.detail} ${researchStyles.dataPanel}`} data-research-panel="compare">
                {compare}
            </div>}
            {detail && <ResearchDetails key={detail} detail={detail} symbol={symbol} market={market} snapshot={snapshot} instrument={instrument} ownerRecord={ownerRecord}
                trendEvidence={v10 && detail === 'technicals' && snapshot && selectedResearchIdea(searchParams, snapshot) === 'emerging'
                    ? researchIdeaEvidence('emerging', snapshot, assessmentTime, equity) : undefined}
                assessmentTime={assessmentTime} loading={initialLoading} error={initialError} href={panelHref} onRetry={retryReading} />}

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
                    {!v10 && dueDetail}
                    <V9ResearchOverview
                        snapshot={snapshot}
                        splitChart={extendedChart ?? snapshot.chart}
                        workspace={workspace}
                        instrument={instrument}
                        assessmentTime={assessmentTime}
                        earnings={earnings}
                        listingVisit={listingVisit}
                        ownerRecord={ownerRecord}
                        savedRecord={savedRecord}
                        hasNoteDraft={dirtyNote || saving}
                        panelHref={panelHref}
                        reviewDetail={dueDetail}
                        reviewCue={dueDetail && <a className={researchStyles.reviewCue} href="#v10-due-review">
                            <span><strong>Then vs now</strong><span>Due {dueReasons[0]?.date}</span><span>As of {todayUtc}</span></span>
                            <span data-overdue={overdue}>{overdue ? 'Overdue' : 'Due today'}</span>
                        </a>}
                        chart={<>
                            <V9ResearchPriceChart
                                symbol={snapshot.symbol}
                                scanMatch={scanMatch}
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
                                compareHref={panelHref('compare')}
                                entryTarget={entryTarget}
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
                            panelHref={panelHref} writer={writer} saveOwnerStock={saveOwnerStock} listingVisit={listingVisit}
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
