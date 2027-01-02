import Link from 'next/link';
import type { ReactNode } from 'react';
import { companyResearchScope, researchInstrumentLabel, type ResearchInstrument } from '@/lib/research/instrument-classification';
import type { ResearchAssessmentFinding } from '@/lib/research/current-assessment';
import { annualAmountComparison, balanceSheetCushion, cashDebtDisplay, compactFinancialAmount, financialPercentage } from '@/lib/research/financial-display';
import { financialPeriodLabel, formatResearchTimestamp } from '@/lib/research/metric-provenance';
import { overviewAccountingEvidence, overviewValuationCoverage } from '@/lib/research/overview-evidence';
import { researchPriceCurrency } from '@/lib/research/price-format';
import { researchPanelCoverage } from '@/lib/research/reading-display';
import { buildTechnicalOutlook } from '@/lib/research/technical-outlook';
import { quarterTrend } from '@/lib/research/v1077-quarter-trend';
import type { ListingEarnings } from '@/lib/research/use-listing-earnings';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { accountingConditions, earningsCheckpoint, metricLabels } from './assessment-conditions';
import { QuarterlySummary } from './V1082QuarterlyTrend';
import styles from './v9-workspace.module.css';
import researchStyles from './v9-research.module.css';
import { useV10 } from './v9-navigation';

const compactAmount = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });

function FindingExplanation({ finding }: { readonly finding: ResearchAssessmentFinding }) {
    return <p>{finding.text}{finding.comparisonPeriod && ` Compared with the year ended ${finding.comparisonPeriod}.`}</p>;
}

function SupportingEvidence({ findings, fundamentals, href }: {
    readonly findings: readonly ResearchAssessmentFinding[];
    readonly fundamentals: ResearchSnapshot['fundamentals'];
    readonly href: string;
}) {
    const periods = fundamentals.history.filter(row => row.reportingPeriod === fundamentals.reportingPeriod && row.source === fundamentals.source);
    const annual = periods.length === 1 ? periods[0] : undefined;
    const unavailable = <><span aria-hidden="true">—</span><span className="sr-only">Unavailable</span></>;
    return <>
        <table className={researchStyles.evidenceNumbers} aria-label="Supporting evidence figures">
            <thead><tr><th scope="col">Metric</th><th scope="col">Reported</th>
                <th scope="col"><abbr title="Year over year">YoY</abbr></th></tr></thead>
            <tbody>{findings.map(({ metric }) => {
                const field = metric === 'revenueGrowthPercent' ? 'annualRevenue' : metric;
                const value = fundamentals[field];
                const currency = annual?.[field] === value ? researchPriceCurrency(annual?.currency) : null;
                const change = metric === 'revenueGrowthPercent' ? fundamentals.revenueGrowthPercent
                    : currency ? annualAmountComparison(fundamentals, metric)?.percentage ?? null : null;
                return <tr key={metric} data-metric={metric}>
                    <th scope="row"><Link href={href}>{metric === 'revenueGrowthPercent' ? 'Revenue' : metricLabels[metric]}</Link></th>
                    <td>{value === null || !Number.isFinite(value) ? unavailable : <>
                        <span>{currency && `${currency} `}{compactAmount.format(value)}</span>
                        {!currency && <small>Currency not supplied</small>}
                    </>}</td>
                    <td data-direction={change === null || change === 0 ? undefined : change > 0 ? 'up' : 'down'}>
                        {change === null ? unavailable : `${change.toLocaleString('en-US', { maximumFractionDigits: 2, signDisplay: 'exceptZero' })}%`}
                    </td>
                </tr>;
            })}</tbody>
        </table>
        <details className={researchStyles.evidenceDetails}>
            <summary>Evidence details</summary>
            <ul>{findings.map(finding => <li key={finding.metric}>
                <strong>{metricLabels[finding.metric]}</strong>
                <FindingExplanation finding={finding} />
            </li>)}</ul>
        </details>
    </>;
}

