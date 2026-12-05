import Link from 'next/link';
import { companyResearchScope, researchInstrumentLabel, type ResearchInstrument } from '@/lib/research/instrument-classification';
import { assessCurrentResearch, type ResearchAssessmentFinding, type ResearchAssessmentMetric } from '@/lib/research/current-assessment';
import { compactFinancialAmount } from '@/lib/research/financial-display';
import { financialPeriodLabel, formatResearchTimestamp } from '@/lib/research/metric-provenance';
import { researchPanelCoverage } from '@/lib/research/reading-display';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import styles from './v9-workspace.module.css';

const metricLabels: Record<ResearchAssessmentMetric, string> = {
    revenueGrowthPercent: 'Revenue growth',
    annualNetIncome: 'Annual net income',
    freeCashFlow: 'Free cash flow',
};

function EvidenceFindings({ findings, fundamentals, href }: {
    readonly findings: readonly ResearchAssessmentFinding[];
    readonly fundamentals: ResearchSnapshot['fundamentals'];
    readonly href: string;
}) {
    const annual = fundamentals.history.find(row => row.reportingPeriod === fundamentals.reportingPeriod && row.source === fundamentals.source);
    return <ul>{findings.map(({ metric, text, comparisonPeriod }) => {
        const currency = annual && annual[metric] === fundamentals[metric] ? annual.currency : null;
        const amount = metric === 'revenueGrowthPercent' ? null : compactFinancialAmount(fundamentals[metric], currency);
        return <li key={metric} data-metric={metric}>
            <Link href={href}>{metricLabels[metric]}</Link>{amount && ` · ${amount}`}
            <p>{text}{comparisonPeriod && ` Compared with the year ended ${comparisonPeriod}.`}</p>
        </li>;
    })}</ul>;
}

export function V9ResearchEvidenceSummary({ snapshot, instrument, now, technicalsHref, financialsHref, valuationHref, sourcesHref, filingsHref }: {
    readonly snapshot: ResearchSnapshot;
    readonly instrument: ResearchInstrument;
    readonly now: number;
    readonly technicalsHref: string;
    readonly financialsHref: string;
    readonly valuationHref: string;
    readonly sourcesHref: string;
    readonly filingsHref: string;
}) {
    if (instrument !== 'EQUITY') {
        const classification = snapshot.quote.classification;
        const closes = snapshot.chart.points.length;
        return <section className={styles.card} aria-label="Evidence summary" data-testid="v9-research-evidence" data-status="unsupported">
            <div className={styles.sectionHead}><div><h2>Evidence summary</h2><p>{researchInstrumentLabel[instrument]}</p></div></div>
            <p>{companyResearchScope[instrument]}</p>
            <p>{closes ? `${closes} daily ${closes === 1 ? 'close' : 'closes'} in the price history.` : 'Daily price history was not supplied.'}</p>
            {instrument === 'ETF' && classification && <p>{classification.source} · Classification retrieved {formatResearchTimestamp(classification.retrievedAt)}</p>}
            <p><Link href={technicalsHref}>Chart &amp; technicals</Link> · <Link href={sourcesHref}>Sources &amp; coverage</Link></p>
        </section>;
    }
    const assessment = assessCurrentResearch(snapshot, now);
    const { fundamentals, quote } = snapshot;
    const supporting = assessment.findings.filter(item => item.kind === 'supporting');
    const concerns = assessment.findings.filter(item => item.kind === 'concern');
    const limitations = assessment.limitations.filter(item => item.topic !== 'scope');
    const { secFilings } = researchPanelCoverage(snapshot.market);
    const classification = quote.classification;
    const retrievedAt = formatResearchTimestamp(snapshot.fetchedAt);
    const labels = {
        available: '3 of 3 annual inputs',
        partial: `${assessment.coverage} of 3 annual inputs · partial`,
        outdated: `${assessment.coverage} of 3 annual inputs · older data`,
        insufficient: 'Insufficient financial evidence',
        unsupported: 'Company assessment unavailable',
    };

    return <section className={styles.card} aria-label="Evidence summary" data-testid="v9-research-evidence" data-status={assessment.status}>
        <div className={styles.sectionHead}>
            <div>
                <h2>Evidence summary</h2>
                <p>{labels[assessment.status]}</p>
                {assessment.applicable && <p>{[fundamentals.source, financialPeriodLabel(fundamentals.reportingPeriod)].filter(Boolean).join(' · ')}</p>}
            </div>
        </div>
        {!assessment.applicable && <p className={styles.researchEvidenceBasis}>
            {assessment.summary}{' '}<Link href={sourcesHref}>Sources &amp; coverage</Link>
            {quote.instrumentType && ` · ${quote.instrumentType}`}
            {classification
                ? ` · ${[classification.sector, classification.industry, classification.source].filter(Boolean).join(' · ')} · Retrieved ${formatResearchTimestamp(classification.retrievedAt)}`
                : quote.instrumentType?.toUpperCase() === 'EQUITY' && ' · Sector and industry classification unavailable'}
        </p>}
        <dl className={styles.researchEvidence}>
            {assessment.applicable && <>
                <div><dt>Supporting evidence</dt><dd>{supporting.length
                    ? <EvidenceFindings findings={supporting} fundamentals={fundamentals} href={financialsHref} />
                    : <p>{assessment.status === 'insufficient' ? 'A sourced annual reading is needed to identify supporting evidence.' : 'These checks surfaced no supporting evidence in the available figures.'}</p>}
                </dd></div>
                <div><dt>{concerns.length > 1 ? 'Main concerns' : 'Main concern'}</dt><dd>{concerns.length
                    ? <EvidenceFindings findings={concerns} fundamentals={fundamentals} href={financialsHref} />
                    : <p>{assessment.status === 'available' ? 'None flagged by the current-period checks.' : 'The available evidence is too limited to identify the main concern.'}</p>}
                </dd></div>
                <div><dt>Material unknowns</dt><dd>
                    {limitations.length ? <ul>{limitations.map(({ topic, text }) => <li key={topic}>
                        {topic === 'provider-notices' ? <p><Link href={sourcesHref}>Provider source notices</Link> describe the coverage limits.</p>
                            : <p>{text}{topic === 'retrieval' && retrievedAt !== 'Unavailable' && ` Retrieved ${retrievedAt}.`}{' '}
                                {topic in metricLabels ? <Link href={financialsHref}>Financials</Link> : <Link href={sourcesHref}>Sources &amp; coverage</Link>}
                            </p>}
                    </li>)}</ul> : <p>Review <Link href={valuationHref}>valuation</Link> and <Link href={financialsHref}>balance-sheet risks</Link> separately.</p>}
                </dd></div>
            </>}
            <div><dt>Next check</dt><dd>
                <p>{assessment.watchNext}{' '}<Link href={secFilings ? filingsHref : sourcesHref}>{secFilings ? 'Issuer filings' : 'Sources & coverage'}</Link></p>
            </dd></div>
        </dl>
    </section>;
}
