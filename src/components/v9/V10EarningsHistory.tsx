import { useRef, useState } from 'react';
import { earningsExample } from '@/lib/research/earnings-example';
import type { EpsReceipt } from '@/lib/research/earnings-history';
import { earningsImportLimit, importEarnings } from '@/lib/research/earnings-import';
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

export function V10EarningsHistory({ symbol, supported }: { readonly symbol: string; readonly supported: boolean }) {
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
        <summary>Earnings history and revisions <span>{supported ? 'Local import' : 'Unavailable'}</span></summary>
        {!supported ? <p>History imports require a US equity quoted in USD.</p> : <>
            <p>No historical feed. Import quarterly USD GAAP diluted EPS for <strong>US:{symbol}</strong>.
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
                    <p>{history.comparable} of {history.rows.length} comparable · Beats {history.beats} · Misses {history.misses} · In line {history.inLine} · Reactions {history.reactions}</p>
                    <p>Surprise uses actual minus estimate, divided by the absolute estimate for percent.
                        The price change spans the last close before release to the first full session close after it. It does not establish cause.</p>
                    {history.rows.map(row => <Quarter key={row.end} row={row} />)}
                </>}
            </>}
        </>}
    </details>;
}
