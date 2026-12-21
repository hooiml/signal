'use client';

import { useState, type ReactNode } from 'react';
import type { WatchlistSort } from '@/lib/research/watchlist-review';
import { ResearchHoldingsV8 } from '../shared/ResearchHoldings';
import { ResearchWatchlistV8, type WatchlistProps, type WatchlistView } from '../shared/ResearchWatchlist';
import { V8SegmentedControl } from '../shared/SegmentedControl';
import styles from '../shared/research-connected.module.css';

const homeTabs = ['watchlist', 'discover', 'holdings'] as const;
type HomeTab = typeof homeTabs[number];

// The Research home before a stock is chosen; holdings stay separate from saved research.
export function ResearchHomeV8({ preferDiscover, discover, ...watchlist }: WatchlistProps & { preferDiscover: boolean; discover: ReactNode }) {
    const [chosen, setChosen] = useState<HomeTab | null>(preferDiscover ? 'discover' : null);
    const [sort, setSort] = useState<WatchlistSort>('saved');
    const [view, setView] = useState<WatchlistView>('all');
    // Until the user picks a tab, open the watchlist when it has stocks and Discover otherwise.
    const tab: HomeTab = chosen ?? (watchlist.records?.length ? 'watchlist' : 'discover');
    const count = watchlist.records ? `${watchlist.records.length}` : '…';
    return <section className={styles.home} aria-label="Research home">
        <V8SegmentedControl kind="tabs" label="Research home" className={styles.homeTabs} value={tab} onChange={setChosen} options={homeTabs.map(value => ({
            value, id: `home-tab-${value}`, controls: `home-panel-${value}`,
            label: value === 'watchlist' ? <>Watchlist <span className={styles.homeCount}>{count}</span></> : value === 'discover' ? 'Discover' : 'Holdings',
        }))} />
        {tab === 'watchlist' ? <div id="home-panel-watchlist" role="tabpanel" aria-labelledby="home-tab-watchlist" className={styles.homePanel}>
            <ResearchWatchlistV8 {...watchlist}
                sort={sort} onSort={value => { setChosen('watchlist'); setSort(value); }}
                view={view} onView={value => { setChosen('watchlist'); setView(value); }}
                onQuery={value => { setChosen('watchlist'); watchlist.onQuery(value); }}
                onMarket={value => { setChosen('watchlist'); watchlist.onMarket(value); }}
                onReload={() => { setChosen('watchlist'); watchlist.onReload(); }}
                onOpenDiscover={() => setChosen('discover')} />
        </div> : tab === 'discover' ? <div id="home-panel-discover" role="tabpanel" aria-labelledby="home-tab-discover">{discover}</div>
            : <div id="home-panel-holdings" role="tabpanel" aria-labelledby="home-tab-holdings" className={styles.homePanel}>
                {watchlist.records === null && watchlist.status}
                <ResearchHoldingsV8 records={watchlist.records} onOpen={watchlist.onOpen} />
            </div>}
    </section>;
}
