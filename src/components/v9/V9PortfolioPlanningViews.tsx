'use client';

import { useContext, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import type { ResearchWatchlistItem } from '@/components/research/ResearchDashboardV2';
import { getThemeV6, type ResearchThemeV6 } from '@/components/v6/research-v6';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import { V9Navigation } from './v9-navigation';
import styles from './v9-workspace.module.css';

const loading = () => <p role="status">Loading portfolio planning…</p>;
const DividendCashFlowCalendar = dynamic(() => import('@/components/v6/DividendCashFlowCalendarV6').then(module => module.DividendCashFlowCalendarV6), { loading });
const CurrencyPerformance = dynamic(() => import('@/components/v6/CurrencyPerformanceV6').then(module => module.CurrencyPerformanceV6), { loading });
const InvestmentPolicyGuardrails = dynamic(() => import('@/components/v6/InvestmentPolicyGuardrailsV6').then(module => module.InvestmentPolicyGuardrailsV6), { loading });

const planningViews = [
    { value: 'overview', label: 'Overview' },
    { value: 'dividends', label: 'Dividends & Cash Flow' },
    { value: 'fx', label: 'FX Impact' },
    { value: 'policy', label: 'Policy Checks' },
] as const;

function DividendPlanning({ records, theme, manageHref }: {
    readonly records: readonly ResearchRecord[];
    readonly theme: ResearchThemeV6;
    readonly manageHref: string;
}) {
    const [rangeDays, setRangeDays] = useState<30 | 90>(30);
    const [view, setView] = useState<'list' | 'calendar'>('list');
    const colors = getThemeV6(theme);
    const controlClass = (selected: boolean) =>
        'min-h-10 rounded-md border px-3 text-xs font-medium ' + (selected ? colors.selectedRow : colors.row);

    return <div className={styles.card}>
        <div className="flex flex-wrap gap-2">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Calendar range">
                {([30, 90] as const).map(range => <button key={range} type="button" className={controlClass(rangeDays === range)} aria-pressed={rangeDays === range} onClick={() => setRangeDays(range)}>{range} days</button>)}
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Calendar presentation">
                <button type="button" className={controlClass(view === 'list')} aria-pressed={view === 'list'} onClick={() => setView('list')}>List view</button>
                <button type="button" className={controlClass(view === 'calendar')} aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}>Calendar view</button>
            </div>
        </div>
        <DividendCashFlowCalendar records={records} theme={theme} rangeDays={rangeDays} view={view} eventKind="ALL" manageHref={manageHref} />
    </div>;
}

export function V9PortfolioPlanningViews({ records, items, theme, onOpenStock, children }: {
    readonly records: readonly ResearchRecord[];
    readonly items: readonly ResearchWatchlistItem[];
    readonly theme: ResearchThemeV6;
    readonly onOpenStock: (symbol: string, market: ResearchMarket) => void;
    readonly children: ReactNode;
}) {
    const v9Href = useContext(V9Navigation)!;
    const planning = useSearchParams().get('planning');
    const active = planningViews.find(view => view.value === planning)?.value ?? 'overview';
    const manageHref = v9Href('portfolio', { tab: 'manage' });
    return <>
        <nav className={`${styles.segWrap} ${styles.portfolioTabs}`} aria-label="Portfolio planning views">
            {planningViews.map(({ value, label }) => <Link
                key={value}
                className={styles.segLink}
                href={value === 'overview' ? manageHref : v9Href('portfolio', { tab: 'manage', planning: value })}
                aria-current={active === value ? 'page' : undefined}
                scroll={false}
            >{label}</Link>)}
        </nav>
        {active === 'dividends' && <DividendPlanning records={records} theme={theme} manageHref={manageHref} />}
        {active === 'fx' && <div className={styles.card}>
            <CurrencyPerformance records={records} items={items} theme={theme} onOpen={onOpenStock} embedded />
        </div>}
        {active === 'policy' && <div className={styles.card}>
            <InvestmentPolicyGuardrails records={records} items={items} theme={theme} onOpen={onOpenStock} embedded />
        </div>}
        {active === 'overview' && children}
    </>;
}
