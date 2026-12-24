import { useRef, type ReactNode } from 'react';
import { type DiscoveryResponse, type QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { type discoveryRankChanges } from '@/lib/research/discover-v9';
import { retrievedAt } from '@/components/shared/research-connected-data';
import { rankedFinancialCoverage } from './discovery-evidence-text';
import { RankChanges } from './DiscoveryScanChanges';
import ui from './v10-scan.module.css';

type Changes = ReturnType<typeof discoveryRankChanges>;

export function RankMove({ move }: { move?: NonNullable<Changes>[number] }) {
    if (!move) return null;
    const { previousRank, currentRank, change } = move;
    if (previousRank === null) return <span className={ui.new}>New</span>;
    if (currentRank === null) return <span>Left</span>;
    return <span className={currentRank < previousRank ? ui.up : ui.down} aria-label={change}>
        {currentRank < previousRank ? '↑' : '↓'}{Math.abs(previousRank - currentRank)}
    </span>;
}

function Disclosure({ title, children, trigger, className }: {
    title: string; children: ReactNode; trigger: ReactNode; className: string;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    return <>
        <button type="button" className={className} aria-haspopup="dialog" onClick={() => ref.current?.showModal()}>{trigger}</button>
        <dialog className={ui.sheet} ref={ref} aria-label={title}>
            <div className={ui.sheetTitle}><h2>{title}</h2>
                <button type="button" aria-label="Close" onClick={() => ref.current?.close()}>×</button>
            </div>
            <div className={ui.sheetBody}>{children}</div>
        </dialog>
    </>;
}

export function V10ScanSummary({ data, early, rows, activeGroup, moves, details, history, pending, rules, filtered, recovery }: {
    data: DiscoveryResponse; early: boolean; rows: readonly QualityDiscoveryResult[]; activeGroup: string;
    moves: Changes; details: ReactNode; history: ReactNode; pending: boolean; rules: boolean; filtered: boolean; recovery: boolean;
}) {
    const first = early ? rows.filter(row => row.earlyTrendStage === 'emerging').length : Math.min(10, data.candidates.length);
    const split = early ? `${first} early · ${rows.length - first} uptrend` : `${first} leaders · ${rows.length - first} contenders`;
    const trending = new Set([...data.candidates, ...data.contenders].map(row => row.symbol));
    const secondary = early ? `${rows.filter(row => trending.has(row.symbol)).length} also in Trending`
        : data.recoveryCandidates ? `Recovery · ${data.recoveryCandidates.length}` : 'Ranking rules';
    const coverage = rankedFinancialCoverage(rows);
    const missing = data.universeSize - data.scannedCount;
    const warning = missing > 0 ? `${missing} prices missing` : pending ? 'Enriching results…'
        : !data.universeSize ? 'Coverage unknown' : coverage === 'Financial coverage unknown' ? 'Financial data unknown'
        : data.scanCoverage?.partialSymbols?.length ? 'Financial data gaps' : 'Scan details';
    const reason = recovery ? 'Recovery is unranked.' : pending ? 'Waiting for the complete scan.'
        : rules ? 'Clear extra rules for rank history.' : moves === null ? 'No comparable scan available.'
        : !moves.length ? 'No confirmed changes in this group.' : '';
    const scope = filtered ? `${activeGroup} · filtered` : activeGroup;
    return <section className={ui.summary} aria-label="US stock scan">
        <Disclosure title="Scan coverage" className={ui.metric} trigger={<>
            <span>Prices scanned</span><strong>{data.scannedCount} <small>/ {data.universeSize || '—'}</small></strong>
            <time dateTime={data.generatedAt}>US · {retrievedAt(data.generatedAt).replace(/ \d{4}, /, ' · ')}</time>
            <span className={warning === 'Scan details' ? ui.link : ui.warning}>{warning} ›</span>
        </>}>{details}</Disclosure>
        <Disclosure title="How ranking works" className={ui.metric} trigger={<>
            <span>Stocks ranked</span><strong>{rows.length}</strong><span>{split}</span><span className={ui.link}>{secondary} ›</span>
        </>}>
            <p>{split} before filters. Original ranks stay visible after filtering.</p>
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
        <Disclosure title="Recent rank changes" className={ui.moves} trigger={<>
            <span className={ui.moveTitle}>Recent rank changes <small>{scope}{!reason && ` · ${moves?.length}`} ›</small></span>
            {reason ? <span className={ui.quiet}>{reason}</span> : <span className={ui.highlights}>{moves?.slice(0, 3).map(move =>
                <span key={move.symbol}><b>{move.symbol}</b><span>{move.previousRank ? '#'+move.previousRank : '—'} → #{move.currentRank}</span><RankMove move={move} /></span>)}</span>}
        </>}>
            <strong>{scope}</strong>
            {data.scanComparison && <p>{retrievedAt(data.scanComparison.previousGeneratedAt)} → {retrievedAt(data.generatedAt)}</p>}
            {reason ? <p>{reason}</p> : moves && <RankChanges label={activeGroup+' rank changes'} changes={moves} />}
            <p>Highlights follow current group membership. Open the full list below for changes across groups and confirmed exits.</p>
            <h3>{early ? 'All early trends' : 'Leaders and contenders'}</h3>
            {history}
        </Disclosure>
    </section>;
}
