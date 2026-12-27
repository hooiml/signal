import { useState, type ReactNode } from 'react';
import type { ResearchInstrument } from '@/lib/research/instrument-classification';
import { commonQuarter } from '@/lib/research/v1088-common-quarter';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import styles from './v9-research-compare.module.css';

type Reading = {
    snapshot: ResearchSnapshot | null;
    instrument: ResearchInstrument;
    loading: boolean;
    error: string;
};

const signed = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const figure = (value: number | null, unit: string) => value === null ? 'Unavailable' : signed.format(value) + unit;

function Quarter({ first, second }: { first: Reading; second: Reading }) {
    if (first.loading || second.loading) return <p>Checking reported quarters…</p>;
    if (first.error || second.error || !first.snapshot || !second.snapshot) return <p>One or both readings are unavailable.</p>;
    if (first.instrument !== 'EQUITY' || second.instrument !== 'EQUITY') return <p>Two verified US equities are required.</p>;
    const result = commonQuarter(first.snapshot, second.snapshot);
    if (!result) return <p>Choose two different US companies.</p>;
    const { latest, match } = result;
    const dates = <p>Latest standalone quarters · {latest.map(({ symbol, end, through }) =>
        symbol + ' ' + (end ?? 'unavailable') + (through && through !== end ? ` (reports through ${through})` : '')).join(' · ')}</p>;
    if (!match) return <>
        <p>No common quarter in these snapshots. Both the quarter and year-ago dates must match.</p>
        {dates}
        <p>Switch to Annual for the full-year comparison.</p>
    </>;
    const { current, prior, stocks } = match;
    return <>
        <p><strong>{current.start} to {current.end}</strong> vs {prior.start} to {prior.end}</p>
        {latest.some(item => item.through !== current.end) && dates}
        <table className={styles.quarterPair} aria-label="Year-over-year changes">
            <thead><tr><th scope="col">Metric</th>{stocks.map(({ symbol, quarter }) =>
                <th key={symbol} scope="col">{symbol} · {quarter.fiscalPeriod}</th>)}</tr></thead>
            <tbody>
                <tr><th scope="row">Sales growth</th>{stocks.map(stock =>
                    <td key={stock.symbol}>{figure(stock.sales, '%')}</td>)}</tr>
                <tr><th scope="row">Operating margin change</th>{stocks.map(stock =>
                    <td key={stock.symbol}>{figure(stock.margin, ' pp')}</td>)}</tr>
            </tbody>
        </table>
        <details>
            <summary>Calculations and SEC filings</summary>
            <p>We match both date ranges across up to four reported quarters per stock. Fiscal labels can differ.</p>
            <p>Sales growth divides the change in sales by positive year-ago sales. Operating margin divides operating income
                by positive sales. Its change is measured in percentage points (pp). Missing inputs stay unavailable.</p>
            {stocks.map(({ symbol, quarter }) => {
                const { current, prior, cik } = quarter;
                const filings = prior && prior.accession !== current.accession ? [current, prior] : [current];
                return <p key={symbol}>{filings.map(({ accession, form, filed }, i) =>
                    <a key={accession} target="_blank" rel="noopener noreferrer"
                        href={`https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replaceAll('-', '')}/${accession}-index.html`}>
                        {symbol} · {filings.length === 1 ? 'Both periods' : i ? 'Year ago' : 'Current'} · {form} filed {filed}
                    </a>)}</p>;
            })}
        </details>
    </>;
}

export function V1088ComparisonSummary({ first, second, usPair, children }: {
    first: Reading; second: Reading; usPair: boolean; children: ReactNode;
}) {
    const [quarterly, setQuarterly] = useState(false);
    if (!usPair) return children;
    return <>
        <div className={styles.pairTools} role="group" aria-label="Comparison period">
            <button type="button" aria-pressed={!quarterly} onClick={() => setQuarterly(false)}>Annual</button>
            <button type="button" aria-pressed={quarterly} onClick={() => setQuarterly(true)}>Quarterly</button>
        </div>
        {quarterly ? <section className={styles.tradeOffs} aria-label="Latest common quarter">
            <h3>Latest common quarter</h3>
            <div role="status"><Quarter first={first} second={second} /></div>
        </section> : children}
    </>;
}
