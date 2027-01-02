import { useEffect, useRef, useState, type ReactNode } from 'react';
import { type DiscoveryResponse, type QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { type discoveryRankChanges } from '@/lib/research/discover-v9';
import { retrievedAt } from '@/components/shared/research-connected-data';
import { rankedFinancialCoverage } from './discovery-evidence-text';
import { RankChanges } from './DiscoveryScanChanges';
import { ScanCacheNote } from './DiscoveryScanSummary';
import type { DiscoveryScan, DiscoveryScanStatus } from '../shared/ResearchDiscover';
import { scanFeedback, scanTiming } from './v10103-scan';
import ui from './v10-scan.module.css';

type Changes = ReturnType<typeof discoveryRankChanges>;

export const historySaveWarning = 'Could not confirm that this scan was saved to Discovery history.';

export function RankMove({ move }: { move?: NonNullable<Changes>[number] }) {
    if (!move) return null;
    const { previousRank, currentRank, change } = move;
    if (previousRank === null) return <span className={ui.new}>New</span>;
    if (currentRank === null) return <span>Left</span>;
    return <span className={currentRank < previousRank ? ui.up : ui.down} aria-label={change}>
        {currentRank < previousRank ? '↑' : '↓'}{Math.abs(previousRank - currentRank)}
    </span>;
}

function Disclosure({ title, children, trigger, className, label }: {
    title: string; children: ReactNode; trigger: ReactNode; className: string; label?: string;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    return <>
        <button type="button" className={className} aria-label={label} aria-haspopup="dialog"
            onClick={() => ref.current?.showModal()}>{trigger}</button>
        <dialog className={ui.sheet} ref={ref} aria-label={title}>
            <div className={ui.sheetTitle}><h2>{title}</h2>
                <button type="button" aria-label="Close" onClick={() => ref.current?.close()}>×</button>
            </div>
            <div className={ui.sheetBody}>{children}</div>
        </dialog>
    </>;
}

export function V10ScanSummarySkeleton() {
    return <div className={ui.summary} aria-hidden="true">
        <div className={ui.scanTotals}>
            <div className={ui.metric}><span>Prices scanned</span><strong>—</strong></div>
            <div className={ui.metric}><span>Stocks ranked</span><strong>—</strong></div>
            <div className={ui.scanMeta}><span>US stock scan</span></div>
        </div>
        <div className={ui.moves}>
            <span className={ui.moveTitle}>Recent rank changes</span>
            <span className={ui.quiet}>Checking for a comparable scan…</span>
        </div>
    </div>;
}

function TrendingTiming({ data, count, prompt }: { data: DiscoveryResponse; count: number; prompt: boolean }) {
    const [now, setNow] = useState(() => Date.now());
    const { age, remaining, priceDate } = scanTiming(data, now);
    useEffect(() => {
        if (!remaining) return;
        const timer = setTimeout(() => setNow(Date.now()), remaining);
        return () => clearTimeout(timer);
    }, [remaining]);
    return <>
        <div>US scan · <time dateTime={data.generatedAt}>{retrievedAt(data.generatedAt)}</time></div>
        <div>Price date · {priceDate ? <time dateTime={priceDate}>{priceDate}</time> : 'Unavailable'}</div>
        <div data-scan-age={age}>
            {age === 'stale' ? <>{count} {count === 1 ? 'stock' : 'stocks'} ranked in the last scan.{prompt && ' Refresh for current ideas.'}</>
                : age === 'unknown' ? 'Scan age unknown. Ideas need a valid scan time.'
                : !priceDate ? 'Ideas need verified US trading dates.' : null}
        </div>
    </>;
}

export function V10ScanSummary({ data, early, rows, activeGroup, moves, details, history, pending, status, scan, newerRankings, rules, matches, recovery, showRankings }: {
    data: DiscoveryResponse; early: boolean; rows: readonly QualityDiscoveryResult[]; activeGroup: string;
    moves: Changes; details: ReactNode; history: ReactNode; pending: boolean; status: DiscoveryScanStatus;
    scan: Pick<DiscoveryScan, 'retry' | 'error'>;
    rules: boolean; matches?: number; recovery: boolean; newerRankings: ReactNode; showRankings?: () => void;
}) {
    const [requested, setRequested] = useState(false);
    const checking = status === 'checking';
    const feedback = scanFeedback(status, requested);
    const coverage = rankedFinancialCoverage(rows);
    const missing = data.universeSize - data.scannedCount;
    const warning = missing > 0 ? `${missing} ${missing === 1 ? 'price' : 'prices'} missing`
        : !data.universeSize ? 'Coverage unknown' : coverage === 'Financial coverage unknown' ? 'Financial data unknown'
        : data.scanCoverage?.partialSymbols?.length ? 'Financial data gaps' : '';
    const reason = recovery ? 'Recovery is unranked.' : pending ? 'Waiting for the complete scan.'
        : rules ? 'Clear extra rules for rank history.' : moves === null ? 'No comparable scan available.'
        : !moves.length ? 'No confirmed changes in this group.' : '';
    const scope = matches === undefined ? activeGroup : `${activeGroup} · filtered`;
    const scanned = `${data.scannedCount}/${data.universeSize || '—'}`;
    const scanDate = retrievedAt(data.generatedAt);
    return <section className={ui.summary} aria-label="US stock scan">
        <div className={ui.scanTotals}>
            <Disclosure title="Scan coverage" className={ui.metric} label={`Prices scanned ${scanned}. Scan coverage`} trigger={<>
                <span>Prices scanned <i aria-hidden="true">›</i></span><strong>{scanned}</strong>
            </>}>{details}</Disclosure>
            <div className={ui.ranked}>
                <Disclosure title="How ranking works" className={ui.metric}
                    label={`Stocks ranked ${rows.length} total${matches === undefined ? '' : `, ${matches} match filters`}. How ranking works`}
                    trigger={<>
                        <span title="How ranking works">Stocks ranked <i aria-hidden="true">›</i></span>
                        <strong>{rows.length}<small> total{matches !== undefined && ` · ${matches} match`}</small></strong>
                    </>}>
                    <p>Original ranks stay visible after filtering.</p>
                    {early ? <>
                        <p>Early uptrend comes first. Score orders stocks within each stage. Both require a positive six-month return, price above both moving averages and a trading risk score below 40.</p>
                        <p>Early uptrend requires a three-month gain of at least 5% and a price up to 6% above the 50-day average. Uptrend requires a gain of at least 8% and a price over 6% to 12% above the average.</p>
                        <p>Moves above 35% in three months or more than 12% above the average are extended. The list includes up to eight stocks.</p>
                    </> : <>
                        <p>The first ten ranked stocks are leaders. Up to ten more are contenders. The scan starts with the highest trend scores among stocks priced at least $5 with at least $20 million in average daily trading value and a trading risk score below 40.</p>
                        <p>Stocks must have positive three- and six-month returns and trade above both the 50-day and 200-day averages. Recovery keeps shorter rebounds separate from the ranking and Stock Picker.</p>
                    </>}
                    <p>Scores combine trend and available quality evidence. Missing financial inputs can leave only trend points. Open a stock preview for its checks.</p>
                </Disclosure>
                {showRankings && <button type="button" className={ui.rankingsLink} onClick={showRankings}>
                    View rankings <span aria-hidden="true">↓</span>
                </button>}
            </div>
            {early ? <div className={ui.scanMeta}>
                <div>US scan · <time dateTime={data.generatedAt}>{scanDate}</time>
                    <ScanCacheNote key={data.generatedAt} generatedAt={data.generatedAt} showRecent />
                </div>
                <div role="status" className={warning && !pending && !checking ? ui.warning : undefined}>
                    {newerRankings ? <Disclosure title="Newer scan" className={ui.new} trigger="Preview newer rankings ›">
                        {newerRankings}
                    </Disclosure> : pending ? 'Holder filings loading…' : checking ? 'Checking for a newer scan…' : warning}
                </div>
            </div> : <div className={`${ui.scanMeta} ${ui.trendingMeta}`} data-discover-scan-status={status}>
                <div role="status">
                    <TrendingTiming key={data.generatedAt} data={data} count={rows.length} prompt={!feedback && !recovery} />
                    {warning && !pending && <div className={ui.warning}>{warning}</div>}
                    {newerRankings ? <Disclosure title="Newer scan" className={ui.new} trigger="Preview newer rankings ›">
                        {newerRankings}
                    </Disclosure> : pending ? 'Holder filings loading…' : feedback && <div className={scan.error ? ui.warning : undefined}>
                        {feedback} {scan.error}
                    </div>}
                </div>
                <button type="button" className={ui.rankingsLink} disabled={pending || checking}
                    onClick={() => { setRequested(true); scan.retry(); }}>
                    {checking ? 'Checking…' : scan.error ? 'Retry scan' : 'Refresh scan'}
                </button>
            </div>}
        </div>
        <Disclosure title="Recent rank changes" className={ui.moves} trigger={<>
            <span className={ui.moveTitle}>
                Recent rank changes
                <span className={ui.historyMeta}>
                    {data.warnings.includes(historySaveWarning) && <span className={ui.warning} title={historySaveWarning}>History save unconfirmed</span>}
                    <small>History ›</small>
                </span>
            </span>
            {reason ? <span className={ui.quiet}>{reason}</span> : <span className={ui.highlights}>{moves?.slice(0, 3).map(move =>
                <span key={move.symbol}><b>{move.symbol}</b><span>{move.previousRank ? '#'+move.previousRank : '—'} → #{move.currentRank}</span><RankMove move={move} /></span>)}</span>}
        </>}>
            <strong>{scope}</strong>
            {data.scanComparison && <p>{retrievedAt(data.scanComparison.previousGeneratedAt)} → {scanDate}</p>}
            {reason ? <p>{reason}</p> : moves && <RankChanges label={activeGroup+' rank changes'} changes={moves} />}
            {history}
        </Disclosure>
    </section>;
}
