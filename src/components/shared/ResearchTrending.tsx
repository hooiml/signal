'use client';

import { useCallback, useContext, useId, useMemo, useState } from 'react';
import { V9DiscoverQuickPeekDrawer } from '@/components/v9/V9DiscoverQuickPeekDrawer';
import { DiscoveryScanFilters } from '@/components/v9/DiscoveryScanFilters';
import { DiscoveryScanHeader, ScanProfileHelp, ScanRiskHelp } from '@/components/v9/DiscoveryScanHelp';
import { QualityCoverage } from '@/components/v9/DiscoveryQualityCoverage';
import { DiscoveryCandidateComparison } from '@/components/v9/DiscoveryCandidateComparison';
import { balanceComparisonWarning, stockProfiles, tradingRiskSummary, discoveryEarningsUnavailable, financialInputsText, hasDiscoveryTrend, holderFilingsText, nextCatalystText, sharedScanGaps, signedPercent, unknownFinancialCoverage, valuationScreenText } from '@/components/v9/discovery-evidence-text';
import { DiscoveryScanChanges } from '@/components/v9/DiscoveryScanChanges';
import { discoveryTechnicalRiskEvidence } from '@/lib/research/discovery-score';
import { isEarningsWarning } from '@/lib/research/discovery-earnings';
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
import type { DiscoveryRankHistoryEntry, DiscoveryContender, DiscoveryResponse, QualityDiscoveryResult } from '@/lib/types/research-discovery';
import type { DiscoveryScan, ScanLayout } from './ResearchDiscover';
import styles from './research-discover.module.css';
import { DiscoveryLoadingRows, ScanCoverageNote } from '../v9/DiscoveryScanSummary';

type Row = QualityDiscoveryResult | DiscoveryContender;

export { signedPercent };
export const direction = (value: number) => value > 0 ? 'up' : value < 0 ? 'down' : 'flat';

export function ScanStatus({ scan }: { scan: DiscoveryScan }) {
    if (scan.error) return <p role="alert"><strong>No completed scan is available.</strong> {scan.error} <button className={styles.secondary} onClick={scan.retry}>Retry scan</button></p>;
    if (scan.enrichmentPending) return <p role="status">Waiting for the scan to complete…</p>;
    return <p role="status">Scanning liquid US trend candidates… The first scan of the hour can take up to a minute.</p>;
}

export function ScanUniverse({ coverage, rows, recoveries, early }: {
    coverage: DiscoveryResponse['scanCoverage'];
    recoveries: readonly Row[];
    early: DiscoveryResponse['emergingCandidates'];
    rows: readonly { row: Row; rank: number; group: 'Leader' | 'Contender' }[];
}) {
    const [query, setQuery] = useState('');
    const symbol = query.trim().toUpperCase();
    const ranked = rows.find(({ row }) => row.symbol === symbol);
    function lookup() {
        if (!symbol) return '';
        const earlyRank = early.findIndex(row => row.symbol === symbol) + 1;
        const overlap = earlyRank ? ` Early trends #${earlyRank}.` : '';
        const partial = coverage?.partialSymbols?.includes(symbol);
        const gap = partial ? ' Financial evidence is incomplete.' : '';
        if (ranked) return `${symbol} is ranked #${ranked.rank} in Trending (${ranked.group.toLowerCase()}).${overlap}${gap}`;
        const recovery = recoveries.some(row => row.symbol === symbol);
        if (!coverage) return recovery ? `${symbol} is in Recovery.` : 'Ticker coverage is unavailable for this scan.';
        if (!coverage.universe.includes(symbol)) return `${symbol} is outside this scan’s universe.`;
        if (coverage.missingSymbols?.includes(symbol)) return `Ranking data unavailable for ${symbol}. Price or trading inputs were missing or unusable.`;
        if (!recovery && !partial && !coverage.checkedSymbols.includes(symbol)) return `Ranking data unavailable for ${symbol} in this scan.${overlap}`;
        const status = recovery ? `${symbol} is in Recovery.` : partial ? `${symbol} is unranked in Trending.`
            : `${symbol} was checked and is unranked in Trending.`;
        const reason = coverage.unrankedReasons?.[symbol];
        return `${status}${overlap}${gap}${reason ? ' ' + reason : ''}`;
    }
    return <details className={styles.method}>
        <summary>Scan universe and coverage</summary>
        {coverage
            ? <p>Curated US universe ({coverage.universe.length} stocks) · {coverage.universe.join(', ')}</p>
            : <p>The universe list is unavailable for this scan.</p>}
        {!!coverage?.missingSymbols?.length && <p>Missing price or trading data · {coverage.missingSymbols.join(', ')}</p>}
        {!!coverage?.partialSymbols?.length && <p>Incomplete financial evidence · {coverage.partialSymbols.join(', ')}</p>}
        <label className={styles.tickerLookup}>Check a ticker
            <input value={query} onChange={event => setQuery(event.target.value)} autoCapitalize="characters" spellCheck={false} />
        </label>
        <p role="status">{lookup()}</p>
    </details>;
}

