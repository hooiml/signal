'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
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
import { watchlistReview } from '@/lib/research/watchlist-review';
import { researchListingKey } from '@/lib/research/listing-identity';
import { DEFAULT_SIGNAL_CONFIG, readSignalConfig, type SignalConfig } from '@/lib/signal-config';
import { marketRouteConfig } from '@/lib/legacy-routes';
import type { SavedMarketPulse } from '@/lib/v9-market-pulse';
import { resolveV9View } from '@/lib/v9-view';
import { parseWatchlist } from '@/components/v8/research-v8-connected-data';
import { readData, readPolicies } from '@/components/v8/read-data';
import { V8Settings } from '@/components/v8/V8Settings';
import { V8CommandPalette } from '@/components/v8/V8CommandPalette';
import { setV8ThemeChoice } from '@/components/v8/V8ThemeControl';
import { V9Navigation, workspaceHref, type V9View, type V9Href } from './v9-navigation';
import { scanControls, scanReturn } from './discover-scan-navigation';
import { useV9MarketSignal } from './useV9MarketSignal';
import { V9MarketView } from './V9MarketView';
import { V9ResearchView } from './V9ResearchView';
import { V9WatchlistView } from './V9WatchlistView';
import { ResearchSecurityLookup } from '@/components/v8/ResearchSecurityLookup';
import { V9DiscoverView, V9PortfolioView } from './V9PortfolioDiscoverViews';
import { useV9MarketToday } from './useV9MarketToday';
import { useV9GuestDrafts } from './useV9GuestDrafts';
import { useV9QuoteBatch } from './useV9QuoteBatch';
import { useV9AlertsScan } from './useV9AlertsScan';
import { V9AttentionPopover } from './V9AttentionPopover';
import base from '@/components/v8/market-v8.module.css';
import styles from './v9-workspace.module.css';

const LearnWorkspace = dynamic(() => import('@/components/learn/LearnWorkspaceV9').then(module => module.LearnWorkspaceV9));
const errorText = (cause: unknown) => (cause instanceof Error ? cause.message : 'Data could not be loaded.');
function subscribeConnection(notify: () => void) {
    window.addEventListener('online', notify);
    window.addEventListener('offline', notify);
    return () => {
        window.removeEventListener('online', notify);
        window.removeEventListener('offline', notify);
    };
}

const navIcons: Record<Exclude<V9View, 'learn' | 'home'>, ReactNode> = {
    market: <path d="M3 12h4l3-7 4 14 3-7h4" />,
    portfolio: <><rect x="3" y="6" width="18" height="14" rx="2" /><path d="M8 6V4h8v2" /></>,
    discover: <><circle cx="12" cy="12" r="9" /><path d="m14.8 9.2-1.8 5.6-5.6 1.8 1.8-5.6 5.6-1.8Z" /></>,
    research: <><path d="M4 19V5" /><path d="M4 19h16" /><path d="m8 15 3-4 3 2 5-6" /></>,
};

