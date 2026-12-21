'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import type { AcceptedResearchEvidence, ResearchMarket, ResearchRecord } from '@/lib/types/research';
import { loadPortfolioHoldingsSnapshot, PORTFOLIO_HOLDINGS_CHANGE_EVENT, type PortfolioHoldingsLoadResult } from '@/lib/portfolio/holdings-client';
import { GUEST_WORKSPACE_CLEARED_EVENT, GUEST_WORKSPACE_CLEAR_STORAGE_KEY, readGuestRecords } from '@/lib/research/guest-workspace';
import type { DecisionPacket } from '@/lib/research/decision-packet';
import { writeRecentTicker } from '@/lib/research/command-search';
import { createTodayMarketContinuation } from '@/lib/research/since-last-visit';
import { writeTodayContinuation } from '@/lib/research/since-last-visit-client';
import { useReviewDay } from '@/lib/research/use-review-day';
import { researchListingKey } from '@/lib/research/listing-identity';
import { DEFAULT_SIGNAL_CONFIG, readSignalConfig, type SignalConfig } from '@/lib/signal-config';
import { marketRouteConfig } from '@/lib/legacy-routes';
import type { SavedMarketPulse } from '@/lib/v9-market-pulse';
import { resolveV9View } from '@/lib/v9-view';
import { parseWatchlist } from '@/components/shared/research-connected-data';
import { readData, readPolicies } from '@/components/shared/read-data';
import { V8Settings } from '@/components/shared/Settings';
import { V9Navigation, workspaceHref, type V9View, type V9Href } from './v9-navigation';
import { scanControls, scanReturn } from './discover-scan-navigation';
import { useV9MarketSignal } from './useV9MarketSignal';
import { V9MarketView } from './V9MarketView';
import { V9ResearchView } from './V9ResearchView';
import { V9WatchlistView } from './V9WatchlistView';
import { ResearchSecurityLookup } from '@/components/shared/ResearchSecurityLookup';
import { V9DiscoverView, V9PortfolioView } from './V9PortfolioDiscoverViews';
import { useV9MarketToday } from './useV9MarketToday';
import { useV9GuestDrafts } from './useV9GuestDrafts';
import { useV9QuoteBatch } from './useV9QuoteBatch';
import { useV9AlertsScan } from './useV9AlertsScan';
import { V9WorkspaceFrame } from './V9WorkspaceFrame';
import { V9OwnerReviewDrafts } from './V9OwnerReviewDrafts';
import { V9DailyBrief } from './V9DailyBrief';
import { V9SettingsSourceHealth } from './V9SettingsSourceHealth';
import { V9ShortcutPreference } from './V9ShortcutPreference';
import styles from './v9-workspace.module.css';
import loading from './v9-loading.module.css';

const LearnWorkspace = dynamic(() => import('@/components/learn/LearnWorkspaceV9').then(module => module.LearnWorkspaceV9), {
    loading: () => <div className={styles.workspaceSkeleton}>
        <div aria-hidden="true"><span className={loading.bone} /><span className={loading.bone} /></div>
        <section>
            <div role="status">Loading lessons…</div>
            <span aria-hidden="true" className={loading.bone} />
            <span aria-hidden="true" className={loading.bone} />
            <span aria-hidden="true" className={loading.bone} />
        </section>
    </div>,
});

const sidebarQuery = '(min-width: 861px)';
function subscribeSidebar(notify: () => void) {
    const query = window.matchMedia(sidebarQuery);
    query.addEventListener('change', notify);
    return () => query.removeEventListener('change', notify);
}
const errorText = (cause: unknown) => (cause instanceof Error ? cause.message : 'Data could not be loaded.');
function subscribeConnection(notify: () => void) {
    window.addEventListener('online', notify);
    window.addEventListener('offline', notify);
    return () => {
        window.removeEventListener('online', notify);
        window.removeEventListener('offline', notify);
    };
}

