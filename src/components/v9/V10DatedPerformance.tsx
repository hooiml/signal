import { useState } from 'react';
import {
    performanceFileLimit, performancePeriods, performanceSample, periodPerformance, readPerformance,
    type PerformanceBook,
} from '@/lib/portfolio/dated-performance';
import { loadPortfolioTransactionSnapshot } from '@/lib/portfolio/transactions-client';
import styles from './v10-account-valuation.module.css';

const amount = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rate = (value: number | null) => value === null ? 'Unavailable' : percent.format(Math.abs(value) < 0.00005 ? 0 : value);
const template = 'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(
    performanceSample.map(book => ({ ...book, complete: false })), null, 2));

function PerformanceReport({ book }: { book: PerformanceBook }) {
    const [frequency, setFrequency] = useState<'all' | 'monthly' | 'annual'>('all');
    const [selection, setSelection] = useState(0);
    const periods = performancePeriods(book, frequency);
    const period = periods[selection];
    const result = period && periodPerformance(book, period);
    const money = (value: number | null | undefined) => value == null ? 'Unavailable' : book.currency + ' ' + amount.format(value / 100);
    const comparison = result?.returns?.benchmark;
    return <>
        <p><b>{book.account} · {book.currency}</b> · {book.ledger ? 'Saved transactions at import' : 'File flows'} · {
            book.complete ? 'Declared complete by file' : 'Partial history'}</p>
        <div className={styles.fields}>
            <label>Performance period<select value={frequency} onChange={event => {
                setFrequency(event.target.value as typeof frequency);
                setSelection(0);
            }}>
                <option value="all">Full range</option><option value="monthly">Monthly</option><option value="annual">Annual</option>
            </select></label>
            {frequency !== 'all' && period && <label>Calendar period<select value={selection}
                onChange={event => setSelection(Number(event.target.value))}>
                {periods.map((item, index) => <option key={item.label} value={index}>{item.label}</option>)}
            </select></label>}
        </div>
        {!period ? <p role="status">No full calendar period in this range.</p> : <>
            <p>Close {period.from} → {period.to} · {money(result.opening)} → {money(result.closing)}</p>
            <div className={styles.totals}>
                <div>Investment change<strong>{money(result.change)}</strong></div>
                <div>Net deposits<strong>{money(result.net)}</strong></div>
                <div>Deposits<strong>{money(result.deposit)}</strong></div>
                <div>Withdrawals<strong>{money(result.withdrawal)}</strong></div>
                <div>Cash dividends included<strong>{money(result.dividend)}</strong></div>
            </div>
            {result.returns ? <>
                <div className={styles.totals}>
                    <div>Time-weighted return<strong>{rate(result.returns.twr)}</strong></div>
                    <div>XIRR · annualized<strong>{rate(result.returns.xirr)}</strong></div>
                    {comparison != null && <><div>Benchmark return<strong>{rate(comparison)}</strong></div>
                        <div>Difference<strong>{amount.format(100 * (result.returns.twr - comparison))} pp</strong></div></>}
                </div>
                {result.returns.xirr === null && <p role="status">XIRR unavailable. A unique annual rate could not be verified.</p>}
                {book.benchmark && <p>Benchmark · {book.benchmark.source} · {book.benchmark.currency} {
                    comparison == null ? '· Unavailable. Match currency, total-return closing basis and both dates.' : '· Total return over the same period.'}</p>}
            </> : <p role="status" className={styles.warning}>Returns unavailable. {result.reason}</p>}
            <details className={styles.compare} key={period.label}>
                <summary>Recorded flows ({result.flows.length})</summary>
                {result.flows.map(flow => <p key={flow.id}>{flow.date} · {flow.type} · <b>{money(flow.cents)}</b> · {flow.id}</p>)}
                {!result.flows.length && <p>No flows recorded for these dates.</p>}
            </details>
        </>}
    </>;
}

export function V10DatedPerformance() {
    const [books, setBooks] = useState<PerformanceBook[]>([]);
    const [selected, setSelected] = useState(0);
    const [sample, setSample] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [allowLedger, setAllowLedger] = useState(false);
    function clear() {
        setBooks([]);
        setSelected(0);
        setError('');
        setSample(false);
    }
    async function openFile(file: File) {
        clear();
        setBusy(true);
        try {
            if (file.size > performanceFileLimit) throw new Error('File exceeds 512 KiB.');
            const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
            setBooks(readPerformance(text, () => {
                if (!allowLedger) throw new Error('Enable saved transactions before opening a ledger template.');
                return loadPortfolioTransactionSnapshot().snapshot;
            }));
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Could not read performance file.');
        } finally {
            setBusy(false);
        }
    }
    return <details className={styles.panel} data-testid="dated-performance">
        <summary>Portfolio performance</summary>
        <p>Compare investment change with money added or withdrawn. Load dated account values and flows locally. Nothing is saved or uploaded.</p>
        <p><a download="performance-template.json" href={template}>Download JSON template</a> · 512 KiB maximum</p>
        <details className={styles.compare}>
            <summary>Prepare your history</summary>
            <p>Replace the examples. Keep one account per currency. Use exact closing values including cash after all flows.
                Include both endpoints and every deposit or withdrawal date. All external flows must occur at the close.</p>
            <p>List positive amounts after the opening date through the closing date. Dividends stay in account value.
                If paid out, also record a withdrawal. Investment change is closing value less opening value and net deposits.</p>
            <p>Set complete to true only after checking the entire history. To use saved transactions, replace the flows list with
                &quot;ledger&quot; and enable the option below. Account, currency and dates must match. Reopen after any changes.</p>
            <p>Remove benchmark or supply a named total-return index with matching currency and closing dates.
                Monthly and annual periods need calendar month-end or year-end values. XIRR annualizes even short periods.</p>
        </details>
        <label><input type="checkbox" checked={allowLedger} disabled={busy} onChange={event => {
            clear();
            setAllowLedger(event.target.checked);
        }} /> Allow files to read matching saved transactions</label>
        <div className={styles.fields}>
            <label>Performance JSON<input type="file" accept=".json,application/json" disabled={busy} onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void openFile(file);
            }} /></label>
            <button type="button" disabled={busy} onClick={() => {
                clear();
                setSample(true);
                setBooks(readPerformance(JSON.stringify(performanceSample)));
            }}>Try synthetic sample</button>
            {books.length > 0 && <button type="button" onClick={clear}>Clear performance</button>}
        </div>
        {busy && <p role="status">Reading file…</p>}
        {error && <p role="alert" className={styles.warning}>{error}</p>}
        {books.length > 0 && <>
            <p><b>{sample ? 'Synthetic example' : 'Local file'}</b> · Independent of current holdings and quotes.</p>
            {books.length > 1 && <div className={styles.fields}><label>Performance currency<select value={selected}
                onChange={event => setSelected(Number(event.target.value))}>
                {books.map((book, index) => <option key={book.currency} value={index}>{book.currency}</option>)}
            </select></label></div>}
            <PerformanceReport book={books[selected]} key={String(sample) + books[selected].currency} />
        </>}
    </details>;
}
