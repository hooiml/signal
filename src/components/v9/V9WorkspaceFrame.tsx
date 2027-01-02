'use client';

import { useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { watchlistReview } from '@/lib/research/watchlist-review';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import { V8CommandPalette } from '@/components/shared/CommandPalette';
import { setV8ThemeChoice } from '@/components/shared/ThemeControl';
import { V9AttentionPopover } from './V9AttentionPopover';
import { V9KeyboardShortcuts } from './V9KeyboardShortcuts';
import { useMarketDensity } from './V10MarketDensity';
import { useWorkspaceOrder, workspaceSections } from './V10WorkspaceLayout';
import type { V9AlertsScanState } from './useV9AlertsScan';
import type { V9QuoteBatchState } from './useV9QuoteBatch';
import { V9FindStock, V9Navigation, useV10, type V9View } from './v9-navigation';
import { listingMarks } from './V10IssuerMark';
import base from '@/components/shared/market.module.css';
import styles from './v9-workspace.module.css';
import brief from './v9-brief-trigger.module.css';

const navIcons: Record<Exclude<V9View, 'learn' | 'home'>, ReactNode> = {
    market: <path d="M3 12h4l3-7 4 14 3-7h4" />,
    portfolio: <><rect x="3" y="6" width="18" height="14" rx="2" /><path d="M8 6V4h8v2" /></>,
    discover: <><circle cx="12" cy="12" r="9" /><path d="m14.8 9.2-1.8 5.6-5.6 1.8 1.8-5.6 5.6-1.8Z" /></>,
    research: <><path d="M4 19V5" /><path d="M4 19h16" /><path d="m8 15 3-4 3 2 5-6" /></>,
};

const watchlistIcon = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-5-7 5Z" /></svg>;
const compareIcon = <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17h4l8-10h6m-4-4 4 4-4 4M3 7h4l2 2.5m6 7.5h6m-4-4 4 4-4 4" /></svg>;
const learnIcon = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" />
</svg>;
const briefIcon = <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 20a2 2 0 0 1-2-2V8h4m-2 12h14a2 2 0 0 0 2-2V4H7v14a2 2 0 0 1-2 2Z"/>
    <path d="M10.5 8h7m-7 4h7m-7 4h4"/>
</svg>;

type WorkspaceFrameProps = {
    view: V9View;
    market: ResearchMarket;
    ticker: string;
    showingWatchlist: boolean;
    showingCompare: boolean;
    marketScore?: number;
    portfolioCount: number;
    quotes: V9QuoteBatchState['quotes'];
    quoteStatus: V9QuoteBatchState['status'];
    onRetryQuotes: () => void;
    online: boolean;
    records: readonly ResearchRecord[] | null;
    workspace: 'checking' | 'guest' | 'owner';
    utcDay: string;
    alertsScan: V9AlertsScanState;
    onOpenBrief: () => void;
    isDark: boolean;
    switchView: (next: V9View | 'watchlist') => void;
    openStock: (symbol: string, market: ResearchMarket) => void;
    settings: ReactNode;
    children: ReactNode;
};

function SignalMark() {
    return <span className={styles.brandMark} aria-hidden="true">
        <svg viewBox="0 0 36 36"><path d="M3 22L6 14M10 28 18 6M19 30 25 13M29 23 32 15" /></svg>
    </span>;
}

const dailyChange = new Intl.NumberFormat('en', { signDisplay: 'exceptZero', minimumFractionDigits: 2, maximumFractionDigits: 2 });

// A pointer or keyboard target is a better hint than downloading every workspace.
// Load code only. No prices, scans, or private reads until the selection is made.
function warmView(view: V9View) {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (!navigator.onLine || connection?.saveData || /2g|3g/.test(connection?.effectiveType ?? '')) return;
    const chunk = view === 'discover' ? import('./V9DiscoverView')
        : view === 'research' ? import('./V9ResearchView')
        : view === 'market' ? import('./V9MarketView')
        : view === 'portfolio' ? import('./V9PortfolioDiscoverViews') : null;
    // A failed speculative load must not interrupt the active workspace.
    void chunk?.catch(() => undefined);
}

function ClosingPrices({ closes }: { closes: readonly number[] }) {
    const min = Math.min(...closes);
    const span = Math.max(...closes) - min;
    const last = closes[closes.length - 1];
    const change = last - closes[0];
    const y = (price: number) => span ? 19 - (price - min) / span * 16 : 11;
    const points = closes.map((price, index) =>
        `${2 + index * 39 / (closes.length - 1)},${y(price)}`).join(' ');
    return <svg className={styles.closingPrices} viewBox="0 0 44 22" role="img"
        data-tone={change > 0 ? 'up' : change < 0 ? 'down' : undefined}
        aria-label={`Last ${closes.length} closing prices: ${closes.map(value => value.toFixed(2)).join(', ')}`}>
        <polyline points={points} stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" fill="none" />
        <circle cx="41" cy={y(last)} r="2" fill="var(--surface)" stroke="currentColor" strokeWidth="1.4" />
    </svg>;
}

export function V9WorkspaceFrame({
    view, market, ticker, showingWatchlist, showingCompare, marketScore, portfolioCount, quotes, quoteStatus, onRetryQuotes, online, records, workspace,
    utcDay, alertsScan, isDark, switchView, openStock, onOpenBrief, settings, children,
}: WorkspaceFrameProps) {
    const href = useContext(V9Navigation)!;
    const v10 = useV10();
    const { compact } = useMarketDensity(v10);
    const topbar = useRef<HTMLElement>(null);
    const mobileNav = useRef<HTMLElement>(null);

    function keepFocusVisible(target: HTMLElement) {
        if (!target.matches(':focus-visible') || target.closest('dialog, [popover]')) return;
        // A section jump or user scroll after focus takes precedence over this adjustment.
        const focusScroll = window.scrollY;
        requestAnimationFrame(() => {
            const nav = mobileNav.current;
            if (document.activeElement !== target || window.scrollY !== focusScroll || !nav?.offsetHeight) return;
            const bounds = target.getBoundingClientRect();
            const bottom = nav.getBoundingClientRect().top - 8;
            const top = (topbar.current?.getBoundingClientRect().bottom ?? 0) + 8;
            if (bounds.height > bottom - top) return;
            const shift = bounds.bottom > bottom ? bounds.bottom - bottom : Math.min(0, bounds.top - top);
            if (shift) window.scrollBy({ top: shift, behavior: 'instant' });
        });
    }
    useEffect(() => {
        const header = topbar.current;
        const column = header?.parentElement;
        if (!v10 || !header || !column) return;
        const observer = new ResizeObserver(() => {
            column.style.setProperty('--v10-topbar-height', header.offsetHeight + 'px');
        });
        observer.observe(header);
        return () => {
            observer.disconnect();
            column.style.removeProperty('--v10-topbar-height');
        };
    }, [v10]);
    const [collapsed, setCollapsed] = useState(false);
    const [stocksExpanded, setStocksExpanded] = useState(true);
    const showStocks = !v10 || stocksExpanded;
    const stocksLabel = records?.length ? 'Saved stocks' : 'Quick Stocks';
    useEffect(() => {
        if (!v10 || !online || view !== 'market' || marketScore === undefined || !window.requestIdleCallback
            || !window.matchMedia('(pointer: fine)').matches) return;
        // After the dashboard has settled, prepare just the next scan's code.
        let idle: number | undefined;
        const timer = window.setTimeout(() => {
            idle = window.requestIdleCallback(() => {
                if (document.visibilityState === 'visible') warmView('discover');
            });
        }, 3000);
        return () => {
            window.clearTimeout(timer);
            if (idle !== undefined) window.cancelIdleCallback(idle);
        };
    }, [marketScore, online, v10, view]);
    const moreId = useId();
    const briefTooltipId = useId();
    const moreTrigger = useRef<HTMLButtonElement>(null);
    const shortcuts = useRef<((source: Element | null) => void) | null>(null);
    const moreOptions = useRef<HTMLDivElement>(null);
    const [briefHovered, setBriefHovered] = useState(false);
    const [briefKeyboardFocused, setBriefKeyboardFocused] = useState(false);
    const [briefTooltipDismissed, setBriefTooltipDismissed] = useState(false);
    const showBriefTooltip = !briefTooltipDismissed && (briefHovered || briefKeyboardFocused);
    const openSearch = useRef<(() => void) | null>(null);
    const findStock = useCallback(() => openSearch.current?.(), []);
    const badges: Partial<Record<keyof typeof navIcons, string>> = {
        market: marketScore?.toFixed(0),
        portfolio: portfolioCount ? String(portfolioCount) : undefined,
        research: showingWatchlist ? undefined : ticker,
    };
    const navItems = useWorkspaceOrder(v10).map(id => ({ id, ...workspaceSections[id], badge: badges[id] }));
    const prepare = (target: V9View) => {
        if (!v10 || (target === view && !showingWatchlist)) return;
        return {
            onPointerEnter: (event: React.PointerEvent) => {
                if (event.pointerType === 'mouse') warmView(target);
            },
            onFocus: () => warmView(target),
        };
    };

    useEffect(() => {
        if (!showBriefTooltip) return;
        function dismissOnEscape(event: KeyboardEvent) {
            if (event.key === 'Escape') setBriefTooltipDismissed(true);
        }
        window.addEventListener('keydown', dismissOnEscape, true);
        return () => window.removeEventListener('keydown', dismissOnEscape, true);
    }, [showBriefTooltip]);

    const dueReviewByKey = useMemo(() => {
        const map = new Map<string, ReturnType<typeof watchlistReview>>();
        if (workspace !== 'owner' || !records?.length) return map;
        for (const record of records) {
            map.set(`${record.market}:${record.symbol}`, watchlistReview(record, utcDay));
        }
        return map;
    }, [records, utcDay, workspace]);

    const sideWatch = (records && records.length > 0
        ? records.slice(0, 8).map(r => ({ symbol: r.symbol, market: r.market, name: r.companyName || r.symbol }))
        : [
            { symbol: 'AAPL', market: 'US' as const, name: 'Apple Inc.' },
            { symbol: 'MSFT', market: 'US' as const, name: 'Microsoft Corp.' },
            { symbol: '1155', market: 'MY' as const, name: 'Maybank' },
            { symbol: '5347', market: 'MY' as const, name: 'Tenaga Nasional' },
        ]);

    const hasMissingQuote = quoteStatus === 'ready' && sideWatch.some(item => {
        const quote = quotes.get(`${item.market}:${item.symbol}`);
        return quote?.price == null || !quote.currency;
    });
    const breadcrumbLabel =
        view === 'market' ? 'Market Pulse'
        : view === 'portfolio' ? 'Portfolio'
        : view === 'discover' ? 'Discover'
        : view === 'learn' ? 'Learn'
        : showingWatchlist ? 'Watchlist' : showingCompare ? 'Compare stocks' : 'Stock Research';
    const section = showingWatchlist ? 'watchlist' : showingCompare ? 'compare' : view;
    const params = useSearchParams();
    const pair: Record<string, string> = {};
    if (v10 && view === 'research') {
        for (const key of ['compareFirst', 'comparePeer']) {
            const value = params.get(key);
            if (value && /^(US|MY):[A-Z0-9.-]{1,20}$/.test(value)) pair[key] = value;
        }
    }
    const compareHref = href('research', { market, ticker, tab: 'compare', ...pair });
    const themeIcon = <svg viewBox="0 0 24 24" aria-hidden="true">
        {isDark
            ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>
            : <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />}
    </svg>;
    const context = showingCompare && v10 ? [pair.compareFirst?.slice(3) ?? ticker, pair.comparePeer?.slice(3)].filter(Boolean).join(' / ')
        : view === 'market' ? market : view === 'research' && !showingWatchlist ? ticker : null;

    return (
        <div className={`${base.tokens} ${styles.shell}`} data-signal-version={v10 ? '10' : undefined} data-market-density={compact ? 'compact' : undefined}
            data-collapsed={collapsed} data-section={section} data-testid="v9-workspace">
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
                        <SignalMark />
                        <span className={styles.brandTitle}>
                            <strong>Signal <span className={styles.versionTag} aria-hidden="true">{v10 ? 'V10.117' : 'V9'}</span></strong>
                        </span>
                    </button>
                </div>

                <nav className={styles.navList} aria-label="Primary navigation">
                    <span className={styles.navCaption}>Workspace</span>
                    {navItems.map(item => (
                        <button
                            key={item.id}
                            type="button"
                            className={styles.navBtn}
                            aria-label={collapsed ? item.label : undefined}
                            title={collapsed ? item.label : undefined}
                            aria-current={section === item.id ? 'page' : undefined}
                            {...prepare(item.id)}
                            onClick={() => switchView(item.id)}
                        >
                            <svg viewBox="0 0 24 24" aria-hidden="true">{navIcons[item.id]}</svg>
                            <span className={styles.navText}>{item.label}</span>
                            {item.badge && <span className={styles.navBadge}>{item.badge}</span>}
                        </button>
                    ))}
                    <button type="button" className={styles.navBtn} aria-label="Watchlist"
                        title={collapsed ? 'Watchlist' : undefined} aria-current={showingWatchlist ? 'page' : undefined}
                        onClick={() => switchView('watchlist')}>
                        {watchlistIcon}
                        <span className={styles.navText}>Watchlist</span>
                        {!!records?.length && <span className={styles.navBadge}>{records.length}</span>}
                    </button>
                    <Link className={styles.navBtn} aria-label="Compare stocks" title={collapsed ? 'Compare stocks' : undefined}
                        aria-current={showingCompare ? 'page' : undefined} href={compareHref} prefetch={false}>
                        {compareIcon}
                        <span className={styles.navText}>Compare stocks</span>
                    </Link>
                </nav>

                <div className={styles.sideSection} data-offline={!online}>
                    <div className={styles.sideSectionHead}>
                        {v10 ? (
                            <button type="button" className={styles.textLink} aria-expanded={stocksExpanded}
                                onClick={() => setStocksExpanded(open => !open)}>
                                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                                    <path d={stocksExpanded ? 'M3 6l5 5 5-5' : 'M6 3l5 5-5 5'} />
                                </svg>
                                {stocksLabel}
                            </button>
                        ) : <span>{stocksLabel}</span>}
                        {records?.length
                            ? <Link className={styles.textLink} aria-label="View all saved stocks" href={href('research', { tab: 'watchlist' })}>View all</Link>
                            : <button type="button" className={styles.textLink} aria-label="Search stocks" onClick={findStock}>Search</button>}
                    </div>
                    {showStocks && !!records?.length && (!online || quoteStatus === 'error' || hasMissingQuote) &&
                        <div className={styles.quoteNotice} role="status">
                            {!online ? (quotes.size ? 'Offline · Last quotes' : 'Offline · No quotes') : quotes.size ? 'Partial quotes' : 'Quotes unavailable'}
                            {online && <button type="button" onClick={onRetryQuotes}>Retry</button>}
                        </div>}
                    {showStocks && sideWatch.map(item => {
                        const mark = item.market === 'US' && Object.hasOwn(listingMarks, item.symbol) ? listingMarks[item.symbol] : null;
                        const quote = records?.length ? quotes.get(`${item.market}:${item.symbol}`) : undefined;
                        const change = quote?.dailyChangePercent;
                        const sideReview = dueReviewByKey.get(`${item.market}:${item.symbol}`);
                        const dueStatus = sideReview?.dueThisWeek ? sideReview.status : null;
                        const dueLabel = dueStatus === 'overdue' ? 'Overdue review' : dueStatus === 'today' ? 'Review due today' : dueStatus === 'upcoming' ? 'Review due this week' : '';
                        return (
                            <button
                                key={`${item.market}:${item.symbol}`}
                                type="button"
                                className={styles.sideWatchRow}
                                {...prepare('research')}
                                onClick={() => openStock(item.symbol, item.market)}
                            >
                                <span className={styles.sideWatchLeft} title={`${item.symbol} · ${item.name}`}>
                                    <span className={styles.tickerAvatar} data-market={item.market} data-mark={mark ? item.symbol : undefined} aria-hidden="true">{mark ?? item.symbol.slice(0, 2)}</span>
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
                                    {quote?.recentCloses && quote.price != null && quote.currency && <ClosingPrices closes={quote.recentCloses} />}
                                    <span className={styles.sideQuote} data-loading={quoteStatus === 'loading'} title={quote?.observedAt ? `Observed ${quote.observedAt}` : undefined}>
                                        {quote?.price != null && quote.currency && <small>{quote.currency} {quote.price.toFixed(2)}</small>}
                                        {change != null && quote?.price != null && quote.currency
                                            ? <span className={styles.dayChange} data-tone={change > 0 ? 'up' : change < 0 ? 'down' : undefined}
                                                title={quote.observedAt ? `Daily change · ${quote.observedAt}` : 'Daily change · Date unavailable'}>
                                                <span className={styles.visuallyHidden}>Daily change </span>{dailyChange.format(change)}%
                                            </span>
                                            : <span className={styles.mktTag}>{item.market}</span>}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </div>

                <div className={styles.sideFooter}>
                    <Link className={styles.sideFootLink} aria-label="Learn & Glossary" title={collapsed ? 'Learn & Glossary' : undefined}
                        aria-current={view === 'learn' ? 'page' : undefined} href={href('learn')}>
                        {learnIcon}
                        <span className={styles.navText}>Learn &amp; Glossary</span>
                    </Link>
                </div>
            </aside>

            <div className={styles.mainCol}>
                <header ref={topbar} className={styles.topbar}>
                    <div className={styles.topLead}>
                        <button type="button" className={styles.mobileBrand} aria-label="Signal" onClick={() => switchView('market')}>
                            <SignalMark />
                        </button>
                        <span className={styles.mobileTitle} aria-current="page" aria-live="polite">
                            {showingCompare ? 'Compare' : v10 && !showingWatchlist && view === 'research' ? 'Research' : breadcrumbLabel}
                        </span>
                        <span className={styles.breadcrumb} aria-label="Current location">
                            {breadcrumbLabel}{context && <span>{context}</span>}
                        </span>
                    </div>

                    <div className={styles.topSearch}>
                        <V8CommandPalette openRef={openSearch} market={market} records={records} guest={workspace === 'guest'} />
                    </div>

                    <div className={styles.topActions}>
                        {v10 && <Link className={styles.quickSaved} href={href('research', { tab: 'watchlist' })} aria-label={'Watchlist' + (records ? ', '+records.length+' saved' : '')}>
                            {watchlistIcon}{!!records?.length && <span>{records.length}</span>}
                        </Link>}
                        <V9KeyboardShortcuts navigate={switchView} openRef={shortcuts} />
                        <button type="button" className={brief.trigger} aria-label="Open daily market brief" aria-haspopup="dialog"
                            aria-describedby={showBriefTooltip ? briefTooltipId : undefined}
                            onPointerEnter={event => {
                                if (event.pointerType !== 'mouse') return;
                                setBriefHovered(true);
                                setBriefTooltipDismissed(false);
                            }}
                            onPointerLeave={() => setBriefHovered(false)}
                            onPointerDown={() => setBriefTooltipDismissed(true)}
                            onFocus={event => {
                                if (!event.currentTarget.matches(':focus-visible')) return;
                                setBriefKeyboardFocused(true);
                                setBriefTooltipDismissed(false);
                            }}
                            onBlur={() => setBriefKeyboardFocused(false)}
                            onClick={event => {
                                event.currentTarget.focus({ preventScroll: true });
                                setBriefTooltipDismissed(true);
                                onOpenBrief();
                            }}>
                            {briefIcon}
                            {showBriefTooltip && <span id={briefTooltipId} role="tooltip" className={brief.tooltip}>Daily market brief</span>}
                        </button>
                        <V9AttentionPopover
                            records={records}
                            workspace={workspace}
                            utcDay={utcDay}
                            alertsScan={alertsScan}
                        />
                        <button
                            type="button"
                            className={`${styles.themeToggle} ${styles.desktopTheme}`}
                            onClick={() => setV8ThemeChoice(isDark ? 'light' : 'dark')}
                            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                        >
                            {themeIcon}
                            <span>{isDark ? 'Light' : 'Dark'}</span>
                        </button>
                        {settings}
                        <button type="button" ref={moreTrigger} className={styles.moreTrigger} aria-label="More workspace options" popoverTarget={moreId}>
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                                {[5, 12, 19].map(cx => <circle key={cx} cx={cx} cy="12" r="1.7" />)}
                            </svg>
                        </button>
                        <div ref={moreOptions} className={styles.mobileOptions} id={moreId} popover="auto" onClick={event => {
                            if (event.target instanceof Element && event.target.closest('a,button') && event.currentTarget.matches(':popover-open')) {
                                event.currentTarget.hidePopover();
                            }
                        }}>
                            <button type="button" aria-haspopup="dialog" onClick={() => {
                                moreOptions.current?.hidePopover();
                                moreTrigger.current?.focus({ preventScroll: true });
                                setBriefTooltipDismissed(true);
                                onOpenBrief();
                            }}>
                                {briefIcon} Daily market brief
                            </button>
                            <Link href={href('research', { tab: 'watchlist' })} aria-current={showingWatchlist ? 'page' : undefined}>{watchlistIcon} Watchlist</Link>
                            <Link href={compareHref} prefetch={false} aria-current={showingCompare ? 'page' : undefined}>{compareIcon} Compare stocks</Link>
                            <Link href={href('learn')} aria-current={view === 'learn' ? 'page' : undefined}>{learnIcon} Learn &amp; Glossary</Link>
                            {v10 && <button type="button" aria-haspopup="dialog" onClick={() => {
                                moreOptions.current?.hidePopover();
                                shortcuts.current?.(moreTrigger.current);
                            }}>
                                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="3" /><path d="M6 10h2m3 0h2m3 0h2M7 14h10" /></svg>
                                Keyboard shortcuts
                            </button>}
                            <button type="button" onClick={() => setV8ThemeChoice(isDark ? 'light' : 'dark')}>
                                {themeIcon} Switch to {isDark ? 'light' : 'dark'} theme
                            </button>
                        </div>
                    </div>
                </header>

                <main className={styles.pageContent} onFocus={v10 ? event => keepFocusVisible(event.target) : undefined}>
                    <V9FindStock.Provider value={findStock}>{children}</V9FindStock.Provider>
                </main>
            </div>

            <nav ref={mobileNav} className={styles.mobileNav} aria-label="Mobile navigation">
                {navItems.map(item => (
                    <button
                        key={item.id}
                        type="button"
                        className={styles.mobileNavBtn}
                        aria-current={section === item.id ? 'page' : undefined}
                        {...prepare(item.id)}
                        onClick={() => switchView(item.id)}
                    >
                        <svg viewBox="0 0 24 24" aria-hidden="true">{navIcons[item.id]}</svg>
                        <span>{item.shortLabel}</span>
                    </button>
                ))}
            </nav>
        </div>
    );
}