export function V9Workspace({ savedPulses }: { savedPulses: SavedMarketPulse[] | null }) {
    const searchParams = useSearchParams();
    const returnsToToday = searchParams.get('returnTo') === 'today';

    const requestedTicker = searchParams.get('ticker')?.trim().toUpperCase();
    const view = resolveV9View(searchParams.get('view'), requestedTicker);
    const showingWatchlist = view === 'research' && searchParams.get('tab') === 'watchlist';
    const [defaults, setDefaults] = useState<SignalConfig | null>(null);
    const { market, mode, enableSocial: social } = { ...(defaults ?? DEFAULT_SIGNAL_CONFIG), ...marketRouteConfig(searchParams) };
    const [collapsed, setCollapsed] = useState(false);
    const [revision, setRevision] = useState(0);
    const [lastStock, setLastStock] = useState<{symbol: string; market: ResearchMarket} | null>(null);
    const tickerMarket = market;
    const ticker = requestedTicker || (lastStock?.market === market ? lastStock.symbol : market === 'MY' ? '1155' : 'AAPL');
    const [isDark, setIsDark] = useState(false);

    const online = useSyncExternalStore(subscribeConnection, () => navigator.onLine, () => true);
    const savedPulse = savedPulses?.find(({ config }) => config.market === market
        && config.mode === mode && config.enableSocial === social);
    const reading = useV9MarketSignal({ market, mode, enableSocial: social },
        view === 'market' && defaults !== null && online, revision, savedPulse);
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

    const quoteBatch = useV9QuoteBatch(records, view === 'portfolio' || showingWatchlist);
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

    const switchView = useCallback((next: V9View) => {
        const target = next === 'research' ? href(next, { ticker, market: tickerMarket }) : href(next);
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
        || (!activeSlot.loading && (!activeSlot.signal || Object.keys(activeSlot.signal.components).length === 0)));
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
    const navItems: readonly { id: keyof typeof navIcons; label: string; shortLabel: string; badge?: string }[] = [
        { id: 'market', label: 'Market Pulse', shortLabel: 'Market', badge: (activeSlot.signal?.composite_score ?? savedPulse?.score)?.toFixed(0) },
        { id: 'portfolio', label: 'Portfolio', shortLabel: 'Portfolio', badge: portfolioCount ? String(portfolioCount) : undefined },
        { id: 'discover', label: 'Discover', shortLabel: 'Discover' },
        { id: 'research', label: 'Stock Research', shortLabel: 'Research', badge: showingWatchlist ? undefined : ticker },
    ];

    const dueReviewByKey = useMemo(() => {
        const map = new Map<string, ReturnType<typeof watchlistReview>>();
        if (workspace !== 'owner' || !records?.length) return map;
        for (const record of records) {
            map.set(`${record.market}:${record.symbol}`, watchlistReview(record, utcDay));
        }
        return map;
    }, [records, utcDay, workspace]);

    const sideWatch = (records && records.length > 0
        ? records.slice(0, 6).map(r => ({ symbol: r.symbol, market: r.market, name: r.companyName || r.symbol }))
        : [
            { symbol: 'AAPL', market: 'US' as const, name: 'Apple Inc.' },
            { symbol: 'MSFT', market: 'US' as const, name: 'Microsoft Corp.' },
            { symbol: '1155', market: 'MY' as const, name: 'Maybank' },
            { symbol: '5347', market: 'MY' as const, name: 'Tenaga Nasional' },
        ]);

    const breadcrumbLabel =
        view === 'market' ? `Market Pulse · ${market}`
        : view === 'portfolio' ? 'Portfolio'
        : view === 'discover' ? 'Discover'
        : view === 'learn' ? 'Learn'
        : showingWatchlist ? 'Watchlist' : `Stock Research · ${ticker}`;

    return (
        <V9Navigation.Provider value={href}>
        <div className={`${base.tokens} ${styles.shell}`} data-collapsed={collapsed} data-testid="v9-workspace">
            <aside className={styles.sidebar} aria-label="Workspace sidebar">
                <div className={styles.brandRow}>
                    <button
                        type="button"
                        className={styles.collapseBtn}
                        onClick={() => setCollapsed(v => !v)}
                        aria-expanded={!collapsed}
                        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                        title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                    >
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                            <rect x="3" y="4" width="18" height="16" rx="2.5" />
                            <path d="M9 4v16" />
                        </svg>
                    </button>
                    <button type="button" className={styles.brandBtn} onClick={() => switchView('market')}>
                        <span className={styles.brandMark} aria-hidden="true">
                            <svg viewBox="0 0 28 24"><path d="M2 12c3.5-8 7.5-8 12 0s8.5 8 12 0" /></svg>
                        </span>
                        <span className={styles.brandTitle}>
                            <strong>Signal</strong>
                        </span>
                    </button>
                </div>

                <nav className={styles.navList} aria-label="Primary navigation">
                    {navItems.map(item => (
                        <button
                            key={item.id}
                            type="button"
                            className={styles.navBtn}
                            aria-current={view === item.id ? 'page' : undefined}
                            onClick={() => switchView(item.id)}
                        >
                            <svg viewBox="0 0 24 24" aria-hidden="true">{navIcons[item.id]}</svg>
                            <span className={styles.navText}>{item.label}</span>
                            {item.badge && <span className={styles.navBadge}>{item.badge}</span>}
                        </button>
                    ))}
                </nav>

                <div className={styles.sideSection}>
                    <div className={styles.sideSectionHead}>
                        <span>{records?.length ? `Watchlist (${records.length})` : 'Quick Stocks'}</span>
                        <Link className={styles.textLink} href={href('research', { tab: 'watchlist' })}>View all</Link>
                    </div>
                    {sideWatch.map(item => {
                        const sideReview = dueReviewByKey.get(`${item.market}:${item.symbol}`);
                        const dueStatus = sideReview?.dueThisWeek ? sideReview.status : null;
                        const dueLabel = dueStatus === 'overdue' ? 'Overdue review' : dueStatus === 'today' ? 'Review due today' : dueStatus === 'upcoming' ? 'Review due this week' : '';
                        return (
                            <button
                                key={`${item.market}:${item.symbol}`}
                                type="button"
                                className={styles.sideWatchRow}
                                onClick={() => openStock(item.symbol, item.market)}
                            >
                                <span className={styles.sideWatchLeft}>
                                    <span className={styles.tickerAvatar} data-market={item.market} aria-hidden="true">{item.symbol.slice(0, 2)}</span>
                                    <span className={styles.sideWatchMeta}>
                                        <b>{item.symbol}</b>
                                        <small>{item.name}</small>
                                    </span>
                                </span>
                                <span className={styles.sideWatchRight}>
                                    {dueStatus && (
                                        <span
                                            className={styles.sideDueDot}
                                            data-status={dueStatus}
                                            data-testid="side-watch-due-dot"
                                            title={dueLabel}
                                            aria-label={dueLabel}
                                        />
                                    )}
                                    <span className={styles.mktTag}>{item.market}</span>
                                </span>
                            </button>
                        );
                    })}
                </div>

                <div className={styles.sideFooter}>
                    <Link className={styles.sideFootLink} aria-current={view === 'learn' ? 'page' : undefined} href={href('learn')}>Learn & Glossary</Link>
                </div>
            </aside>

            <div className={styles.mainCol}>
                <header className={styles.topbar}>
                    <div className={styles.topLead}>
                        <button type="button" className={styles.mobileBrand} onClick={() => switchView('market')}>
                            <span className={styles.brandMark} aria-hidden="true" style={{ width: 28, height: 28 }}>
                                <svg viewBox="0 0 28 24" style={{ width: 15, height: 15 }}><path d="M2 12c3.5-8 7.5-8 12 0s8.5 8 12 0" /></svg>
                            </span>
                            <span>Signal</span>
                        </button>
                        <span className={styles.breadcrumb} aria-label="Current location">
                            <span>Signal /</span> {breadcrumbLabel}
                        </span>
                    </div>

                    <div className={styles.topSearch}>
                        <V8CommandPalette market={market} records={records} guest={workspace === 'guest'} />
                    </div>

                    <div className={styles.topActions}>
                        <V9AttentionPopover
                            records={records}
                            workspace={workspace}
                            utcDay={utcDay}
                            alertsScan={alertsScan}
                        />
                        <button
                            type="button"
                            className={styles.themeToggle}
                            onClick={() => setV8ThemeChoice(isDark ? 'light' : 'dark')}
                            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                        >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                {isDark
                                    ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>
                                    : <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />}
                            </svg>
                            <span>{isDark ? 'Light' : 'Dark'}</span>
                        </button>
                        <V8Settings hasUnsavedGuestNotes={guestDrafts.hasUnsaved} ownerBackup={workspace === 'owner' && loadedRecords && !refreshingWatchlist
                            ? { records: loadedRecords, theme: isDark ? 'dark' : 'light', onRestored: applyRestoredRecords,
                                onImported: mergeSavedOwner, onAccessLost: () => {
                                    setWatchlist({ workspace: 'checking', records: null }); setGuestTick(tick => tick + 1);
                                } } : undefined} />
                    </div>
                </header>

                <main className={styles.pageContent}>
                    {workspaceError && !showingWatchlist && <div className={styles.card} role="alert">
                        {workspaceError}{' '}
                        <button type="button" className={styles.textLink} onClick={() => { setWorkspaceError(''); setGuestTick(value => value + 1); }}>Retry workspace</button>
                    </div>}
                    {returnsToToday && (
                        <div className={styles.todayBanner}>
                            <span>Opened from your Today briefing.</span>
                            <Link className={styles.ghostBtn} href="/research?workspace=today">Back to Today</Link>
                        </div>
                    )}

                    {view === 'learn' && <LearnWorkspace href={href} />}

                    {view === 'market' && savedPulses === null && !activeSlot.signal && (
                        <p role="status">The saved market reading is unavailable.</p>
                    )}
                    {view === 'market' && (
                        <V9MarketView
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
                            onReload={() => setRevision(v => v + 1)}
                        />
                    )}

                    {view === 'portfolio' && (
                        <V9PortfolioView
                            records={records}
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
                </main>
            </div>

            <nav className={styles.mobileNav} aria-label="Mobile navigation">
                {navItems.map(item => (
                    <button
                        key={item.id}
                        type="button"
                        className={styles.mobileNavBtn}
                        aria-current={view === item.id ? 'page' : undefined}
                        onClick={() => switchView(item.id)}
                    >
                        <svg viewBox="0 0 24 24" aria-hidden="true">{navIcons[item.id]}</svg>
                        <span>{item.shortLabel}</span>
                    </button>
                ))}
            </nav>
        </div>
        </V9Navigation.Provider>
    );
}