// Top 20 of the existing Trend Discovery scan: 10 Leaders, with the 10 Contenders one click away.
export function ResearchTrendingV8({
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
    const listId = useId();
    const [peek, setPeek] = useState<{ row: Row; generatedAt: string; history: readonly DiscoveryRankHistoryEntry[]; earningsUnavailable: boolean; retainedEarnings: boolean } | null>(null);
    const [savingSymbol, setSavingSymbol] = useState<string | null>(null);
    const [saveError, setSaveError] = useState('');
    const { data, enrichmentPending } = scan;

    const savedSet = useMemo(
        () => new Set(savedSymbols.map(symbol => symbol.trim().toUpperCase())),
        [savedSymbols],
    );

    const allRows = useMemo(() => {
        if (!data) return [] as { row: Row; rank: number; group: 'Leader' | 'Contender' }[];
        return [
            ...data.candidates.slice(0, 10).map((row, index) => ({ row, rank: index + 1, group: 'Leader' as const })),
            ...data.contenders.slice(0, 10).map((row, index) => ({ row, rank: Math.min(data.candidates.length, 10) + index + 1, group: 'Contender' as const })),
        ];
    }, [data]);

    const screenRows = useMemo(() => allRows.map(item => item.row), [allRows]);
    const sectors = useMemo(
        () => extractDiscoverySectors([...allRows.map(item => item.row), ...(data?.recoveryCandidates ?? []), ...(data?.scanComparison?.candidates ?? [])]),
        [allRows, data],
    );

    const { filters, setFilters, showContenders, toggleContenders, selected, selectedRef } =
        useDiscoverScanList('trending', scanParams, sectors, !!data);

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

    if (!data) return isV9 && !scan.error ? <DiscoveryLoadingRows view="trending" /> : <ScanStatus scan={scan} />;

    const filtersActive = isV9 && (filters.sector !== 'all' || filters.lowRiskOnly || filters.hideSaved || !!filters.rules);
    const matchingPool = filtersActive
        ? allRows.filter(({ row }) => filterDiscoveryRows([row], filters, savedSet, data.generatedAt).length > 0)
        : allRows;
    const filteredPool = showContenders ? matchingPool : matchingPool.filter(({ group }) => group === 'Leader');
    const contenderCount = matchingPool.filter(({ group }) => group === 'Contender').length;
    const leaderCount = matchingPool.length - contenderCount;
    const revealLabel = filtersActive
        ? `Show ${contenderCount} matching contender${contenderCount === 1 ? '' : 's'}`
        : `Show ${contenderCount} contenders`;
    const currentPeek = peek?.generatedAt === data.generatedAt ? allRows.find(({ row }) => row.symbol === peek.row.symbol)?.row : undefined;
    const peekRow = currentPeek ?? peek?.row ?? null;
    const earningsUnavailable = discoveryEarningsUnavailable(data);
    const gaps = sharedScanGaps(filteredPool.map(({ row }) => row), false, enrichmentPending, earningsUnavailable, scan.earningsPending);
    const recoveries = data.recoveryCandidates ?? [];
    const matchingRecovery = filterDiscoveryRows(recoveries, filters, savedSet, data.generatedAt);
    const peekHistory = currentPeek && !enrichmentPending
        ? discoveryCandidateRankHistory(data.rankHistory, 'candidates', currentPeek.symbol, filters, savedSet) : peek?.history ?? [];
    const mobile = layout !== 'standard';
    const history = isV9 && !enrichmentPending && <DiscoveryScanChanges data={data} list="candidates"
        rows={allRows.map(({ row, rank }) => ({ ...row, rank }))} filters={filters} savedSymbols={savedSet} />;
    const coverage = isV9 && <ScanCoverageNote mobile={mobile} gaps={gaps} count={filteredPool.length} />;

    return <>
        {!isV9 && <p className={styles.meta}>Price and trend data for {data.scannedCount} of {data.universeSize} stocks</p>}
        {isV9 && layout !== 'compact' && <ScanUniverse coverage={data.scanCoverage} rows={allRows} recoveries={recoveries} early={data.emergingCandidates} />}
        {layout !== 'compact' && <details className={styles.method}>
            <summary>How this list is built</summary>
            {data.recoveryCandidates && <p>Trending requires positive three- and six-month returns and a price above both the 50-day and 200-day averages. Recovery shows shorter rebounds separately.</p>}
            {isV9 ? <p>Trending starts with the 25 highest trend scores among stocks priced at least $5 with at least $20 million in average daily trading value and a trading risk score below 40. The combined score orders up to 10 leaders and 10 contenders. Equal rounded scores keep trend order. Stocks with unconfirmed quality can still rank on trend points. The scan excludes stocks with weak financials even after allowing for missing inputs. Quarterly 13F filings show past holdings.</p> :
            <p>The list uses 3- and 6-month momentum and business quality from available SEC fundamentals. Stocks with unconfirmed quality can still rank on trend points. Stocks with high technical risk or a fundamentally unsupported classification are excluded. Holder filings describe past positions from delayed quarterly 13F disclosures. Use this shortlist for research.</p>}
        </details>}
        {layout === 'expanded' && <><DiscoveryScanHeader mobile />{history}</>}
        {isV9 && (
            <DiscoveryScanFilters filters={filters} setFilters={setFilters} sectors={sectors} label="Filter trending candidates"
                mobileCount={mobile ? filteredPool.length : undefined} coverage={coverage}
                list="trending" rows={screenRows} scan={scan} savedSymbols={savedSet}>
                {!enrichmentPending && <DiscoveryCandidateComparison rows={filteredPool.map(({ row, rank }) => ({ ...row, rank }))} data={data} earningsPending={scan.earningsPending}
                    list="candidates" filters={filters} savedSymbols={savedSet} onSave={onSaveToWatchlist} />}
            </DiscoveryScanFilters>
        )}
        {filtersActive && <p className={styles.meta} role="status">{leaderCount} matching leader{leaderCount === 1 ? '' : 's'} · {contenderCount} matching contender{contenderCount === 1 ? '' : 's'}</p>}
        {!mobile && <>{history}{coverage}</>}
        {filteredPool.length === 0 ? (
            <p className={styles.meta}>
                {allRows.length === 0
                    ? 'This scan returned no ranked Trending candidates.'
                    : matchingPool.length > 0
                        ? 'No leaders match the current view.'
                        : <>No candidates in this ranked shortlist match the active filters. <button type="button" className={styles.link} onClick={() => setFilters(defaultDiscoveryFilterState)}>Reset filters</button></>}
            </p>
        ) : <ol className={styles.list} data-testid="research-trending" data-v9-peek={isV9 ? 'true' : undefined}>
            {isV9 ? !mobile && <DiscoveryScanHeader /> : <li className={styles.head} aria-hidden="true"><span>#</span><span>Stock</span><span>Score</span><span className={styles.num}>3M</span><span className={styles.num}>6M</span><span>Risk</span><span>Category</span></li>}
            {filteredPool.map(({ row, rank, group }) => {
                const isSaved = savedSet.has(row.symbol.trim().toUpperCase());
                const badges = isV9 ? formatDiscoveryBadges(row) : [];
                const evidence = discoveryTechnicalRiskEvidence(row);
                const riskSummary = isV9 ? tradingRiskSummary(evidence) : evidence.summary;
                const valuationSummary = isV9 ? valuationScreenText(row.valuation) : '';
                const ownership = holderFilingsText(row.ownership, enrichmentPending);
                const earnings = nextCatalystText(row, enrichmentPending || !!scan.earningsPending, earningsUnavailable, scan.retainedAt);
                const description = [isV9 && `$${row.price.toFixed(2)}. Score ${row.discoveryScore}. Quality ${row.qualityScore ?? 'unavailable'}. ${financialInputsText(row.qualityCoverage)}`,
                    isV9 && stockProfiles[row.category][0], ...badges.map(badge => badge.label), `${isV9 ? 'Trading risk checks' : 'Technical screen'} · ${riskSummary}`, valuationSummary,
                    ownership, earnings].filter(Boolean).join('. ');
                const descriptionId = `${listId}-${rank}`;
                const cells = (
                    <div data-scan-row="" className={styles.scanRow}>
                        <span className={styles.rank}>{rank}</span>
                        <span className={styles.name}>
                            <span id={descriptionId} hidden>{description}</span>
                            <button type="button" className={styles.titleLine} onClick={() => onSelect(row.symbol)}
                                aria-label={`Read ${row.symbol}, ${row.name}, rank ${rank}`} aria-describedby={descriptionId}>
                                <b>{row.symbol}</b>
                                {isV9 && <span data-scan-price="">${row.price.toFixed(2)}</span>}
                                {isV9 && isSaved && <span className={styles.savedBadge} data-testid="discover-saved-badge">Saved</span>}
                                {badges.map(({ label, tone, title }) => <span key={title} className={styles.deltaBadge} data-tone={tone} data-testid="discover-rank-delta" title={title}>{label}</span>)}
                            </button>
                            <small>{row.name}{!isV9 && ` · $${row.price.toFixed(2)}`}</small>
                            {isV9 && !gaps.has(valuationSummary) && <small className={styles.screenSummary}>{valuationSummary}</small>}
                            {isV9 && row.qualityCoverage?.balanceComparisonGap && <small className={styles.screenSummary}>{balanceComparisonWarning(row.qualityCoverage)}</small>}
                        </span>
                        <span className={styles.score}>
                            <b>{row.discoveryScore}</b>
                            {isV9 && <span data-score-meter="" aria-hidden="true"><i style={{ width: `${row.discoveryScore}%` }} /></span>}
                            <small>Trend&nbsp;{row.trendScore} <span>Quality&nbsp;{row.qualityScore ?? '—'}</span></small>
                            {isV9 && (row.qualityCoverage || !gaps.has(unknownFinancialCoverage)) && <QualityCoverage coverage={row.qualityCoverage} compact />}
                        </span>
                        <span className={styles.move} data-direction={direction(row.momentum3MonthPercent)}><small>3M </small>{isV9 && !hasDiscoveryTrend(row.momentum3MonthPercent, row.momentum3MonthAvailable) ? <span aria-label="3M trend unavailable" title="Trend unavailable">—</span> : signedPercent(row.momentum3MonthPercent)}</span>
                        <span className={styles.move} data-direction={direction(row.momentum6MonthPercent)}><small>6M </small>{isV9 && !hasDiscoveryTrend(row.momentum6MonthPercent, row.momentum6MonthAvailable) ? <span aria-label="6M trend unavailable" title="Trend unavailable">—</span> : signedPercent(row.momentum6MonthPercent)}</span>
                        <span className={styles.risk} data-risk={row.risk} data-warning={isV9 && evidence.checks.some(check => check.status === 'flagged') || undefined}>
                            <small>{isV9 ? 'Trading risk checks' : 'Technical screen'}</small>
                            {isV9 ? <ScanRiskHelp symbol={row.symbol} evidence={evidence} /> : riskSummary}
                        </span>
                        <span className={styles.category}>{isV9 ? <ScanProfileHelp symbol={row.symbol} category={row.category} /> : row.category}
                            {'contenderReason' in row && <small>Contender · {row.contenderReason}</small>}
                            {isV9 ? !enrichmentPending && (!scan.earningsPending || row.nextEarnings || row.catalyst) && !gaps.has(earnings) && <small className={styles.holders} data-scan-earnings="">{earnings}</small> : !('contenderReason' in row) && row.catalyst && <small>{earnings}</small>}
                            {(!isV9 || (!enrichmentPending && !gaps.has(ownership))) && <small className={styles.holders} data-activity={enrichmentPending ? 'pending' : row.ownership?.activity ?? 'unavailable'} title={row.ownership?.reportPeriod ? `Latest listed holder report ${row.ownership.reportPeriod}` : undefined}>{ownership}</small>}
                        </span>
                    </div>
                );

                if (!isV9) {
                    return <li key={row.symbol} data-group={group}>{cells}</li>;
                }

                return (
                    <li key={row.symbol} data-group={group} className={styles.rowWrap}>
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
                                    history: discoveryCandidateRankHistory(data.rankHistory, 'candidates', row.symbol, filters, savedSet) });
                            }}
                        >
                            Preview
                        </button>
                    </li>
                );
            })}
        </ol>}
        {(contenderCount > 0 || showContenders) && <button className={styles.more} aria-expanded={showContenders} onClick={toggleContenders}>{showContenders ? 'Hide contenders' : revealLabel}</button>}
        {isV9 && data.recoveryCandidates && <details className={styles.method}>
            <summary>Recovery · {matchingRecovery.length} {filtersActive ? 'matching' : matchingRecovery.length === 1 ? 'stock' : 'stocks'}</summary>
            <p>Up over three months and above the 50-day average. These stocks still have a flat or negative six-month return or sit at or below the 200-day average. They stay out of Trending and Stock Picker.</p>
            {!matchingRecovery.length && <p>{filtersActive ? 'No recoveries match these filters.' : 'No recoveries this scan.'}</p>}
            <ul className={styles.recovery}>
                {matchingRecovery.map(row => <li key={row.symbol}>
                    <button type="button" onClick={() => onSelect(row.symbol)}>
                        <span><b>{row.symbol}</b> · {row.name}</span>
                        <span>3M {signedPercent(row.momentum3MonthPercent)} · 6M {signedPercent(row.momentum6MonthPercent)}</span>
                        <small>{!row.aboveMa200 ? 'At or below 200-day average' : 'Six-month return still flat or negative'}</small>
                        <small>{nextCatalystText(row, enrichmentPending || !!scan.earningsPending, earningsUnavailable, scan.retainedAt)}</small>
                    </button>
                </li>)}
            </ul>
        </details>}
        {data.warnings.filter(warning => !isV9 || !isEarningsWarning(warning)).map(warning => <p key={warning} className={styles.meta}>{warning}</p>)}
        {isV9 && (
            <V9DiscoverQuickPeekDrawer
                list="candidates"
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
