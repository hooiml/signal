'use client';

import { useCallback, useContext, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { OwnerAccessNotice } from '@/components/OwnerAccessNotice';
import type { ResearchWatchlistItem } from '@/components/research/ResearchDashboardV2';
import { PortfolioCoveredAttributionV6 } from '@/components/v6/PortfolioCoveredAttributionV6';
import { PortfolioHoldingsImportV6 } from '@/components/v6/PortfolioHoldingsImportV6';
import { PortfolioTransactionImportV6 } from '@/components/v6/PortfolioTransactionImportV6';
import { PortfolioTransactionReconciliationV6 } from '@/components/v6/PortfolioTransactionReconciliationV6';
import { createWatchlistItemV6 } from '@/components/v6/research-records-v6';
import { applyResearchQuoteV6 } from '@/components/v6/research-snapshot-v6';
import type { ResearchThemeV6 } from '@/components/v6/research-v6';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import { parseEarningsCalendarTarget } from '@/lib/research/earnings-ticket';
import { saveGuestSecurity } from '@/lib/research/guest-workspace';
import { sectorForSymbol } from '@/lib/research/discovery-sectors';
import { normalizeExposureSector } from '@/lib/research/market-exposure';
import { ResearchHoldingsV8 } from '@/components/v8/ResearchHoldingsV8';
import { ResearchDiscoverV8 } from '@/components/v8/ResearchDiscoverV8';
import type { PortfolioHoldingsLoadResult } from '@/lib/portfolio/holdings-client';
import { parseDiscoverView } from '@/components/v8/discover-view';
import { V9Navigation } from './v9-navigation';
import type { HoldingsResearchReadinessContext } from './V9HoldingsResearchReadiness';
import { useV9OwnerResearch } from './useV9OwnerResearch';
import type { V9QuoteBatchState } from './useV9QuoteBatch';
import type { V9AlertsScanState } from './useV9AlertsScan';
import { V9FactorExposureView } from './V9FactorExposureView';
import { V9PortfolioPlanningViews } from './V9PortfolioPlanningViews';
import styles from './v9-workspace.module.css';
import discover from './v9-discover.module.css';
import portfolio from './v9-portfolio.module.css';
import { V9PortfolioLoading } from './V9PortfolioLoading';

const PortfolioRiskCockpit = dynamic(() => import('@/components/v6/PortfolioRiskCockpitV6').then(module => module.PortfolioRiskCockpitV6), {
    loading: () => <V9PortfolioLoading message="Loading portfolio management…" />,
});
const PortfolioScenarios = dynamic(() => import('./V9PortfolioScenarios').then(module => module.V9PortfolioScenarios), {
    loading: () => <div className={`${styles.card} ${portfolio.panel}`} data-tone="amber">
        <h2>What-if and rebalancing sandbox</h2>
        <V9PortfolioLoading message="Loading portfolio scenarios…" layout="form" />
    </div>,
});

const discoverScope = {
    trending: 'US stock scan',
    early: 'US stock scan',
    picker: 'US stocks · Paper baskets',
    calendar: 'US earnings · Saved reviews and local events',
    alerts: 'US and Malaysia watchlists',
} as const;

function portfolioItems(records: readonly ResearchRecord[], quotes: V9QuoteBatchState['quotes']) {
    return records.map((record, index) => {
        const item = createWatchlistItemV6(record, index);
        const quote = quotes.get(`${record.market}:${record.symbol}`);
        const classification = quote?.classification;
        let sector = 'Unknown';
        if (classification?.instrumentType === 'EQUITY' && classification.sector) {
            sector = normalizeExposureSector(classification.sector);
        } else if (!classification && record.market === 'US' && (!quote?.instrumentType || quote.instrumentType === 'EQUITY')) {
            // Discovery also uses industry groups. Combine only groups with an unambiguous sector.
            const group = sectorForSymbol(record.symbol);
            if (['Technology', 'Semiconductors', 'Semiconductor Equipment', 'Software', 'Data Storage'].includes(group)) sector = 'Technology';
            else if (group === 'Communication') sector = 'Communication Services';
            else if (['Financials', 'Healthcare', 'Energy', 'Industrials'].includes(group)) sector = group;
        }
        return { ...(quote ? applyResearchQuoteV6(item, quote) : item), sector };
    });
}

function PortfolioManagement({ records, recordsStatus, items, workspace, theme, quoteBatch, onOpenStock, onSavedOwner }: {
    readonly records: readonly ResearchRecord[] | null;
    readonly recordsStatus: HoldingsResearchReadinessContext['recordsStatus'];
    readonly items: readonly ResearchWatchlistItem[];
    readonly workspace: 'checking' | 'guest' | 'owner';
    readonly theme: ResearchThemeV6;
    readonly quoteBatch: V9QuoteBatchState;
    readonly onOpenStock: (symbol: string, market: ResearchMarket) => void;
    readonly onSavedOwner: (record: ResearchRecord) => void;
}) {
    const owner = workspace === 'owner';
    const writer = useV9OwnerResearch(owner, onSavedOwner);

    return <V9PortfolioPlanningViews records={records} recordsStatus={recordsStatus} items={items} theme={theme} onOpenStock={onOpenStock}>
        {records && workspace !== 'checking' && <div className={`${styles.card} ${portfolio.embedded}`}>
            {quoteBatch.status === 'error' && quoteBatch.error && <p role="status">{quoteBatch.error}</p>}
            {owner ? <>
                {writer.accessIssue && <OwnerAccessNotice issue={writer.accessIssue} resource="Saved research" preserveDraft />}
                <PortfolioRiskCockpit records={records} items={items} theme={theme} saving={writer.saving} saveError={writer.error}
                    onSave={writer.save} onOpen={onOpenStock} showWhatIfSandbox={false} />
            </> : <>
                <PortfolioHoldingsImportV6 records={records} items={items} theme={theme} onOpen={onOpenStock} />
                <PortfolioTransactionImportV6 theme={theme} />
                <PortfolioTransactionReconciliationV6 items={items} theme={theme} />
                <PortfolioCoveredAttributionV6 items={items} theme={theme} />
            </>}
        </div>}
    </V9PortfolioPlanningViews>;
}

export function V9PortfolioView({
    records,
    alerts,
    readiness,
    workspace,
    theme,
    quoteBatch,
    onOpenStock,
    onSavedOwner,
}: {
    readonly records: readonly ResearchRecord[] | null;
    readonly readiness: HoldingsResearchReadinessContext;
    readonly alerts: V9AlertsScanState;
    readonly workspace: 'checking' | 'guest' | 'owner';
    readonly theme: ResearchThemeV6;
    readonly quoteBatch: V9QuoteBatchState;
    readonly onOpenStock: (symbol: string, market: ResearchMarket) => void;
    readonly onSavedOwner: (record: ResearchRecord) => void;
}) {
    const v9Href = useContext(V9Navigation)!;
    const searchParams = useSearchParams();
    const rawTab = searchParams.get('tab');
    const activeTab = rawTab === 'manage' || rawTab === 'factors' || rawTab === 'what-if' ? rawTab : 'holdings';
    const needsItems = activeTab === 'manage' || activeTab === 'what-if';
    const items = useMemo(() => needsItems && records ? portfolioItems(records, quoteBatch.quotes) : [], [needsItems, records, quoteBatch.quotes]);
    return (
        <div className={`${styles.portfolioPage} ${portfolio.page}`}>
            <div className={portfolio.heading}>
                <span className={portfolio.headingMark} aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="7" width="18" height="13" rx="2" />
                        <path d="M8 7V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M3 12h18m-11-1v3h4v-3" />
                    </svg>
                </span>
                <div>
                    <h1 className={styles.heroTitle}>Portfolio & Sleeves</h1>
                    <p className={styles.pageSub}>Local holdings snapshot · Private on this device</p>
                </div>
            </div>

            <nav className={`${styles.segWrap} ${styles.portfolioTabs}`} aria-label="Portfolio views">
                <Link className={styles.segLink} href={v9Href('portfolio')} aria-current={activeTab === 'holdings' ? 'page' : undefined}>Holdings</Link>
                <Link className={styles.segLink} href={v9Href('portfolio', { tab: 'factors' })} aria-current={activeTab === 'factors' ? 'page' : undefined}>Factor exposure</Link>
                <Link className={styles.segLink} href={v9Href('portfolio', { tab: 'what-if' })} aria-current={activeTab === 'what-if' ? 'page' : undefined}>What-if &amp; Scenarios</Link>
                <Link className={styles.segLink} href={v9Href('portfolio', { tab: 'manage' })} aria-current={activeTab === 'manage' ? 'page' : undefined}>Manage portfolio</Link>
            </nav>

            {activeTab === 'factors' && (
                <V9FactorExposureView
                    records={records}
                    recordsStatus={readiness.recordsStatus}
                    quotes={quoteBatch.quotes}
                    quoteStatus={quoteBatch.status}
                    manageHref={v9Href('portfolio', { tab: 'manage' })}
                    onOpenStock={onOpenStock}
                />
            )}

            {activeTab === 'manage' && <PortfolioManagement records={records} recordsStatus={readiness.recordsStatus} items={items}
                workspace={workspace} theme={theme} quoteBatch={quoteBatch} onSavedOwner={onSavedOwner} onOpenStock={onOpenStock} />}
            {activeTab === 'what-if' && <PortfolioScenarios records={records} recordsStatus={readiness.recordsStatus} items={items} quoteBatch={quoteBatch} theme={theme} />}
            {activeTab === 'holdings' && (
                <ResearchHoldingsV8
                    records={records}
                    alerts={alerts}
                    readiness={readiness}
                    unpricedOnly={searchParams.get('holdingsFilter') === 'unpriced'}
                    quotes={quoteBatch.quotes}
                    quoteStatus={quoteBatch.status}
                    onRetryQuotes={quoteBatch.retry}
                    onOpen={onOpenStock}
                />
            )}
        </div>
    );
}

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

    return (
        <div className={discover.page}>
            <header className={discover.heading}>
                <h1>Discover Ideas</h1>
                <p>{discoverScope[view]}</p>
            </header>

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
