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
import { financialHealth } from '@/lib/research/v10-financial-health';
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
import depthStyles from './v9-research-depth.module.css';
import refinementStyles from './v10-research-refinements.module.css';

const labels = {
    technicals: 'Chart & technicals',
    financials: 'Financials',
    valuation: 'Valuation',
    sources: 'Sources & coverage',
} as const;

export type V9ResearchDetail = keyof typeof labels;

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 4 });
const rate = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const formatRate = (n: number) => n !== 0 && Math.abs(n) < 0.01 ? compact.format(n) : rate.format(n);

function FinancialHealth({ snapshot, assessmentTime }: { snapshot: ResearchSnapshot; assessmentTime: number }) {
    const report = financialHealth(snapshot, assessmentTime);
    return <section className={`${depthStyles.quality} ${researchStyles.financialHistory}`} aria-labelledby="v10-health-title">
        <div className={styles.sectionHead}>
            <h3 id="v10-health-title">Financial health</h3>
            {report && <p>{report.source} · {report.currency}</p>}
        </div>
        {!report ? <p>Comparison unavailable. The latest two fiscal years need consecutive dates, the same source and the same currency.</p> : <>
            {report.debtUpIncomeDown && <p><strong>Debt rose while net income fell.</strong></p>}
            <table aria-label="Annual financial health comparisons">
                <thead><tr><th scope="col">Year ended</th>
                    {[report.start, report.end].map(date => <th key={date} scope="col">
                        <time dateTime={date}>{date.slice(0, 4)}<small>{date.slice(5)}</small></time>
                    </th>)}
                    <th scope="col">Change</th>
                </tr></thead>
                <tbody>{report.metrics.map(metric => {
                    if (metric.issue !== null) return <tr key={metric.label}><th scope="row">{metric.label}</th>
                        <td colSpan={3}><small>Unavailable · {metric.issue}</small></td></tr>;
                    const { label, unit, before, after, change } = metric;
                    const value = (n: number) => unit === 'percent' ? `${formatRate(n)}%` : compact.format(n);
                    const delta = unit === 'money' ? compact.format(change)
                        : `${formatRate(change)}${unit === 'shares' ? '%' : ' pp'}`;
                    return <tr key={label}><th scope="row">{label}</th>
                        <td>{value(before)}</td><td>{value(after)}</td>
                        <td>{change === 0 ? 'Flat' : <>{change > 0 ? '+' : ''}{delta}</>}</td>
                    </tr>;
                })}</tbody>
            </table>
            <p>Dividend coverage unavailable. Annual cash dividends paid are missing.</p>
            <details>
                <summary>How to read the changes</summary>
                <p>Cash conversion is free cash flow divided by positive net income. Changes in conversion and margins use percentage points (pp).</p>
                {report.debtBasis && <p>Debt uses year-end {report.debtBasis}. Debt and net income changes are in {report.currency}.</p>}
                {report.shareBasis && <p>Share count uses {report.shareBasis} shares. Growth may indicate dilution. The snapshot shows no split between year ends.</p>}
                <p>Retrieved {formatResearchTimestamp(snapshot.fetchedAt)}. Earlier years may include revisions.</p>
            </details>
        </>}
    </section>;
}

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
        {snapshot && companyFinancials && detail === 'financials' && <>
            {v10 && <FinancialHealth snapshot={snapshot} assessmentTime={assessmentTime} />}
            <V9ProfitAndCashFlow snapshot={snapshot} assessmentTime={assessmentTime} />
        </>}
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
