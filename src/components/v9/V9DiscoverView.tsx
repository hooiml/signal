'use client';

import { lazy, Suspense, useCallback, useContext, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { OwnerAccessNotice } from '@/components/OwnerAccessNotice';
import { ResearchDiscoverV8 } from '@/components/shared/ResearchDiscover';
import { parseDiscoverView } from '@/components/shared/discover-view';
import type { PortfolioHoldingsLoadResult } from '@/lib/portfolio/holdings-client';
import { parseEarningsCalendarTarget } from '@/lib/research/earnings-ticket';
import { saveGuestSecurity } from '@/lib/research/guest-workspace';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import { useV10, V9Navigation } from './v9-navigation';
import { useV9OwnerResearch } from './useV9OwnerResearch';
import { V10MalaysiaDiscover } from './V10MalaysiaDiscover';
import discover from './v9-discover.module.css';
import styles from './v9-workspace.module.css';
import journal from './decision-journal.module.css';
import ideas from './v10-trending-ideas.module.css';

const DecisionJournal = lazy(() => import('./DecisionJournal'));

const discoverScope = {
    trending: 'US stock scan',
    early: 'US stock scan',
    picker: 'US stocks · Paper baskets',
    calendar: 'US earnings · Saved reviews and local events',
    alerts: 'US and Malaysia watchlists',
} as const;

export function V9DiscoverView({
    records,
    watchlistUnavailable,
    portfolioHoldings,
    workspace,
    onSavedOwner,
    onSavedGuest,
    onOpenStock,
}: {
    readonly records: readonly ResearchRecord[] | null;
    readonly watchlistUnavailable: boolean;
    readonly portfolioHoldings: PortfolioHoldingsLoadResult | null;
    readonly workspace: 'checking' | 'guest' | 'owner';
    readonly onSavedOwner: (record: ResearchRecord) => void;
    readonly onSavedGuest: () => void;
    readonly onOpenStock: (symbol: string, market: ResearchMarket) => void;
}) {
    const v9Href = useContext(V9Navigation)!;
    const v10 = useV10();
    const [journalOpened, setJournalOpened] = useState(false);
    const router = useRouter();
    const searchParams = useSearchParams();
    const writer = useV9OwnerResearch(workspace === 'owner', onSavedOwner);
    const guestSavingRef = useRef(false);
    const view = parseDiscoverView(searchParams.get('discover')) ?? 'trending';
    const calendarTarget = view === 'calendar' ? parseEarningsCalendarTarget(
        searchParams.get('ticker')?.trim().toUpperCase(), searchParams.get('market') ?? undefined, searchParams.get('calendarDate') ?? undefined,
    ) : undefined;

    const saveToWatchlist = useCallback(async (symbol: string, name: string): Promise<{ ok: boolean; error?: string }> => {
        const cleanSymbol = symbol.trim().toUpperCase();
        const cleanName = name.trim() || cleanSymbol;
        if (workspace === 'checking') {
            return { ok: false, error: 'Loading watchlist…' };
        }
        if (workspace === 'owner') {
            const ok = await writer.create({
                symbol: cleanSymbol,
                market: 'US',
                companyName: cleanName,
                saveOnly: true,
            });
            return ok ? { ok: true } : { ok: false, error: 'Unable to save to watchlist.' };
        }
        if (guestSavingRef.current) return { ok: false, error: 'Saving in progress…' };
        guestSavingRef.current = true;
        try {
            await saveGuestSecurity(cleanSymbol, 'US', cleanName);
            onSavedGuest();
            return { ok: true };
        } catch (cause) {
            return {
                ok: false,
                error: cause instanceof Error ? cause.message : 'Unable to save to watchlist.',
            };
        } finally {
            guestSavingRef.current = false;
        }
    }, [onSavedGuest, workspace, writer]);

    if (v10 && searchParams.get('discover') === 'malaysia') {
        return <V10MalaysiaDiscover records={workspace === 'checking' ? null : records}
            watchlistUnavailable={watchlistUnavailable} early={searchParams.get('returnList') === 'early'} />;
    }

    return (
        <div className={v10 && view === 'trending' ? `${discover.page} ${ideas.trending}` : discover.page}>
            <header className={discover.heading}>
                <h1>Discover Ideas</h1>
                <p>{v10 && view === 'alerts' ? 'Saved and tracked stocks' : discoverScope[view]}</p>
            </header>
            {v10 && (view === 'trending' || view === 'early') && <Link className={styles.textLink} style={{ justifySelf: 'end' }} prefetch={false}
                href={v9Href('discover', { discover: 'malaysia', market: 'MY', returnList: view })}>Explore Malaysia →</Link>}

            {v10 && <details className={journal.panel} onToggle={event => {
                if (event.currentTarget.open) setJournalOpened(true);
            }}>
                <summary>Decision journal</summary>
                {journalOpened && <Suspense fallback={<p>Opening journal…</p>}><DecisionJournal /></Suspense>}
            </details>}

            {writer.accessIssue && (
                <OwnerAccessNotice issue={writer.accessIssue} resource="Saved research" preserveDraft />
            )}

            <ResearchDiscoverV8
                defaultOpen
                embedded
                progressive
                activeView={view}
                scanParams={searchParams}
                onViewChange={next => { if (next !== view) router.push(v9Href('discover', { discover: next }), { scroll: false }); }}
                calendarTarget={calendarTarget}
                records={records}
                watchlistUnavailable={watchlistUnavailable}
                portfolioHoldings={portfolioHoldings}
                workspace={workspace}
                onSelect={onOpenStock}
                onSaveToWatchlist={saveToWatchlist}
            />
        </div>
    );
}
