'use client';

import { useCallback, useContext, useId, useMemo, useState } from 'react';
import { V9DiscoverQuickPeekDrawer } from '@/components/v9/V9DiscoverQuickPeekDrawer';
import { QualityCoverage } from '@/components/v9/DiscoveryQualityCoverage';
import { DiscoveryCandidateComparison } from '@/components/v9/DiscoveryCandidateComparison';
import { discoveryEarningsUnavailable, hasDiscoveryTrend, valuationScreenText } from '@/components/v9/discovery-evidence-text';
import { DiscoveryScanChanges } from '@/components/v9/DiscoveryScanChanges';
import { discoveryTechnicalRiskEvidence } from '@/lib/research/discovery-score';
import { V9Navigation } from '@/components/v9/v9-navigation';
import type { ScanParams } from '@/components/v9/discover-scan-navigation';
import { useDiscoverScanList } from '@/components/v9/useDiscoverScanList';
import {
    defaultDiscoveryFilterState,
    discoveryCandidateRankHistory,
    extractDiscoverySectors,
    filterDiscoveryRows,
    formatDiscoveryBadges,
} from '@/lib/research/discover-v9';
import type { DiscoveryRankHistoryEntry, QualityDiscoveryResult } from '@/lib/types/research-discovery';
import type { DiscoveryScan } from './ResearchDiscoverV8';
import { direction, ScanStatus, signedPercent } from './ResearchTrendingV8';
import { DiscoveryLoadingRows } from '../v9/DiscoveryScanSummary';
import styles from './research-discover-v8.module.css';


