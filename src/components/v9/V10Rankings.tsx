'use client';

import { useContext, useEffect, useLayoutEffect, useMemo, useState, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { V9Navigation } from './v9-navigation';
import { discoveryRankEvidence, discoveryRankChanges, extractDiscoverySectors, filterDiscoveryRows, matchDiscoveryFilters, defaultDiscoveryFilterState } from '@/lib/research/discover-v9';
import type { QualityDiscoveryResult as Stock, DiscoveryResponse, DiscoveryRankHistoryEntry } from '@/lib/types/research-discovery';
import { isEarningsWarning } from '@/lib/research/discovery-earnings';
import type { DiscoveryScan, DiscoveryScanStatus } from '../shared/ResearchDiscover';
import { ScanUniverse } from '../shared/ResearchTrending';
import { useDiscoverScanList } from './useDiscoverScanList';
import { DiscoveryScanFilters } from './DiscoveryScanFilters';
import { V10AlmostMatched } from './V10AlmostMatched';
import { DiscoveryScanChanges } from './DiscoveryScanChanges';
import { ScanCoverageNote } from './DiscoveryScanSummary';
import { DiscoveryCandidateComparison } from './DiscoveryCandidateComparison';
import { ResearchOrigin, V9DiscoverQuickPeekDrawer } from './V9DiscoverQuickPeekDrawer';
import { previewExceptions } from './DiscoveryCandidateEvidence';
import { discoveryOrigin, type DiscoveryOrigin, type DiscoveryReview } from './discover-research-origin';
import { stageLabels } from '@/lib/research/discovery-screen';
import { discoveryEarningsUnavailable, discoveryTrendText, earningsDisplay, holderFilingsText, nextCatalystText, rankedFinancialGap, sharedScanGaps, signedPercent } from './discovery-evidence-text';
import { readScanFilters, scanControls, selectedGroup, writeGroup, type ScanList, type ScanGroup, type ScanParams } from './discover-scan-navigation';
import { newlyRankedSinceVisit, priorScanRank, rankedVisit, readRankedVisit } from './discover-ranked-visit';
import { V10DataNotice } from './V10DataNotice';
import { V10IssuerMark } from './V10IssuerMark';
import { V10DiscoveryHeatmap } from './V10DiscoveryHeatmap';
import { V10StockMap } from './V10StockMap';
import { V10TrendingIdeas } from './V10TrendingIdeas';
import { outsideIdeaPeers } from './v1067-idea-peer';
import { V10QualityPullbacks } from './V10QualityPullbacks';
import { V10ScanSummary, V10ScanSummarySkeleton, RankMove, historySaveWarning } from './V10ScanSummary';
import loading from './v9-loading.module.css';
import compareUi from './discovery-comparison.module.css';
import ui from './v10-scan.module.css';

const names = { leaders: 'Leaders', contenders: 'Contenders', recovery: 'Recovery', emerging: 'Early uptrend', confirmed: 'Uptrend' };
const groups: Record<ScanList, ScanGroup[]> = { trending: ['leaders', 'contenders', 'recovery'], early: ['emerging', 'confirmed'] };

function visitKey(list: ScanList) {
    return `signal-discover-ranked-visit-v1-${list}`;
}

function loadVisit(list: ScanList) {
    try { return readRankedVisit(localStorage.getItem(visitKey(list))); }
    catch { return null; }
}

// An in-tab handoff to the next return. The URL carries the existing filter and row markers.
let handoff: {
    scope: string; symbol: string; anchorTop?: number; viewportWidth: number;
    chosen: string[]; momentum: boolean; baseline: ReturnType<typeof loadVisit>;
    origin?: DiscoveryOrigin; fromIdea?: boolean;
} | undefined;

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
    list: ScanList; params?: ScanParams; scan: DiscoveryScan; data: DiscoveryResponse; mobile: boolean; status: DiscoveryScanStatus;
    saved: readonly string[]; onSelect: (symbol: string) => void; children: ReactNode; newerRankings: ReactNode;
    onSave?: (symbol: string, name: string) => Promise<{ ok: boolean; error?: string }>;
};

