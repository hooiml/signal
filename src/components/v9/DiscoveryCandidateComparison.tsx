'use client';

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { retrievedAt } from '@/components/shared/research-connected-data';
import { discoveryCandidateRankHistory, type DiscoveryFilterState } from '@/lib/research/discover-v9';
import { RankingEvidence, ScoreContributions, TechnicalRiskEvidence, ValuationEvidence, valuationScreenScope } from './DiscoveryCandidateEvidence';
import { ScanHelp } from './DiscoveryScanHelp';
import type { DiscoveryRankedList, DiscoveryRankHistoryEntry, DiscoveryResponse, QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { DiscoveryRankHistory } from './DiscoveryRankHistory';
import { QualityCoverage } from './DiscoveryQualityCoverage';
import { candidateSummary, discoveryEarningsUnavailable, discoveryTrendText, earningsTimingText, stockProfiles } from './discovery-evidence-text';
import styles from './discovery-comparison.module.css';
import discover from './v9-discover.module.css';

type Candidate = QualityDiscoveryResult & { rank: number };
type Option = Candidate & { history: readonly DiscoveryRankHistoryEntry[] };
type SaveCandidate = (symbol: string, name: string) => Promise<{ ok: boolean; error?: string }>;
type ComparisonSnapshot = { generatedAt: string; options: readonly Option[]; missingEarnings: string };

function CompareDialog({ options, generatedAt, missingEarnings, list, savedSymbols, onSave, onClose }: ComparisonSnapshot & {
    list: DiscoveryRankedList;
    savedSymbols: ReadonlySet<string>;
    onSave?: SaveCandidate;
    onClose: () => void;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    const [selection, setSelection] = useState([options[0], options[1]]);
    const [saving, setSaving] = useState<string | null>(null);
    const [error, setError] = useState('');

    useLayoutEffect(() => {
        const element = dialog.current!;
        const opener = document.activeElement;
        const { scrollX, scrollY } = window;
        element.showModal();
        return () => {
            element.close();
            if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
            window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
        };
    }, []);

    async function save(candidate: Candidate) {
        if (!onSave || saving || savedSymbols.has(candidate.symbol)) return;
        setSaving(candidate.symbol);
        setError('');
        try {
            const result = await onSave(candidate.symbol, candidate.name);
            if (!result.ok) setError(`${candidate.symbol} · ${result.error || 'Unable to save to watchlist.'}`);
        } catch {
            setError(`Unable to save ${candidate.symbol} to the watchlist.`);
        } finally {
            setSaving(null);
        }
    }

    function evidence(label: ReactNode, value: (row: Option) => ReactNode) {
        return <tr><th scope="row">{label}</th>
            {selection.map(row => <td key={row.symbol}>{value(row)}</td>)}</tr>;
    }

    return <dialog ref={dialog} aria-labelledby={titleId} className={`${styles.dialog} ${discover.comparison}`}
        onCancel={event => { event.preventDefault(); onClose(); }}>
        <header className={styles.header}>
            <h2 id={titleId}>Compare candidates</h2>
            <p>US · {list === 'candidates' ? 'Trending' : 'Early trends'} · <time dateTime={generatedAt}>{retrievedAt(generatedAt)}</time></p>
        </header>
        <div className={styles.choices}>{selection.map((row, index) =>
            <label key={index}>{index === 0 ? 'First candidate' : 'Second candidate'}
                <select value={row.symbol} onChange={event => {
                    const next = options.find(option => option.symbol === event.target.value);
                    if (next) setSelection(selection.map((old, i) => i === index ? next : old));
                    setError('');
                }}>
                    {options.map(option => <option key={option.symbol} value={option.symbol}
                        disabled={option.symbol === selection[1 - index].symbol}>
                        {option.symbol} · {option.name}
                    </option>)}
                </select>
            </label>
        )}</div>
        <table className={styles.evidence} aria-label="Candidate comparison">
            <thead><tr><th scope="col">Scan evidence</th>{selection.map(row =>
                <th key={row.symbol} scope="col">{row.symbol}<small>{row.name}</small></th>)}</tr></thead>
            <tbody>
                {evidence(<ScanHelp term="rank">Scan rank</ScanHelp>, row => `#${row.rank}`)}
                {evidence('Why it stands out', row => candidateSummary(row).standout)}
                {evidence('What to investigate', row => candidateSummary(row).investigate)}
                {evidence(<ScanHelp term="score">Discovery score</ScanHelp>, row => <>{row.discoveryScore}<ScoreContributions row={row} /></>)}
                {evidence(<ScanHelp term="short">3M trend</ScanHelp>, row => discoveryTrendText(row.momentum3MonthPercent, row.momentum3MonthAvailable))}
                {evidence(<ScanHelp term="long">6M trend</ScanHelp>, row => discoveryTrendText(row.momentum6MonthPercent, row.momentum6MonthAvailable))}
                {evidence(<ScanHelp term="trend">Trend score</ScanHelp>, row => <>{row.trendScore}<small>{row.reasons.join(' · ') || 'No trend explanation supplied.'}</small></>)}
                {evidence(<ScanHelp term="quality">Quality score</ScanHelp>, row => <>{row.qualityScore ?? 'Unavailable'}<small>{stockProfiles[row.category].join(' · ')}</small>
                    {row.qualityReasons.length > 0 && <small>{row.qualityReasons.join(' · ')}</small>}
                    <QualityCoverage coverage={row.qualityCoverage} />
                </>)}
                {evidence('Why it ranked', row => <RankingEvidence row={row} list={list} />)}
                {evidence(<ScanHelp term="risk">Trading risk checks</ScanHelp>, row => <TechnicalRiskEvidence row={row} />)}
                {evidence(<>Valuation screen<small>{valuationScreenScope}</small></>, row => <ValuationEvidence valuation={row.valuation} />)}
                {evidence('Catalyst', ({ nextEarnings: catalyst }) => catalyst
                    ? <>Earnings · {catalyst.date}<small>{earningsTimingText(catalyst.timing)} · Unconfirmed · {catalyst.source}</small></>
                    : missingEarnings)}
                {onSave && evidence('Watchlist', row => <button type="button" className={styles.save}
                    disabled={savedSymbols.has(row.symbol) || saving !== null} onClick={() => void save(row)}>
                    {savedSymbols.has(row.symbol) ? `${row.symbol} saved` : saving === row.symbol ? 'Saving…' : `Save ${row.symbol}`}
                </button>)}
            </tbody>
        </table>
        {error && <p role="alert">{error}</p>}
        <DiscoveryRankHistory columns={selection.map(row => ({ symbol: row.symbol, entries: row.history }))} />
        <footer><button type="button" className={styles.back} onClick={onClose}>Return to scan</button></footer>
    </dialog>;
}

export function DiscoveryCandidateComparison({ rows, data, list, filters, savedSymbols, onSave, earningsPending, label }: {
    label?: string;
    rows: readonly Candidate[];
    data: DiscoveryResponse;
    earningsPending?: boolean;
    list: DiscoveryRankedList;
    filters: DiscoveryFilterState;
    savedSymbols: ReadonlySet<string>;
    onSave?: SaveCandidate;
}) {
    const [snapshot, setSnapshot] = useState<ComparisonSnapshot | null>(null);
    function open() {
        if (rows.length < 2) return;
        setSnapshot({
            generatedAt: data.generatedAt,
            missingEarnings: earningsPending ? 'Earnings check pending when comparison opened.'
                : discoveryEarningsUnavailable(data) ? 'Earnings coverage incomplete' : 'No upcoming earnings date supplied within 90 days.',
            options: rows.map(row => ({ ...row,
                history: discoveryCandidateRankHistory(data.rankHistory, list, row.symbol, filters, savedSymbols),
            })),
        });
    }
    return <>
        <button type="button" className={styles.open} aria-haspopup="dialog" aria-disabled={rows.length < 2}
            title={rows.length < 2 ? 'At least two matching candidates are needed.' : undefined}
            onClick={open}>{label ?? 'Compare candidates'}</button>
        {snapshot && <CompareDialog {...snapshot} list={list}
            savedSymbols={savedSymbols} onSave={onSave} onClose={() => setSnapshot(null)} />}
    </>;
}
