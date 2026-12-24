'use client';

import { useCallback, useContext } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ownerUnlockHref } from '@/lib/owner-access-client';
import type { AcceptedResearchEvidence, ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { ResearchThemeV6 } from '@/components/v6/research-v6';
import { useV10, V9Navigation } from './v9-navigation';
import { DecisionOutcomesEntry, V9SavedDecisionTimeline } from './V9SavedDecisionTimeline';
import styles from './v9-workspace.module.css';
import watchlist from './v9-watchlist.module.css';
import { V9WatchlistLoading } from './V9WatchlistLoading';
import v10Styles from './v10-watchlist.module.css';

const loading = () => <V9WatchlistLoading message="Loading Watchlist Insights…" />;
const evidencePending = <V9WatchlistLoading message="Checking for thesis changes…" />;
const Changes = dynamic(() => import('@/components/v6/ThesisChangeInboxV6').then(module => module.ThesisChangeInboxV6), { loading });
const Evidence = dynamic(() => import('@/components/v6/EvidenceCoverageDashboardV6').then(module => module.EvidenceCoverageDashboardV6), { loading });
const Outcomes = dynamic(() => import('@/components/v6/ResearchOutcomeAnalyticsV6').then(module => module.ResearchOutcomeAnalyticsV6), { loading });

const insightTabs = [['changes', 'Thesis Changes'], ['evidence', 'Evidence Quality'], ['outcomes', 'Decision Outcomes']] as const;
export type V9WatchlistInsight = typeof insightTabs[number][0];

export function watchlistInsight(value: string | null): V9WatchlistInsight | undefined {
    return insightTabs.find(([id]) => id === value)?.[0];
}

export function V9WatchlistInsights({ active, records, owner, theme, onStageEvidence, onOpenStock }: {
    readonly active: V9WatchlistInsight;
    readonly records: readonly ResearchRecord[];
    readonly owner: boolean;
    readonly theme: ResearchThemeV6;
    readonly onStageEvidence: (symbol: string, market: ResearchMarket, evidence: AcceptedResearchEvidence) => void;
    readonly onOpenStock: (symbol: string, market: ResearchMarket) => void;
}) {
    const href = useContext(V9Navigation)!;
    const v10 = useV10();
    const insightHref = (health: V9WatchlistInsight) => href('research', { tab: 'watchlist', health });
    const reviewHref = useCallback((ticker: string, market: ResearchMarket) => href('research', { ticker, market, tab: 'review' }), [href]);
    const evidenceHref = (ticker: string, market: ResearchMarket) => href('research', { ticker, market, tab: 'evidence' });

    return <div data-testid="v9-watchlist-insights" className={`${styles.researchStack} ${watchlist.insights} ${v10 ? v10Styles.insights : ''}`}>
        <nav className={v10 ? v10Styles.nav : `${styles.underlineTabs} ${watchlist.insightNav}`} aria-label="Watchlist Insights">
            {insightTabs.map(([id, label]) => <Link key={id} className={styles.uTab} href={insightHref(id)} aria-current={active === id ? 'page' : undefined}>{label}</Link>)}
        </nav>
        <div className={watchlist.insightStage} data-insight={active}>
            {!owner ? <div className={styles.researchStack}>
                <p>Unlock the owner workspace to check changes in accepted evidence, assess evidence quality, and review past decisions.</p>
                <div><Link className={styles.ghostBtn} href={ownerUnlockHref(insightHref(active))}>Unlock Signal</Link></div>
            </div> : records.length === 0 ? <p>Save a stock to your watchlist to start reviewing its thesis and evidence.</p>
                : active === 'changes' ? <Changes records={records} theme={theme} reviewHref={reviewHref} loadingFallback={evidencePending}
                    onStage={(symbol, evidence, market) => onStageEvidence(symbol, market, evidence)} />
                    : active === 'evidence' ? <Evidence records={records} theme={theme} onOpen={onOpenStock} evidenceHref={evidenceHref} />
                        : <DecisionOutcomesEntry records={records}>
                            <Outcomes showDecisionEvidence records={records} theme={theme} onOpen={onOpenStock} reviewHref={reviewHref}>
                                <V9SavedDecisionTimeline records={records} />
                            </Outcomes>
                        </DecisionOutcomesEntry>}
        </div>
    </div>;
}
