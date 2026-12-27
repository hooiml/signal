import { useEffect, useRef, useState, type ReactNode } from 'react';
import { earningsExample } from '@/lib/research/earnings-example';
import type { EpsReceipt } from '@/lib/research/earnings-history';
import { earningsImportLimit, importEarnings } from '@/lib/research/earnings-import';
import { earningsTicketContext } from '@/lib/research/earnings-ticket';
import { financialPercentage } from '@/lib/research/financial-display';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import { readRecentSecFilings, type SecFilingDiscoveryResult } from '@/lib/research/sec-filing-selection';
import type { ListingEarnings } from '@/lib/research/use-listing-earnings';
import { earningsReview } from '@/lib/research/v1057-earnings';
import { earningsFilings } from '@/lib/research/v1084-earnings-filings';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import styles from './v9-workspace.module.css';
import local from './v10-earnings-history.module.css';

type History = ReturnType<typeof importEarnings>;

function amount(value: number, signed = false) {
    if (value !== 0 && Math.abs(value) < 0.000001) return (signed && value > 0 ? '+' : '') + value.toExponential(2);
    return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 6,
        signDisplay: signed ? 'exceptZero' : 'auto' });
}

function receipt(label: string, row: EpsReceipt) {
    return <p>{label} {row.eps} · {row.source} · Published {row.publishedAt} · Received {row.receivedAt}</p>;
}

function Quarter({ row }: { readonly row: History['rows'][number] }) {
    const { report, reaction } = row;
    return <article className={local.quarter}>
        <h3>Quarter ended {row.end} {row.outcome && <span>· {row.outcome}</span>}</h3>
        {report && <p>Issuer release · <time dateTime={report.publishedAt}>{report.publishedAt}</time> · {report.source}</p>}
        {row.reason !== null ? <p>{report && <>Actual {amount(report.eps)} · </>}Comparison unavailable · {row.reason}</p> : <>
            <div className={local.metrics}>
                <span>Actual <strong>{amount(row.report.eps)}</strong></span>
                <span>Estimate <strong>{amount(row.estimate.eps)}</strong></span>
                <span>Surprise <strong>{amount(row.difference, true)} {row.surprisePct === null
                    ? '(percent unavailable)' : `(${amount(row.surprisePct, true)}%)`}</strong></span>
                <span>Revision <strong>{row.previous ? amount(row.estimate.eps - row.previous.eps, true) : 'Unavailable'}</strong></span>
                <span>Price reaction <strong>{row.reaction.returnPct === null ? 'Unavailable' : amount(row.reaction.returnPct, true) + '%'}</strong></span>
            </div>
            {row.previous ? <p>Estimate moved from {amount(row.previous.eps)} to {amount(row.estimate.eps)} · {row.estimate.source}</p>
                : <p>Revision needs two distinct, unambiguous pre-release estimates from the same source.</p>}
            {row.reaction.reason && <p>Price reaction unavailable · {row.reaction.reason}</p>}
        </>}
        {report && <details>
            <summary>Dates and sources</summary>
            <p>{report.start} to {report.end} · Share basis · {report.shareBasis}</p>
            {receipt('Actual', report)}
            {row.reason === null && <>
                {receipt('Estimate', row.estimate)}
                {row.previous && receipt('Prior estimate', row.previous)}
            </>}
            {reaction?.reason === null && <>
                <p>Calendar · {reaction.calendarVersion} · Received {reaction.calendarReceivedAt}</p>
                <p>USD regular closes, split only · {reaction.start.vintage}</p>
                <p>Before {reaction.beforeCloseAt} · {reaction.start.close} · Received {reaction.start.receivedAt}</p>
                <p>After {reaction.afterCloseAt} · {reaction.end.close} · Received {reaction.end.receivedAt}</p>
            </>}
        </details>}
    </article>;
}

type EarningsProps = {
    readonly snapshot: ResearchSnapshot;
    readonly earnings: ListingEarnings;
    readonly assessmentTime: number;
};

function StatementLink({ href, form, filed }: { href: string; form?: string; filed?: string }) {
    return <a href={href} target="_blank" rel="noopener noreferrer">
        {form && filed ? <>{form}{form.endsWith('/A') && ' amendment'} filed <time dateTime={filed}>{filed}</time></>
            : 'SEC filing · Date unavailable'}
    </a>;
}

