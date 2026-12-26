'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { buildComparisonMetrics, type ComparisonMetrics } from '@/lib/research/comparison';
import { buildPeerBenchmark, comparablePeerMargins } from '@/lib/research/peer-benchmark';
import { useV10 } from '@/components/v9/v9-navigation';
import type { PeerClassificationCoverage, PeerSuggestionMatch } from '@/lib/research/peer-suggestions';
import { toYahooSymbol } from '@/lib/research/yahoo-research';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { readResearchSnapshot } from './read-research-snapshot';
import { MetricGlossary } from './MetricGlossary';
import { V1045PeerPercentiles } from './V1045PeerPercentiles';
import styles from './research-modules.module.css';

const maximumPeers = 5;
const tickerPattern = /^[A-Z0-9][A-Z0-9.-]{0,14}$/;
const value = (number: number | null, suffix: string) => number === null ? '—' : `${number.toFixed(suffix === '%' ? 1 : 2)}${suffix}`;
const trendRows: readonly (readonly [keyof ComparisonMetrics, string])[] = [['price', 'Price'], ['dailyChange', 'Daily change'], ['rsi', 'RSI (14)'], ['versusMa50', 'vs 50-day average'], ['versusMa200', 'vs 200-day average']];

type Loaded = Record<string, ResearchSnapshot | 'loading' | 'error'>;