function Bookmark({ saved }: { saved: boolean }) {
    return <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" stroke="currentColor" strokeWidth="1.7" fill={saved ? 'currentColor' : 'none'}>
        <path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z" strokeLinejoin="round"/>
    </svg>;
}

export function V10Rankings({ list, params, scan, data, status, mobile, saved, onSelect, onSave, children, newerRankings }: Props) {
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
    const scanRow = params?.get('scanRow');
    const selected = scanRow && /^[A-Z0-9.-]{1,15}$/.test(scanRow) ? scanRow : null;
    const scannedSectors = extractDiscoverySectors([...rows, ...(early ? [] : rebounds), ...(data.scanComparison?.[key] ?? [])]);
    const returnSector = selected ? readScanFilters(params, list).sector : 'all';
    const sectors = returnSector !== 'all' && !scannedSectors.includes(returnSector) ? [...scannedSectors, returnSector] : scannedSectors;
    const { filters, setFilters, selectedRef } = useDiscoverScanList(list, params, sectors, false);
    const matched = filterDiscoveryRows(rows, filters, savedSet, data.generatedAt);
    const recovering = filterDiscoveryRows(rebounds, filters, savedSet, data.generatedAt);
    const inGroup = (id: ScanGroup, source = matched) => source.filter(r => early ? r.earlyTrendStage === id
        : id === 'leaders' ? r.rank <= leaders.length : r.rank > leaders.length);
    const visible = recovery ? [] : inGroup(group);
    const empty = recovery ? !recovering.length : !visible.length;
    const filtered = !!(filters.rules || filters.lowRiskOnly || filters.hideSaved || filters.sector !== 'all');
    // Compare complete ranked lists before scoping to the current group. Switching groups is not a scan exit.
    const changes = discoveryRankChanges(data.scanComparison, key, rows, filters, savedSet);
    const moves = changes?.filter(c => visible.some(row => row.symbol === c.symbol)) ?? null;
    const pending = scan.enrichmentPending;
    const href = useContext(V9Navigation);
    const market = new URLSearchParams(href?.('discover').split('?')[1]).get('market');
    const returnScope = JSON.stringify([market, list, scanControls(params ?? new URLSearchParams())]);
    const [resume] = useState(() => handoff?.scope === returnScope && handoff.symbol === selected ? handoff : undefined);
    const researchOrigin = resume?.scope === returnScope && resume.symbol === selected ? resume.origin : undefined;
    // Keep edits through closing and reopening the matching preview. Never put personal text in the handoff.
    const [review, setReview] = useState<DiscoveryReview>({ rationale: '', assessment: '' });
    const originProps = researchOrigin && { origin: researchOrigin, review, onReview: setReview };
    const [baseline] = useState(() => resume ? resume.baseline : loadVisit(list));
    const currentVisit = useMemo(() => pending || recovery ? null : rankedVisit(data, list === 'early'
        ? data.emergingCandidates : [...data.candidates.slice(0, 10), ...data.contenders.slice(0, 10)]), [pending, recovery, data, list]);
    const newSinceVisit = new Set(newlyRankedSinceVisit(baseline, currentVisit));
    useEffect(() => {
        if (!currentVisit) return;
        let active = true;
        const key = visitKey(list);
        function record() {
            if (!active || !currentVisit) return;
            const latest = loadVisit(list);
            if (!latest || Date.parse(latest.generatedAt) < Date.parse(currentVisit.generatedAt)) {
                localStorage.setItem(key, JSON.stringify(currentVisit));
            }
        }
        const write = navigator.locks ? navigator.locks.request(key, record) : Promise.resolve().then(record);
        void write.catch(() => {}); // Storage can be disabled without affecting rankings.
        return () => { active = false; };
    }, [currentVisit, list]);
    const awaitingEarnings = pending || !!scan.earningsPending;
    const unavailable = discoveryEarningsUnavailable(data);
    const earningsStatus = awaitingEarnings ? 'Updating earnings…' : scan.retainedAt?.size
        ? 'Earnings may be stale' : unavailable ? 'Earnings incomplete' : '';
    const gaps = sharedScanGaps(recovery ? recovering : visible, early, pending, unavailable, scan.earningsPending);
    const [peek, setPeek] = useState<{
        row: Stock; generatedAt: string; rankingVersion?: string; history: readonly DiscoveryRankHistoryEntry[]; fromHeatmap: boolean;
        unavailable: boolean; retained: boolean; pending: boolean; earningsPending?: boolean;
        ranking?: { rank: number; prior: ReturnType<typeof priorScanRank>; newSince?: string };
    } | null>(null);
    const [busy, setBusy] = useState('');
    const [message, setMessage] = useState('');
    const [chosen, setChosen] = useState(() => resume?.chosen ?? []);
    const [momentum, setMomentum] = useState(() => resume?.momentum ?? false);
    const scanRoot = useRef<HTMLDivElement>(null);
    const restored = useRef<string | null>(null);
    const bar = useRef<HTMLDivElement>(null);
    const firstRow = useRef<HTMLDivElement>(null);
    const rankedList = useRef<HTMLOListElement>(null);
    const picks = chosen.flatMap(symbol => matched.filter(r => r.symbol === symbol));
    const comparisonAnchor = picks.find(pick => visible.some(row => row.symbol === pick.symbol)) ?? picks[0];
    // Only explicit picks can cross groups. Recovery has no comparable ranks.
    const options = [...picks, ...visible.filter(r => !chosen.includes(r.symbol))];
    const selectedVisible = (recovery ? recovering : visible).some(row => row.symbol === selected);
    const otherIdea = resume?.fromIdea && researchOrigin && !selectedVisible && matched.find(row => row.symbol === selected);
    useLayoutEffect(() => {
        if (!selected) { restored.current = null; return; }
        if (restored.current === selected || (!selectedVisible && pending)) return;
        const frame = requestAnimationFrame(() => {
            if (new URLSearchParams(location.search).get('view') !== 'discover') return;
            const target = selectedRef.current;
            const idea = resume?.fromIdea && resume.scope === returnScope && resume.symbol === selected
                && scanRoot.current?.querySelector<HTMLAnchorElement>(`[data-idea-symbol="${CSS.escape(selected)}"]`);
            if (idea) {
                idea.focus({ preventScroll: true });
                idea.scrollIntoView({ block: 'center', behavior: 'instant' });
            } else if (target && resume?.scope === returnScope && resume.symbol === selected
                && resume.anchorTop !== undefined && resume.viewportWidth === window.innerWidth) {
                target.focus({ preventScroll: true });
                window.scrollBy({ top: target.getBoundingClientRect().top - resume.anchorTop, behavior: 'instant' });
            } else {
                (target ?? document.getElementById(`discover-tab-${list}`))?.focus();
            }
            if (handoff === resume) handoff = undefined;
            restored.current = selected;
        });
        return () => cancelAnimationFrame(frame);
    }, [list, pending, resume, returnScope, selected, selectedRef, selectedVisible]);

    function rememberReturn(symbol: string, origin?: DiscoveryOrigin, idea?: { reason: string; concern: string }) {
        // A drawer may still show an older scan. Only direct row and comparison links need a fresh reading.
        const row = !origin && rows.find(candidate => candidate.symbol === symbol);
        if (row) origin = discoveryOrigin({
            row, generatedAt: data.generatedAt, list: title, rank: row.rank,
            group: early ? stageLabels[row.earlyTrendStage] : row.rank <= leaders.length ? names.leaders : names.contenders,
            rankingVersion: data.rankingVersion,
            ...previewExceptions(row, awaitingEarnings, unavailable),
            earningsPending: awaitingEarnings, retainedEarnings: scan.retainedAt?.has(symbol),
        });
        if (idea && origin) origin = { ...origin, reasons: [idea.reason], concern: idea.concern };
        discoveryOrigin.remember(returnScope, origin);
        const target = scanRoot.current?.querySelector<HTMLButtonElement>(`[data-scan-preview="${CSS.escape(symbol)}"]`);
        // A tile can open Research while its list row is far below the viewport.
        const anchorTop = peek?.fromHeatmap ? window.innerHeight / 2 : target?.getBoundingClientRect().top;
        handoff = { scope: returnScope, symbol, anchorTop, origin,
            viewportWidth: window.innerWidth, chosen, momentum, baseline };
    }
    function openResearch(symbol: string, origin?: DiscoveryOrigin) {
        rememberReturn(symbol, origin);
        onSelect(symbol);
    }
    function rememberResearchLink(symbol: string, origin?: DiscoveryOrigin, idea?: { reason: string; concern: string }) {
        rememberReturn(symbol, origin, idea);
        // The original group can differ from the idea's group. Return to the question, not a distant row.
        if (idea && handoff) handoff = { ...handoff, fromIdea: true, anchorTop: undefined };
        const url = new URL(window.location.href);
        url.searchParams.set('scanRow', symbol);
        window.history.replaceState(null, '', url);
    }
    function rankContext(row: Stock & { rank: number }) {
        return { rank: row.rank, prior: pending ? null : priorScanRank(data, key, row.symbol, row.rank, rows),
            newSince: newSinceVisit.has(row.symbol) ? baseline?.generatedAt : undefined };
    }
    function preview(row: Stock, fromHeatmap = false) {
        setMessage('');
        const ranked = recovery ? undefined : rows.find(candidate => candidate.symbol === row.symbol);
        setPeek({ row, fromHeatmap, generatedAt: data.generatedAt, rankingVersion: data.rankingVersion, unavailable, retained: !!scan.retainedAt?.has(row.symbol),
            pending, earningsPending: scan.earningsPending, ranking: ranked && rankContext(ranked),
            history: pending || recovery ? [] : discoveryRankEvidence(data, key, row.symbol, filters, savedSet) });
    }
    const sameScan = peek?.generatedAt === data.generatedAt;
    const current = (sameScan && (recovery ? rebounds : rows).find(row => row.symbol === peek.row.symbol)) || peek?.row || null;
    const currentRanked = sameScan && !recovery ? rows.find(row => row.symbol === current?.symbol) : undefined;
    function choose(id: ScanGroup) {
        if (id === group) return;
        const el = bar.current;
        const pinned = el && el.getBoundingClientRect().top <= parseFloat(getComputedStyle(el).top) + 1;
        const url = new URL(window.location.href);
        writeGroup(url.searchParams, id);
        window.history.replaceState(null, '', url);
        if (pinned) requestAnimationFrame(() => firstRow.current?.scrollIntoView({ block: 'start', behavior: 'instant' }));
    }
    function showRankings() {
        bar.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
        // Expanded sector or pullback details can separate the sticky groups from the list.
        (rankedList.current ?? firstRow.current)?.scrollIntoView({ block: 'start', behavior: 'instant' });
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
        ? <button type="button" className={compareUi.open} aria-haspopup="dialog" title="Available when the scan finishes" disabled>{compareLabel}</button>
        : <DiscoveryCandidateComparison rows={options} data={data} earningsPending={scan.earningsPending}
            list={key} filters={filters} savedSymbols={savedSet} onSave={onSave} label={compareLabel} />);
    return <div className={ui.scan} ref={scanRoot}>
        <V10ScanSummary data={data} early={early} rows={rows} activeGroup={names[group]} moves={moves}
            showRankings={!early && !recovery ? showRankings : undefined}
            rules={!!filters.rules} pending={pending} status={status} scan={scan} newerRankings={newerRankings}
            recovery={recovery} matches={filtered ? matched.length : undefined}
            history={!pending && !recovery && <DiscoveryScanChanges data={data} list={key} rows={rows} filters={filters} savedSymbols={savedSet} scanChangesOpen />}
            details={<>{children}
                <ScanUniverse coverage={data.scanCoverage} rows={trending} recoveries={rebounds} early={data.emergingCandidates} />
                <ScanCoverageNote gaps={gaps} count={recovery ? recovering.length : visible.length} mobile={false} />
            </>} />
        {early && scan.error && <V10DataNotice title="Showing the last completed scan" action="Retry scan" onAction={scan.retry}>{scan.error}</V10DataNotice>}
        <section className={ui.ranking} aria-label={title}>
            <div className={ui.head}>
                <h2>{title}</h2>
                <span className={ui.earningsStatus} role="status" data-warning={!awaitingEarnings && !!earningsStatus || undefined}>
                    {earningsStatus}
                    {earningsStatus && !awaitingEarnings && <span className={ui.sr}> Open Prices scanned for details.</span>}
                </span>
                {early && <button type="button" className={ui.momentumToggle} aria-pressed={momentum}
                    onClick={() => setMomentum(value => !value)}>3M / 6M</button>}
                {early && <button type="button" onClick={scan.retry} aria-label="Check for a newer scan" title="Check for a newer scan" disabled={pending || status === 'checking'}>↻</button>}
            </div>
            <DiscoveryScanFilters filters={filters} setFilters={setFilters} sectors={sectors} label={`Filter ${title} candidates`}
                previewGroup={{ name: names[group], rows: recovery ? rebounds : inGroup(group, rows) }}
                mobileCount={mobile ? (recovery ? recovering.length : visible.length) : undefined}
                coverage={null} list={list} rows={rows} scan={scan} savedSymbols={savedSet}>{comparison}</DiscoveryScanFilters>
            {filters.rules && !pending && <V10AlmostMatched filters={filters} group={names[group]}
                rows={recovery ? rebounds : inGroup(group, rows)} savedSymbols={savedSet}
                scan={scan} generatedAt={data.generatedAt} onPreview={preview} />}
            {!early && !recovery && !pending && href && (!filters.hideSaved || scan.watchlistStatus === 'ready')
                && (filters.rules?.earningsDays === undefined || !awaitingEarnings) &&
                <V10TrendingIdeas key={data.generatedAt} data={data} leaderCount={leaders.length} href={href}
                    outside={outsideIdeaPeers(rows, filters, savedSet, data.generatedAt, scan.retainedAt)}
                    matched={filters.rules?.earningsDays === undefined ? matched : matched.filter(row => !scan.retainedAt?.has(row.symbol))}
                    unknownFilters={new Set(rows.filter(row => matchDiscoveryFilters(
                        scan.retainedAt?.has(row.symbol) ? { ...row, catalyst: null, nextEarnings: null } : row,
                        filters, savedSet, data.generatedAt) === 'unknown').map(row => row.symbol))}
                    clearFilters={filtered ? () => setFilters(defaultDiscoveryFilterState) : undefined}
                    remember={(symbol, idea) => rememberResearchLink(symbol, undefined, idea)}
                    returningSymbol={resume?.fromIdea && resume.scope === returnScope && resume.symbol === selected
                        ? resume.symbol : undefined} />}
            <div ref={firstRow} style={{ scrollMarginTop: 'var(--top)' }} />
            <div className={ui.groups} role="group" aria-label={title+' groups'} ref={bar}>
                {groups[list].map(id => <button key={id} type="button" aria-pressed={group === id}
                    data-scan-group={id} onClick={() => choose(id)}>
                    {names[id]} <span>{id === 'recovery' ? recovering.length : inGroup(id).length}</span>
                </button>)}
            </div>
            <div className={ui.sr} role="status">{names[group]} · {recovery ? recovering.length : visible.length} stocks</div>
            {!early && !recovery && !empty && !pending && <V10StockMap group={names[group]} rows={visible}
                picks={picks} onToggle={toggle} onPreview={row => preview(row, true)} />}
            {!empty && !pending && <V10DiscoveryHeatmap group={names[group]} rows={recovery ? recovering : visible}
                dailyChanges={data.dailyChanges} list={recovery ? undefined : key}
                generatedAt={data.generatedAt} onPreview={row => preview(row, true)} />}
            {!pending && <V10QualityPullbacks group={names[group]} rows={recovery ? recovering : visible}
                data={data} onPreview={row => preview(row, true)} />}
            {selected && !selectedVisible && !pending && <p className={ui.note} role="status">{otherIdea
                ? `${selected} ranks #${otherIdea.rank} in ${otherIdea.rank <= leaders.length ? names.leaders : names.contenders}.`
                : `${selected} is absent from the current results for this group and filters.`}</p>}
            {originProps && !selectedVisible && !pending && <div className={ui.note}><ResearchOrigin {...originProps} /></div>}
            {message && !current && <p role="alert">{message}</p>}
            {!recovery && options.length === 1 && !empty && <p className={ui.note}>Select this stock, then pick a second one from another group or widen the filters.</p>}
            {recovery && <p className={ui.note}>These stocks are up over three months and above their 50-day average. They remain outside the ranked list and Stock Picker.</p>}
            {empty ? <V10DataNotice empty title={filtered ? `No ${names[group].toLowerCase()} match.`
                : recovery && !data.recoveryCandidates ? 'Recovery data is unavailable for this scan.' : 'No stocks in this group this scan.'}
                action="Clear filters" onAction={filtered ? () => setFilters(defaultDiscoveryFilterState) : undefined} />
            : recovery ? <ul className={ui.rebounds}>{recovering.map(r => <li key={r.symbol}>
                <button type="button" ref={selected === r.symbol ? selectedRef : undefined} aria-label={'Preview '+r.symbol} onClick={() => preview(r)}
                    data-scan-preview={r.symbol} data-scan-return-row={selected === r.symbol || undefined}>
                    <b>{r.symbol} · {r.name}</b><span>3M {signedPercent(r.momentum3MonthPercent)} · 6M {signedPercent(r.momentum6MonthPercent)}</span>
                    <span>{!r.aboveMa200 ? 'At or below 200D' : 'Flat or negative 6M'}</span>
                    <small>{nextCatalystText(r, pending || !!scan.earningsPending, unavailable, scan.retainedAt)}</small>
                </button>
            </li>)}</ul> : <>
            <div className={ui.labels} aria-hidden="true"><span/><span>Rank</span><span>Stock · Preview</span><span>Price USD</span>
                <span>{early ? 'vs 50D' : 'Trend'}</span><span>Quality</span>
                <span>Score</span><span>Risk</span><span>Est. earnings</span><span/></div>
            <ol ref={rankedList} className={ui.rows} data-testid={early ? 'research-early-trends' : 'research-trending'}>
                {visible.map(r => {
                    const { symbol } = r;
                    const overlap = trending.find(item => item.row.symbol === symbol);
                    const saved = savedSet.has(symbol);
                    const picked = chosen.includes(symbol);
                    const estimate = r.nextEarnings ?? r.catalyst;
                    const staleEarnings = scan.retainedAt?.has(symbol);
                    const move = moves?.find(c => c.symbol === symbol);
                    const gap = rankedFinancialGap(r.qualityCoverage);
                    return <li key={symbol} data-scan-row={symbol} data-scan-return-row={selected === symbol || undefined} value={r.rank} onClick={event => {
                        // Only plain row content forwards a click to Preview.
                        if (!(event.target instanceof Element) || event.target.closest('button, label, input, a, details') || window.getSelection()?.type === 'Range') return;
                        event.currentTarget.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')?.click();
                    }}>
                        <label className={ui.pick}><input type="checkbox" aria-label={'Compare '+symbol} checked={picked} onChange={() => toggle(symbol)}
                            disabled={!picked && picks.length === 2} /></label>
                        <span className={ui.rank}>#{r.rank}{!pending && <RankMove move={move} />}</span>
                        <button type="button" className={ui.stock} ref={selected === symbol ? selectedRef : undefined} aria-label={'Preview '+symbol}
                            aria-haspopup="dialog" title={r.name} data-scan-preview={symbol} data-testid={'discover-peek-'+symbol} onClick={event => {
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
                            <button type="button" aria-label={'Open '+symbol+' research'} onClick={() => openResearch(symbol)}>›</button>
                        </span>
                        {(gap || r.reasons[0] || newSinceVisit.has(symbol)) && <div className={ui.rowContext}>
                            {gap && <details className={ui.financialGap}>
                                <summary aria-label={`${symbol} financials · ${gap.label}`}>Financials · <span data-scan-quality-gap="">{gap.label}</span></summary>
                                {gap.reasons.map(reason => <p key={reason}>{reason}</p>)}
                                {!r.ownership && <p>{holderFilingsText(null, pending)} · Institutional ownership is separate from these checks.</p>}
                            </details>}
                            {newSinceVisit.has(symbol) && <span className={ui.visitMark} data-scan-new-since-visit="">New since last visit</span>}
                            {r.reasons[0] && <span>{r.reasons[0]}</span>}
                        </div>}
                        {early && momentum && <span className={ui.momentum}>
                            <span>3M <b>{discoveryTrendText(r.momentum3MonthPercent, r.momentum3MonthAvailable)}</b></span>
                            <span>6M <b>{discoveryTrendText(r.momentum6MonthPercent, r.momentum6MonthAvailable)}</b></span>
                        </span>}
                    </li>;
                })}
            </ol>
            </>}
            {!recovery && !!picks.length && <div className={ui.choice} role="group" aria-label="Comparison shortlist">
                {picks.map(r => <button key={r.symbol} type="button" onClick={() => toggle(r.symbol)} aria-label={'Remove '+r.symbol}>{r.symbol} ×</button>)}
                {picks.length === 2 ? <>
                    {pending ? <button type="button" className={compareUi.open} disabled>Compare shortlist</button>
                        : <DiscoveryCandidateComparison shortlist label="Compare shortlist" rows={picks} data={data}
                            earningsPending={scan.earningsPending} retainedEarnings={scan.retainedAt}
                            list={key} filters={filters} savedSymbols={savedSet} onSave={onSave} />}
                    {href && <Link prefetch={false} onNavigate={() => {
                        rememberReturn(comparisonAnchor.symbol);
                        const origin = new URL(window.location.href);
                        origin.searchParams.set('scanRow', comparisonAnchor.symbol);
                        window.history.replaceState(null, '', origin);
                    }}
                        href={href('research', { tab: 'compare', market: 'US', ticker: comparisonAnchor.symbol, scanRow: comparisonAnchor.symbol,
                        compareFirst: 'US:'+picks[0].symbol, comparePeer: 'US:'+picks[1].symbol })}>Compare in Research ↗</Link>}
                </> : <span>Choose one more stock</span>}
            </div>}
        </section>
        {data.warnings.filter(w => w !== historySaveWarning && !isEarningsWarning(w)).map(w => <p key={w}>{w}</p>)}
        <V9DiscoverQuickPeekDrawer list={key} generatedAt={peek?.generatedAt} row={current} recovery={recovery}
            v10Evidence researchOrigin={originProps} rankingVersion={peek?.rankingVersion}
            ranking={currentRanked ? rankContext(currentRanked) : peek?.ranking}
            history={sameScan && current && !pending && !recovery ? discoveryRankEvidence(data, key, current.symbol, filters, savedSet) : peek?.history ?? []}
            enrichmentPending={sameScan ? pending : !!peek?.pending} earningsPending={sameScan ? scan.earningsPending : peek?.earningsPending} earningsUnavailable={sameScan ? unavailable : !!peek?.unavailable}
            retainedEarnings={sameScan && current ? scan.retainedAt?.has(current.symbol) : peek?.retained} isSaved={!!current && savedSet.has(current.symbol)}
            saving={!!busy} saveError={message} canSave={!!onSave && scan.watchlistStatus === 'ready'}
            onClose={() => { setPeek(null); setMessage(''); }} onOpenResearch={openResearch} onOpenStatement={rememberResearchLink} onSaveToWatchlist={save} />
    </div>;
}
