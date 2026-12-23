'use client';

import { useCallback, useContext, useId, useMemo, useState } from 'react';
import { V9DiscoverQuickPeekDrawer } from '@/components/v9/V9DiscoverQuickPeekDrawer';
import { DiscoveryScanFilters } from '@/components/v9/DiscoveryScanFilters';
import { DiscoveryScanHeader, ScanRiskHelp } from '@/components/v9/DiscoveryScanHelp';
import { QualityCoverage } from '@/components/v9/DiscoveryQualityCoverage';
import { DiscoveryCandidateComparison } from '@/components/v9/DiscoveryCandidateComparison';
import { balanceComparisonWarning, tradingRiskSummary, discoveryEarningsUnavailable, financialInputsText, hasDiscoveryTrend, nextCatalystText, sharedScanGaps, unknownFinancialCoverage, valuationScreenText } from '@/components/v9/discovery-evidence-text';
import { DiscoveryScanChanges } from '@/components/v9/DiscoveryScanChanges';
import { discoveryTechnicalRiskEvidence } from '@/lib/research/discovery-score';
import { discoveryValuationEvidence } from '@/lib/research/discovery-opportunity';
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
import type { DiscoveryScan, ScanLayout } from './ResearchDiscover';
import { direction, ScanStatus, signedPercent } from './ResearchTrending';
import { DiscoveryLoadingRows, ScanCoverageNote } from '../v9/DiscoveryScanSummary';
import { useResearchPhone } from './use-research-phone';
import styles from './research-discover.module.css';
import earlyStyles from './research-early-trends.module.css';

function earlyValuationSummary(valuation: QualityDiscoveryResult['valuation']) {
    if (valuation.guardrail === 'unavailable') return valuationScreenText(valuation);
    const { coverage, matchedRules, mixed, summary } = discoveryValuationEvidence(valuation);
    if (coverage === 'missing') return summary;
    return [matchedRules.length ? 'Valuation match' : 'No valuation match',
        mixed && 'Mixed evidence', coverage === 'partial' && 'Partial data'].filter(Boolean).join(' · ');
}

