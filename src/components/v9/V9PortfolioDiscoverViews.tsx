'use client';

import { useContext, useMemo } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { OwnerAccessNotice } from '@/components/OwnerAccessNotice';
import type { ResearchWatchlistItem } from '@/components/research/ResearchDashboardV2';
import { createWatchlistItemV6 } from '@/components/v6/research-records-v6';
import { applyResearchQuoteV6 } from '@/components/v6/research-snapshot-v6';
import type { ResearchThemeV6 } from '@/components/v6/research-v6';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import { readGuestRecords, saveGuestSecurity } from '@/lib/research/guest-workspace';
import { portfolioSector } from '@/lib/portfolio/holding-sector';
import { ResearchHoldingsV8 } from '@/components/shared/ResearchHoldings';
import type { MatchHolding } from './V10HoldingDetails';
import { useV10, V9Navigation } from './v9-navigation';
import type { HoldingsResearchReadinessContext } from './V9HoldingsResearchReadiness';
import { useV9OwnerResearch } from './useV9OwnerResearch';
import type { V9QuoteBatchState } from './useV9QuoteBatch';
import type { V9AlertsScanState } from './useV9AlertsScan';
import { V9PortfolioPlanningViews } from './V9PortfolioPlanningViews';
import styles from './v9-workspace.module.css';
import portfolio from './v9-portfolio.module.css';
import { V9PortfolioLoading } from './V9PortfolioLoading';
import portfolioV10 from './v10-portfolio.module.css';

const V9FactorExposureView = dynamic(() => import('./V9FactorExposureView').then(module => module.V9FactorExposureView), {
    loading: () => <V9PortfolioLoading message="Loading factor exposure…" layout="matrix" />,
});
const PortfolioHoldingsImportV6 = dynamic(() => import('@/components/v6/PortfolioHoldingsImportV6').then(module => module.PortfolioHoldingsImportV6), {
    loading: () => <V9PortfolioLoading message="Loading holdings import…" layout="form" />,
});
const PortfolioTransactionImportV6 = dynamic(() => import('@/components/v6/PortfolioTransactionImportV6').then(module => module.PortfolioTransactionImportV6));
const PortfolioTransactionReconciliationV6 = dynamic(() => import('@/components/v6/PortfolioTransactionReconciliationV6').then(module => module.PortfolioTransactionReconciliationV6));
const PortfolioCoveredAttributionV6 = dynamic(() => import('@/components/v6/PortfolioCoveredAttributionV6').then(module => module.PortfolioCoveredAttributionV6));
const PortfolioRiskCockpit = dynamic(() => import('@/components/v6/PortfolioRiskCockpitV6').then(module => module.PortfolioRiskCockpitV6), {
    loading: () => <V9PortfolioLoading message="Loading portfolio management…" />,
});
const PortfolioScenarios = dynamic(() => import('./V9PortfolioScenarios').then(module => module.V9PortfolioScenarios), {
    loading: () => <div className={`${styles.card} ${portfolio.panel}`} data-tone="amber">
        <h2>Test a trade</h2>
        <V9PortfolioLoading message="Loading portfolio scenarios…" layout="form" />
    </div>,
});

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
    const tabHref = (params: Record<string, string> = {}) => v9Href('portfolio', {
        ...(v10 && searchParams.get('holdingsFilter') === 'unpriced' && { holdingsFilter: 'unpriced' }),
        ...(v10 && searchParams.get('factorLevel') === 'high' && { factorLevel: 'high' }),
        ...params,
    });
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
                <Link className={styles.segLink} href={tabHref()} aria-current={activeTab === 'holdings' ? 'page' : undefined}>Holdings</Link>
                <Link className={styles.segLink} href={tabHref({ tab: 'factors' })} aria-current={activeTab === 'factors' ? 'page' : undefined}>
                    {v10 ? <><span className={portfolioV10.desktopContext}>Factor exposure</span><span className={portfolioV10.mobileContext}>Factors</span></> : 'Factor exposure'}
                </Link>
                <Link className={styles.segLink} href={tabHref(v10 ? { tab: 'what-if', scenario: 'price' } : { tab: 'what-if' })} aria-current={activeTab === 'what-if' ? 'page' : undefined}>What-if</Link>
                <Link className={styles.segLink} href={tabHref({ tab: 'manage' })} aria-current={activeTab === 'manage' ? 'page' : undefined}>Manage</Link>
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
                    guestBookmarks={workspace === 'guest'}
                    onMatchHolding={v10 && workspace !== 'checking' ? matchHolding : undefined}
                />
            )}
        </div>
    );
}