function FilingTimeline({ snapshot, children }: { snapshot: ResearchSnapshot; children: ReactNode }) {
    const [read, setRead] = useState<{ data: SecFilingDiscoveryResult; checkedAt: string } | 'pending' | null>(null);
    const request = useRef<AbortController | null>(null);
    useEffect(() => () => request.current?.abort(), []);
    async function check() {
        const controller = new AbortController();
        request.current = controller;
        setRead('pending');
        const data = await readRecentSecFilings(snapshot.symbol, controller.signal);
        if (!controller.signal.aborted) setRead({ data, checkedAt: new Date().toISOString() });
    }

    const response = read === 'pending' ? null : read;
    const data = response?.data;
    const { original, amendment, mismatch, annual, quarter } = earningsFilings(snapshot, data ?? null,
        response?.checkedAt ?? snapshot.fetchedAt);
    return <section aria-label="Earnings and filing dates" className={local.timeline}>
        <h3>Earnings and filing dates</h3>
        {children}
        <div role="status">
            <p><strong>Latest results filing</strong> · {!read ? 'Recent SEC filings not checked.'
                : read === 'pending' ? 'Checking recent SEC filings…'
                : data?.status === 'degraded' ? data.message
                : mismatch ? 'Unavailable. SEC issuer does not match this listing.'
                : original ? <><StatementLink href={original.sourceUrl} form={original.form} filed={original.filingDate} /> · Item 2.02</>
                : 'No original 8-K with Item 2.02 found in recent filings.'}</p>
            {amendment && <p><strong>Latest results amendment</strong> · <StatementLink href={amendment.sourceUrl}
                form={amendment.form} filed={amendment.filingDate} /> · Item 2.02</p>}
            {data?.status === 'ready' && data.hasInvalidRows && <p>Partial coverage. Some SEC entries were invalid.</p>}
        </div>
        {(data?.status !== 'degraded' || data.retryable) && <div className={local.actions}>
            <button className={styles.ghostBtn} type="button" onClick={check} disabled={read === 'pending'}>
                {data?.status === 'degraded' || mismatch ? 'Retry SEC check' : 'Check recent SEC filings'}
            </button>
        </div>}
        <p><strong>Quarterly figures</strong> · {quarter ? <>Quarter ended {quarter.end} · <StatementLink {...quarter} /></> : 'Filing unavailable'}</p>
        <p><strong>Annual revenue</strong> · {annual ? <>Year ended {annual.end} · <StatementLink {...annual} /></> : 'Filing unavailable'}</p>
        <p>Filings may cover different periods. A past estimate does not confirm publication. Filing dates do not establish the release date.</p>
    </section>;
}

function EarningsPreparation({ snapshot, earnings, assessmentTime }: EarningsProps) {
    const review = earningsReview(snapshot, assessmentTime);
    const { current } = earnings;
    const event = current?.event;
    const context = event && earningsTicketContext(event.detail);
    const calendar = <p>{!earnings.supported ? 'Earnings calendar unavailable for Malaysia.'
        : !current ? 'Checking estimated dates…'
        : current.failed ? 'Estimated date unavailable. Check Activity for coverage.'
        : !event ? 'No estimated date in the next 30 days.'
        : <><strong>Estimated date · <time dateTime={event.displayDate}>{event.displayDate}</time></strong>
            {' · '}{event.source} · Unconfirmed{current.partial && ' · Partial coverage'}{context && ` · ${context}`}</>}</p>;
    return <section aria-label="Earnings preparation">
        {snapshot.market === 'US' ? <FilingTimeline key={snapshot.fetchedAt} snapshot={snapshot}>{calendar}</FilingTimeline> : calendar}
        {!review ? <p>Annual figures unavailable. Check the latest fiscal year, source and currency in Financials.</p> : <>
            <p><strong>Last reported fiscal year · {review.end}</strong> · {review.source} · {review.currency}
                {review.priorEnd && ` · Compared with ${review.priorEnd}`}</p>
            <div className={local.metrics}>
                {review.metrics.map(({ label, current, prior, change }) => <span key={label}>
                    {label}<strong>{financialPercentage(current)}</strong>
                    {change === null ? 'Change unavailable' : <>
                        {change === 0 ? 'Unchanged' : `${amount(change, true)} pp`} from {financialPercentage(prior)}
                    </>}
                </span>)}
            </div>
            <details>
                <summary>How to read annual changes</summary>
                <p>Changes are in percentage points (pp). Operating margin uses operating income divided by positive revenue.
                    Cash conversion uses free cash flow divided by positive net income for the same year.</p>
                <p>Revenue growth compares consecutive years. Its change needs three year ends
                    {review.openingEnd && ` starting with ${review.openingEnd}`}. Missing or mismatched inputs leave gaps.</p>
                <p>Retrieved {formatResearchTimestamp(snapshot.fetchedAt)}. Earlier figures may include revisions.
                    Refresh the snapshot after a new annual report appears.</p>
            </details>
        </>}
        <p>An EPS surprise requires a matching estimate dated before release.</p>
    </section>;
}

