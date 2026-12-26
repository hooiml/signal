import type { DiscoveryResponse } from '@/lib/types/research-discovery';
import { useEffect, useState } from 'react';
import { retrievedAt } from '../shared/research-connected-data';
import { rankedFinancialCoverage } from './discovery-evidence-text';
import styles from './v9-discover.module.css';
import loading from './v9-loading.module.css';
import list from '../shared/research-discover.module.css';

export function ScanCacheNote({ generatedAt, compact, showRecent }: { generatedAt: string; compact?: boolean; showRecent?: boolean }) {
    const [age, setAge] = useState(() => Date.now() - Date.parse(generatedAt));
    const hour = 3_600_000;
    useEffect(() => {
        if (!Number.isFinite(age) || age < 0 || age >= hour) return;
        const timer = setTimeout(() => setAge(hour), hour - age);
        return () => clearTimeout(timer);
    }, [age]);
    if (!Number.isFinite(age) || age < 0) return <small data-scan-age="unknown">Scan age unknown.</small>;
    if (compact && age < hour && !showRecent) return null;
    return <small data-scan-age={age >= hour ? 'stale' : 'recent'}>{age >= hour ? 'Scan may be stale · at least one hour old.'
        : showRecent ? 'Scan less than one hour old.' : 'Scans are cached for one hour.'}</small>;
}

export function DiscoveryScanLoading({ ranked, early }: { ranked?: DiscoveryResponse; early: boolean }) {
    return <div className={list.scanRefresh} data-discover-scan-status="checking">
        <div role="status">
            {ranked ? <>Ranked results are ready. Holder filings and earnings are loading.
                <small>Scan from <time dateTime={ranked.generatedAt}>{retrievedAt(ranked.generatedAt)}</time></small></>
                : <>Scanning liquid US trend candidates…<small>The first scan of the hour can take up to a minute.</small></>}
        </div>
        {ranked ? <DiscoveryScanSummary data={ranked} early={early} pending /> :
            <div className={styles.scanSummary} aria-hidden="true">
                {['Stocks scanned', early ? 'Early trends' : 'Trending'].map(label =>
                    <div key={label}><span>{label}</span><i className={loading.bone} style={{ width: '36%', height: 24 }} />
                        <i className={loading.bone} style={{ width: '50%' }} />
                        <i className={loading.bone} style={{ height: 5 }} /></div>)}
            </div>}
        <span aria-hidden="true" className={loading.bone} style={{ width: 44, height: 44 }} />
    </div>;
}

export function DiscoveryLoadingRows({ view }: { view: 'trending' | 'early' | 'picker' | 'alerts' }) {
    const ranked = view === 'trending' || view === 'early';
    const columns = view === 'early' ? list.earlyRow : '';
    return <div aria-hidden="true">
        {ranked && <div className={styles.pendingControls}>
            <i className={loading.bone} />
            <i className={loading.bone} />
            <div>{[130, 120, 85, 150].map(width => <i className={loading.bone} key={width} style={{ width }} />)}</div>
            <div><i className={loading.bone} /></div>
        </div>}
        <ul className={list.list} data-v9-peek="true">
            {ranked && <li className={`${list.head} ${columns}`}>
                {(view === 'early' ? ['#', 'Stock', 'Stage', 'Score', '3M', '6M', 'Trading risk checks'] : ['#', 'Stock', 'Score', '3M', '6M', 'Trading risk checks', 'Stock profile'])
                    .map(label => <span key={label} className={label === '3M' || label === '6M' ? list.num : undefined}>{label}</span>)}
            </li>}
            {[0, 1, 2, 3].map(row => <li key={row} className={`${list.head} ${columns} ${styles.pendingRow}`}>
                {[45, 65, 48, 75, 75, 90, 62, 80].map((width, i) => <span key={i}>
                    <i className={loading.bone} style={{ width: width + '%' }} />
                    {[1, 2, 6].includes(i) && <i className={loading.bone} style={{ width: '82%' }} />}
                </span>)}
            </li>)}
        </ul>
    </div>;
}

