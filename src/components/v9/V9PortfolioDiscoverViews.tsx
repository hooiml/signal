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
import { readGuestRecords, saveGuestSecurity } from '@/lib/research/guest-workspace';
import { portfolioSector } from '@/lib/portfolio/holding-sector';
import { ResearchHoldingsV8 } from '@/components/shared/ResearchHoldings';
import type { MatchHolding } from './V10HoldingDetails';
import { ResearchDiscoverV8 } from '@/components/shared/ResearchDiscover';
import type { PortfolioHoldingsLoadResult } from '@/lib/portfolio/holdings-client';
import { parseDiscoverView } from '@/components/shared/discover-view';
import { useV10, V9Navigation } from './v9-navigation';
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
import portfolioV10 from './v10-portfolio.module.css';

const PortfolioRiskCockpit = dynamic(() => import('@/components/v6/PortfolioRiskCockpitV6').then(module => module.PortfolioRiskCockpitV6), {
    loading: () => <V9PortfolioLoading message="Loading portfolio management…" />,
});
const PortfolioScenarios = dynamic(() => import('./V9PortfolioScenarios').then(module => module.V9PortfolioScenarios), {
    loading: () => <div className={`${styles.card} ${portfolio.panel}`} data-tone="amber">
        <h2>Test a trade</h2>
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
        const sector = portfolioSector(record.market, record.symbol, quote);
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
    onSavedGuest,
}: {
    readonly records: readonly ResearchRecord[] | null;
    readonly readiness: HoldingsResearchReadinessContext;
    readonly alerts: V9AlertsScanState;
    readonly workspace: 'checking' | 'guest' | 'owner';
    readonly theme: ResearchThemeV6;
    readonly quoteBatch: V9QuoteBatchState;
    readonly onOpenStock: (symbol: string, market: ResearchMarket) => void;
    readonly onSavedOwner: (record: ResearchRecord) => void;
    readonly onSavedGuest?: () => void;
}) {
    const v9Href = useContext(V9Navigation)!;
    const v10 = useV10();
    const searchParams = useSearchParams();
    const rawTab = searchParams.get('tab');
    const activeTab = rawTab === 'manage' || rawTab === 'factors' || rawTab === 'what-if' ? rawTab : 'holdings';
    const needsItems = activeTab === 'manage' || activeTab === 'what-if';
    const items = useMemo(() => needsItems && records ? portfolioItems(records, quoteBatch.quotes) : [], [needsItems, records, quoteBatch.quotes]);
    const matchingWriter = useV9OwnerResearch(v10 && workspace === 'owner', onSavedOwner);
    const matchHolding: MatchHolding = async ({ symbol, market }) => {
        if (workspace === 'checking' || !records) return { ok: false, error: 'Wait for the Watchlist to load.' };
        if (records.some(record => record.symbol === symbol && record.market === market)) return { ok: true };
        if (workspace === 'owner') {
            const ok = await matchingWriter.create({ symbol, market, companyName: symbol, saveOnly: true });
            return ok ? { ok: true } : { ok: false, error: 'Watchlist save failed. Check workspace access and try again.' };
        }
        if (!readGuestRecords().some(record => record.symbol === symbol && record.market === market)) {
            await saveGuestSecurity(symbol, market, symbol);
        }
        onSavedGuest?.();
        return { ok: true };
    };
    return (
        <div className={`${styles.portfolioPage} ${portfolio.page} ${v10 ? portfolioV10.page : ''}`}>
            {v10 ? <div className={portfolioV10.context}>
                <h1 className={portfolioV10.visuallyHidden}>Portfolio</h1>
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="10" width="12" height="10" rx="1.5" /><path d="M8.5 10V7a3.5 3.5 0 0 1 7 0v3" /></svg>
                <span className={portfolioV10.desktopContext}>Local holdings · Private to this browser</span>
                <span className={portfolioV10.mobileContext}>Local to this browser</span>
            </div> : <div className={portfolio.heading}>
                <span className={portfolio.headingMark} aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="7" width="18" height="13" rx="2" />
                        <path d="M8 7V5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M3 12h18m-11-1v3h4v-3" />
                    </svg>
                </span>
                <div>
                    <h1 className={styles.heroTitle}>Portfolio</h1>
                    <p className={styles.pageSub}>Local holdings · Private to this browser</p>
                </div>
            </div>}

            <nav className={v10 ? portfolioV10.nav : `${styles.segWrap} ${styles.portfolioTabs}`} aria-label="Portfolio views">
                <Link className={styles.segLink} href={v9Href('portfolio')} aria-current={activeTab === 'holdings' ? 'page' : undefined}>Holdings</Link>
                <Link className={styles.segLink} href={v9Href('portfolio', { tab: 'factors' })} aria-current={activeTab === 'factors' ? 'page' : undefined}>
                    {v10 ? <><span className={portfolioV10.desktopContext}>Factor exposure</span><span className={portfolioV10.mobileContext}>Factors</span></> : 'Factor exposure'}
                </Link>
                <Link className={styles.segLink} href={v9Href('portfolio', v10 ? { tab: 'what-if', scenario: 'price' } : { tab: 'what-if' })} aria-current={activeTab === 'what-if' ? 'page' : undefined}>What-if</Link>
                <Link className={styles.segLink} href={v9Href('portfolio', { tab: 'manage' })} aria-current={activeTab === 'manage' ? 'page' : undefined}>Manage</Link>
            </nav>

            {activeTab === 'factors' && (
                <V9FactorExposureView
                    records={records}
                    recordsStatus={readiness.recordsStatus}
                    quotes={quoteBatch.quotes}
                    quoteStatus={quoteBatch.status}
                    manageHref={`${v9Href('portfolio', { tab: 'manage' })}#portfolio-import-title`}
                    stressHref={v10 ? v9Href('portfolio', { tab: 'what-if', scenario: 'factor-stress' }) : undefined}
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
                    editDeviceHoldings={v10 && workspace === 'guest'}
                    onMatchHolding={v10 && workspace !== 'checking' ? matchHolding : undefined}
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
    const v10 = useV10();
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
                <p>{v10 && view === 'alerts' ? 'Saved and tracked stocks' : discoverScope[view]}</p>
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
