'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ResearchConnectedPanel } from '@/components/shared/ResearchConnectedPanels';
import connected from '@/components/shared/research-connected.module.css';
import research from '@/components/shared/research.module.css';
import { isResearchCalendarDate } from '@/lib/research/calendar-input';
import { toYahooSymbol } from '@/lib/research/listing-identity';
import { annualReportingDates, financialPeriodLabel, formatResearchTimestamp } from '@/lib/research/metric-provenance';
import { researchCoverageNote } from '@/lib/research/reading-display';
import { companyResearchScope, researchInstrumentLabel, type ResearchInstrument } from '@/lib/research/instrument-classification';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { useV9ResearchBenchmark } from './useV9ResearchBenchmark';
import { ResearchLoadingBody } from './V9ResearchLoading';
import { V9ProfitAndCashFlow } from './V9ProfitAndCashFlow';
import { ResearchValuationReasoningV9 } from './ResearchValuationReasoningV9';
import { useV10 } from './v9-navigation';
import styles from './v9-workspace.module.css';
import researchStyles from './v9-research.module.css';
import refinementStyles from './v10-research-refinements.module.css';

const labels = {
    technicals: 'Chart & technicals',
    financials: 'Financials',
    valuation: 'Valuation',
    sources: 'Sources & coverage',
} as const;

export type V9ResearchDetail = keyof typeof labels;

function SourceCoverage({ snapshot, instrument }: { snapshot: ResearchSnapshot; instrument: ResearchInstrument }) {
    const periods = annualReportingDates(snapshot.fundamentals).length;
    const points = snapshot.chart.points.length;
    return <div className={connected.panelContent}>
        <dl className={`${research.valuationInputs} ${connected.metricList}`}>
            <div><dt>Instrument type</dt><dd>{researchInstrumentLabel[instrument]}</dd></div>
            <div><dt>Provider sources</dt><dd>{snapshot.sources.join(', ') || 'Source not supplied'}</dd></div>
            <div><dt>Quote observed</dt><dd>{formatResearchTimestamp(snapshot.quote.observedAt)}</dd></div>
            <div><dt>Provider response retrieved</dt><dd>{formatResearchTimestamp(snapshot.fetchedAt)}</dd></div>
            {instrument === 'EQUITY' ? <>
                <div><dt>Financial reporting</dt><dd>{snapshot.fundamentals.source ?? 'Source not supplied'} · {financialPeriodLabel(snapshot.fundamentals.reportingPeriod)}</dd></div>
                <div><dt>Financial history</dt><dd>{periods ? `${periods} annual ${periods === 1 ? 'period' : 'periods'} returned` : 'Not supplied'}</dd></div>
            </> : <div><dt>Company financials</dt><dd>{companyResearchScope[instrument]}</dd></div>}
            <div><dt>Snapshot price history</dt><dd>{points ? `${points} daily ${points === 1 ? 'close' : 'closes'} returned` : 'Not supplied'}</dd></div>
        </dl>
        <p>Retrieval time records when Signal received the response. Each observation keeps its own date.</p>
        {snapshot.warnings.length > 0 && <details className={connected.evidence}>
            <summary>{instrument === 'EQUITY' ? 'Source notices and limitations' : 'Raw provider notices'}</summary>
            {instrument !== 'EQUITY' && <p>The snapshot also requests corporate data. Notices about missing company statements or ratios do not describe gaps in this listing’s price history.</p>}
            <ul>{snapshot.warnings.map((warning, index) => <li key={`${index}:${warning}`}>{warning}</li>)}</ul>
        </details>}
    </div>;
}

