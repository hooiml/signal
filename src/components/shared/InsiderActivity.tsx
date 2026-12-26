'use client';

import { useEffect, useRef, useState } from 'react';
import { readInsiderActivity, type InsiderReport } from '@/lib/research/insider-activity';
import { date } from './research-connected-data';
import styles from './research-modules.module.css';

const source = 'https://www.sec.gov/data-research/sec-markets-data/insider-transactions-data-sets';
const units = new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 });
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 8 });

function ActivityRows({ rows }: { rows: InsiderReport['rows'] }) {
    const [limit, setLimit] = useState(10);
    return <>
        <ul className={styles.rows}>{rows.slice(0, limit).map(({ filing, transaction: tx, label }, index) =>
            <li key={index}>
                <span className={styles.badge}>Form {filing.form}</span>
                <span>
                    <strong className={styles.filingHighlight}>{label}{tx && <>
                        {tx.derivative && label !== 'Derivative' && ' · Derivative'} · {tx.security || 'Security unavailable'} · {tx.code ? 'Code ' + tx.code : 'Code unavailable'}
                    </>}</strong>
                    {filing.owners.length > 1 && <small>Joint filing · attribution unconfirmed</small>}
                    {filing.owners.map(owner => <span key={owner.cik}>{owner.name} · {owner.role}{owner.title && ' · ' + owner.title}<br /></span>)}
                    {tx && <>
                        <small>{tx.date ? date(tx.date) : 'Transaction date unavailable'} · {tx.shares === null ? 'Quantity unavailable' : units.format(tx.shares) + (tx.derivative ? ' units' : ' shares')}
                            {tx.direction === 'A' ? ' acquired' : tx.direction === 'D' ? ' disposed' : ' · direction unavailable'}
                            {' · '}{tx.price === null ? 'Price unavailable' : usd.format(tx.price) + ' each'}
                            {' · '}{tx.amount === null ? 'Value unavailable' : (tx.derivative ? 'Reported ' : 'Approx. ') + usd.format(tx.amount)}</small>
                        <small>{tx.ownership === 'D' ? 'Direct' : tx.ownership === 'I' ? 'Indirect' : 'Ownership type unavailable'}
                            {' · '}{tx.after === null ? 'Balance unavailable' : units.format(tx.after) + ' held after reported transactions'}</small>
                    </>}
                    <a href={filing.source} target="_blank" rel="noopener noreferrer">SEC filing · {date(filing.filed)} ↗</a>
                </span>
            </li>)}</ul>
        {limit < rows.length && <button type="button" className={styles.secondary} onClick={() => setLimit(limit + 10)}>Show more ({rows.length - limit} remaining)</button>}
    </>;
}

function QuarterlyActivity({ report, issuerCik }: { report: InsiderReport; issuerCik?: string }) {
    // Filing discovery can finish or be retried after a local import.
    if (issuerCik && report.cik !== issuerCik) return <p role="alert">
        Imported CIK {report.cik} does not match the current SEC issuer CIK {issuerCik}. Check the ticker and quarter.
    </p>;
    const trades = report.rows.filter(row => row.label === 'Buy' || row.label === 'Sell');
    const others = report.rows.filter(row => row.label !== 'Buy' && row.label !== 'Sell');
    return <>
        <p className={styles.meta}>{report.issuer} · CIK {report.cik} · Filed {date(report.first)} – {date(report.last)}</p>
        <p className={styles.meta}>{issuerCik ? 'Issuer CIK matches current SEC filing data.'
            : 'Ticker match only. Current issuer CIK unavailable. Verify the issuer before using these figures.'}</p>
        <p role="status"><strong>{report.buys} {report.buys === 1 ? 'buy' : 'buys'} · {report.sells} {report.sells === 1 ? 'sell' : 'sells'}</strong>
            {' · '}{report.insiders} distinct {report.insiders === 1 ? 'insider' : 'insiders'} on single-owner trades</p>
        {report.incomplete && <p className={styles.meta}>Some transaction details are missing or invalid. Check the source filings and quarter.</p>}
        <p className={styles.meta}>Counts cover original non-derivative P and S rows, including private trades. Joint filings count once per row.
            Check amendments, currency and footnotes before using the USD estimates. These disclosures do not establish intent.</p>
        {!!trades.length && <ActivityRows rows={trades} />}
        {!!others.length && <details>
            <summary className={styles.meta}>Other activity and amendments ({others.length})</summary>
            <ActivityRows rows={others} />
        </details>}
    </>;
}

export function InsiderActivity({ symbol, issuerCik }: { symbol: string; issuerCik?: string }) {
    const input = useRef<HTMLInputElement>(null);
    const current = useRef<AbortController | null>(null);
    const [report, setReport] = useState<InsiderReport | null>(null);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [reading, setReading] = useState(false);
    useEffect(() => () => current.current?.abort(), []);

    async function read(files: File[]) {
        const controller = new AbortController();
        current.current = controller;
        setReport(null);
        setMessage('');
        setError('');
        setReading(true);
        try {
            const result = await readInsiderActivity(files, symbol, controller.signal);
            if (controller.signal.aborted) return;
            setReport(result);
            if (!result) setMessage(`No exact ticker match for ${symbol} in these submissions. Coverage may be incomplete.`);
        } catch (reason) {
            if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Unable to read SEC tables.');
        } finally {
            if (!controller.signal.aborted) setReading(false);
        }
    }

    return <section aria-label="Insider activity">
        <h3>Insider activity</h3>
        <p className={styles.meta}>Quarterly SEC Forms 3, 4 and 5 for {symbol}. This view uses only the local files you select and can lag current filings.</p>
        <p className={styles.meta}>Extract one <a href={source} target="_blank" rel="noopener noreferrer">SEC quarterly archive ↗</a> and choose SUBMISSION,
            REPORTINGOWNER, NONDERIV_TRANS and DERIV_TRANS together. Files stay in this view.</p>
        <div className={styles.chips}>
            <input hidden multiple ref={input} type="file" accept=".tsv,.txt" aria-label="SEC insider tables" onChange={event => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = '';
                if (files.length) void read(files);
            }} />
            <button className={styles.secondary} type="button" disabled={reading} onClick={() => input.current?.click()}>
                {reading ? 'Reading SEC tables…' : report ? 'Replace SEC tables' : 'Choose SEC tables'}
            </button>
            {report && <button className={styles.secondary} type="button" onClick={() => setReport(null)}>Clear tables</button>}
        </div>
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        {report && <QuarterlyActivity report={report} issuerCik={issuerCik} />}
    </section>;
}