function EvidenceFindings({ findings, fundamentals, href }: {
    readonly findings: readonly ResearchAssessmentFinding[];
    readonly fundamentals: ResearchSnapshot['fundamentals'];
    readonly href: string;
}) {
    const annual = fundamentals.history.find(row => row.reportingPeriod === fundamentals.reportingPeriod && row.source === fundamentals.source);
    return <ul>{findings.map(finding => {
        const { metric } = finding;
        const currency = annual && annual[metric] === fundamentals[metric] ? annual.currency : null;
        const amount = metric === 'revenueGrowthPercent' ? null : compactFinancialAmount(fundamentals[metric], currency);
        return <li key={metric} data-metric={metric}>
            <Link href={href}>{metricLabels[metric]}</Link>{amount && ` · ${amount}`}
            <FindingExplanation finding={finding} />
        </li>;
    })}</ul>;
}

export function V9ResearchEvidenceSummary({ snapshot, instrument, now, earnings, technicalsHref, financialsHref, valuationHref, sourcesHref, filingsHref, reviewCue, overviewLinks }: {
    readonly snapshot: ResearchSnapshot;
    readonly instrument: ResearchInstrument;
    readonly now: number;
    readonly earnings: ListingEarnings;
    readonly technicalsHref: string;
    readonly financialsHref: string;
    readonly valuationHref: string;
    readonly sourcesHref: string;
    readonly filingsHref: string;
    readonly reviewCue?: ReactNode;
    readonly overviewLinks?: ReactNode;
}) {
    const v10 = useV10();
    if (instrument !== 'EQUITY') {
        const classification = snapshot.quote.classification;
        const closes = snapshot.chart.points.length;
        return <section id={v10 ? 'v10-research-summary' : undefined} tabIndex={v10 ? -1 : undefined}
            className={`${styles.card} ${researchStyles.assessment}`} aria-label="Evidence summary" data-testid="v9-research-evidence" data-status="unsupported">
            <div className={`${styles.sectionHead} ${researchStyles.evidenceHeader}`}>
                <h2>{v10 ? 'Research summary' : 'Research Assessment'}</h2>
                <span className={researchStyles.coverage} data-status="unsupported">{researchInstrumentLabel[instrument]}</span>
            </div>
            <p>{companyResearchScope[instrument]}</p>
            {instrument === 'ETF' && <p>Check the fund’s holdings, fees and tracking against its benchmark.</p>}
            <p>{closes ? `${closes} daily ${closes === 1 ? 'close' : 'closes'} in the price history.` : 'Daily price history was not supplied.'}</p>
            {instrument === 'ETF' && classification && <p>{classification.source} · Classification retrieved {formatResearchTimestamp(classification.retrievedAt)}</p>}
            {v10 && <p><strong>Momentum</strong> · {buildTechnicalOutlook(snapshot).momentum.label}</p>}
            <p><Link href={technicalsHref}>Chart &amp; technicals</Link> · <Link href={sourcesHref}>Sources &amp; coverage</Link></p>
            {v10 && reviewCue}
            {overviewLinks}
        </section>;
    }
    const evidence = overviewAccountingEvidence(snapshot, now);
    const { assessment, fundamentals, trend, comparisonGap } = evidence;
    const event = earnings.supported && !earnings.current?.failed && earnings.current?.event;
    const checkpoint = event && event.symbol === snapshot.symbol && event.market === snapshot.market && event.type === 'earnings'
        && event.sourceDate === event.displayDate && earningsCheckpoint(event.displayDate, event.source, now, 30);
    const { quote } = snapshot;
    const supporting = assessment.findings.filter(item => item.kind === 'supporting');
    const concerns = assessment.findings.filter(item => item.kind === 'concern');
    const limitations = assessment.limitations.filter(item => item.topic !== 'scope' && item.topic !== 'provider-notices');
    const { secFilings } = researchPanelCoverage(snapshot.market);
    const earningsLabel = !earnings.current ? 'Checking earnings dates…'
        : earnings.current.partial ? (earnings.current.event ? 'Earnings date unconfirmed · Partial coverage' : 'Partial earnings coverage · Retry in header')
        : earnings.current.failed ? 'Earnings dates unavailable · Retry in header'
            : earnings.current.event ? 'Earnings date unconfirmed' : 'No earnings date supplied for the next 30 days';
    const valuation = overviewValuationCoverage(snapshot);
    const classification = quote.classification;
    const retrievedAt = formatResearchTimestamp(snapshot.fetchedAt);
    const labels = {
        available: '3 accounting checks available',
        partial: `${assessment.coverage} of 3 accounting checks available`,
        outdated: `${assessment.coverage} of 3 accounting checks · older data`,
        insufficient: 'No accounting checks available',
        unsupported: 'Accounting checks unsupported',
    };
    const evidenceList = <dl className={`${styles.researchEvidence} ${researchStyles.evidenceList}`}>
            {trend?.text && <div data-finding="trend"><dt>Year-over-year change</dt><dd>
                <p>{trend.text}</p>
            </dd></div>}
            {assessment.applicable && <>
                <div data-finding={supporting.length ? 'supporting' : undefined}><dt>Current-period support</dt><dd>{supporting.length
                    ? <SupportingEvidence findings={supporting} fundamentals={fundamentals} href={financialsHref} />
                    : <p>{assessment.status === 'insufficient' ? 'A sourced annual reading is needed to identify supporting evidence.' : 'These checks surfaced no supporting evidence in the available figures.'}</p>}
                </dd></div>
                <div data-finding={concerns.length ? 'concern' : undefined}><dt>Current-period concerns</dt><dd>{concerns.length
                    ? <EvidenceFindings findings={concerns} fundamentals={fundamentals} href={financialsHref} />
                    : <p>{assessment.status === 'available' ? 'None flagged by the current-period checks.' : 'The available evidence is too limited to identify the main concern.'}</p>}
                </dd></div>
                {(limitations.length > 0 || comparisonGap) && <div><dt>Accounting limits</dt><dd><ul>
                    {limitations.map(({ topic, text }) => <li key={topic}>
                        {text}{topic === 'retrieval' && retrievedAt !== 'Unavailable' && ` Retrieved ${retrievedAt}.`}{' '}
                        {topic in metricLabels ? <Link href={financialsHref}>Financials</Link> : <Link href={sourcesHref}>Sources &amp; coverage</Link>}
                    </li>)}
                    {comparisonGap && <li>{comparisonGap} <Link href={financialsHref}>Financials</Link></li>}
                </ul></dd></div>}
            </>}
            <div data-finding="next"><dt>Next check</dt><dd>
                {trend?.text && assessment.status !== 'outdated' ? <p>
                    Compare operating cash flow and capital spending with the year ended {trend.previous}.{' '}
                    {trend.bridge ? <Link href={`${financialsHref}#v9-profit-title`}>Cash-flow bridge</Link>
                        : secFilings ? <Link href={filingsHref}>Issuer filings</Link>
                            : <>Check the issuer’s Bursa report against <Link href={financialsHref}>Financials</Link>.</>}
                </p> : <p>{assessment.watchNext}{' '}<Link href={secFilings ? filingsHref : sourcesHref}>{secFilings ? 'Issuer filings' : 'Sources & coverage'}</Link></p>}
                {snapshot.market === 'US' && assessment.applicable && <details className={researchStyles.evidenceDetails}>
                    <summary>What could change this assessment?</summary>
                    <p>These checks change with reported annual figures. Price moves alone leave them unchanged.</p>
                    <ul>{accountingConditions(evidence).map(line => <li key={line}>{line}</li>)}</ul>
                    <p>Check the next annual filing. {checkpoint}</p>
                </details>}
            </dd></div>
            <div><dt>Other coverage</dt><dd>
                <p><Link href={valuationHref}>{valuation.label}</Link>. {valuation.detail} {valuation.reason}</p>
                {snapshot.warnings.length > 0 && <p>{valuation.sourceNotice} <Link href={sourcesHref}>Sources &amp; coverage</Link></p>}
                {assessment.applicable && <p>Company classification · {classification?.sector} · {classification?.industry}</p>}
                <p>{earnings.supported ? <a href="#v9-company-and-earnings">{earningsLabel}</a>
                    : 'Earnings dates unavailable for Malaysia. The calendar covers US listings only.'}</p>
            </dd></div>
        </dl>;

    if (v10) {
        const rows = [
            ['Revenue', 'annualRevenue', 'revenueGrowthPercent'],
            ['Net income', 'annualNetIncome', 'annualNetIncome'],
            ['Free cash flow', 'freeCashFlow', 'freeCashFlow'],
        ] as const;
        const periods = fundamentals.history.filter(row => row.reportingPeriod === fundamentals.reportingPeriod && row.source === fundamentals.source);
        const annual = periods.length === 1 ? periods[0] : undefined;
        const period = fundamentals.reportingPeriod ? financialPeriodLabel(fundamentals.reportingPeriod) : null;
        const hasGaps = Boolean(comparisonGap || limitations.length || snapshot.warnings.length);
        const annualRevenueGrowth = assessment.findings.some(finding => finding.metric === 'revenueGrowthPercent')
            ? fundamentals.revenueGrowthPercent : null;
        const balance = balanceSheetCushion(fundamentals);
        const cushion = balance ? cashDebtDisplay(balance.netCash, balance.currency) : null;
        const cashFlow = assessment.findings.find(finding => finding.metric === 'freeCashFlow');
        const health = cushion && balance ? `${cushion.amount} ${cushion.label.toLowerCase()} · ${balance.reportingPeriod}`
            : cashFlow?.kind === 'supporting' ? 'Positive annual free cash flow · Cash and debt coverage limited'
                : 'Comparable cash and debt unavailable';
        const momentum = buildTechnicalOutlook(snapshot).momentum;
        const { priceEarnings, freeCashFlowYieldPercent } = snapshot.valuation;
        const multiples = [
            priceEarnings !== null && Number.isFinite(priceEarnings) ? `${priceEarnings.toFixed(1)}× annual P/E` : null,
            Number.isFinite(freeCashFlowYieldPercent) ? `${financialPercentage(freeCashFlowYieldPercent)} free cash flow yield` : null,
        ].filter(Boolean);
        const riskLabel = {
            revenueGrowthPercent: 'Revenue decline',
            annualNetIncome: 'No annual profit',
            freeCashFlow: 'Nonpositive free cash flow',
        };
        const risk = concerns.length ? concerns.map(item => riskLabel[item.metric]).join(' · ')
            : assessment.status === 'available' ? 'None flagged by the annual checks' : 'Annual checks have limited coverage';
        const quarterly = snapshot.market === 'US' && snapshot.quarterly ? quarterTrend(snapshot, now) : null;
        const reversals = quarterly?.issue === null ? [
            quarterly.sales.direction === 'Reversal' && 'sales growth',
            quarterly.margin.direction === 'Reversal' && 'operating margin',
        ].filter(Boolean) : [];
        // Keep the latest trend slot even when it represents a gap.
        const lastQuarter = snapshot.quarterlyTrend ? snapshot.quarterlyTrend.quarters.at(-1)
            : snapshot.quarterly && { fiscalPeriod: snapshot.quarterly.fiscalPeriod, comparison: snapshot.quarterly };
        const destination = snapshot.quarterlyTrend ? 'v10-quarterly-trend'
            : reversals.length ? 'v10-quarter-vs-year' : 'v10-latest-quarter';
        const summaryRows = [
            ['Business quality', annualRevenueGrowth !== null
                ? `Annual revenue growth ${financialPercentage(annualRevenueGrowth)} YoY`
                : assessment.applicable ? assessment.headline : assessment.summary, financialsHref],
            ['Valuation', multiples.length ? multiples.join(' · ') : valuation.label, valuationHref],
            ['Momentum', momentum.label, technicalsHref],
            ['Financial health', health, financialsHref],
            ['Risks', risk, '#v10-assessment-details'],
        ];

        return <section id="v10-research-summary" tabIndex={-1} className={`${styles.card} ${researchStyles.assessment} ${researchStyles.v10Assessment}`} aria-label="Evidence summary" data-testid="v9-research-evidence" data-status={assessment.status}>
            <h2>Research summary</h2>
            <p className={researchStyles.assessmentMeta}>{[labels[assessment.status], fundamentals.source, period].filter(Boolean).join(' · ')}</p>
            {reversals.length > 0 && <p>Latest quarter reversed the annual trend in {reversals.join(' and ')}.</p>}
            {snapshot.market === 'US' && lastQuarter && <QuarterlySummary
                key={`${snapshot.symbol}:${snapshot.quarterlyTrend?.through ?? snapshot.quarterly?.current.end}`} symbol={snapshot.symbol} slot={lastQuarter} />}
            {snapshot.market === 'US' && (snapshot.quarterlyTrend || snapshot.quarterly) && <button type="button" className={styles.ghostBtn}
                aria-controls={destination} onClick={() => {
                    const trend = document.getElementById(destination);
                    trend?.focus({ preventScroll: true });
                    trend?.scrollIntoView({ block: 'center' });
                }}>{snapshot.quarterlyTrend ? 'View quarterly trend' : 'View quarterly results'} <span aria-hidden="true">↓</span></button>}
            <dl className={researchStyles.summaryRows}>
                {summaryRows.map(([label, text, href]) => <div key={label}>
                    <dt>{href.startsWith('#') ? <a href={href} onClick={event => {
                        const details = event.currentTarget.closest('section')?.querySelector('details');
                        if (details) details.open = true;
                    }}>{label}</a> : <Link href={href}>{label}</Link>}</dt>
                    <dd>{text}</dd>
                </div>)}
            </dl>
            {hasGaps && <a href="#v10-assessment-details" className={researchStyles.assessmentWarning}
                onClick={event => { const detail = event.currentTarget.parentElement?.querySelector('details'); if (detail) detail.open = true; }}>
                <span>{comparisonGap?.includes('source or currency') ? 'Source or currency unverified' : 'Coverage gaps'}</span>
                <strong>Check gaps</strong>
            </a>}
            {reviewCue}
            <div className={researchStyles.assessmentFoot}>
                <Link href={`${financialsHref}#v10-financial-evidence`}>Statements and calculations <span aria-hidden="true">→</span></Link>
            </div>
            {overviewLinks}
            <details id="v10-assessment-details" className={researchStyles.assessmentDisclosure}>
                <summary>Evidence</summary>
                <p className={researchStyles.assessmentLead}>{trend?.text ?? assessment.summary}</p>
                <dl className={researchStyles.assessmentFigures}>
                    {rows.map(([label, metric, changeMetric]) => {
                        const checked = assessment.findings.some(finding => finding.metric === changeMetric);
                        const value = checked || (metric === 'annualRevenue' && assessment.applicable && annual) ? fundamentals[metric] : null;
                        const currency = value !== null && annual?.[metric] === value ? researchPriceCurrency(annual?.currency) : null;
                        const change = value === null || !currency ? null : changeMetric === 'revenueGrowthPercent'
                            ? checked ? fundamentals.revenueGrowthPercent : null
                            : annualAmountComparison(fundamentals, changeMetric)?.percentage ?? null;
                        return <div key={metric}>
                            <dt>{label}</dt>
                            <dd>{value === null || !Number.isFinite(value) ? 'Unavailable' : `${currency ? currency + ' ' : ''}${compactAmount.format(value)}`}</dd>
                            <small data-direction={change == null || change === 0 ? undefined : change > 0 ? 'up' : 'down'}>
                                {value !== null && !currency ? 'Currency not supplied' : change == null ? period
                                    : `${change.toLocaleString('en-US', { signDisplay: 'exceptZero', maximumFractionDigits: 2 })}% YoY`}
                            </small>
                        </div>;
                    })}
                </dl>
                {hasGaps && snapshot.warnings.length > 0 && <ul>{snapshot.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
                {evidenceList}
            </details>
        </section>;
    }

    return <section className={`${styles.card} ${researchStyles.assessment}`} aria-label="Evidence summary" data-testid="v9-research-evidence" data-status={assessment.status}>
        <div className={styles.sectionHead}>
            <div className={researchStyles.evidenceHeader}>
                <h2>Research Assessment</h2>
                <span className={researchStyles.coverage} data-status={assessment.status}>{labels[assessment.status]}</span>
                {assessment.applicable && <p>{[fundamentals.source, financialPeriodLabel(fundamentals.reportingPeriod)].filter(Boolean).join(' · ')}</p>}
            </div>
        </div>
        {assessment.applicable && <div className={researchStyles.assessmentCoverage} aria-hidden="true">
            {[1, 2, 3].map(input => <span key={input} data-reported={input <= assessment.coverage} />)}
        </div>}
        {!assessment.applicable && <p className={styles.researchEvidenceBasis}>
            {assessment.summary}{' '}<Link href={sourcesHref}>Sources &amp; coverage</Link>
            {quote.instrumentType && ` · ${quote.instrumentType}`}
            {classification
                ? ` · ${[classification.sector, classification.industry, classification.source].filter(Boolean).join(' · ')} · Retrieved ${formatResearchTimestamp(classification.retrievedAt)}`
                : quote.instrumentType?.toUpperCase() === 'EQUITY' && ' · Sector and industry classification unavailable'}
        </p>}
        {evidenceList}
    </section>;
}
