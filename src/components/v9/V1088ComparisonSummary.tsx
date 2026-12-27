import { useState, type ReactNode } from 'react';
import type { ResearchInstrument } from '@/lib/research/instrument-classification';
import { commonQuarter, quarterGap } from '@/lib/research/v1088-common-quarter';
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
    const [end, setEnd] = useState('');
    if (first.loading || second.loading) return <p role="status">Checking reported quarters…</p>;
    if (first.error || second.error || !first.snapshot || !second.snapshot) return <p role="status">One or both readings are unavailable.</p>;
    if (first.instrument !== 'EQUITY' || second.instrument !== 'EQUITY') return <p role="status">Two verified US equities are required.</p>;
    const result = commonQuarter(first.snapshot, second.snapshot);
    if (!result) return <p role="status">Choose two different US companies.</p>;
    const { latest, matches } = result;
    const index = Math.max(0, matches.findIndex(item => item.current.end === end));
    const match = matches[index];
    const previous = matches[index + 1];
    const title = index ? 'Earlier common quarter' : 'Latest common quarter';
    const dates = <p>Latest standalone quarters · {latest.map(({ symbol, end, through }) =>
        symbol + ' ' + (end ?? 'unavailable') + (through && through !== end ? ` (reports through ${through})` : '')).join(' · ')}</p>;
    if (!match) return <section className={styles.tradeOffs} aria-label={title}>
        <h3>{title}</h3>
        <p role="status">No common quarter in these snapshots. Both the quarter and year-ago dates must match.</p>
        {dates}
        <p>Switch to Annual for the full-year comparison.</p>
    </section>;
    const { current, prior, stocks } = match;
    return <section className={styles.tradeOffs} aria-label={title}>
        <h3>{title}</h3>
        {matches.length > 1 && <label className={styles.quarterPicker}>
            <span>Quarter ending</span>
            <select value={current.end} onChange={event => setEnd(event.target.value)}>
                {matches.map(({ current }, i) => <option key={current.end} value={current.end}>
                    {current.end}{i === 0 ? ' · Latest' : ''}
                </option>)}
            </select>
        </label>}
        <p role="status"><strong>{current.start} to {current.end}</strong> vs {prior.start} to {prior.end}</p>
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
        {previous ? <div className={styles.quarterGaps}>
            <strong>Gaps since {previous.current.end}</strong>
            {stocks.some((stock, i) => stock.slot !== previous.stocks[i].slot + 1)
                && <p>Nonconsecutive quarters. No match in between.</p>}
            <p>Sales growth · {quarterGap(match, previous, 'sales')}</p>
            <p>Operating margin change · {quarterGap(match, previous, 'margin')}</p>
        </div> : <p>No earlier common quarter in these snapshots.</p>}
        <details>
            <summary>Calculations and SEC filings</summary>
            <p>We match both date ranges across up to four reported quarters per stock. Fiscal labels can differ.</p>
            <p>Sales growth divides the change in sales by positive year-ago sales. Operating margin divides operating income
                by positive sales. Its change is measured in percentage points (pp). Missing inputs stay unavailable.</p>
            <p>Each gap is the distance between the two displayed figures in percentage points, regardless of which
                stock is higher. We compare it with the previous matching quarter.</p>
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
    </section>;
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
        {quarterly ? <Quarter key={first.snapshot?.symbol + ':' + second.snapshot?.symbol}
            first={first} second={second} /> : children}
    </>;
}
