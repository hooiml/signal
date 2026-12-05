'use client';

import { useContext, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { watchlistReview } from '@/lib/research/watchlist-review';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import { V8CommandPalette } from '@/components/v8/V8CommandPalette';
import { setV8ThemeChoice } from '@/components/v8/V8ThemeControl';
import { V9AttentionPopover } from './V9AttentionPopover';
import { V9KeyboardShortcuts } from './V9KeyboardShortcuts';
import type { V9AlertsScanState } from './useV9AlertsScan';
import { V9Navigation, type V9View } from './v9-navigation';
import base from '@/components/v8/market-v8.module.css';
import styles from './v9-workspace.module.css';

const navIcons: Record<Exclude<V9View, 'learn' | 'home'>, ReactNode> = {
    market: <path d="M3 12h4l3-7 4 14 3-7h4" />,
    portfolio: <><rect x="3" y="6" width="18" height="14" rx="2" /><path d="M8 6V4h8v2" /></>,
    discover: <><circle cx="12" cy="12" r="9" /><path d="m14.8 9.2-1.8 5.6-5.6 1.8 1.8-5.6 5.6-1.8Z" /></>,
    research: <><path d="M4 19V5" /><path d="M4 19h16" /><path d="m8 15 3-4 3 2 5-6" /></>,
};

type WorkspaceFrameProps = {
    view: V9View;
    market: ResearchMarket;
    ticker: string;
    showingWatchlist: boolean;
    marketScore?: number;
    portfolioCount: number;
    records: readonly ResearchRecord[] | null;
    workspace: 'checking' | 'guest' | 'owner';
    utcDay: string;
    alertsScan: V9AlertsScanState;
    isDark: boolean;
    switchView: (next: V9View | 'watchlist') => void;
    openStock: (symbol: string, market: ResearchMarket) => void;
    settings: ReactNode;
    children: ReactNode;
};

export function V9WorkspaceFrame({
    view, market, ticker, showingWatchlist, marketScore, portfolioCount, records, workspace,
    utcDay, alertsScan, isDark, switchView, openStock, settings, children,
}: WorkspaceFrameProps) {
    const href = useContext(V9Navigation)!;
    const [collapsed, setCollapsed] = useState(false);
    const navItems: readonly { id: keyof typeof navIcons; label: string; shortLabel: string; badge?: string }[] = [
        { id: 'market', label: 'Market Pulse', shortLabel: 'Market', badge: marketScore?.toFixed(0) },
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
                        <button type="button" className={styles.mobileBrand} aria-label="Signal" onClick={() => switchView('market')}>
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
                        <V9KeyboardShortcuts navigate={switchView} />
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
                        {settings}
                    </div>
                </header>

                <main className={styles.pageContent}>{children}</main>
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
    );
}