export function ResearchEarlyTrendsV8({
    scan,
    layout = 'standard',
    scanParams,
    savedSymbols = [],
    onSelect,
    onSaveToWatchlist,
}: {
    scan: DiscoveryScan;
    layout?: ScanLayout;
    scanParams?: ScanParams;
    savedSymbols?: readonly string[];
    onSelect: (symbol: string) => void;
    onSaveToWatchlist?: (symbol: string, name: string) => Promise<{ ok: boolean; error?: string }>;
}) {
    const isV9 = Boolean(useContext(V9Navigation));
    const phone = useResearchPhone();
    const listId = useId();
    const [peek, setPeek] = useState<{ row: QualityDiscoveryResult; generatedAt: string; history: readonly DiscoveryRankHistoryEntry[]; earningsUnavailable: boolean; retainedEarnings: boolean } | null>(null);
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

    const trendingRanks = new Map([...data.candidates.slice(0, 10), ...data.contenders.slice(0, 10)].map((row, index) => [row.symbol, index + 1]));
    const overlapCount = rows.filter(row => trendingRanks.has(row.symbol)).length;
    const filteredRows = isV9 ? filterDiscoveryRows(rows, filters, savedSet, data.generatedAt) : rows;
    const currentPeek = peek?.generatedAt === data.generatedAt ? rows.find(row => row.symbol === peek.row.symbol) : undefined;
    const peekRow = currentPeek ?? peek?.row ?? null;
    const earningsUnavailable = discoveryEarningsUnavailable(data);
    const gaps = sharedScanGaps(filteredRows, true, enrichmentPending, earningsUnavailable, scan.earningsPending);
    const peekHistory = currentPeek && !enrichmentPending
        ? discoveryCandidateRankHistory(data.rankHistory, 'earlyCandidates', currentPeek.symbol, filters, savedSet) : peek?.history ?? [];
    const mobile = layout !== 'standard';
    const history = isV9 && !enrichmentPending && <DiscoveryScanChanges data={data} list="earlyCandidates" rows={rows} filters={filters} savedSymbols={savedSet} />;
    const coverage = isV9 && <ScanCoverageNote mobile={mobile} gaps={gaps} count={filteredRows.length} />;

    return <>
        {layout !== 'compact' && <>
        {isV9 ? <p className={styles.meta}><strong>Trend stage near the 50-day average.</strong> Early uptrend ranks first, then Uptrend. Each stage sorts by score. {rows.length > 0 && <>{overlapCount} of {rows.length} also rank in Trending before filters. </>}“New to this list” means the previous comparable scan checked it and left it unranked here.</p>
            : <p className={styles.meta}>Trends that are starting, before the move is extended</p>}
        <details className={styles.method}>
            <summary>How early trends are found</summary>
            <p>Both stages require price above its 50-day and 200-day averages, a positive six-month trend, and {isV9 ? 'a trading risk score below 40' : 'a technical risk rating below High'}. <b>{isV9 ? 'Early uptrend' : 'Emerging'}</b> requires at least 5% over three months and up to 6% above the 50-day average. <b>{isV9 ? 'Uptrend' : 'Confirmed'}</b> requires at least 8% over three months and more than 6% to 12% above the 50-day average. Moves above 35% in three months or more than 12% above the 50-day average are extended and left out. Use this shortlist for research.</p>
        </details>
        </>}
        {layout === 'expanded' && <><DiscoveryScanHeader early mobile />{history}</>}
        {isV9 && (
            <DiscoveryScanFilters filters={filters} setFilters={setFilters} sectors={sectors} label="Filter early trend candidates"
                mobileCount={mobile ? filteredRows.length : undefined} coverage={coverage}
                list="early" rows={rows} scan={scan} savedSymbols={savedSet}>
                {!enrichmentPending && <DiscoveryCandidateComparison rows={filteredRows} data={data} earningsPending={scan.earningsPending}
                    list="earlyCandidates" filters={filters} savedSymbols={savedSet} onSave={onSaveToWatchlist} />}
            </DiscoveryScanFilters>
        )}
        {!mobile && <>{history}{coverage}</>}
        {filteredRows.length === 0 ? (
            <p className={styles.meta}>
                {rows.length === 0
                    ? 'No early trends passed the current checks.'
                    : <>No early trends match the active filters. <button type="button" className={styles.link} onClick={() => setFilters(defaultDiscoveryFilterState)}>Reset filters</button></>}
            </p>
        ) : <ol className={styles.list} data-testid="research-early-trends" data-v9-peek={isV9 ? 'true' : undefined}>
            {isV9 ? !mobile && <DiscoveryScanHeader early /> : <li className={`${styles.head} ${styles.earlyRow}`} aria-hidden="true"><span>#</span><span>Stock</span><span>Stage</span><span>Score</span><span className={styles.num}>3M</span><span className={styles.num}>6M</span><span>Risk</span></li>}
            {filteredRows.map(row => {
                const isSaved = savedSet.has(row.symbol.trim().toUpperCase());
                const badges = isV9 ? formatDiscoveryBadges(row) : [];
                const stage = row.earlyTrendStage === 'emerging' ? (isV9 ? 'Early uptrend' : 'Emerging') : isV9 ? 'Uptrend' : 'Confirmed';
                const stageDescription = isV9 ? stage.toLowerCase() : `${stage.toLowerCase()} trend`;
                const distance = isV9 && row.riskMissingChecks?.includes('distanceFromMa50Percent') ? '50-day comparison unavailable' : `${signedPercent(row.distanceFromMa50Percent)} vs 50-day avg`;
                const trendingRank = trendingRanks.get(row.symbol);
                const overlap = trendingRank ? (isV9 ? `Trending #${trendingRank}` : 'also in Trending') : '';
                const evidence = discoveryTechnicalRiskEvidence(row);
                const riskSummary = isV9 ? tradingRiskSummary(evidence) : evidence.summary;
                const valuationSummary = isV9 ? earlyValuationSummary(row.valuation) : '';
                const earnings = nextCatalystText(row, enrichmentPending || !!scan.earningsPending, earningsUnavailable, scan.retainedAt);
                const description = [isV9 && `$${row.price.toFixed(2)}. Rank ${row.rank}. ${distance}`, isV9 && overlap,
                    isV9 && `Score ${row.discoveryScore}. Quality ${row.qualityScore ?? 'unavailable'}. ${financialInputsText(row.qualityCoverage)}`,
                    ...badges.map(badge => badge.label), `${isV9 ? 'Trading risk checks' : 'Technical screen'} · ${riskSummary}`, valuationSummary, earnings].filter(Boolean).join('. ');
                const descriptionId = `${listId}-${row.rank}`;
                const stageCell = <span className={styles.stage} data-early-stage="" data-stage={row.earlyTrendStage}><span>{stage}</span>
                    <small>{distance}{!isV9 && overlap && ` · ${overlap}`}</small>
                    {isV9 && overlap && <small>{overlap}</small>}
                </span>;
                const risk = <span className={styles.risk} data-risk={row.risk} data-warning={isV9 && evidence.checks.some(check => check.status === 'flagged') || undefined}>
                    <small>{isV9 ? 'Trading risk checks' : 'Technical screen'}</small>
                    {isV9 ? <ScanRiskHelp symbol={row.symbol} evidence={evidence} /> : riskSummary}
                </span>;
                const cells = (
                    <div data-scan-row="" className={`${styles.scanRow} ${styles.earlyRow}${isV9 && phone ? ` ${earlyStyles.phoneRow}` : ''}`}>
                        <span className={styles.rank}>{row.rank}</span>
                        <span className={styles.name}>
                            <span id={descriptionId} hidden>{description}</span>
                            <button type="button" className={styles.titleLine} onClick={() => onSelect(row.symbol)}
                                aria-label={`Read ${row.symbol}, ${row.name}, ${stageDescription}`} aria-describedby={descriptionId}>
                                <b>{row.symbol}</b>
                                {isV9 && <span data-scan-price="">${row.price.toFixed(2)}</span>}
                                {isV9 && isSaved && <span className={styles.savedBadge} data-testid="discover-saved-badge">Saved</span>}
                                {badges.map(({ label, tone, title }) => <span key={title} className={styles.deltaBadge} data-tone={tone} data-testid="discover-rank-delta" title={title}>{label}</span>)}
                            </button>
                            <small>{row.name}{!isV9 && ` · $${row.price.toFixed(2)}`}</small>
                            {isV9 && !gaps.has(valuationSummary) && <small className={styles.screenSummary}>{valuationSummary}</small>}
                            {isV9 && row.qualityCoverage?.balanceComparisonGap && <small className={styles.screenSummary}>{balanceComparisonWarning(row.qualityCoverage)}</small>}
                            {isV9 && !enrichmentPending && (!scan.earningsPending || row.nextEarnings || row.catalyst) && !gaps.has(earnings) && <small className={styles.screenSummary} data-scan-earnings="">{earnings}</small>}
                        </span>
                        {(!isV9 || !phone) && stageCell}
                        <span className={styles.score}>
                            <b>{row.discoveryScore}</b>
                            {isV9 && <span data-score-meter="" aria-hidden="true"><i style={{ width: `${row.discoveryScore}%` }} /></span>}
                            <small>Trend&nbsp;{row.trendScore} <span>Quality&nbsp;{row.qualityScore ?? '—'}</span></small>
                            {isV9 && (row.qualityCoverage || !gaps.has(unknownFinancialCoverage)) && <QualityCoverage coverage={row.qualityCoverage} compact />}
                        </span>
                        {isV9 && phone && stageCell}
                        {isV9 && phone && risk}
                        <span className={styles.move} data-early-return="short" data-direction={direction(row.momentum3MonthPercent)}><small>3M </small>{isV9 && !hasDiscoveryTrend(row.momentum3MonthPercent, row.momentum3MonthAvailable) ? <span aria-label="3M trend unavailable" title="Trend unavailable">—</span> : signedPercent(row.momentum3MonthPercent)}</span>
                        <span className={styles.move} data-early-return="long" data-direction={direction(row.momentum6MonthPercent)}><small>6M </small>{isV9 && !hasDiscoveryTrend(row.momentum6MonthPercent, row.momentum6MonthAvailable) ? <span aria-label="6M trend unavailable" title="Trend unavailable">—</span> : signedPercent(row.momentum6MonthPercent)}</span>
                        {(!isV9 || !phone) && risk}
                    </div>
                );

                if (!isV9) {
                    return <li key={row.symbol} data-stage={row.earlyTrendStage}>{cells}</li>;
                }

                return (
                    <li key={row.symbol} data-stage={row.earlyTrendStage} className={styles.rowWrap}>
                        {cells}
                        <button
                            type="button"
                            className={styles.peekBtn}
                            ref={row.symbol === selected ? selectedRef : undefined}
                            data-testid={`discover-peek-${row.symbol}`}
                            aria-label={`Preview ${row.symbol}`}
                            onClick={() => {
                                setSaveError('');
                                setPeek({ row, generatedAt: data.generatedAt, earningsUnavailable, retainedEarnings: scan.retainedAt?.has(row.symbol) ?? false,
                                    history: discoveryCandidateRankHistory(data.rankHistory, 'earlyCandidates', row.symbol, filters, savedSet) });
                            }}
                        >
                            Preview
                        </button>
                    </li>
                );
            })}
        </ol>}
        {isV9 && (
            <V9DiscoverQuickPeekDrawer
                list="earlyCandidates"
                generatedAt={peek?.generatedAt}
                row={peekRow}
                history={peekHistory}
                enrichmentPending={enrichmentPending}
                earningsPending={!!currentPeek && scan.earningsPending}
                earningsUnavailable={currentPeek ? earningsUnavailable : peek?.earningsUnavailable ?? false}
                retainedEarnings={currentPeek ? scan.retainedAt?.has(currentPeek.symbol) : peek?.retainedEarnings}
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