// Peer benchmarking and side-by-side comparison for the open security; peers are any same-market tickers.
export function ResearchPeersV8({ symbol, market, snapshot, saved, suggestions: ranked, defaultPeers, classificationCoverage, matches, overlaidPeers = [], overlayHref, onOpen }: {
    symbol: string;
    market: ResearchMarket;
    snapshot: ResearchSnapshot | null;
    saved: readonly ResearchRecord[];
    suggestions?: readonly string[];
    defaultPeers?: readonly string[];
    classificationCoverage?: PeerClassificationCoverage;
    matches?: ReadonlyMap<string, PeerSuggestionMatch>;
    overlaidPeers?: readonly string[];
    overlayHref?: (peer: string) => string;
    onOpen: (symbol: string, market: ResearchMarket) => void;
}) {
    const suggestions = ranked ?? saved.filter(record => record.market === market && record.symbol !== symbol).map(record => record.symbol);
    const suggestionsPending = classificationCoverage === 'checking';
    const classificationNotice = classificationCoverage && {
        checking: 'Finding industry and sector matches…',
        ready: matches?.size ? '' : 'No saved industry or sector matches.',
        partial: 'Industry or sector information is missing for some saved peers.',
        'subject-unavailable': `Industry and sector information is unavailable for ${symbol}.`,
        'peers-unavailable': 'Industry and sector information is unavailable for saved peers.',
    }[classificationCoverage];
    // Until the user edits the set, the first saved same-market securities are the default peers (records can load after mount).
    const [chosen, setPeers] = useState<string[] | null>(null);
    const [comparisonAt, setComparisonAt] = useState(() => Date.now());
    const v10 = useV10();
    const peers = chosen ?? [...new Set([...overlaidPeers, ...(defaultPeers ?? suggestions)])].slice(0, 3);
    const [loaded, setLoaded] = useState<Loaded>({});
    const [input, setInput] = useState('');
    const [inputError, setInputError] = useState('');
    const missing = peers.filter(peer => !loaded[peer]).join('|');
    // One controller per mounted panel: marking a peer as loading must not cancel its own request.
    const requests = useRef<AbortController | null>(null);
    useEffect(() => () => requests.current?.abort(), []);
    useEffect(() => {
        if (!missing) return;
        if (!requests.current || requests.current.signal.aborted) requests.current = new AbortController();
        const signal = requests.current.signal;
        const symbols = missing.split('|');
        const timer = window.setTimeout(() => {
            setLoaded(current => ({ ...current, ...Object.fromEntries(symbols.map(peer => [peer, 'loading' as const])) }));
            for (const peer of symbols) {
                readResearchSnapshot(peer, market, signal)
                    .then(next => {
                        if (signal.aborted) return;
                        setComparisonAt(Date.now());
                        setLoaded(current => ({ ...current, [peer]: next }));
                    })
                    .catch(() => { if (!signal.aborted) setLoaded(current => ({ ...current, [peer]: 'error' })); });
            }
        }, 0);
        return () => window.clearTimeout(timer);
    }, [missing, market]);
    function add(raw: string) {
        const next = raw.trim().toUpperCase();
        if (!tickerPattern.test(next)) { setInputError('Enter a ticker such as MSFT.'); return; }
        const identity = toYahooSymbol(next, market);
        if ([symbol, ...peers].some(peer => toYahooSymbol(peer, market) === identity)) { setInputError(`${next} is already in the comparison.`); return; }
        if (peers.length >= maximumPeers) { setInputError(`Up to ${maximumPeers} peers. Remove one first.`); return; }
        setPeers([...peers, next]); setInput(''); setInputError('');
    }
    function remove(peer: string) {
        setPeers(peers.filter(item => item !== peer));
        // A failed peer is retried if it is added again.
        if (loaded[peer] === 'error') setLoaded(current => { const next = { ...current }; delete next[peer]; return next; });
    }
    const peerSnapshots = peers.flatMap(peer => { const item = loaded[peer]; return item && item !== 'loading' && item !== 'error' ? [item] : []; });
    const benchmark = snapshot ? buildPeerBenchmark(snapshot, peerSnapshots) : null;
    const margins = v10 && snapshot && snapshot.symbol === symbol && snapshot.market === market
        ? comparablePeerMargins(snapshot, peerSnapshots, comparisonAt) : null;
    const columns = peerSnapshots.map(peer => ({ symbol: peer.symbol, metrics: buildPeerBenchmark(peer, []).metrics, trend: buildComparisonMetrics(peer) }));
    const subjectTrend = snapshot ? buildComparisonMetrics(snapshot) : null;
    const hasFundamentals = !!benchmark?.metrics.some((metric, index) => metric.subjectValue !== null || columns.some(column => column.metrics[index]?.subjectValue != null));
    const failed = peers.filter(peer => loaded[peer] === 'error');
    const loading = peers.some(peer => loaded[peer] === 'loading' || !loaded[peer]);
    const columnCount = (v10 ? 2 : 4) + columns.length;
    return <section className={styles.module} aria-labelledby="peers-title" data-testid="research-peers">
        <div className={styles.heading}><div><span className={styles.eyebrow}>Relative evidence</span><h2 id="peers-title">{symbol} versus peers</h2></div><span className={styles.tag}>{peers.length}/{maximumPeers} peers</span></div>
        <p className={styles.meta}>Pick up to {maximumPeers} {market} companies to compare. {!ranked && 'Suggestions come from your saved securities. '}Reporting periods and currencies can differ; peers never change your saved decision.</p>
        {classificationNotice && <p role="status" className={styles.meta}>{classificationNotice}</p>}
        <div className={styles.chips} aria-label="Selected peers">
            {peers.map(peer => <span key={peer} className={styles.chip} data-state={loaded[peer] === 'error' ? 'error' : 'selected'}>
                <b>{peer}</b>{matches?.has(peer) && <small>{matches.get(peer)}</small>}{loaded[peer] === 'error' && <small>unavailable</small>}
                {overlayHref && <Link className={styles.overlayAction} href={overlayHref(peer)} prefetch={false}
                    aria-label={overlaidPeers.includes(peer) ? `Remove ${peer} chart overlay` : `Overlay ${peer} on chart`}>
                    {overlaidPeers.includes(peer) ? 'Remove overlay' : 'Overlay on chart'}
                </Link>}
                <button aria-label={`Remove ${peer}`} onClick={() => remove(peer)}>×</button>
            </span>)}
            {suggestions.filter(item => !peers.includes(item)).slice(0, 8).map(item => <button key={item} className={styles.suggestion} disabled={peers.length >= maximumPeers} onClick={() => add(item)}>
                + {item}{matches?.has(item) && <small>{matches.get(item)}</small>}
            </button>)}
        </div>
        <form className={styles.addRow} onSubmit={event => { event.preventDefault(); add(input); }}>
            <label>Add a ticker<input value={input} onChange={event => { setInput(event.target.value); setInputError(''); }} placeholder={market === 'US' ? 'MSFT' : '1155'} maxLength={15} autoCapitalize="characters" /></label>
            <button className={styles.secondary} disabled={!input.trim() || peers.length >= maximumPeers}>Add peer</button>
            {inputError && <p role="alert">{inputError}</p>}
        </form>
        {!snapshot ? <p role="status">Loading {symbol} data…</p>
            : peers.length === 0 ? (!suggestionsPending && <p className={styles.empty}>Add a peer to compare growth, margins, balance sheet, valuation and trend.</p>)
                : <>
                    {loading && <p role="status" className={styles.meta}>Loading peer data…</p>}
                    {failed.length > 0 && <p role="status" className={styles.meta}>No data for {failed.join(', ')}. Check the ticker and market.</p>}
                    {v10 && snapshot.symbol === symbol && snapshot.market === market && peerSnapshots.length > 0 &&
                        <V1045PeerPercentiles subject={snapshot} peers={peerSnapshots} now={comparisonAt} />}
                    {v10 && peerSnapshots.length > 0 && <section className={styles.empty} aria-label="Comparable operating margins">
                        <strong>Same-industry operating margins</strong>
                        {margins ? <>
                            <p>{margins.current.industry} · Year ended {margins.current.period} · {margins.current.source} · {margins.current.currency}</p>
                            <p>{symbol} {margins.current.margin.toFixed(2)}% · {margins.included.length} of {peerSnapshots.length} loaded peers match.</p>
                            {margins.peerMedian !== null && margins.difference !== null && <p>
                                Median {margins.peerMedian.toFixed(2)}% · {symbol} minus median {margins.difference.toFixed(2)} percentage points
                            </p>}
                            {margins.included.length > 0 && <p>{margins.included.map(peer => `${peer.symbol} ${peer.margin.toFixed(2)}%`).join(' · ')}</p>}
                            {margins.excluded.length > 0 && <p>Excluded · {margins.excluded.join(', ')}</p>}
                        </> : <p>{symbol} needs a verified equity classification, industry and dated annual operating margin.</p>}
                        <p>The table below includes all loaded peers, even when industries or fiscal dates differ.</p>
                    </section>}
                    <div className={styles.tableScroll}><table className={styles.table}>
                        <thead><tr><th scope="col">Metric</th><th scope="col">{symbol}</th>
                            {!v10 && <><th scope="col">Peer median</th><th scope="col" title="Share of peers the company is at least as favourable as">Rank vs peers</th></>}
                            {columns.map(column => <th scope="col" key={column.symbol}><button className={styles.link} onClick={() => onOpen(column.symbol, market)}>{column.symbol}</button></th>)}</tr></thead>
                        <tbody>
                            {!hasFundamentals && <tr><td colSpan={columnCount} className={styles.note}>No growth, margin, balance-sheet or valuation figures were returned for {symbol} or its peers{loading ? ' yet' : ''}. Price and trend still compare below.</td></tr>}
                            {hasFundamentals && benchmark?.metrics.map((metric, index) => <tr key={metric.key}>
                                <th scope="row"><MetricGlossary metric={metric.key === 'priceEarnings' ? 'pe' : metric.key === 'freeCashFlowYield' ? 'fcf-yield' : undefined}>{metric.label}</MetricGlossary>{!v10 && <small>{metric.higherIsBetter ? 'higher is better' : 'lower is better'}</small>}</th>
                                <td className={styles.subject}>{value(metric.subjectValue, metric.suffix)}</td>
                                {!v10 && <><td>{value(metric.peerMedian, metric.suffix)}</td>
                                    <td>{metric.percentile === null ? '—' : <span className={styles.rank} data-tone={metric.percentile >= 67 ? 'good' : metric.percentile <= 33 ? 'weak' : 'mid'}>{metric.percentile}%</span>}</td></>}
                                {columns.map(column => <td key={column.symbol}>{value(column.metrics[index]?.subjectValue ?? null, metric.suffix)}</td>)}
                            </tr>)}
                            <tr className={styles.group}><th scope="rowgroup" colSpan={columnCount}>Price and trend</th></tr>
                            {subjectTrend && trendRows.map(([key, label]) => <tr key={key}><th scope="row"><MetricGlossary metric={key === 'rsi' ? 'rsi' : undefined}>{label}</MetricGlossary></th><td className={styles.subject}>{subjectTrend[key]}</td>{!v10 && <><td>—</td><td>—</td></>}{columns.map(column => <td key={column.symbol}>{column.trend[key]}</td>)}</tr>)}
                        </tbody>
                    </table></div>
                    <p className={styles.meta}>{v10 ? 'Raw snapshot values may use different dates and debt definitions. A dash means no value was available.'
                        : <>Rank vs peers is the share of loaded peers {symbol} matches or beats on that metric. Coverage varies; “—” means the provider returned no value.</>}</p>
                </>}
    </section>;
}