export function V9Workspace({ savedPulses }: { savedPulses: SavedMarketPulse[] | null }) {
    const searchParams = useSearchParams();
    const returnsToToday = searchParams.get('returnTo') === 'today';

    const requestedTicker = searchParams.get('ticker')?.trim().toUpperCase();
    const view = resolveV9View(searchParams.get('view'), requestedTicker);
    const showingWatchlist = view === 'research' && searchParams.get('tab') === 'watchlist';
    const [defaults, setDefaults] = useState<SignalConfig | null>(null);
    const { market, mode, enableSocial: social } = { ...(defaults ?? DEFAULT_SIGNAL_CONFIG), ...marketRouteConfig(searchParams) };
    const [revision, setRevision] = useState(0);
    const reloadPulse = useCallback(() => setRevision(v => v + 1), []);
    const [briefMarket, setBriefMarket] = useState<ResearchMarket | null>(null);
    const [lastStock, setLastStock] = useState<{symbol: string; market: ResearchMarket} | null>(null);
    const tickerMarket = market;
    const ticker = requestedTicker || (lastStock?.market === market ? lastStock.symbol : market === 'MY' ? '1155' : 'AAPL');
    const [isDark, setIsDark] = useState(false);

    const online = useSyncExternalStore(subscribeConnection, () => navigator.onLine, () => true);
    const initialPulse = savedPulses?.find(({ config }) => config.market === market
        && config.mode === mode && config.enableSocial === social);
    const reading = useV9MarketSignal({ market, mode, enableSocial: social },
        view === 'market' && defaults !== null && online, revision, initialPulse, true);
    const savedPulse = initialPulse ?? reading.archive;
    const activeSlot = defaults ? reading : { ...reading, loading: true };
    const [{ records: loadedRecords, workspace }, setWatchlist] = useState<{
        records: ResearchRecord[] | null;
        workspace: 'checking' | 'guest' | 'owner';
    }>({ records: null, workspace: 'checking' });
    const [guestTick, setGuestTick] = useState(0);
    const [packetHistory] = useState(() => ({
        guest: new Map<string, DecisionPacket>(),
        owner: new Map<string, DecisionPacket>(),
    }));
    const [stagedInsightEvidence, setStagedInsightEvidence] = useState<{
        symbol: string; market: ResearchMarket; evidence: AcceptedResearchEvidence;
    } | null>(null);
    const guestDrafts = useV9GuestDrafts(workspace === 'guest', guestTick);
    const [workspaceError, setWorkspaceError] = useState('');
    const records = workspace === 'guest' && !workspaceError ? guestDrafts.records ?? loadedRecords : loadedRecords;
    const [refreshingWatchlist, setRefreshingWatchlist] = useState(false);
    const [restoredRevisions, setRestoredRevisions] = useState<Record<string, number>>({});
    const [portfolioHoldings, setPortfolioHoldings] = useState<PortfolioHoldingsLoadResult | null>(null);

    // Sync initial user defaults & Today continuation
    useEffect(() => {
        if (returnsToToday) writeTodayContinuation(createTodayMarketContinuation(new Date().toISOString()));
    }, [returnsToToday]);

    useEffect(() => {
        const timer = window.setTimeout(() => setDefaults(readSignalConfig().config), 0);
        return () => window.clearTimeout(timer);
    }, []);

    // Track resolved light/dark theme attribute on <html>
    useEffect(() => {
        const sync = () => setIsDark(document.documentElement.getAttribute('data-v8-theme') === 'dark');
        sync();
        const observer = new MutationObserver(sync);
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-v8-theme'] });
        return () => observer.disconnect();
    }, []);

    // Load guest or owner watchlist records without unrequested writes
    useEffect(() => {
        const controller = new AbortController();
        const loadGuest = () => {
            try {
                setWatchlist({ workspace: 'guest', records: [...readGuestRecords()] });
                setWorkspaceError('');
            } catch (cause) {
                setWatchlist({ workspace: 'guest', records: null });
                setWorkspaceError(errorText(cause));
            }
        };
        fetch('/api/owner/session', { signal: controller.signal })
            .then(res => {
                if (!res.ok) throw new Error('Workspace status could not be loaded.');
                return res.json();
            })
            .then(async payload => {
                if (controller.signal.aborted) return;
                if (!payload?.success || typeof payload.data?.unlocked !== 'boolean') throw new Error('Workspace status is unavailable.');
                if (payload.data.unlocked) {
                    const list = parseWatchlist(await readData('/api/research/watchlist', controller.signal, readPolicies.watchlist));
                    if (!controller.signal.aborted) {
                        setWatchlist({ workspace: 'owner', records: list });
                        setWorkspaceError('');
                    }
                    return;
                }
                loadGuest();
            })
            .catch(cause => {
                if (!controller.signal.aborted) {
                    setWatchlist({ workspace: 'checking', records: null });
                    setWorkspaceError(errorText(cause));
                }
            })
            .finally(() => { if (!controller.signal.aborted) setRefreshingWatchlist(false); });
        return () => controller.abort();
    }, [guestTick]);

    useEffect(() => {
        const onHoldings = () => setPortfolioHoldings(loadPortfolioHoldingsSnapshot());
        const onGuestClear = () => {
            packetHistory.guest.clear();
            setGuestTick(v => v + 1);
        };
        const onStorage = (event: StorageEvent) => {
            onHoldings();
            if (event.key === null || event.key === GUEST_WORKSPACE_CLEAR_STORAGE_KEY) packetHistory.guest.clear();
        };
        const timer = window.setTimeout(onHoldings, 0);
        window.addEventListener('storage', onStorage);
        window.addEventListener(PORTFOLIO_HOLDINGS_CHANGE_EVENT, onHoldings);
        window.addEventListener(GUEST_WORKSPACE_CLEARED_EVENT, onGuestClear);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('storage', onStorage);
            window.removeEventListener(PORTFOLIO_HOLDINGS_CHANGE_EVENT, onHoldings);
            window.removeEventListener(GUEST_WORKSPACE_CLEARED_EVENT, onGuestClear);
        };
    }, [packetHistory]);

    const portfolioCount = portfolioHoldings?.snapshot?.holdings.length ?? 0;

    const sidebarVisible = useSyncExternalStore(subscribeSidebar, () => window.matchMedia(sidebarQuery).matches, () => false);
    const needsAllQuotes = view === 'portfolio' || showingWatchlist;
    const quoteBatch = useV9QuoteBatch(needsAllQuotes ? records : records?.slice(0, 8) ?? null, needsAllQuotes || sidebarVisible);
    const alertsScan = useV9AlertsScan(records);

    useEffect(() => {
        if (view !== 'research' || showingWatchlist || !requestedTicker) return;
        const saved = records?.find(item => item.market === tickerMarket && item.symbol.toUpperCase() === requestedTicker);
        writeRecentTicker(requestedTicker, tickerMarket, saved?.companyName);
    }, [view, showingWatchlist, requestedTicker, tickerMarket, records]);

    const returnScan = useMemo(() => view === 'research' && requestedTicker
        ? scanReturn(searchParams, market, requestedTicker) : null, [view, requestedTicker, market, searchParams]);
    const href = useCallback<V9Href>((next, params) => {
        let scan: Record<string, string> = {};
        if (next === 'discover' && view === 'discover') scan = scanControls(searchParams);
        if (returnScan && next === 'discover' && !params?.discover) scan = returnScan.discover;
        if (returnScan && next === 'research' && params?.market === market && params.ticker === ticker) {
            scan = returnScan.research;
        }
        if (view === 'discover' && next === 'research' && params?.market && params.ticker) {
            const list = searchParams.get('discover') ?? 'trending';
            if (list === 'trending' || list === 'early') {
                scan = { ...scanControls(searchParams), fromScan: list, scanMarket: market };
                if (!params.scanRow) scan.scanFor = `${params.market}:${params.ticker}`;
            }
        }
        return workspaceHref(next, { market, mode, enableSocial: social }, {
            ...scan,
            ...(view === 'research' && next === 'learn' && (params?.concept || params?.term) ? { ticker } : {}),
            ...(returnsToToday ? { returnTo: 'today' } : {}),
            ...(searchParams.get('tour') === '1' && (next === 'market' || next === 'research') ? { tour: '1' } : {}),
            ...params,
        });
    }, [market, mode, social, view, ticker, returnsToToday, searchParams, returnScan]);

    const switchView = useCallback((next: V9View | 'watchlist') => {
        const target = next === 'watchlist' ? href('research', { tab: 'watchlist' })
            : next === 'research' ? href(next, { ticker, market: tickerMarket }) : href(next);
        window.history.pushState(null, '', target);
        window.scrollTo(0, 0);
    }, [href, ticker, tickerMarket]);

    const openStock = useCallback((sym: string, mkt: ResearchMarket, fromRankedRow = false) => {
        const clean = sym.trim().toUpperCase();
        const saved = records?.find(item => item.market === mkt && item.symbol.toUpperCase() === clean);
        writeRecentTicker(clean, mkt, saved?.companyName);
        setLastStock({ symbol: clean, market: mkt });
        window.history.pushState(null, '', href('research', { market: mkt, ticker: clean, ...(fromRankedRow ? { scanRow: clean } : {}) }));
        window.scrollTo(0, 0);
    }, [href, records]);

    function openDiscoverStock(symbol: string, listingMarket: ResearchMarket) {
        const url = new URL(window.location.href);
        const list = url.searchParams.get('discover') ?? 'trending';
        if (listingMarket === 'US' && (list === 'trending' || list === 'early')) {
            // Mark the history entry we are leaving so Back and the return link focus the same row.
            url.searchParams.set('scanRow', symbol);
            window.history.replaceState(null, '', url);
            openStock(symbol, listingMarket, true);
        } else openStock(symbol, listingMarket);
    }

    function openListing(symbol: string, listingMarket: ResearchMarket) {
        if (listingMarket === 'MY') {
            const localSymbol = symbol.replace(/\.KL$/, '');
            // Existing bookmarks and drafts can use either the Bursa code or its Yahoo suffix.
            const saved = records?.find(item => item.market === 'MY' && item.symbol === symbol)
                ?? records?.find(item => item.market === 'MY' && item.symbol.replace(/\.KL$/, '') === localSymbol);
            const draftSymbol = [symbol, localSymbol, `${localSymbol}.KL`].find(item => guestDrafts.drafts[`MY:${item}`]);
            openStock(saved?.symbol ?? draftSymbol ?? localSymbol, listingMarket);
        } else openStock(symbol, listingMarket);
    }

    const updateMarketPreference = (key: 'market' | 'mode' | 'enableSocial', value: string) => {
        const current = { market, mode, enableSocial: String(social) };
        if (current[key] === value) return;
        const url = new URL(window.location.href);
        url.searchParams.set(key, value);
        if (url.searchParams.get('tab') !== 'today' && !showingWatchlist) {
            url.searchParams.delete('tab');
            url.searchParams.delete('investigation');
        }
        url.searchParams.delete('advanced');
        window.history.replaceState(null, '', url);
    };

    const utcDay = useReviewDay();
    const todayVisible = view === 'market' && (searchParams.get('tab') === 'today'
        || (!savedPulse && !activeSlot.loading && (!activeSlot.signal || Object.keys(activeSlot.signal.components).length === 0)));
    const today = useV9MarketToday({ market, mode, enableSocial: social }, utcDay,
        todayVisible && defaults !== null && online,
        activeSlot.loading ? null : `${mode}:${social}:${activeSlot.receivedAt ?? 'error'}`);
    const mergeSavedOwner = useCallback((saved: ResearchRecord) => {
        setWatchlist(current => {
            if (current.workspace !== 'owner' || !current.records) return current;
            const previous = current.records.find(item => item.market === saved.market && item.symbol === saved.symbol);
            if (previous && previous.revision >= saved.revision) return current;
            const records = previous
                ? current.records.map(item => item === previous ? saved : item)
                : [...current.records, saved].sort((left, right) => left.symbol.localeCompare(right.symbol));
            return { ...current, records };
        });
    }, []);
    function applyRestoredRecords(restored: readonly ResearchRecord[]) {
        if (!restored.length) return;
        const byListing = new Map(restored.map(record => [researchListingKey(record.market, record.symbol), record]));
        setWatchlist(current => {
            if (current.workspace !== 'owner' || !current.records) return current;
            const merged = new Map(current.records.map(record => [researchListingKey(record.market, record.symbol), record]));
            for (const [key, record] of byListing) {
                if ((merged.get(key)?.revision ?? -1) <= record.revision) merged.set(key, record);
            }
            return { ...current, records: [...merged.values()].sort((a, b) => a.symbol.localeCompare(b.symbol)) };
        });
        setRestoredRevisions(previous => ({ ...previous, ...Object.fromEntries(restored.map(record => [researchListingKey(record.market, record.symbol), record.revision])) }));
        setStagedInsightEvidence(current => current && byListing.has(researchListingKey(current.market, current.symbol)) ? null : current);
        setGuestTick(tick => tick + 1);
    }

    return (
        <V9Navigation.Provider value={href}>
            <V9WorkspaceFrame
                view={view}
                market={market}
                ticker={ticker}
                showingWatchlist={showingWatchlist}
                showingCompare={view === 'research' && searchParams.get('tab') === 'compare'}
                marketScore={activeSlot.signal?.composite_score ?? savedPulse?.score}
                portfolioCount={portfolioCount}
                quotes={quoteBatch.quotes}
                quoteStatus={quoteBatch.status}
                onRetryQuotes={quoteBatch.retry}
                online={online}
                records={records}
                workspace={workspace}
                utcDay={utcDay}
                alertsScan={alertsScan}
                isDark={isDark}
                switchView={switchView}
                onOpenBrief={() => setBriefMarket(market)}
                openStock={openStock}
                settings={
                    <V8Settings workspacePreferences={<><V9ShortcutPreference /><V9SettingsSourceHealth theme={isDark ? 'dark' : 'light'} /></>} hasUnsavedGuestNotes={guestDrafts.hasUnsaved} ownerBackup={workspace === 'owner' && loadedRecords && !refreshingWatchlist
                        ? {
                            records: loadedRecords, theme: isDark ? 'dark' : 'light', onRestored: applyRestoredRecords,
                            onImported: mergeSavedOwner,
                            onAccessLost: () => {
                                setWatchlist({ workspace: 'checking', records: null });
                                setGuestTick(tick => tick + 1);
                            },
                        } : undefined} />
                }
            >
                <V9OwnerReviewDrafts workspace={workspace} href={href} active={view === 'research' && searchParams.get('tab') === 'review'
                    ? researchListingKey(tickerMarket, ticker) : null}>
                <V9DailyBrief
                    market={briefMarket}
                    records={records}
                    access={workspaceError ? 'unavailable' : refreshingWatchlist ? 'checking' : workspace}
                    holdings={portfolioHoldings}
                    alerts={alertsScan}
                    utcDay={utcDay}
                    onChange={setBriefMarket}
                    config={{ market, mode, enableSocial: social }}
                    ready={defaults !== null}
                    online={online}
                    pulse={view === 'market' ? activeSlot : null}
                    onRetryPulse={reloadPulse}
                />
                {workspaceError && !showingWatchlist && <div className={styles.card} role="alert">
                    {workspaceError}{' '}
                    <button type="button" className={styles.textLink} onClick={() => { setWorkspaceError(''); setGuestTick(value => value + 1); }}>Retry workspace</button>
                </div>}
                {returnsToToday && (
                    <div className={styles.todayBanner}>
                        <span>Opened from your Today briefing.</span>
                        <a className={styles.ghostBtn} href="/research?workspace=today">Back to Today</a>
                    </div>
                )}

                {view === 'learn' && <LearnWorkspace href={href} />}

                {view === 'market' && savedPulses === null && !activeSlot.signal && !savedPulse && (
                    <p role="status">The saved market reading is unavailable.</p>
                )}
                {view === 'market' && (
                    <V9MarketView
                        onOpenBrief={() => setBriefMarket(market)}
                        utcDay={utcDay}
                        savedPulse={savedPulse}
                        market={market}
                        today={today}
                        mode={mode}
                        social={social}
                        activeSlot={activeSlot}
                        online={online}
                        savedPulses={savedPulses}
                        isDark={isDark}
                        exposureWorkspace={{ status: workspaceError ? 'error' : records ? 'ready' : 'loading', records: records ?? [], workspace: workspace === 'owner' ? 'owner' : 'guest' }}
                        onMarketChange={next => updateMarketPreference('market', next)}
                        onModeChange={next => updateMarketPreference('mode', next)}
                        onSocialChange={next => updateMarketPreference('enableSocial', String(next))}
                        onReload={reloadPulse}
                    />
                )}

                {view === 'portfolio' && (
                    <V9PortfolioView
                        records={records}
                        alerts={alertsScan}
                        readiness={{ recordsStatus: workspaceError ? 'error' : records ? 'ready' : 'loading', utcDay }}
                        workspace={workspace}
                        theme={isDark ? 'dark' : 'light'}
                        quoteBatch={quoteBatch}
                        onSavedOwner={mergeSavedOwner}
                        onOpenStock={openStock}
                    />
                )}

                {view === 'discover' && (
                    <V9DiscoverView
                        records={records}
                        watchlistUnavailable={!!workspaceError}
                        portfolioHoldings={portfolioHoldings}
                        workspace={workspace}
                        onSavedOwner={mergeSavedOwner}
                        onSavedGuest={() => setGuestTick(v => v + 1)}
                        onOpenStock={openDiscoverStock}
                    />
                )}

                {view === 'research' && <div className={styles.securityLookup}>
                    {returnScan && <Link className={styles.textLink} href={href('discover')} scroll={false}>Return to filtered scan</Link>}
                    <ResearchSecurityLookup key={market} initialMarket={market} onSelect={openListing} inferBursaTicker />
                </div>}
                {showingWatchlist && <V9WatchlistView records={records} owner={workspace === 'owner'} onSavedOwner={mergeSavedOwner}
                    theme={isDark ? 'dark' : 'light'}
                    portfolioHoldings={portfolioHoldings}
                    onStageEvidence={(symbol, market, evidence) => {
                        setStagedInsightEvidence({ symbol, market, evidence });
                        window.history.pushState(null, '', href('research', { ticker: symbol, market, tab: 'review' }));
                        window.scrollTo(0, 0);
                    }}
                    quotes={quoteBatch.quotes}
                    quoteStatus={quoteBatch.status}
                    quoteError={quoteBatch.error}
                    alertsScan={alertsScan}
                    isUnsaved={item => {
                        const draft = guestDrafts.drafts[`${item.market}:${item.symbol}`];
                        return !!draft && draft.text !== draft.expectedNote;
                    }}
                    loading={refreshingWatchlist || (workspace === 'checking' && !workspaceError)} error={workspaceError}
                    onReload={() => {
                        setRefreshingWatchlist(true);
                        setWorkspaceError('');
                        setGuestTick(v => v + 1);
                        quoteBatch.retry();
                    }} onOpenStock={openStock} />}
                {view === 'research' && !showingWatchlist && (
                    <V9ResearchView
                        key={`${tickerMarket}:${ticker}:${restoredRevisions[researchListingKey(tickerMarket, ticker)] ?? 0}`}
                        symbol={ticker}
                        market={tickerMarket}
                        records={records}
                        workspace={workspace}
                        workspaceUnavailable={!!workspaceError}
                        guestDrafts={guestDrafts}
                        marketMode={mode}
                        enableSocial={social}
                        packetHistory={packetHistory}
                        stagedEvidence={workspace === 'owner' && stagedInsightEvidence?.symbol === ticker && stagedInsightEvidence.market === tickerMarket ? stagedInsightEvidence.evidence : null}
                        onClearStagedEvidence={() => setStagedInsightEvidence(null)}
                        theme={isDark ? 'dark' : 'light'}
                        onSavedOwner={mergeSavedOwner}
                        onSelectStock={openStock}
                        onSavedGuest={() => setGuestTick(v => v + 1)}
                    />
                )}
                </V9OwnerReviewDrafts>
            </V9WorkspaceFrame>
        </V9Navigation.Provider>
    );
}
