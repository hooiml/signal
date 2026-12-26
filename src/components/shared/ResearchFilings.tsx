'use client';

import { useContext, useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { readRecentSecFilings, type SecFilingDiscoveryResult } from '@/lib/research/sec-filing-selection';
import { earlierPeriodicReport, filingHighlights } from '@/lib/research/sec-filing-events';
import { filingsSinceReview, type FilingReviewContext } from '@/lib/research/filings-since-review';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import { date, researchHref } from './research-connected-data';
import styles from './research-modules.module.css';
import { researchPanelCoverage } from '@/lib/research/reading-display';
import { V9Navigation } from '@/components/v9/v9-navigation';
import { InsiderActivity } from './InsiderActivity';

// Recent official filings for the open security, plus excerpts the owner has already cited from them.
export function ResearchFilingsV8({ symbol, market, record, citationAction, reviewContext }: {
    symbol: string;
    market: ResearchMarket;
    record?: ResearchRecord;
    citationAction?: (accessionNumber: string) => { href: string; label: string };
    reviewContext?: FilingReviewContext;
}) {
    const v9Href = useContext(V9Navigation);
    const rowId = useId();
    const [discovery, setDiscovery] = useState<SecFilingDiscoveryResult | { status: 'loading' }>({ status: 'loading' });
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!researchPanelCoverage(market).secFilings) return;
        const controller = new AbortController();
        void readRecentSecFilings(symbol, controller.signal).then(result => {
            if (!controller.signal.aborted) setDiscovery(result);
        });
        return () => controller.abort();
    }, [symbol, market, attempt]);
    const citations = record?.documentEvidence.citations ?? [];
    const editLabel = citations.length ? 'Add or edit excerpts' : 'Capture an excerpt';
    const editLink = v9Href
        ? <Link href={v9Href('research', { ticker: symbol, market, tab: 'evidence' })}>{editLabel} →</Link>
        : <a href={researchHref(symbol, 'evidence', market)} target="_blank" rel="noopener noreferrer">{editLabel} (new tab) ↗</a>;
    return <section className={styles.module} aria-labelledby="filings-title" data-testid="research-filings">
        <div className={styles.heading}><div><span className={styles.eyebrow}>Primary documents</span><h2 id="filings-title">Filings and cited excerpts</h2></div>{market === 'US' && discovery.status === 'ready' && <span className={styles.tag}>{discovery.filings.length} recent filings</span>}</div>
        {reviewContext && <p className={styles.meta} role="status" data-testid="filings-since-review">
            {filingsSinceReview(market, reviewContext, record?.reviewHistory ?? [], discovery)}
        </p>}
        {!researchPanelCoverage(market).secFilings ? <p className={styles.meta}>Read company announcements on <a href="https://www.bursamalaysia.com/market_information/announcements/company_announcement" target="_blank" rel="noopener noreferrer">Bursa Malaysia ↗</a>.</p>
            : discovery.status === 'loading' ? <p role="status">Loading recent SEC filings…</p>
                : discovery.status === 'degraded' ? <p role="alert">{discovery.message} {discovery.retryable && <button className={styles.secondary} onClick={() => { setDiscovery({ status: 'loading' }); setAttempt(value => value + 1); }}>Retry</button>}</p>
                    : discovery.filings.length === 0 ? <p className={styles.meta}>{discovery.hasInvalidRows
                        ? 'No returned SEC filings could be verified.' : `No recent annual, quarterly or current reports were found for ${symbol}.`}</p>
                        : <>
                            <p className={styles.meta}>Up to ten recent SEC EDGAR reports{discovery.issuer ? ` for ${discovery.issuer}` : ''}. Highlights use forms and 8-K item codes. Announcement times are unavailable.</p>
                            {discovery.hasInvalidRows && <p className={styles.meta}>Some SEC filings could not be verified and are omitted.</p>}
                            {reviewContext?.access === 'owner' && !!record?.reviewHistory.length && discovery.filings.some(row => row.form.endsWith('/A')) &&
                                <p className={styles.meta}>Amendments are listed separately and excluded from the review count.</p>}
                            <ul className={styles.rows}>{discovery.filings.map(filing => {
                                const action = citationAction?.(filing.accessionNumber);
                                const titleId = `${rowId}-${filing.accessionNumber}`;
                                const earlier = earlierPeriodicReport(filing, discovery.filings);
                                return <li key={filing.accessionNumber}>
                                    <span className={styles.badge}>{filing.form}</span>
                                    <span>
                                        {filingHighlights(filing).map(label => <strong className={styles.filingHighlight} key={label}>{label}</strong>)}
                                        <a id={titleId} href={filing.sourceUrl} target="_blank" rel="noopener noreferrer">{filing.title} ↗</a>
                                        <small>Filed {date(filing.filingDate)} · {filing.reportingPeriod ? `Report date ${date(filing.reportingPeriod)}` : 'Report date unavailable'}</small>
                                        {filing.sourceKind === '8-K' && <small>{filing.items ? `SEC items · ${filing.items.join(', ')}` : '8-K item codes unavailable'}</small>}
                                        {filing.form.endsWith('/A') && <small>{earlier
                                            ? <a href={earlier.sourceUrl} target="_blank" rel="noopener noreferrer">Compare {earlier.form} for the same period, filed {date(earlier.filingDate)} ↗</a>
                                            : 'Earlier filing unconfirmed. Check the amendment for details.'}</small>}
                                        {action && <Link className={styles.filingAction} href={action.href} prefetch={false} aria-describedby={titleId}>{action.label} <span aria-hidden="true">→</span></Link>}
                                    </span>
                                </li>;
                            })}</ul>
                        </>}
        {market === 'US' && <InsiderActivity key={symbol} symbol={symbol}
            issuerCik={discovery.status === 'ready' && discovery.symbol === symbol ? discovery.cik : undefined} />}
        <h3>Your cited excerpts</h3>
        {!record ? <p className={styles.meta}>Excerpts you capture from filings are kept with saved owner research. {market === 'US' && !citationAction ? 'Unlock the owner workspace and save this security to cite filings.' : ''}</p>
            : citations.length === 0 ? <p className={styles.meta}>No excerpts cited yet. {editLink}</p>
                : <>
                    <ul className={styles.citations}>{citations.map(citation => <li key={citation.id}>
                        <blockquote>{citation.excerpt}</blockquote>
                        <small><a href={citation.sourceUrl} target="_blank" rel="noopener noreferrer">{citation.title} ↗</a> · {citation.location || 'location not recorded'} · published {date(citation.publicationDate)} · {citation.captureMethod === 'sec-official' ? 'SEC metadata' : 'manually captured'}</small>
                    </li>)}</ul>
                    {editLink}
                </>}
    </section>;
}