// Controlled moves from the same scan that have not yet become extended; emerging stages rank first.
export function ResearchEarlyTrendsV8({
    scan,
    scanParams,
    savedSymbols = [],
    onSelect,
    onSaveToWatchlist,
}: {
    scan: DiscoveryScan;
    scanParams?: ScanParams;
    savedSymbols?: readonly string[];
    onSelect: (symbol: string) => void;
    onSaveToWatchlist?: (symbol: string, name: string) => Promise<{ ok: boolean; error?: string }>;
}) {
    const isV9 = Boolean(useContext(V9Navigation));
    const listId = useId();
    const [peek, setPeek] = useState<{ row: QualityDiscoveryResult; generatedAt: string; history: readonly DiscoveryRankHistoryEntry[]; earningsUnavailable: boolean } | null>(null);
    const [savingSymbol, setSavingSymbol] = useState<string | null>(null);
    const [saveError, setSaveError] = useState('');
    const { data, enrichmentPending } = scan;

    const savedSet = useMemo(
        () => new Set(savedSymbols.map(symbol => symbol.trim().toUpperCase())),
        [savedSymbols],
    );

    const rows = useMemo(() => (data?.emergingCandidates ?? []).map((row, index) => ({ ...row, rank: index + 1 })), [data]);
    const sectors = useMemo(() => extractDiscoverySectors([...rows, ...(data?.scanComparison?.earlyCandidates ?? [])]), [rows, data]);

    const { filters, setFilters, selected, selectedRef } =
        useDiscoverScanList('early', scanParams, sectors, !!data);

    const closePeek = useCallback(() => {
        setPeek(null);
        setSaveError('');
    }, []);

    const handleSave = useCallback(async (symbol: string, name: string) => {
        if (!onSaveToWatchlist) return;
        setSavingSymbol(symbol);
        setSaveError('');
        const outcome = await onSaveToWatchlist(symbol, name);
        setSavingSymbol(null);
        if (!outcome.ok && outcome.error) {
            setSaveError(outcome.error);
        }
    }, [onSaveToWatchlist]);

    if (!data) return isV9 && !scan.error ? <DiscoveryLoadingRows view="early" /> : <ScanStatus scan={scan} />;

    const top20 = new Set([...data.candidates.slice(0, 10), ...data.contenders.slice(0, 10)].map(row => row.symbol));
    const filteredRows = isV9 ? filterDiscoveryRows(rows, filters, savedSet) : rows;
    const filtersActive = filters.sector !== 'all' || filters.lowRiskOnly || filters.hideSaved;
    const currentPeek = peek?.generatedAt === data.generatedAt ? rows.find(row => row.symbol === peek.row.symbol) : undefined;
    const peekRow = currentPeek ?? peek?.row ?? null;
    const earningsUnavailable = discoveryEarningsUnavailable(data);
    const peekHistory = currentPeek && !enrichmentPending
        ? discoveryCandidateRankHistory(data.rankHistory, 'earlyCandidates', currentPeek.symbol, filters, savedSet) : peek?.history ?? [];

    return <>
        <p className={styles.meta}>Trends that are starting, before the move is extended</p>
        {isV9 && <p className={styles.meta}>Emerging first, then Uptrend. Within each stage, highest score first.</p>}
        <details className={styles.method}>
            <summary>How early trends are found</summary>
            <p>Both stages require price above its 50-day and 200-day averages, a positive six-month trend, and a technical risk rating below High. <b>Emerging</b>: at least 5% over three months and up to 6% above the 50-day average. <b>{isV9 ? 'Uptrend' : 'Confirmed'}</b>: at least 8% over three months and more than 6% to 12% above the 50-day average. Moves above 35% in three months or more than 12% above the 50-day average are extended and left out. Use this shortlist for research.</p>
        </details>
        {isV9 && (
            <div className={styles.filterBar} data-testid="discover-filter-bar" role="group" aria-label="Filter early trend candidates">
                <label className={styles.filterSelectWrap}>
                    <span className={styles.srOnly}>Sector</span>
                    <select
                        aria-label="Filter by sector"
                        value={filters.sector}
                        onChange={event => setFilters({ ...filters, sector: event.target.value })}
                    >
                        <option value="all">All sectors</option>
                        {sectors.map(sector => <option key={sector} value={sector}>{sector}</option>)}
                    </select>
                </label>
                <button
                    type="button"
                    className={styles.filterChip}
                    aria-pressed={filters.lowRiskOnly}
                    onClick={() => setFilters({ ...filters, lowRiskOnly: !filters.lowRiskOnly })}
                >
                    No technical flags
                </button>
                <button
                    type="button"
                    className={styles.filterChip}
                    aria-pressed={filters.hideSaved}
                    onClick={() => setFilters({ ...filters, hideSaved: !filters.hideSaved })}
                >
                    Hide saved
                </button>
                {filtersActive && (
                    <button
                        type="button"
                        className={styles.link}
                        onClick={() => setFilters(defaultDiscoveryFilterState)}
                    >
                        Reset
                    </button>
                )}
                {!enrichmentPending && <DiscoveryCandidateComparison rows={filteredRows} data={data}
                    list="earlyCandidates" filters={filters} savedSymbols={savedSet} onSave={onSaveToWatchlist} />}
            </div>
        )}
        {isV9 && !enrichmentPending && <DiscoveryScanChanges data={data} list="earlyCandidates" rows={rows} filters={filters} savedSymbols={savedSet} />}
        {filteredRows.length === 0 ? (
            <p className={styles.meta}>
                {rows.length === 0
                    ? 'No early trends passed the current checks.'
                    : <>No early trends match the active filters. <button type="button" className={styles.link} onClick={() => setFilters(defaultDiscoveryFilterState)}>Reset filters</button></>}
            </p>
        ) : <ol className={styles.list} data-testid="research-early-trends" data-v9-peek={isV9 ? 'true' : undefined}>
            <li className={`${styles.head} ${styles.earlyRow}`} aria-hidden="true"><span>#</span><span>Stock</span><span>Stage</span><span>Score</span><span className={styles.num}>3M</span><span className={styles.num}>6M</span><span>Risk</span>{isV9 && <span />}</li>
            {filteredRows.map(row => {
                const isSaved = savedSet.has(row.symbol.trim().toUpperCase());
                const badges = isV9 ? formatDiscoveryBadges(row) : [];
                const stage = row.earlyTrendStage === 'emerging' ? 'Emerging' : isV9 ? 'Uptrend' : 'Confirmed';
                const stageDescription = stage === 'Uptrend' ? 'uptrend' : `${stage.toLowerCase()} trend`;
                const riskSummary = discoveryTechnicalRiskEvidence(row).summary;
                const valuationSummary = isV9 ? valuationScreenText(row.valuation) : '';
                const description = [...badges.map(badge => badge.label), `Technical screen · ${riskSummary}`, valuationSummary].filter(Boolean).join('. ');
                const descriptionId = `${listId}-${row.rank}`;
                const rowButton = (
                    <button type="button" className={styles.earlyRow} onClick={() => onSelect(row.symbol)} aria-label={`Read ${row.symbol}, ${row.name}, ${stageDescription}`} aria-describedby={descriptionId}>
                        <span className={styles.rank}>{row.rank}</span>
                        <span className={styles.name}>
                            <span id={descriptionId} hidden>{description}</span>
                            <span className={styles.titleLine}>
                                <b>{row.symbol}</b>
                                {isV9 && isSaved && <span className={styles.savedBadge} data-testid="discover-saved-badge">Saved</span>}
                                {badges.map(({ label, tone, title }) => <span key={title} className={styles.deltaBadge} data-tone={tone} data-testid="discover-rank-delta" title={title}>{label}</span>)}
                            </span>
                            <small>{row.name} · ${row.price.toFixed(2)}</small>
                            {isV9 && <small className={styles.screenSummary}>{valuationSummary}</small>}
                        </span>
                        <span className={styles.stage} data-stage={row.earlyTrendStage}>{stage}<small>{signedPercent(row.distanceFromMa50Percent)} vs 50-day avg{top20.has(row.symbol) ? ' · also in Trending' : ''}</small></span>
                        <span className={styles.score}>
                            <b>{row.discoveryScore}</b>
                            {isV9 && <span data-score-meter="" aria-hidden="true"><i style={{ width: `${row.discoveryScore}%` }} /></span>}
                            <small>Trend&nbsp;{row.trendScore} <span>Quality&nbsp;{row.qualityScore ?? '—'}</span></small>
                            {isV9 && <QualityCoverage coverage={row.qualityCoverage} compact />}
                        </span>
                        <span className={styles.move} data-direction={direction(row.momentum3MonthPercent)}><small>3M </small>{isV9 && !hasDiscoveryTrend(row.momentum3MonthPercent, row.momentum3MonthAvailable) ? <span aria-label="3M trend unavailable" title="Trend unavailable">—</span> : signedPercent(row.momentum3MonthPercent)}</span>
                        <span className={styles.move} data-direction={direction(row.momentum6MonthPercent)}><small>6M </small>{isV9 && !hasDiscoveryTrend(row.momentum6MonthPercent, row.momentum6MonthAvailable) ? <span aria-label="6M trend unavailable" title="Trend unavailable">—</span> : signedPercent(row.momentum6MonthPercent)}</span>
                        <span className={styles.risk} data-risk={row.risk}>
                            <small>Technical screen</small>{riskSummary}
                        </span>
                    </button>
                );

                if (!isV9) {
                    return <li key={row.symbol} data-stage={row.earlyTrendStage}>{rowButton}</li>;
                }

                return (
                    <li key={row.symbol} data-stage={row.earlyTrendStage} className={styles.rowWrap}>
                        {rowButton}
                        <button
                            type="button"
                            className={styles.peekBtn}
                            ref={row.symbol === selected ? selectedRef : undefined}
                            data-testid={`discover-peek-${row.symbol}`}
                            aria-label={`Quick peek ${row.symbol}`}
                            onClick={() => {
                                setSaveError('');
                                setPeek({ row, generatedAt: data.generatedAt, earningsUnavailable,
                                    history: discoveryCandidateRankHistory(data.rankHistory, 'earlyCandidates', row.symbol, filters, savedSet) });
                            }}
                        >
                            Peek
                        </button>
                    </li>
                );
            })}
        </ol>}
        {isV9 && (
            <V9DiscoverQuickPeekDrawer
                row={peekRow}
                history={peekHistory}
                enrichmentPending={enrichmentPending}
                earningsUnavailable={currentPeek ? earningsUnavailable : peek?.earningsUnavailable ?? false}
                isSaved={peekRow ? savedSet.has(peekRow.symbol.trim().toUpperCase()) : false}
                saving={peekRow ? savingSymbol === peekRow.symbol : false}
                saveError={saveError}
                canSave={Boolean(onSaveToWatchlist)}
                onClose={closePeek}
                onOpenResearch={onSelect}
                onSaveToWatchlist={onSaveToWatchlist ? (symbol, name) => void handleSave(symbol, name) : undefined}
            />
        )}
    </>;
}
