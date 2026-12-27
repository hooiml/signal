import type { ReactNode } from 'react';
import type { ResearchQuarterly, ResearchSnapshot, SecQuarter } from '@/lib/types/research-snapshot';
import { financialPercentage } from '@/lib/research/financial-display';
import { quarterTrend } from '@/lib/research/v1077-quarter-trend';
import { quarterlyEvidence } from '@/lib/research/v1086-quarterly-questions';
import { V1083CashComparison } from './V1083CashComparison';
import { openQuarterlyQuestion } from './V1086QuarterlyQuestions';
import { V10110OperatingProfit } from './V10110OperatingProfit';
import styles from './v9-workspace.module.css';
import local from './v1063-quarterly.module.css';

function margin(row: SecQuarter) {
    return financialPercentage(row.operatingIncome === null || row.revenue === 0 ? null : row.operatingIncome / row.revenue * 100);
}

function filingUrl(cik: string, accession: string) {
    return `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replaceAll('-', '')}/${accession}-index.html`;
}

function Filing({ row, cik }: { readonly row: SecQuarter; readonly cik: string }) {
    return <a href={filingUrl(cik, row.accession)} target="_blank" rel="noopener noreferrer">{row.form} filed {row.filed}</a>;
}

function QuarterTable({ quarterly, fmtCompact, backToSummary }: {
    readonly quarterly?: ResearchQuarterly;
    readonly fmtCompact: (amount: number | null) => string;
    readonly backToSummary?: ReactNode;
}) {
    const { current, prior, operatingCashYtd: cash } = quarterly ?? {};
    return <section id="v10-latest-quarter" tabIndex={-1} className={`${styles.card} ${local.panel}`} aria-label="Latest reported quarter">
        <h2>Latest reported quarter</h2>
        {backToSummary}
        {!quarterly || !current ? <p>No separate quarter available for the latest SEC reporting period.</p> : <>
            <p>Fiscal {quarterly.fiscalPeriod} · USD · {current.start} to {current.end}</p>
            <table>
                <thead><tr>
                    <th scope="col">Quarter ended</th>
                    <th scope="col">{current.end}</th>
                    <th scope="col">{prior?.end ?? 'Year ago'}</th>
                </tr></thead>
                <tbody>
                    <tr><th scope="row">Revenue</th><td>{fmtCompact(current.revenue)}</td><td>{prior ? fmtCompact(prior.revenue) : '—'}</td></tr>
                    <tr><th scope="row">Operating margin</th><td>{margin(current)}</td><td>{prior ? margin(prior) : '—'}</td></tr>
                    <tr><th scope="row">Net income</th><td>{fmtCompact(current.netIncome)}</td><td>{prior ? fmtCompact(prior.netIncome) : '—'}</td></tr>
                </tbody>
            </table>
            {!prior && <p>Same quarter last year unavailable on a comparable basis.</p>}
            <V10110OperatingProfit quarterly={quarterly} />
            {cash && <V1083CashComparison quarterly={quarterly} fmtCompact={fmtCompact} />}
            <div className={local.filings}>
                <span>{prior?.accession === current.accession ? 'Both periods' : 'Current'} · <Filing row={current} cik={quarterly.cik} /></span>
                {prior && prior.accession !== current.accession && <span>Year ago · <Filing row={prior} cik={quarterly.cik} /></span>}
            </div>
        </>}
    </section>;
}

function signed(value: number | null, unit: string) {
    return value === null ? '—' : value.toLocaleString('en-US', { maximumFractionDigits: 2, signDisplay: 'exceptZero' }) + unit;
}

function TrendPanel({ snapshot, now }: { readonly snapshot: ResearchSnapshot; readonly now: number }) {
    const q = snapshot.quarterly;
    if (!q) return null;
    const trend = quarterTrend(snapshot, now);
    const periods = (label: string, current: Pick<SecQuarter, 'end' | 'accession'>, prior: Pick<SecQuarter, 'end' | 'accession'>) =>
        <span>{label} ended <a href={filingUrl(q.cik, current.accession)} target="_blank" rel="noopener noreferrer">
            {current.end}{current.accession === prior.accession && ` vs ${prior.end}`}
        </a>{current.accession !== prior.accession && <> vs <a href={filingUrl(q.cik, prior.accession)}
            target="_blank" rel="noopener noreferrer">{prior.end}</a></>}</span>;
    return <section id="v10-quarter-vs-year" tabIndex={-1} className={`${styles.card} ${local.panel}`} aria-label="Quarter versus annual trend">
        <h2>Quarter versus annual trend</h2>
        {trend.issue !== null ? <p>{trend.issue}</p> : <>
            <p>Each period is compared with the same period a year earlier. Margin changes are in percentage points (pp).</p>
            <table>
                <thead><tr><th scope="col">Year over year</th><th scope="col">{q.fiscalPeriod}</th><th scope="col">Full year</th></tr></thead>
                <tbody>
                    {([
                        { label: 'Sales growth', metric: trend.sales, unit: '%', key: 'growth' },
                        { label: 'Operating margin', metric: trend.margin, unit: ' pp', key: 'margin' },
                    ] as const).map(({ label, metric, unit, key }) => <tr key={key}>
                        <th scope="row">{label}{metric.direction && <strong className={local.direction}
                            data-reversal={metric.direction === 'Reversal'}>{metric.direction}</strong>}
                            {metric.direction === 'Reversal' && quarterlyEvidence(snapshot, key, now) &&
                                <button type="button" className={local.check} aria-label={`Check next quarter · ${label}`}
                                    onClick={event => openQuarterlyQuestion(key, event.currentTarget)}>Check next quarter</button>}
                        </th>
                        <td>{signed(metric.quarter, unit)}</td><td>{signed(metric.annual, unit)}</td>
                    </tr>)}
                </tbody>
            </table>
            {[trend.sales, trend.margin].some(metric => metric.quarter === null || metric.annual === null)
                && <p>— means comparable figures are unavailable.</p>}
            <div className={local.filings}>
                {q.fiscalPeriod !== 'Q4' && q.prior && periods(q.fiscalPeriod, q.current, q.prior)}
                {periods(q.fiscalPeriod === 'Q4' ? 'Q4 and year' : 'Year', trend.year, trend.lastYear)}
            </div>
        </>}
    </section>;
}

export function V1063Quarterly({ snapshot, now, fmtCompact, backToSummary }: {
    readonly snapshot: ResearchSnapshot;
    readonly now: number;
    readonly fmtCompact: (amount: number | null) => string;
    readonly backToSummary?: ReactNode;
}) {
    return <>
        <QuarterTable quarterly={snapshot.quarterly} fmtCompact={fmtCompact} backToSummary={backToSummary} />
        <TrendPanel snapshot={snapshot} now={now} />
    </>;
}