export function V9ResearchDetails({ detail, symbol, market, snapshot, assessmentTime, instrument, ownerRecord, loading, error, href, onRetry }: {
    readonly detail: V9ResearchDetail;
    readonly symbol: string;
    readonly market: ResearchMarket;
    readonly snapshot: ResearchSnapshot | null;
    readonly assessmentTime: number;
    readonly instrument: ResearchInstrument;
    readonly ownerRecord: ResearchRecord | null;
    readonly loading: boolean;
    readonly error: string;
    readonly href: (panel: V9ResearchDetail | 'overview' | 'review' | 'filings') => string;
    readonly onRetry: () => void;
}) {
    const benchmark = useV9ResearchBenchmark(snapshot);
    const v10 = useV10();
    const [showAssumptions, setShowAssumptions] = useState(false);
    const panelRef = useRef<HTMLElement>(null);
    const financial = detail === 'financials' || detail === 'valuation';
    const companyFinancials = financial && instrument === 'EQUITY';
    const coverageNote = detail === 'sources' && instrument === 'EQUITY' ? researchCoverageNote(market) : null;
    const personalPlanOnly = !!snapshot && instrument !== 'EQUITY' && !!ownerRecord;
    const evidenceReady = v10 && companyFinancials && !!snapshot;
    const reportingPeriod = snapshot?.fundamentals.reportingPeriod;
    useEffect(() => {
        if (!evidenceReady) return;
        // The requested anchor can arrive after the URL while the snapshot loads.
        const target = document.getElementById(window.location.hash.slice(1));
        if (!target?.hasAttribute('data-financial-evidence-anchor') || !panelRef.current?.contains(target)) return;
        const disclosure = target.closest('details');
        if (disclosure) disclosure.open = true;
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'start' });
    }, [detail, evidenceReady, market, symbol]);
    return <section ref={panelRef} className={`${styles.card} ${researchStyles.detail} ${researchStyles.dataPanel} ${financial ? connected.app : ''}`}
        aria-label={financial ? 'Financials & valuation' : labels[detail]} data-research-panel={detail}>
        <div className={researchStyles.detailHeader}>
            <h2>{labels[detail]}</h2><p>{symbol} · {market}</p>
            {(detail === 'sources' || (financial && !companyFinancials)) && <Link className={styles.textLink} href={href('overview')}>Back to overview</Link>}
        </div>
        {financial && (!snapshot || companyFinancials) && <nav className={styles.quickPills} aria-label="Financials and valuation views">
            {(['financials', 'valuation'] as const).map(item => <Link key={item} href={href(item)} className={item === detail ? styles.primaryBtn : styles.quickPill} aria-current={item === detail ? 'page' : undefined}>{labels[item]}</Link>)}
        </nav>}
        {coverageNote && <p>{coverageNote}</p>}
        {loading && <ResearchLoadingBody label={`Loading provider data for ${symbol} (${market})…`} chart={detail === 'technicals'} />}
        {error && <div role="alert"><p>{error}</p><button type="button" className={styles.ghostBtn} onClick={onRetry}>Retry provider data</button></div>}
        {snapshot && financial && instrument !== 'EQUITY' && <p>{companyResearchScope[instrument]}{' '}<Link href={href('sources')}>Sources &amp; coverage</Link></p>}
        {snapshot && detail === 'sources' && <SourceCoverage snapshot={snapshot} instrument={instrument} />}
        {v10 && companyFinancials && <section id="v10-financial-evidence" className={refinementStyles.financialLinks}
            tabIndex={-1} data-financial-evidence-anchor=""
            aria-labelledby="v10-financial-evidence-title">
            <h3 id="v10-financial-evidence-title">Statements and calculations</h3>
            {market === 'MY' && <p>
                Yahoo Finance symbol <strong>{toYahooSymbol(symbol, market)}</strong>.{' '}
                {reportingPeriod && isResearchCalendarDate(reportingPeriod)
                    ? `Check the issuer’s annual report on Bursa Malaysia for the year ended ${reportingPeriod}.`
                    : 'Annual reporting period unavailable. Check the issuer’s annual report on Bursa Malaysia.'}{' '}
                SEC filing searches, filing-aligned valuations and earnings dates cover US listings only.
            </p>}
            <nav aria-label="Supporting financial evidence">
                {detail === 'financials'
                    ? <a href="#v9-profit-title">Annual statements and cash-flow bridge</a>
                    : <Link href={`${href('financials')}#v10-financial-evidence`}>Annual statements and cash-flow bridge</Link>}
                <Link href={href('filings')}>{market === 'MY' ? 'Open Filings for the Bursa link' : 'Issuer filings'}</Link>
                <Link href={href('sources')}>Sources and coverage</Link>
                {detail === 'valuation' ? <a href="#v10-valuation-assumptions">Scenario assumptions and sensitivity</a>
                    : <Link href={`${href('valuation')}#v10-valuation-assumptions`}>Scenario assumptions and sensitivity</Link>}
            </nav>
        </section>}
        {snapshot && companyFinancials && detail === 'financials' && <V9ProfitAndCashFlow snapshot={snapshot} assessmentTime={assessmentTime} />}
        {snapshot && (detail === 'technicals' || companyFinancials) && <ResearchConnectedPanel
            tab={labels[detail]} market={market} snapshot={benchmark.snapshot} loading={loading} providerError={!!error}
            linkableStatements={v10}
            advanced={detail === 'valuation' && !!ownerRecord} record={ownerRecord ?? undefined} editHref={href('review')}
            onBenchmarkRequest={benchmark.request} benchmarkError={benchmark.error} benchmarkLoading={benchmark.loading}
        />}
        {detail === 'valuation' && (companyFinancials || ownerRecord) && <>
            {personalPlanOnly && <button type="button" className={styles.ghostBtn} aria-expanded={showAssumptions}
                onClick={() => setShowAssumptions(!showAssumptions)}>
                {showAssumptions ? 'Hide valuation assumptions' : 'Show valuation assumptions'}
            </button>}
            <div id={v10 ? 'v10-valuation-assumptions' : undefined} className={v10 ? refinementStyles.financialAnchor : undefined}
                hidden={personalPlanOnly && !showAssumptions}>
                <ResearchValuationReasoningV9 ticker={symbol} market={market} snapshot={snapshot} localOnly={!ownerRecord} />
            </div>
        </>}
    </section>;
}
