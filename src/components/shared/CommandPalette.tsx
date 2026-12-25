'use client';

import { Fragment, useCallback, useContext, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { V9Navigation, useV10, type V9Href } from '@/components/v9/v9-navigation';
import { v10GlossaryTerms } from '@/lib/learn/glossary';
import { readRecentTickers, RECENT_TICKERS_STORAGE_KEY, searchLocalResearchRecords, type RecentTicker } from '@/lib/research/command-search';
import type { ResearchRecord } from '@/lib/types/research';
import { paletteComparePairs } from '@/lib/research/palette-actions';
import styles from './command-palette.module.css';

type CommandItem = {
    id: string;
    title: string;
    subtitle: string;
    tag: string;
    href: string;
};

const V8_STATIC_ITEMS = (market: 'US' | 'MY'): readonly CommandItem[] => [
    { id: 'mkt-us', title: 'US Market Pulse', subtitle: 'Composite score, evidence coverage & brief', tag: 'Market', href: '/main-v8?market=US' },
    { id: 'mkt-my', title: 'Malaysia · Bursa Market Pulse', subtitle: 'FBM KLCI conditions, coverage & brief', tag: 'Market', href: '/main-v8?market=MY' },
    { id: 'res-home', title: 'Stock Research Home', subtitle: 'Watchlist and security lookup', tag: 'Research', href: `/research-v8?market=${market}` },
    { id: 'disc-trend', title: 'Discover · Trending Top 20', subtitle: 'US large-cap sustained momentum scan', tag: 'Discover', href: '/research-v8?market=US&discover=trending#discover' },
    { id: 'disc-pick', title: 'Discover · Stock Picker', subtitle: 'Rule-based fundamental shortlist', tag: 'Discover', href: '/research-v8?market=US&discover=picker#discover' },
    { id: 'disc-cal', title: 'Earnings Calendar', subtitle: 'Upcoming earnings announcements', tag: 'Calendar', href: `/research-v8?market=${market}&discover=calendar#discover` },
    { id: 'learn', title: 'Learn · Metrics & Methodology', subtitle: 'Plain-English lessons for market indicators', tag: 'Learn', href: '/learn' },
];

const V9_STATIC_ITEMS = (v9: V9Href): readonly CommandItem[] => [
    { id: 'mkt-us', title: 'US Market Pulse', subtitle: 'Composite score, evidence coverage & brief', tag: 'Market', href: v9('market', { market: 'US' }) },
    { id: 'mkt-my', title: 'Malaysia · Bursa Market Pulse', subtitle: 'FBM KLCI conditions, coverage & brief', tag: 'Market', href: v9('market', { market: 'MY' }) },
    { id: 'port-hold', title: 'Portfolio · Holdings', subtitle: 'Local holdings, live market values & currency sleeves', tag: 'Portfolio', href: v9('portfolio') },
    { id: 'port-factors', title: 'Portfolio · Factor exposure', subtitle: '10-factor sensitivity matrix across saved holdings', tag: 'Portfolio', href: v9('portfolio', { tab: 'factors' }) },
    { id: 'res-home', title: 'Stock Research · Watchlist', subtitle: 'Saved watchlist, review queue & security lookup', tag: 'Research', href: v9('research', { tab: 'watchlist' }) },
    { id: 'disc-trend', title: 'Discover · Trending Top 20', subtitle: 'US large-cap sustained momentum scan', tag: 'Discover', href: v9('discover', { market: 'US', discover: 'trending' }) },
    { id: 'disc-early', title: 'Discover · Early trends', subtitle: 'Emerging and confirmed momentum candidates', tag: 'Discover', href: v9('discover', { market: 'US', discover: 'early' }) },
    { id: 'disc-pick', title: 'Discover · Stock Picker', subtitle: 'Rule-based fundamental shortlist', tag: 'Discover', href: v9('discover', { market: 'US', discover: 'picker' }) },
    { id: 'disc-cal', title: 'Discover · Calendar', subtitle: 'Upcoming earnings, reviews & macro releases', tag: 'Calendar', href: v9('discover', { discover: 'calendar' }) },
    { id: 'disc-alerts', title: 'Discover · Alerts', subtitle: 'On-demand conditions & structured trigger coverage', tag: 'Alerts', href: v9('discover', { discover: 'alerts' }) },
    { id: 'learn', title: 'Learn · Metrics & Methodology', subtitle: 'Plain-English lessons for market indicators', tag: 'Learn', href: v9('learn') },
    { id: 'glossary', title: 'Glossary', subtitle: 'Search Market, Research and Portfolio terms', tag: 'Learn', href: v9('learn', { tab: 'glossary' }) },
    { id: 'port-scenarios', title: 'Portfolio · What-if & Scenarios', subtitle: 'Test a trade and see how it changes portfolio value and factor exposure', tag: 'Portfolio', href: v9('portfolio', { tab: 'what-if' }) },
    { id: 'port-manage', title: 'Manage portfolio', subtitle: 'Holdings, transaction imports and reconciliation', tag: 'Portfolio', href: v9('portfolio', { tab: 'manage' }) },
    { id: 'port-dividends', title: 'Dividends & Cash Flow', subtitle: 'Income calendar and upcoming distributions', tag: 'Portfolio', href: v9('portfolio', { tab: 'manage', planning: 'dividends' }) },
    { id: 'port-fx', title: 'FX Impact', subtitle: 'Currency performance', tag: 'Portfolio', href: v9('portfolio', { tab: 'manage', planning: 'fx' }) },
    { id: 'port-policy', title: 'Policy Checks', subtitle: 'Review your investment policy', tag: 'Portfolio', href: v9('portfolio', { tab: 'manage', planning: 'policy' }) },
    { id: 'watch-insights', title: 'Watchlist Insights', subtitle: 'Review changes to saved stocks', tag: 'Research', href: v9('research', { tab: 'watchlist', health: 'changes' }) },
];

/** Local-only keyboard command palette (Ctrl/Cmd+K) for fast navigation without network calls. */
export function V8CommandPalette({
    market = 'US',
    records = null,
    guest = false,
    openRef,
}: {
    openRef?: Ref<() => void>;
    market?: 'US' | 'MY';
    records?: readonly ResearchRecord[] | null;
    guest?: boolean;
}) {
    const v9 = useContext(V9Navigation);
    const v10 = useV10();
    const dialogRef = useRef<HTMLDialogElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const resultListRef = useRef<HTMLDivElement>(null);
    const openerRef = useRef<HTMLElement | null>(null);
    const titleId = useId();
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [activeIndex, setActiveIndex] = useState(0);
    const [recentTickers, setRecentTickers] = useState<readonly RecentTicker[]>([]);

    useEffect(() => {
        if (!open || !v9) return;
        const refresh = (event: StorageEvent) => {
            if (event.key === null || event.key === RECENT_TICKERS_STORAGE_KEY) setRecentTickers(readRecentTickers());
        };
        window.addEventListener('storage', refresh);
        return () => window.removeEventListener('storage', refresh);
    }, [open, v9]);

    const openPalette = useCallback(() => {
        if (dialogRef.current?.open) return;
        const active = document.activeElement;
        openerRef.current = active instanceof HTMLElement && active !== document.body ? active : triggerRef.current;
        setQuery('');
        setActiveIndex(0);
        if (v9) setRecentTickers(readRecentTickers());
        dialogRef.current?.showModal();
        setOpen(true);
        requestAnimationFrame(() => inputRef.current?.focus());
    }, [v9]);

    useImperativeHandle(openRef, () => openPalette, [openPalette]);

    function closePalette() {
        dialogRef.current?.close();
    }

    const navigateTo = useCallback((href: string) => {
        closePalette();
        if (v9) {
            window.history.pushState(null, '', href);
            const fragment = new URL(href, window.location.href).hash;
            const target = fragment && document.getElementById(fragment.slice(1));
            if (target) target.scrollIntoView({ block: 'start' });
            else window.scrollTo(0, 0);
        } else {
            window.location.assign(href);
        }
    }, [v9]);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                if (dialogRef.current?.open) dialogRef.current.close();
                else openPalette();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [openPalette]);

    const items = useMemo(() => {
        if (!open) return [];
        const trimmed = query.trim();
        const lower = trimmed.toLowerCase();
        if (!v9) {
            const base = V8_STATIC_ITEMS(market).filter(item =>
                !lower || item.title.toLowerCase().includes(lower) || item.subtitle.toLowerCase().includes(lower) || item.tag.toLowerCase().includes(lower)
            );
            if (/^[A-Za-z0-9.-]{1,10}$/.test(trimmed)) {
                const sym = trimmed.toUpperCase();
                const isMalaysiaCode = /^\d{4}(\.KL)?$/.test(sym);
                const targetMarket: 'US' | 'MY' = isMalaysiaCode ? 'MY' : market;
                const direct: CommandItem = {
                    id: `direct-${targetMarket}-${sym}`,
                    title: `Open ${sym} in Research (${targetMarket})`,
                    subtitle: 'Jump straight to security quote, financials & notes',
                    tag: 'Ticker',
                    href: `/research-v8?ticker=${encodeURIComponent(sym)}&market=${targetMarket}`,
                };
                return [direct, ...base];
            }
            return base;
        }

        const staticRoutes = V9_STATIC_ITEMS(v9).filter(item =>
            !lower || item.title.toLowerCase().includes(lower) || item.subtitle.toLowerCase().includes(lower) || item.tag.toLowerCase().includes(lower)
        );
        const termHits: CommandItem[] = v10 && lower.length >= 2 ? v10GlossaryTerms
            .filter(term => lower.split(/\s+/).every(word => `${term.label.toLowerCase()} ${term.id}`.includes(word)))
            .map(term => ({
                id: `term:${term.id}`, title: term.label, subtitle: term.category, tag: 'Glossary',
                href: v9('learn', { term: term.id }),
            })) : [];
        const localHits: CommandItem[] = trimmed
            ? searchLocalResearchRecords(records ?? [], trimmed, { guest }).map(hit => ({
                id: hit.id,
                title: hit.title,
                subtitle: hit.subtitle,
                tag: hit.tag,
                href: v9('research', { ticker: hit.symbol, market: hit.market, ...(hit.tab ? { tab: hit.tab } : {}) }),
            }))
            : [];
        const savedOverviewIds = new Set(localHits.filter(hit => hit.id.startsWith('saved:')).map(hit => hit.id.slice('saved:'.length)));
        const recentItems: CommandItem[] = recentTickers
            .filter(item => {
                if (savedOverviewIds.has(`${item.market}:${item.symbol}`)) return false;
                if (!lower) return true;
                return `${item.symbol} ${item.companyName ?? ''} ${item.market} recent`.toLowerCase().includes(lower);
            })
            .map(item => ({
                id: `recent:${item.market}:${item.symbol}`,
                title: item.companyName ? `${item.symbol} · ${item.companyName}` : `${item.symbol} (${item.market})`,
                subtitle: `Recent ${item.market} research`,
                tag: 'Recent',
                href: v9('research', { ticker: item.symbol, market: item.market }),
            }));

        const directItems: CommandItem[] = [];
        if (/^[A-Za-z0-9.-]{1,10}$/.test(trimmed)) {
            const sym = trimmed.toUpperCase();
            const isMalaysiaCode = /^\d{4}(\.KL)?$/.test(sym);
            const targetMarket: 'US' | 'MY' = isMalaysiaCode ? 'MY' : market;
            if (!savedOverviewIds.has(`${targetMarket}:${sym}`)) {
                directItems.push({
                    id: `direct-${targetMarket}-${sym}`,
                    title: `Open ${sym} in Research (${targetMarket})`,
                    subtitle: 'Jump straight to security quote, financials & notes',
                    tag: 'Ticker',
                    href: v9('research', { ticker: sym, market: targetMarket }),
                });
            }
        }

        const actions: CommandItem[] = [];
        if (lower === 'due') actions.push({
            id: 'action-due', title: 'Watchlist · Due this week', subtitle: guest ? 'Guest bookmarks have no review schedule' : 'Open the due-review filter',
            tag: 'Action', href: v9('research', { tab: 'watchlist', reviewFilter: 'due' }),
        });
        if (lower === 'unpriced') actions.push({
            id: 'action-unpriced', title: 'Holdings · Unpriced positions', subtitle: 'Show only positions without a usable price',
            tag: 'Action', href: v9('portfolio', { holdingsFilter: 'unpriced' }),
        });
        if (lower === 'stress') actions.push({
            id: 'action-stress', title: 'What-if · Factor stress test', subtitle: 'Open the factor stress test',
            tag: 'Action', href: v9('portfolio', { tab: 'what-if', scenario: 'factor-stress' }) + '#factor-stress',
        });
        for (const pair of paletteComparePairs(trimmed, [...(records ?? []), ...recentTickers])) {
            actions.push({
                id: `compare:${pair.compareFirst}:${pair.comparePeer}`, title: `Compare ${pair.compareFirst} with ${pair.comparePeer}`,
                subtitle: 'Open both listings in Research Compare', tag: 'Compare', href: v9('research', { tab: 'compare', ...pair }),
            });
        }
        return trimmed
            ? [...actions, ...localHits, ...termHits, ...directItems, ...recentItems.filter(item => !directItems.some(direct => direct.href === item.href)), ...staticRoutes]
            : [...recentItems, ...staticRoutes];
    }, [guest, market, open, query, recentTickers, records, v9, v10]);

    const choosePair = items.filter(item => item.tag === 'Compare').length > 1;
    const boundedIndex = activeIndex < 0 && !choosePair ? 0 : Math.min(activeIndex, items.length - 1);
    const browsing = !query.trim();

    return <>
        <button
            ref={triggerRef}
            type="button"
            className={styles.trigger}
            aria-label={v9 ? 'Search stocks or pages (Ctrl+K)' : 'Quick jump (Ctrl+K)'}
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={openPalette}
        >
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.35-4.35" /></svg>
            <span className={styles.triggerText}>{v9 ? 'Search stocks or pages' : 'Quick jump…'}</span>
            <kbd className={styles.kbd} aria-hidden="true">{v9 ? 'Ctrl / ⌘ K' : '⌘K'}</kbd>
        </button>

        <dialog
            ref={dialogRef}
            className={v9 ? `${styles.dialog} ${styles.v9Dialog}` : styles.dialog}
            aria-labelledby={titleId}
            onClose={() => {
                setOpen(false);
                const opener = openerRef.current;
                (opener?.isConnected ? opener : triggerRef.current)?.focus({ preventScroll: true });
            }}
            onClick={event => {
                const box = event.currentTarget.getBoundingClientRect();
                if (event.target === event.currentTarget && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) {
                    closePalette();
                }
            }}
        >
            <div className={styles.searchRow}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.35-4.35" /></svg>
                <label id={titleId} htmlFor={`${titleId}-input`} style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clipPath: 'inset(50%)' }}>
                    {v9 ? 'Search stocks or pages' : 'Quick jump to market, research or ticker'}
                </label>
                <input
                    ref={inputRef}
                    id={`${titleId}-input`}
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    className={styles.searchInput}
                    value={query}
                    placeholder={v9 ? 'Search stocks or pages…' : 'Jump to US, Malaysia, Discover, or type AAPL / 1155…'}
                    onChange={event => { setQuery(event.target.value); setActiveIndex(-1); }}
                    onKeyDown={event => {
                        if (event.key === 'Escape') {
                            event.preventDefault();
                            closePalette();
                        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                            event.preventDefault();
                            if (!items.length) return;
                            const step = event.key === 'ArrowDown' ? 1 : -1;
                            const next = boundedIndex < 0 && step < 0 ? items.length - 1 : (boundedIndex + step + items.length) % items.length;
                            setActiveIndex(next);
                            resultListRef.current?.querySelectorAll('a')[next]?.scrollIntoView({ block: 'nearest' });
                        } else if (event.key === 'Enter' && items[boundedIndex]) {
                            event.preventDefault();
                            navigateTo(items[boundedIndex].href);
                        }
                    }}
                />
                <button type="button" className={styles.closeBtn} onClick={closePalette} aria-label={v9 ? 'Close search' : 'Close quick jump'}>{v9 ? 'Close' : 'Esc'}</button>
            </div>
            <div className={styles.visuallyHidden} role="status">
                {open && (items[boundedIndex] ? `${items[boundedIndex].title}, ${boundedIndex + 1} of ${items.length}` : choosePair ? 'Choose which listings to compare with the arrow keys.' : v9 ? 'No matches found' : 'No matching destinations')}
            </div>
            {v9 && browsing && <div className={styles.examples} role="group" aria-label="Try a command">
                <span className={styles.exampleLabel}>Try a command</span>
                {['Compare AAPL MSFT', 'unpriced', guest || !records?.length ? 'stress' : 'due'].map(command =>
                    <button key={command} type="button" onClick={() => {
                        setQuery(command);
                        setActiveIndex(-1);
                        inputRef.current?.focus();
                    }}>{command}</button>)}
            </div>}
            {choosePair && <p className={styles.comparePrompt}>Multiple listings match. Choose which listings to compare.</p>}
            <div ref={resultListRef} className={styles.list}>
                {v9 && !browsing && items.length > 0 && <h2 className={styles.resultHeading}>Results</h2>}
                {items.length > 0 ? items.map((item, index) => <Fragment key={item.id}>
                    {v9 && browsing && (index === 0 || (items[index - 1].tag === 'Recent' && item.tag !== 'Recent')) &&
                        <h2 className={styles.resultHeading}>{item.tag === 'Recent' ? 'Recently viewed' : 'Pages'}</h2>}
                    <a
                        href={item.href}
                        className={styles.item}
                        data-active={index === boundedIndex}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={event => {
                            if (v9 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) {
                                event.preventDefault();
                                navigateTo(item.href);
                            } else {
                                closePalette();
                            }
                        }}
                    >
                        <span className={styles.itemText}>
                            <b>{item.title}</b>
                            <small>{item.subtitle}</small>
                        </span>
                        <span className={styles.itemTag}>{item.tag}</span>
                    </a>
                </Fragment>) : <div className={styles.empty}>{v9 ? <>
                    <strong>No matches found</strong>
                    <span>Try a stock symbol like AAPL or a page name like Calendar.</span>
                </> : 'No matching destinations. Try a ticker like AAPL or 1155.'}</div>}
            </div>
            {v9 && (
                <div className={styles.privacyNote}>
                    <span>Search stays in this browser.</span>
                    {v10 && <button type="button" onClick={() => navigateTo(v9('research', { tab: 'watchlist' }) + '#company-search')}>Company lookup ↗</button>}
                    {items.length > 0 && <span className={styles.keyHints}><kbd>↑</kbd> <kbd>↓</kbd> Select <kbd>Enter</kbd> Open</span>}
                </div>
            )}
        </dialog>
    </>;
}
