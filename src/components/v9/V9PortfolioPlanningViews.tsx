'use client';

import { useContext, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ResearchWatchlistItem } from '@/components/research/ResearchDashboardV2';
import type { ResearchThemeV6 } from '@/components/v6/research-v6';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import { useV10, V9Navigation } from './v9-navigation';
import styles from './v9-workspace.module.css';
import portfolio from './v9-portfolio.module.css';
import portfolioV10 from './v10-portfolio.module.css';
import type { HoldingsResearchReadinessContext } from './V9HoldingsResearchReadiness';
import { V9PortfolioLoading } from './V9PortfolioLoading';

const dividendLoading = <V9PortfolioLoading message="Loading browser-local holdings and planning events…" layout="form" />;
const DividendIncome = dynamic(() => import('./V10DividendIncome').then(module => module.V10DividendIncome), { ssr: false });
const DividendCashFlowCalendar = dynamic(() => import('@/components/v6/DividendCashFlowCalendarV6').then(module => module.DividendCashFlowCalendarV6), {
    loading: () => dividendLoading,
});
const CurrencyPerformance = dynamic(() => import('@/components/v6/CurrencyPerformanceV6').then(module => module.CurrencyPerformanceV6), {
    loading: () => <V9PortfolioLoading message="Loading currency performance…" layout="form" />,
});
const InvestmentPolicyGuardrails = dynamic(() => import('@/components/v6/InvestmentPolicyGuardrailsV6').then(module => module.InvestmentPolicyGuardrailsV6), {
    loading: () => <V9PortfolioLoading message="Loading policy checks…" layout="form" />,
});

const planningViews = [
    { value: 'overview', label: 'Overview' },
    { value: 'dividends', label: 'Dividends & cash' },
    { value: 'fx', label: 'FX impact' },
    { value: 'policy', label: 'Policy checks' },
] as const;

function DividendPlanning({ records, theme, manageHref }: {
    readonly records: readonly ResearchRecord[];
    readonly theme: ResearchThemeV6;
    readonly manageHref: string;
}) {
    const [rangeDays, setRangeDays] = useState<30 | 90>(30);
    const [view, setView] = useState<'list' | 'calendar'>('list');
    return <div className={`${styles.card} ${portfolio.embedded}`}>
        <div className={portfolio.planningControls} role="group" aria-label="Dividend calendar controls">
            <div className={styles.segWrap} role="group" aria-label="Calendar range">
                {([30, 90] as const).map(range => <button key={range} type="button" className={styles.segBtn} aria-pressed={rangeDays === range} onClick={() => setRangeDays(range)}>{range} days</button>)}
            </div>
            <div className={styles.segWrap} role="group" aria-label="Calendar presentation">
                <button type="button" className={styles.segBtn} aria-pressed={view === 'list'} onClick={() => setView('list')}>List view</button>
                <button type="button" className={styles.segBtn} aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>Calendar view</button>
            </div>
        </div>
        <DividendCashFlowCalendar records={records} theme={theme} rangeDays={rangeDays} view={view} eventKind="ALL" manageHref={manageHref} loadingFallback={dividendLoading} />
    </div>;
}

export function V9PortfolioPlanningViews({ records, recordsStatus, items, theme, onOpenStock, children }: {
    readonly records: readonly ResearchRecord[] | null;
    readonly recordsStatus: HoldingsResearchReadinessContext['recordsStatus'];
    readonly items: readonly ResearchWatchlistItem[];
    readonly theme: ResearchThemeV6;
    readonly onOpenStock: (symbol: string, market: ResearchMarket) => void;
    readonly children: ReactNode;
}) {
    const v9Href = useContext(V9Navigation)!;
    const v10 = useV10();
    const planning = useSearchParams().get('planning');
    const active = planningViews.find(view => view.value === planning)?.value ?? 'overview';
    const manageHref = v9Href('portfolio', { tab: 'manage' });
    return <>
        <nav className={v10 ? `${portfolioV10.nav} ${portfolioV10.subnav}` : `${styles.segWrap} ${styles.portfolioTabs} ${portfolio.planningTabs}`} aria-label="Portfolio planning views">
            {planningViews.map(({ value, label }) => <Link
                key={value}
                className={styles.segLink}
                href={value === 'overview' ? manageHref : v9Href('portfolio', { tab: 'manage', planning: value })}
                aria-current={active === value ? 'page' : undefined}
                scroll={false}
            >{label}</Link>)}
        </nav>
        {v10 && active === 'dividends' && <DividendIncome />}
        {!records ? <div className={`${styles.card} ${portfolio.embedded}`}>
            {recordsStatus === 'error' ? <p role="alert">Saved research is unavailable.</p>
                : <V9PortfolioLoading message="Loading saved research…" layout="form" />}
        </div> : active === 'dividends' ? <DividendPlanning records={records} theme={theme} manageHref={manageHref} />
            : active === 'fx' ? <div className={`${styles.card} ${portfolio.embedded}`} data-tone="indigo">
            <CurrencyPerformance records={records} items={items} theme={theme} onOpen={onOpenStock} embedded />
        </div> : active === 'policy' ? <div className={`${styles.card} ${portfolio.embedded}`} data-tone="amber">
            <InvestmentPolicyGuardrails records={records} items={items} theme={theme} onOpen={onOpenStock} embedded />
        </div> : children}
    </>;
}