export function ScanCoverageNote({ gaps, count, mobile }: { gaps: ReadonlyMap<string, string[]>; count: number; mobile: boolean }) {
    if (!gaps.size) return null;
    const affected = new Set([...gaps.values()].flat()).size;
    const content = <>
        <strong>Coverage for {count} stocks shown</strong>
        <ul>{[...gaps].map(([message, symbols]) => <li key={message}>
            {symbols.length === count ? 'All' : `${symbols.length}/${count} · ${symbols.join(', ')}`} · {message}
        </li>)}</ul>
        Open Preview for each stock’s evidence.
    </>;
    return <div role="note" aria-label="Visible list coverage" className={styles.coverageNote}>
        {mobile ? <details>
            <summary>Coverage notes for {affected} stocks</summary>
            {content}
        </details> : content}
    </div>;
}

function PriceCoverage({ scanned, total }: { scanned: number; total: number }) {
    const known = total > 0 && scanned >= 0 && scanned <= total;
    const partial = known && scanned < total;
    return <div className={styles.scanMetric}>
        <svg data-scan-ring={known ? partial ? 'partial' : 'complete' : 'unknown'} className={styles.scanRing}
            aria-hidden="true" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="4">
            <circle cx="24" cy="24" r="20" stroke="var(--line-strong)" />
            {known && scanned > 0 && <circle cx="24" cy="24" r="20" pathLength="100" transform="rotate(-90 24 24)"
                strokeDasharray={`${100 * scanned / total} 100`} strokeLinecap="butt" />}
            <path strokeWidth="2.7" strokeLinejoin="round" strokeLinecap="round"
                d={!known ? 'M17 24h14' : partial ? 'M24 14v12m0 7h.01' : 'M14 19v-4h5m10 0h5v4M14 29v4h5m10 0h5v-4M14 24h20'} />
        </svg>
        <div>
            <b>{known ? <>{scanned}<span>/{total}</span></> : '—'}</b>
            <span>{known ? 'Prices scanned' : 'Price coverage unknown'}</span>
        </div>
    </div>;
}

export function DiscoveryScanSummary({ data, early, pending, compact }: { data: DiscoveryResponse; early: boolean; pending?: boolean; compact?: boolean }) {
    const leaders = data.candidates.slice(0, 10);
    const contenders = data.contenders.slice(0, 10);
    const rows = early ? data.emergingCandidates : [...leaders, ...contenders];
    const stockUnit = rows.length === 1 ? 'stock' : 'stocks';
    const emerging = data.emergingCandidates.filter(row => row.earlyTrendStage === 'emerging').length;
    const confirmed = data.emergingCandidates.filter(row => row.earlyTrendStage === 'confirmed').length;
    return <div className={styles.scanSummary} data-scan-summary="">
        <PriceCoverage scanned={data.scannedCount} total={data.universeSize} />
        <div className={styles.scanMetric}>
            <svg aria-hidden="true" className={styles.rankIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
                <path d="M3 20V11h6v9M9 20V4h6v16M15 20v-6h6v6M2 20h20" />
            </svg>
            <div><b>{rows.length}</b><span>{stockUnit} ranked</span></div>
        </div>
        {!compact && <div className={styles.rankDetails}>
            <strong>{early ? `${emerging} Early uptrend · ${confirmed} Uptrend` :
                `${leaders.length} leader${leaders.length === 1 ? '' : 's'} · ${contenders.length} contender${contenders.length === 1 ? '' : 's'}`}</strong>
            <span>{early ? 'Early trends' : 'Trending'} · before filters</span>
            {!early && data.recoveryCandidates && <span>Recovery · {data.recoveryCandidates.length} separate</span>}
        </div>}
        {(rows.length > 0 || data.scanComparison?.partialCoverage) && <div className={styles.scanNotes}>
            {rows.length > 0 && <span>{rankedFinancialCoverage(rows)}</span>}
            {!compact && !pending && rows.length > 0 && <span>Holder filings · {rows.filter(row => row.ownership).length}/{rows.length} {stockUnit}</span>}
            {data.scanComparison?.partialCoverage && <strong>Partial scan history · Exits hidden</strong>}
        </div>}
    </div>;
}