export function V10EarningsHistory(props: EarningsProps) {
    const { symbol, market, quote } = props.snapshot;
    const supported = market === 'US' && quote.currency === 'USD';
    const [draft, setDraft] = useState('');
    const [reviewed, setReviewed] = useState<{ history: History; example: boolean } | null>(null);
    const [error, setError] = useState('');
    const [reading, setReading] = useState(false);
    const file = useRef<HTMLInputElement>(null);
    const history = reviewed?.history;

    function edit(value: string) {
        setDraft(value);
        setReviewed(null);
        setError('');
    }

    function review(value: string, example = false) {
        edit(value);
        try {
            setReviewed({ history: importEarnings(value, example ? 'EXAMPLE' : symbol, Date.now()), example });
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Could not read earnings data.');
        }
    }

    async function readFile(selected: File) {
        edit('');
        if (selected.size > earningsImportLimit) return setError('Use a JSON file up to 128 KiB.');
        setReading(true);
        try { review(await selected.text()); }
        catch { setError('Could not read this file. Paste the JSON instead.'); }
        finally { setReading(false); }
    }

    return <details className={`${styles.card} ${local.panel}`} id="v10-earnings-history">
        <summary>Earnings history and revisions <span>{market === 'US' ? 'Filing dates and annual changes' : 'Report preparation and annual changes'}</span></summary>
        <EarningsPreparation {...props} />
        {!supported ? <p>History imports require a US equity quoted in USD.</p> : <>
            <p><strong>Optional quarterly EPS history</strong> · Import USD GAAP diluted EPS for <strong>US:{symbol}</strong>.
                Data stays in this view and clears on reload. Signal cannot verify your sources.</p>
            <p>Use the example format with your listing ID on every record. Include a calendar and closes for price reactions.</p>
            <textarea aria-label="Earnings JSON" rows={4} spellCheck={false} autoComplete="off" disabled={reading}
                value={draft} placeholder="Paste earnings JSON here (up to 128 KiB)" onChange={event => edit(event.target.value)} />
            <input hidden ref={file} type="file" accept=".json,application/json" aria-label="Earnings JSON file" onChange={event => {
                const selected = event.target.files?.[0];
                event.target.value = '';
                if (selected) void readFile(selected);
            }} />
            <div className={local.actions}>
                <button type="button" className={styles.primaryBtn} disabled={reading || !draft.trim() || reviewed?.example} onClick={() => review(draft)}>Review JSON</button>
                <button type="button" className={styles.ghostBtn} disabled={reading} onClick={() => file.current?.click()}>Open file</button>
                <button type="button" className={styles.ghostBtn} disabled={reading} onClick={() => review(earningsExample, true)}>Load example</button>
                <button type="button" className={styles.textLink} disabled={reading} onClick={() => edit('')}>Clear</button>
            </div>
            {error && <p role="alert">{error}</p>}
            {reading && <p role="status">Reading file…</p>}
            {history && <>
                <p role="status"><strong>{reviewed?.example ? 'Synthetic example' : 'Local import'} · {history.listing.listingId}</strong> · As of {history.asOf}</p>
                {!history.rows.length ? <p>No issuer releases available by this cutoff. Estimates alone cannot establish a release.</p> : <>
                    {history.comparable > 0 && <>
                        <p>{history.comparable} of {history.rows.length} comparable · Beats {history.beats} · Misses {history.misses} · In line {history.inLine} · Reactions {history.reactions}</p>
                        <p>Surprise uses actual minus estimate, divided by the absolute estimate for percent.
                            The price change spans the last close before release to the first full session close after it. It does not establish cause.</p>
                    </>}
                    {history.rows.map(row => <Quarter key={row.end} row={row} />)}
                </>}
            </>}
        </>}
    </details>;
}
