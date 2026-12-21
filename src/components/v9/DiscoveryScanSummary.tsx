import type { DiscoveryResponse } from '@/lib/types/research-discovery';
import { useEffect, useState } from 'react';
import { retrievedAt } from '../shared/research-connected-data';
import { rankedFinancialCoverage } from './discovery-evidence-text';
import styles from './v9-discover.module.css';
import loading from './v9-loading.module.css';
import list from '../shared/research-discover.module.css';

export function ScanCacheNote({ generatedAt }: { generatedAt: string }) {
    const [age, setAge] = useState(() => Date.now() - Date.parse(generatedAt));
    const hour = 3_600_000;
    useEffect(() => {
        if (!Number.isFinite(age) || age < 0 || age >= hour) return;
        const timer = setTimeout(() => setAge(hour), hour - age);
        return () => clearTimeout(timer);
    }, [age]);
    if (!Number.isFinite(age) || age < 0) return <small>Scan age unknown.</small>;
    return <small>{age >= hour ? 'Scan may be stale · at least one hour old.' : 'Checks use the one-hour scan cache.'}</small>;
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
                {['Price checks', early ? 'Early trends' : 'Trending'].map(label =>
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

export function ScanCoverageNote({ gaps, count }: { gaps: ReadonlyMap<string, string[]>; count: number }) {
    if (!gaps.size) return null;
    return <div role="note" aria-label="Visible list coverage" className={styles.coverageNote}>
        <strong>Coverage for {count} stocks shown</strong>
        <ul>{[...gaps].map(([message, symbols]) => <li key={message}>
            {symbols.length === count ? 'All' : `${symbols.length}/${count} · ${symbols.join(', ')}`} · {message}
        </li>)}</ul>
        Open Peek for each stock’s evidence.
    </div>;
}

export function DiscoveryScanSummary({ data, early, pending }: { data: DiscoveryResponse; early: boolean; pending?: boolean }) {
    const leaders = data.candidates.slice(0, 10);
    const contenders = data.contenders.slice(0, 10);
    const rows = early ? data.emergingCandidates : [...leaders, ...contenders];
    const emerging = data.emergingCandidates.filter(row => row.earlyTrendStage === 'emerging').length;
    const confirmed = data.emergingCandidates.filter(row => row.earlyTrendStage === 'confirmed').length;
    return <div className={styles.scanSummary} data-scan-summary="">
        <div>
            <span>Price checks</span>
            <b>{data.scannedCount} of {data.universeSize}</b>
            {data.universeSize > 0 && <span className={styles.scanTrack} aria-hidden="true">
                <i style={{ width: `${Math.min(100, 100 * data.scannedCount / data.universeSize)}%` }} />
            </span>}
        </div>
        <div>
            <span>{early ? 'Early trends' : 'Trending'} · before filters</span>
            {early ? <>
                <b>{data.emergingCandidates.length} ranked</b>
                <small>{emerging} Early uptrend · {confirmed} Uptrend</small>
            </> : <>
                <b>{rows.length} ranked</b>
                <small>{leaders.length} leader{leaders.length === 1 ? '' : 's'} · {contenders.length} contender{contenders.length === 1 ? '' : 's'}</small>
            </>}
            {rows.length > 0 && <small>{rankedFinancialCoverage(rows)}</small>}
            {!pending && rows.length > 0 && <small>Holder filings {rows.filter(row => row.ownership).length}/{rows.length}</small>}
            {!early && data.recoveryCandidates && <small>Recovery · {data.recoveryCandidates.length} separate</small>}
        </div>
    </div>;
}
