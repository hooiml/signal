import Link from 'next/link';
import { earningsTimingLabel } from '@/lib/research/earnings-ticket';
import { compactFinancialAmount, financialPercentage } from '@/lib/research/financial-display';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import { formatResearchPrice } from '@/lib/research/price-format';
import { visitAnnualAmountThreshold, visitMarginThreshold, visitPriceThreshold } from '@/lib/research/v10-listing-visit';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import type { V10ListingVisit } from './useV10ListingVisit';
import { V1086QuarterlyQuestions } from './V1086QuarterlyQuestions';
import { V10ResearchInbox } from './V10ResearchInbox';
import { V10ResearchQuestions } from './V10ResearchQuestions';
import layout from './v9-workspace.module.css';
import styles from './v10-research-refinements.module.css';

const signedPercent = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const revenueAmount = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 21 });
const annualLabels = { revenue: 'Revenue', income: 'Annual net income', flow: 'Free cash flow', margin: 'Operating margin' };

export function visitHasDevelopments({ comparison }: V10ListingVisit) {
    return !!(comparison?.price || comparison?.earnings || comparison?.annual?.newPeriod || comparison?.annual?.moves.length
        || (comparison?.filing && comparison.filing.kind !== 'gap'));
}

export function V10ResearchChanges({ visit, snapshot, assessmentTime, technicalsHref, financialsHref, showAnnual, showEarnings }: {
    readonly visit: V10ListingVisit;
    readonly snapshot: ResearchSnapshot;
    readonly assessmentTime: number;
    readonly technicalsHref: string;
    readonly financialsHref: string;
    readonly showAnnual: boolean;
    readonly showEarnings: boolean;
}) {
    const { previous, current, comparison, available } = visit;
    const hasDevelopments = visitHasDevelopments(visit);
    const { annual, filing, price, earnings, priceGap, annualGap, calendarCompared, lastSuccessfulCalendarVisitAt } = comparison ?? {};
    const evidence = filing?.kind === 'gap' ? null : filing;
    const moves = annual?.moves.filter(move => !evidence || move.key !== 'revenue') ?? [];
    const currentDay = current?.visitedAt.slice(0, 10) ?? '';
    const calendarGap = showEarnings && !calendarCompared;
    const comparable = !!comparison && (priceGap === null || (showAnnual && annualGap === null) || (showEarnings && calendarCompared));
    const coverage = [...new Set([priceGap, showAnnual && annualGap,
        showAnnual && filing?.kind === 'gap' && filing.reason,
        calendarGap && 'Earnings changes need two complete calendar checks within 30 days.'].filter(Boolean))];
    return <section id="v10-listing-changes" className={`${layout.card} ${styles.changes}`} aria-labelledby="v10-listing-changes-title">
        <header>
            <h2 id="v10-listing-changes-title">Since your last visit</h2>
            {previous && <p>Previous visit · <time dateTime={previous.visitedAt}>{formatResearchTimestamp(previous.visitedAt)}</time></p>}
        </header>
        {!comparison ? <p>{available === null ? 'Checking for a previous visit…' : !available
            ? 'Visit comparison is unavailable in this browser session.' : !current
                ? 'A dated reading is needed to compare visits.'
                : 'Changes will appear when you revisit this listing in this tab.'}</p> : <>
            {hasDevelopments ? <ul className={styles.developments}>
                {price && <li>
                    <Link href={technicalsHref}>Price {signedPercent.format(price.change)}%</Link>
                    <p>{formatResearchPrice(price.before.value, price.before.currency)} → {formatResearchPrice(price.after.value, price.after.currency)}</p>
                    <small>Yahoo Finance · {formatResearchTimestamp(price.before.observedAt)} → {formatResearchTimestamp(price.after.observedAt)}</small>
                </li>}
                {earnings && <li>
                    <a href="#v9-company-and-earnings">Earnings calendar</a>
                    <p>{earnings.before
                        ? earnings.before.date < currentDay
                            ? <>Estimated date {earnings.before.date} passed.{earnings.after && ` Next estimate ${earnings.after.date}.`}</>
                            : earnings.after ? earnings.before.date === earnings.after.date
                                ? <>The {earnings.after.date} estimate moved from {earningsTimingLabel(earnings.before.timing)} to {earningsTimingLabel(earnings.after.timing)}.</>
                                : <>Estimate moved from {earnings.before.date} to {earnings.after.date}.</>
                                : <>Estimate for {earnings.before.date} is absent from the latest 30-day calendar.</>
                        : <>New estimated date {earnings.after?.date}.</>}</p>
                    <small>{earnings.before?.source && earnings.after && earnings.before.source !== earnings.after.source
                        ? `${earnings.before.source} → ${earnings.after.source}` : earnings.after?.source ?? earnings.before?.source} · Estimated dates</small>
                </li>}
                {annual && (annual.newPeriod || moves.length > 0 || evidence) && <li>
                    <Link href={financialsHref}>{annual.newPeriod ? 'New annual reporting period'
                        : evidence?.kind === 'revision' ? 'Revised revenue for the same period'
                            : evidence ? 'Different filing, unchanged revenue' : 'Annual figures changed'}</Link>
                    {evidence ? <div id="v10-revenue-filings">
                        {[evidence.before, evidence.after].map((row, index) => <div key={row.accession}>
                            <p>{row.start} to {row.end} · Revenue USD {revenueAmount.format(row.amount)}</p>
                            <small>Observed <time dateTime={row.observedAt}>{formatResearchTimestamp(row.observedAt)}</time></small>
                            <a href={row.href} target="_blank" rel="noopener noreferrer">
                                {index === 0 ? 'Previous' : 'Current'} SEC filing · {row.accession} ↗
                            </a>
                        </div>)}
                    </div> : <p>{annual.before.period}{annual.newPeriod ? ` → ${annual.after.period}` : ' · Same fiscal year'}</p>}
                    {moves.length > 0 && <ul className={styles.amountMoves}>{moves.map(({ key, from, to }) => {
                        const format = (value: number) => key === 'margin' ? financialPercentage(value) : compactFinancialAmount(value, annual.after.currency);
                        return <li key={key}>{annualLabels[key]} {format(from)} → {format(to)}</li>;
                    })}</ul>}
                    {!evidence && <small>{annual.after.source}</small>}
                </li>}
            </ul> : <p>{comparable ? 'No material changes found in the comparable readings.' : 'Comparable readings are unavailable for these visits.'}</p>}
            {coverage.length > 0 && <p className={styles.coverage}><strong>Coverage</strong>{coverage.join(' ')}</p>}
            {previous?.priceOrigin && <p>Last usable quote from the visit on <time dateTime={previous.priceOrigin.visitedAt}>
                {formatResearchTimestamp(previous.priceOrigin.visitedAt)}
            </time></p>}
            {showAnnual && previous?.annualOrigin && <p>Last usable annual figures from the visit on <time dateTime={previous.annualOrigin.visitedAt}>
                {formatResearchTimestamp(previous.annualOrigin.visitedAt)}
            </time></p>}
            {showEarnings && lastSuccessfulCalendarVisitAt && lastSuccessfulCalendarVisitAt !== previous?.visitedAt &&
                <p>Last successful calendar check before this visit · <time dateTime={lastSuccessfulCalendarVisitAt}>
                    {formatResearchTimestamp(lastSuccessfulCalendarVisitAt)}
                </time></p>}
            <details className={styles.guide}>
                <summary>What counts as a change?</summary>
                {showAnnual && current?.market === 'US' && <p>We compare the SEC filings seen on two visits.
                    Different accessions with the same full-year dates show even small revenue revisions.
                    Visit times are observation times. A revision alone does not establish a formal amendment.</p>}
                <p>A price move of at least {visitPriceThreshold}% between dated quotes in the same currency with verified split coverage.
                    Annual figures surface a new fiscal period, a {visitAnnualAmountThreshold}% move or a sign change in revenue, net income or free cash flow,
                    or a {visitMarginThreshold}-percentage-point move in operating margin. Earnings tracks changes to the next estimated date and known session timing.</p>
            </details>
        </>}
        <V10ResearchQuestions key={`${current?.market}:${current?.symbol}`} current={current} financialsHref={financialsHref} />
        {showAnnual && snapshot.market === 'US' && <V1086QuarterlyQuestions key={snapshot.symbol}
            snapshot={snapshot} now={assessmentTime} />}
        <V10ResearchInbox current={current} snapshot={snapshot} />
    </section>;
}
