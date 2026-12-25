'use client';

import { useContext, useState, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { V9Navigation } from './v9-navigation';
import { discoveryQualityKeys } from '@/lib/types/research-discovery';
import { discoveryCandidateRankHistory, discoveryRankChanges, extractDiscoverySectors, filterDiscoveryRows, defaultDiscoveryFilterState } from '@/lib/research/discover-v9';
import type { QualityDiscoveryResult as Stock, DiscoveryResponse, DiscoveryRankHistoryEntry } from '@/lib/types/research-discovery';
import { isEarningsWarning } from '@/lib/research/discovery-earnings';
import type { DiscoveryScan } from '../shared/ResearchDiscover';
import { ScanUniverse } from '../shared/ResearchTrending';
import { useDiscoverScanList } from './useDiscoverScanList';
import { DiscoveryScanFilters } from './DiscoveryScanFilters';
import { DiscoveryScanChanges } from './DiscoveryScanChanges';
import { ScanCoverageNote } from './DiscoveryScanSummary';
import { DiscoveryCandidateComparison } from './DiscoveryCandidateComparison';
import { V9DiscoverQuickPeekDrawer } from './V9DiscoverQuickPeekDrawer';
import { discoveryEarningsUnavailable, discoveryTrendText, earningsDisplay, financialInputsText, nextCatalystText, sharedScanGaps, signedPercent } from './discovery-evidence-text';
import { selectedGroup, writeGroup, type ScanList, type ScanGroup, type ScanParams } from './discover-scan-navigation';
import { V10IssuerMark } from './V10IssuerMark';
import { V10ScanSummary, V10ScanSummarySkeleton, RankMove } from './V10ScanSummary';
import loading from './v9-loading.module.css';
import compareUi from './discovery-comparison.module.css';
import ui from './v10-scan.module.css';

const names = { leaders: 'Leaders', contenders: 'Contenders', recovery: 'Recovery', emerging: 'Early uptrend', confirmed: 'Uptrend' };
const groups: Record<ScanList, ScanGroup[]> = { trending: ['leaders', 'contenders', 'recovery'], early: ['emerging', 'confirmed'] };

export function V10RankingsLoading({ list }: { list: ScanList }) {
    return <div className={ui.scan} data-v10-scan-loading="">
        <V10ScanSummarySkeleton />
        <section className={ui.ranking}>
            <div className={ui.head}>
                <h2>{list === 'early' ? 'Early trends' : 'Trending'}</h2>
                <span className={ui.earningsStatus} role="status">Scanning prices…</span>
            </div>
            <div className={ui.pendingFilters} aria-hidden="true"><span className={loading.bone} /></div>
            <div className={ui.groups} aria-hidden="true">
                {groups[list].map(id => <button key={id} type="button" disabled>{names[id]}</button>)}
            </div>
            <div className={ui.labels} aria-hidden="true" />
            <ul className={ui.rows} aria-hidden="true">
                {[1, 2, 3, 4].map(index => <li key={index} className={ui.pendingRow}>
                    <span className={loading.bone} /><span className={loading.bone} /><span className={loading.bone} />
                </li>)}
            </ul>
        </section>
    </div>;
}

type Props = {
    list: ScanList; params?: ScanParams; scan: DiscoveryScan; data: DiscoveryResponse; mobile: boolean; checking: boolean;
    saved: readonly string[]; onSelect: (symbol: string) => void; children: ReactNode; newerRankings: ReactNode;
    onSave?: (symbol: string, name: string) => Promise<{ ok: boolean; error?: string }>;
};

function Bookmark({ saved }: { saved: boolean }) {
    return <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" stroke="currentColor" strokeWidth="1.7" fill={saved ? 'currentColor' : 'none'}>
        <path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z" strokeLinejoin="round"/>
    </svg>;
}

export function V10Rankings({ list, params, scan, data, checking, mobile, saved, onSelect, onSave, children, newerRankings }: Props) {
    const early = list === 'early';
    const key = early ? 'earlyCandidates' : 'candidates';
    const title = early ? 'Early trends' : 'Trending';
    const group = selectedGroup(list, params);
    const recovery = group === 'recovery';
    const savedSet = new Set(saved.map(s => s.trim().toUpperCase()));
    const leaders = data.candidates.slice(0, 10);
    const trending = [...leaders, ...data.contenders.slice(0, 10)].map((row, i) => ({
        row, rank: i + 1, group: i < leaders.length ? 'Leader' as const : 'Contender' as const,
    }));
    const rows = early ? data.emergingCandidates.map((row, i) => ({ ...row, rank: i + 1 }))
        : trending.map(({ row, rank }) => ({ ...row, rank }));
    const rebounds = data.recoveryCandidates ?? [];
    const sectors = extractDiscoverySectors([...rows, ...(early ? [] : rebounds), ...(data.scanComparison?.[key] ?? [])]);
    const { filters, setFilters, selected, selectedRef } = useDiscoverScanList(list, params, sectors, true);
    const matched = filterDiscoveryRows(rows, filters, savedSet, data.generatedAt);
    const recovering = filterDiscoveryRows(rebounds, filters, savedSet, data.generatedAt);
    const inGroup = (id: ScanGroup) => matched.filter(r => early ? r.earlyTrendStage === id
        : id === 'leaders' ? r.rank <= leaders.length : r.rank > leaders.length);
    const visible = recovery ? [] : inGroup(group);
    const empty = recovery ? !recovering.length : !visible.length;
    const filtered = !!(filters.rules || filters.lowRiskOnly || filters.hideSaved || filters.sector !== 'all');
    // Compare complete ranked lists before scoping to the current group. Switching groups is not a scan exit.
    const changes = discoveryRankChanges(data.scanComparison, key, rows, filters, savedSet);
    const moves = changes?.filter(c => visible.some(row => row.symbol === c.symbol)) ?? null;
    const pending = scan.enrichmentPending;
    const awaitingEarnings = pending || !!scan.earningsPending;
    const unavailable = discoveryEarningsUnavailable(data);
    const earningsStatus = awaitingEarnings ? 'Updating earnings…' : scan.retainedAt?.size
        ? 'Earnings may be stale' : unavailable ? 'Earnings incomplete' : '';
    const gaps = sharedScanGaps(recovery ? recovering : visible, early, pending, unavailable, scan.earningsPending);
    const [peek, setPeek] = useState<{
        row: Stock; generatedAt: string; history: readonly DiscoveryRankHistoryEntry[];
        unavailable: boolean; retained: boolean; pending: boolean; earningsPending?: boolean;
    } | null>(null);
    const [busy, setBusy] = useState('');
    const [message, setMessage] = useState('');
    const [chosen, setChosen] = useState<string[]>([]);
    const [momentum, setMomentum] = useState(false);
    const href = useContext(V9Navigation);
    const bar = useRef<HTMLDivElement>(null);
    const firstRow = useRef<HTMLDivElement>(null);
    const picks = chosen.flatMap(symbol => matched.filter(r => r.symbol === symbol));
    // Only explicit picks can cross groups. Recovery has no comparable ranks.
    const options = [...picks, ...visible.filter(r => !chosen.includes(r.symbol))];
    function preview(row: Stock) {
        setMessage('');
        setPeek({ row, generatedAt: data.generatedAt, unavailable, retained: !!scan.retainedAt?.has(row.symbol),
            pending, earningsPending: scan.earningsPending,
            history: pending || recovery ? [] : discoveryCandidateRankHistory(data.rankHistory, key, row.symbol, filters, savedSet) });
    }
    const sameScan = peek?.generatedAt === data.generatedAt;
    const current = (sameScan && (recovery ? rebounds : rows).find(row => row.symbol === peek.row.symbol)) || peek?.row || null;
    function choose(id: ScanGroup) {
        if (id === group) return;
        const el = bar.current;
        const pinned = el && el.getBoundingClientRect().top <= parseFloat(getComputedStyle(el).top) + 1;
        const url = new URL(window.location.href);
        writeGroup(url.searchParams, id);
        window.history.replaceState(null, '', url);
        if (pinned) requestAnimationFrame(() => firstRow.current?.scrollIntoView({ block: 'start', behavior: 'instant' }));
    }
    async function save(symbol: string, name: string) {
        if (!onSave || busy || savedSet.has(symbol)) return;
        setMessage(''); setBusy(symbol);
        try {
            const result = await onSave(symbol, name);
            if (!result.ok) setMessage(result.error || 'Unable to save ' + symbol);
        } catch { setMessage('Unable to save ' + symbol); }
        finally { setBusy(''); }
    }
    function toggle(symbol: string) {
        const ids = picks.map(item => item.symbol);
        setChosen(ids.includes(symbol) ? ids.filter(id => id !== symbol) : [...ids, symbol].slice(0, 2));
    }
    const compareLabel = picks.length ? `Compare (${picks.length})` : 'Compare';
    const comparison = !recovery && (pending
        ? <button type="button" className={compareUi.open} title="Available when the scan finishes" disabled>{compareLabel}</button>
        : <DiscoveryCandidateComparison rows={options} data={data} earningsPending={scan.earningsPending}
            list={key} filters={filters} savedSymbols={savedSet} onSave={onSave} label={compareLabel} />);
    return <div className={ui.scan}>
        <V10ScanSummary data={data} early={early} rows={rows} activeGroup={names[group]} moves={moves}
            rules={!!filters.rules} pending={pending} checking={checking} newerRankings={newerRankings}
            recovery={recovery} matches={filtered ? matched.length : undefined}
            history={!pending && !recovery && <DiscoveryScanChanges data={data} list={key} rows={rows} filters={filters} savedSymbols={savedSet} scanChangesOpen />}
            details={<>{children}
                <ScanUniverse coverage={data.scanCoverage} rows={trending} recoveries={rebounds} early={data.emergingCandidates} />
                <ScanCoverageNote gaps={gaps} count={recovery ? recovering.length : visible.length} mobile={false} />
            </>} />
        {scan.error && <p role="alert">{scan.error} <button type="button" onClick={scan.retry}>Retry scan</button></p>}
        <section className={ui.ranking} aria-label={title}>
            <div className={ui.head}>
                <h2>{title}</h2>
                <span className={ui.earningsStatus} role="status" data-warning={!awaitingEarnings && !!earningsStatus || undefined}>
                    {earningsStatus}
                    {earningsStatus && !awaitingEarnings && <span className={ui.sr}> Open Prices scanned for details.</span>}
                </span>
                {early && <button type="button" className={ui.momentumToggle} aria-pressed={momentum}
                    onClick={() => setMomentum(value => !value)}>3M / 6M</button>}
                <button type="button" onClick={scan.retry} aria-label="Check for a newer scan" title="Check for a newer scan" disabled={pending || checking}>↻</button>
            </div>
            <DiscoveryScanFilters filters={filters} setFilters={setFilters} sectors={sectors} label={`Filter ${title} candidates`}
                mobileCount={mobile ? (recovery ? recovering.length : visible.length) : undefined}
                coverage={null} list={list} rows={rows} scan={scan} savedSymbols={savedSet}>{comparison}</DiscoveryScanFilters>
            <div ref={firstRow} style={{ scrollMarginTop: 'var(--top)' }} />
            <div className={ui.groups} role="group" aria-label={title+' groups'} ref={bar}>
                {groups[list].map(id => <button key={id} type="button" aria-pressed={group === id}
                    data-scan-group={id} onClick={() => choose(id)}>
                    {names[id]} <span>{id === 'recovery' ? recovering.length : inGroup(id).length}</span>
                </button>)}
            </div>
            <div className={ui.sr} role="status">{names[group]} · {recovery ? recovering.length : visible.length} stocks</div>
            {message && !current && <p role="alert">{message}</p>}
            {!recovery && options.length === 1 && !empty && <p className={ui.note}>Select this stock, then pick a second one from another group or widen the filters.</p>}
            {recovery && <p className={ui.note}>These stocks are up over three months and above their 50-day average. They remain outside the ranked list and Stock Picker.</p>}
            {empty ? <div className={ui.empty}>{filtered ? <>No {names[group].toLowerCase()} match. <button type="button" onClick={() => setFilters(defaultDiscoveryFilterState)}>Clear filters</button></>
                : recovery && !data.recoveryCandidates ? 'Recovery data is unavailable for this scan.' : 'No stocks in this group this scan.'}</div>
            : recovery ? <ul className={ui.rebounds}>{recovering.map(r => <li key={r.symbol}>
                <button type="button" ref={selected === r.symbol ? selectedRef : undefined} aria-label={'Preview '+r.symbol} onClick={() => preview(r)}>
                    <b>{r.symbol} · {r.name}</b><span>3M {signedPercent(r.momentum3MonthPercent)} · 6M {signedPercent(r.momentum6MonthPercent)}</span>
                    <span>{!r.aboveMa200 ? 'At or below 200D' : 'Flat or negative 6M'}</span>
                    <small>{nextCatalystText(r, pending || !!scan.earningsPending, unavailable, scan.retainedAt)}</small>
                </button>
            </li>)}</ul> : <>
            <div className={ui.labels} aria-hidden="true"><span/><span>Rank</span><span>Stock · Preview</span><span>Price USD</span>
                <span>{early ? 'vs 50D' : 'Trend'}</span><span>Quality</span>
                <span>Score</span><span>Risk</span><span>Est. earnings</span><span/></div>
            <ol className={ui.rows} data-testid={early ? 'research-early-trends' : 'research-trending'}>
                {visible.map(r => {
                    const { symbol } = r;
                    const overlap = trending.find(item => item.row.symbol === symbol);
                    const saved = savedSet.has(symbol);
                    const picked = chosen.includes(symbol);
                    const estimate = r.nextEarnings ?? r.catalyst;
                    const staleEarnings = scan.retainedAt?.has(symbol);
                    const move = moves?.find(c => c.symbol === symbol);
                    const coverage = r.qualityCoverage;
                    const qualityGap = !coverage ? 'Inputs unknown'
                        : coverage.balanceComparisonGap ? 'Cash/debt gap'
                        : coverage.availableCount < discoveryQualityKeys.length ? `${coverage.availableCount}/${discoveryQualityKeys.length} inputs` : '';
                    return <li key={symbol} data-scan-row={symbol} value={r.rank} onClick={event => {
                        // Leave controls and text selection alone. Keep the native Preview button as the single keyboard target.
                        if (!(event.target instanceof Element) || event.target.closest('button, label, input, a') || window.getSelection()?.type === 'Range') return;
                        event.currentTarget.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')?.click();
                    }}>
                        <label className={ui.pick}><input type="checkbox" aria-label={'Compare '+symbol} checked={picked} onChange={() => toggle(symbol)}
                            disabled={!picked && picks.length === 2} /></label>
                        <span className={ui.rank}>#{r.rank}{!pending && <RankMove move={move} />}</span>
                        <button type="button" className={ui.stock} ref={selected === symbol ? selectedRef : undefined} aria-label={'Preview '+symbol}
                            aria-haspopup="dialog" title={r.name} data-testid={'discover-peek-'+symbol} onClick={event => {
                                event.currentTarget.focus({ preventScroll: true });
                                preview(r);
                            }}>
                            <V10IssuerMark symbol={symbol} /><span><b>{symbol}</b><small>{r.name}</small></span>
                        </button>
                        <span className={ui.price} data-scan-price="">${r.price.toFixed(2)}</span>
                        <span className={ui.score}><small>Score </small>{r.discoveryScore}</span>
                        <span className={ui.risk} data-level={r.risk}>{r.risk}{!!r.riskMissingChecks?.length && <b title="Some checks unavailable">!</b>}</span>
                        <span className={ui.metrics}>
                            <span className={ui.trend}>
                                <small>{early ? 'vs 50D' : 'Trend'}</small> {early ? r.riskMissingChecks?.includes('distanceFromMa50Percent') ? '—' : signedPercent(r.distanceFromMa50Percent) : r.trendScore}
                                {early && <span className={ui.metricDetail}>{overlap ? 'Trending #'+overlap.rank : 'Early only'}</span>}
                            </span>
                            <span className={ui.quality}>
                                <small>Quality </small>{r.qualityScore ?? '—'}
                                {qualityGap && <span className={`${ui.metricDetail} ${ui.gap}`} data-scan-quality-gap="" title={financialInputsText(coverage)}>{qualityGap}</span>}
                            </span>
                            <span className={ui.earnings} data-scan-earnings="" title={nextCatalystText(r, awaitingEarnings, unavailable, scan.retainedAt)}>
                                <small>Est. earnings </small>{estimate ? earningsDisplay(estimate).when.split(' · ')[0] : '—'}
                                {(staleEarnings || awaitingEarnings || (!estimate && unavailable)) && <span className={`${ui.metricDetail} ${staleEarnings || !awaitingEarnings ? ui.gap : ''}`}>
                                    {staleEarnings ? 'May be stale' : awaitingEarnings ? 'Updating…' : 'Incomplete'}
                                </span>}
                            </span>
                        </span>
                        <span className={ui.actions}>
                            <button type="button" aria-label={saved ? symbol+' saved' : 'Save '+symbol+' to watchlist'} aria-pressed={saved}
                                disabled={saved || !!busy || !onSave || scan.watchlistStatus !== 'ready'} onClick={() => save(symbol, r.name)}>
                                {busy === symbol ? '…' : <Bookmark saved={saved}/>}
                            </button>
                            <button type="button" aria-label={'Open '+symbol+' research'} onClick={() => onSelect(symbol)}>›</button>
                        </span>
                        {early && momentum && <span className={ui.momentum}>
                            <span>3M <b>{discoveryTrendText(r.momentum3MonthPercent, r.momentum3MonthAvailable)}</b></span>
                            <span>6M <b>{discoveryTrendText(r.momentum6MonthPercent, r.momentum6MonthAvailable)}</b></span>
                        </span>}
                    </li>;
                })}
            </ol>
            </>}
            {!!picks.length && <div className={ui.choice}>
                {picks.map(r => <button key={r.symbol} type="button" onClick={() => toggle(r.symbol)} aria-label={'Remove '+r.symbol}>{r.symbol} ×</button>)}
                {picks.length === 2 ? <>
                    {comparison}
                    {href && <Link prefetch={false} href={href('research', { tab: 'compare', market: 'US', ticker: picks[0].symbol,
                        compareFirst: 'US:'+picks[0].symbol, comparePeer: 'US:'+picks[1].symbol })}>Compare in Research ↗</Link>}
                </> : <span>Choose one more stock</span>}
            </div>}
        </section>
        {data.warnings.filter(w => !isEarningsWarning(w)).map(w => <p key={w}>{w}</p>)}
        <V9DiscoverQuickPeekDrawer list={key} generatedAt={peek?.generatedAt} row={current} recovery={recovery}
            history={sameScan && current && !pending && !recovery ? discoveryCandidateRankHistory(data.rankHistory, key, current.symbol, filters, savedSet) : peek?.history ?? []}
            enrichmentPending={sameScan ? pending : !!peek?.pending} earningsPending={sameScan ? scan.earningsPending : peek?.earningsPending} earningsUnavailable={sameScan ? unavailable : !!peek?.unavailable}
            retainedEarnings={sameScan && current ? scan.retainedAt?.has(current.symbol) : peek?.retained} isSaved={!!current && savedSet.has(current.symbol)}
            saving={!!busy} saveError={message} canSave={!!onSave && scan.watchlistStatus === 'ready'}
            onClose={() => { setPeek(null); setMessage(''); }} onOpenResearch={onSelect} onSaveToWatchlist={save} />
    </div>;
}
