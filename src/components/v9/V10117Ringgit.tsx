'use client';

import { useState } from 'react';
import { compareRinggit, minimumPairs } from '@/lib/research/v10117-ringgit';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import research from './v9-research.module.css';
import styles from './v10117-ringgit.module.css';

type Comparison = NonNullable<ReturnType<typeof compareRinggit>>;
const percent = new Intl.NumberFormat('en', { signDisplay: 'exceptZero', maximumFractionDigits: 2 });

function Changes({ pairs, symbol }: { pairs: Comparison['pairs']; symbol: string }) {
    const peak = Math.max(...pairs.flatMap(row => [Math.abs(row.stock), Math.abs(row.fx)]));
    const step = 300 / pairs.length;
    const width = Math.min(10, step * .36);
    return <>
        <figure className={styles.plot}>
            <figcaption><span>{symbol}</span><span>USD/MYR</span>Daily changes · {peak ? `±${peak.toFixed(2)}%` : '0%'}</figcaption>
            <svg role="img" aria-label="Paired percentage changes, oldest first. Values in the table below." viewBox="0 0 300 80">
                <path d="M0 1H300 M0 79H300" stroke="var(--line)" />
                <path d="M0 40H300" stroke="var(--muted)" />
                {pairs.map(({ end, stock, fx }, i) => <g key={end}>
                    {[stock, fx].map((value, j) => {
                        const height = peak ? Math.abs(value) / peak * 39 : 0;
                        return <rect key={j} x={(i + .5) * step + (j ? .4 : -width - .4)}
                            y={value > 0 ? 40 - height : 40} width={width} height={height}
                            fill={j ? 'var(--benchmark-line)' : 'var(--chart-line)'} />;
                    })}
                </g>)}
            </svg>
            <div><span>{pairs[0].end}</span>{pairs.length > 1 && <span>{pairs.at(-1)?.end}</span>}</div>
        </figure>
        <details>
            <summary>Matched changes ({pairs.length})</summary>
            <div className={research.dailyPrices} tabIndex={0} role="region" aria-label="Matched changes">
                <table aria-label="Percentage changes by interval">
                    <thead><tr><th scope="col">From → to</th><th scope="col">{symbol}</th><th scope="col">USD/MYR</th></tr></thead>
                    <tbody>{pairs.map(({ start, end, stock, fx }) => <tr key={end}>
                        <th scope="row">{start} → <span>{end}</span></th>
                        <td>{percent.format(stock)}%</td><td>{percent.format(fx)}%</td>
                    </tr>)}</tbody>
                </table>
            </div>
        </details>
    </>;
}

function Results({ result, symbol }: { result: Comparison; symbol: string }) {
    const { pairs, skipped, gaps, correlation } = result;
    return <>
        <p role="status"><strong>{pairs.length} matched {pairs.length === 1 ? 'change' : 'changes'}</strong>
            {pairs.length > 0 ? ` · ${pairs[0].start} to ${pairs.at(-1)?.end}` : ' · No comparable intervals.'}</p>
        {correlation !== null
            ? <p><strong>Pearson correlation · {correlation.toFixed(2)}</strong> · Positive values mean the two tended to move together, negative values in opposite directions. This short sample cannot establish cause.</p>
            : <p>Correlation unavailable. {pairs.length < minimumPairs ? `At least ${minimumPairs} matched changes are needed.` : 'Both series need variation in their changes.'}</p>}
        {pairs.length > 0 && <Changes pairs={pairs} symbol={symbol} />}
        <p>USD/MYR dates · {result.first} to {result.last}. A higher rate means a weaker ringgit.</p>
        {result.latestStock && result.latestStock !== result.last && <p>Stock history ends on {result.latestStock}. The two histories end on different dates.</p>}
        <p>Yahoo daily closes and 17:00 MYT midpoints may differ in timing. Each change uses the same start and end dates. Days absent from both sources may go undetected.</p>
        {gaps.length > 0 && <details>
            <summary>Missing or unusable dates · {skipped} {skipped === 1 ? 'interval' : 'intervals'} skipped</summary>
            <ul tabIndex={0}>{gaps.map(gap => <li key={gap}>{gap}</li>)}</ul>
        </details>}
    </>;
}

export function V10117Ringgit({ snapshot }: { snapshot: ResearchSnapshot }) {
    const [result, setResult] = useState<Comparison | 'loading' | 'error' | null>(null);
    const currency = snapshot.chart.provenance ? snapshot.chart.provenance.currency : snapshot.quote.currency;
    const ready = currency === 'MYR' && snapshot.chart.points.length >= 2;
    async function load() {
        setResult('loading');
        try {
            const response = await fetch('/api/signals/malaysia-trends?source=fx', { signal: AbortSignal.timeout(15000) });
            if (!response.ok) throw new Error();
            setResult(compareRinggit(snapshot, await response.json(), Date.now()) ?? 'error');
        } catch {
            setResult('error');
        }
    }
    return <details className={styles.panel} onToggle={event => {
        if (event.currentTarget.open && ready && !result) void load();
    }}>
        <summary>Compare with USD/MYR</summary>
        {!ready ? <p>At least two dated MYR closes are needed for this comparison.</p>
            : result === 'error' ? <p role="alert">Couldn’t load USD/MYR. <button type="button" onClick={load}>Try again</button></p>
            : !result || result === 'loading' ? <p role="status">Loading USD/MYR…</p>
            : <Results result={result} symbol={snapshot.symbol} />}
    </details>;
}
