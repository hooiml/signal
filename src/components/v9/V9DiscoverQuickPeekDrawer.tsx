'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { TrackButton } from './V10Tracking';
import { V9Navigation } from './v9-navigation';
import { retrievedAt } from '../shared/research-connected-data';
import { formatDiscoveryBadges } from '@/lib/research/discover-v9';
import { stageLabels } from '@/lib/research/discovery-screen';
import { discoveryTechnicalRiskEvidence } from '@/lib/research/discovery-score';
import type { DiscoveryContender, DiscoveryRankedList, DiscoveryRankHistoryEntry, QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { DiscoveryRankHistory } from './DiscoveryRankHistory';
import { previewExceptions, PreviewRankingEvidence, ScoreContributions, TechnicalRiskEvidence, ValuationEvidence, valuationScreenScope } from './DiscoveryCandidateEvidence';
import { ScanHelp } from './DiscoveryScanHelp';
import { ScanCacheNote } from './DiscoveryScanSummary';
import { QualityCoverage } from './DiscoveryQualityCoverage';
import { discoveryConditions, earningsCheckpoint } from './assessment-conditions';
import { discoveryTrendText, earningsDisplay, hasDiscoveryTrend, holderFilingsText, signedPercent, stockProfiles, tradingRiskSummary } from './discovery-evidence-text';
import type { priorScanRank } from './discover-ranked-visit';
import { comparisonNotes, discoveryOrigin, discoveryReviewText, downloadDiscoveryReview, type DiscoveryOrigin, type DiscoveryReview } from './discover-research-origin';
import reviewStyles from './discovery-review.module.css';
import styles from './v9-workspace.module.css';
import discover from './v9-discover.module.css';

function TrendStat({ label, value, available }: { label: string; value: number; available?: boolean }) {
    const direction = hasDiscoveryTrend(value, available) && value !== 0 ? (value < 0 ? 'down' : 'up') : undefined;
    return <div><small>{label}</small><strong data-direction={direction}>{discoveryTrendText(value, available)}</strong></div>;
}

function ScreenChanges({ row, list, generatedAt, showEarnings }: {
    row: QualityDiscoveryResult;
    list: DiscoveryRankedList;
    generatedAt?: string;
    showEarnings: boolean;
}) {
    const [openedAt] = useState(() => Date.now());
    const checkpoint = showEarnings && earningsCheckpoint(row.nextEarnings?.date, row.nextEarnings?.source, openedAt, 90);
    return <details className={discover.qualityDetail}>
        <summary>What could change this?</summary>
        <ul className={styles.quickPeekReasons}>
            {discoveryConditions(row, list, generatedAt, openedAt).map(line => <li key={line}>{line}</li>)}
        </ul>
        <p>Recheck on the next completed scan. {checkpoint}</p>
    </details>;
}

type ResearchOriginProps = {
    origin: DiscoveryOrigin;
    review: DiscoveryReview;
    onReview: (review: DiscoveryReview) => void;
};

function DiscoveryDownload({ origin, current, review, onReview }: ResearchOriginProps & { current?: DiscoveryOrigin }) {
    const [preview, setPreview] = useState('');
    const [status, setStatus] = useState('');
    const previewRef = useRef<HTMLPreElement>(null);
    const rationaleRef = useRef<HTMLTextAreaElement>(null);
    useEffect(() => {
        if (preview) previewRef.current?.focus();
    }, [preview]);
    function edit() {
        setPreview('');
        setStatus('');
        requestAnimationFrame(() => rationaleRef.current?.focus());
    }
    function download() {
        try {
            // A refresh during confirmation must not change the reviewed file.
            downloadDiscoveryReview(origin, preview);
            setPreview('');
            setStatus('Download requested. Check your browser’s downloads.');
        } catch {
            setStatus('Could not start the download. Copy the preview or try again.');
        }
    }
    return <details className={`${discover.qualityDetail} ${reviewStyles.review}`} onToggle={event => {
        if (!event.currentTarget.open) { setPreview(''); setStatus(''); }
    }}>
        <summary>Keep a copy of this scan</summary>
        <p className={styles.quickPeekMeta}>Download a text file with the original scan and your comments. Leaving this list clears your draft. Your watchlist and Research notes stay unchanged.</p>
        {preview ? <>
            <pre ref={previewRef} tabIndex={0} aria-label="Download preview">{preview}</pre>
            <div className={styles.quickPeekActions}>
                <button type="button" className={styles.quickPeekSecondary} onClick={edit}>Back to edit</button>
                <button type="button" className={styles.quickPeekPrimary} onClick={download}>Confirm download</button>
            </div>
        </> : <>
            <label>My rationale (optional)
                <textarea ref={rationaleRef} rows={3} value={review.rationale} onChange={event => {
                    setStatus(''); onReview({ ...review, rationale: event.target.value });
                }} />
            </label>
            <label>My thesis assessment
                <select value={review.assessment} onChange={event => {
                    setStatus(''); onReview({ ...review, assessment: event.target.value });
                }}>
                    <option value="">Not assessed</option>
                    <option>Still supported</option>
                    <option>Needs review</option>
                    <option>No longer supported</option>
                </select>
            </label>
            <button type="button" className={styles.quickPeekSecondary} onClick={() => {
                setStatus('');
                setPreview(discoveryReviewText(origin, current, review));
            }}>Review download</button>
        </>}
        {status && <p role="status">{status}</p>}
    </details>;
}

export function ResearchOrigin({ origin, current, review, onReview }: ResearchOriginProps & { current?: DiscoveryOrigin }) {
    return <section className={`${styles.quickPeekSection} ${discover.rankContext}`} aria-label="Original discovery scan" data-testid="discover-research-origin">
        <h3>When you opened Research for {origin.symbol}</h3>
        <p>{origin.summary}{origin.group !== 'Recovery' && ` · ${origin.group}`}</p>
        <p className={styles.quickPeekMeta}>Original scan · <time dateTime={origin.generatedAt}>{retrievedAt(origin.generatedAt)}</time> · This visit only</p>
        {(origin.warnings.length > 0 || origin.gaps.length > 0) && <details className={discover.qualityDetail}>
            <summary>Original warnings and data gaps</summary>
            {origin.warnings.length > 0 && <>
                <strong>Warnings</strong>
                <ul className={styles.quickPeekReasons}>{origin.warnings.map(line => <li key={line}>{line}</li>)}</ul>
            </>}
            {origin.gaps.length > 0 && <>
                <strong>Data gaps</strong>
                <ul className={styles.quickPeekReasons}>{origin.gaps.map(line => <li key={line}>{line}</li>)}</ul>
            </>}
        </details>}
        {current && <p>{current.generatedAt === origin.generatedAt && current.summary === origin.summary
            ? 'This preview shows the same scan and summary.'
            : <>Preview · {current.summary} · <time dateTime={current.generatedAt}>{retrievedAt(current.generatedAt)}</time></>}</p>}
        {comparisonNotes(origin, current).map(line => <p key={line}>{line}</p>)}
        <DiscoveryDownload origin={origin} current={current} review={review} onReview={onReview} />
    </section>;
}

export function V9DiscoverQuickPeekDrawer({
    list,
    generatedAt,
    row,
    history,
    enrichmentPending,
    earningsPending,
    earningsUnavailable,
    retainedEarnings,
    isSaved,
    saving,
    saveError,
    canSave,
    onClose,
    onOpenResearch,
    onOpenStatement,
    onSaveToWatchlist, recovery = false,
    v10Evidence, ranking, rankingVersion, researchOrigin,
}: {
    readonly researchOrigin?: ResearchOriginProps;
    readonly rankingVersion?: string;
    readonly recovery?: boolean;
    readonly v10Evidence?: boolean;
    readonly ranking?: { rank: number; prior: ReturnType<typeof priorScanRank>; newSince?: string };
    readonly list: DiscoveryRankedList;
    readonly generatedAt?: string;
    readonly row: QualityDiscoveryResult | DiscoveryContender | null;
    readonly history: readonly DiscoveryRankHistoryEntry[];
    readonly enrichmentPending: boolean;
    readonly earningsPending?: boolean;
    readonly earningsUnavailable: boolean;
    readonly retainedEarnings?: boolean;
    readonly isSaved: boolean;
    readonly saving: boolean;
    readonly saveError: string;
    readonly canSave: boolean;
    readonly onClose: () => void;
    readonly onOpenResearch: (symbol: string, origin?: DiscoveryOrigin) => void;
    readonly onOpenStatement?: (symbol: string, origin?: DiscoveryOrigin) => void;
    readonly onSaveToWatchlist?: (symbol: string, name: string) => void;
}) {
    const titleId = useId();
    const href = useContext(V9Navigation);
    const dialogRef = useRef<HTMLDialogElement>(null);
    const hasRow = row !== null;

    useEffect(() => {
        if (!hasRow || !dialogRef.current) return;
        const dialog = dialogRef.current;
        const opener = document.activeElement;
        dialog.showModal();
        // A scrollable body can otherwise receive initial focus ahead of Close.
        dialog.querySelector('button')?.focus({ preventScroll: true });
        return () => {
            dialog.close();
            if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
        };
    }, [hasRow]);

    if (!row) return null;

    const badges = formatDiscoveryBadges(row);
    const contender = 'contenderReason' in row;
    const rankingTitle = contender ? 'Ranking details' : 'Why it ranked';
    const earningsEvent = v10Evidence ? row.nextEarnings ?? row.catalyst : row.nextEarnings;
    const earnings = !enrichmentPending && earningsEvent ? earningsDisplay(earningsEvent) : null;
    const { warnings, gaps } = previewExceptions(row, enrichmentPending || !!earningsPending, earningsUnavailable);
    const reading = v10Evidence && generatedAt ? discoveryOrigin({
        row, generatedAt, list: recovery ? 'Recovery' : list === 'earlyCandidates' ? 'Early trends' : 'Trending',
        group: recovery ? 'Recovery' : list === 'earlyCandidates' ? stageLabels[row.earlyTrendStage] : contender ? 'Contenders' : 'Leaders',
        rankingVersion,
        rank: ranking?.rank, warnings, gaps, earningsPending: enrichmentPending || !!earningsPending, retainedEarnings,
    }) : undefined;
    const exceptionTitle = warnings.length ? (gaps.length ? 'Warnings and missing data' : 'Warnings') : 'Missing data';
    const stage = recovery ? 'Recovery · Unranked' : list === 'earlyCandidates' ? stageLabels[row.earlyTrendStage] : 'Trending';
    const growth = row.qualityCoverage?.checks.find(check => check.key === 'revenueGrowthPercent')?.value;
    const statementLink = v10Evidence && href && onOpenStatement ? (anchor: string, label: string, tab = 'financials') =>
        <Link className={discover.statementLink} prefetch={false}
            href={`${href('research', { market: 'US', ticker: row.symbol, scanRow: row.symbol, tab })}#${anchor}`}
            onNavigate={() => { onOpenStatement(row.symbol, reading); onClose(); }}>{label} <span aria-hidden="true">→</span></Link>
        : undefined;
    const earningsDetails = enrichmentPending || (earningsPending && !earningsEvent) ? <p className={styles.quickPeekMeta}>Earnings loading…</p>
        : earnings && earningsEvent ? (
            <p className={styles.quickPeekCatalyst}>
                <strong><time dateTime={earningsEvent.date}>{earnings.when}</time></strong>
                <span>{earnings.source}</span>
                {retainedEarnings && <span>Older earnings estimate · may be stale.</span>}
                {href && <Link prefetch={false} href={href('discover', { discover: 'calendar', market: 'US', ticker: row.symbol, calendarDate: earningsEvent.date, window: '90' })}>View in Calendar →</Link>}
            </p>
        ) : <p className={styles.quickPeekMeta}>{earningsUnavailable ? 'Earnings coverage incomplete' : 'No earnings date supplied within 90 days.'}</p>;
    const exceptions = (warnings.length > 0 || gaps.length > 0) && <div className={styles.quickPeekException} data-warning={warnings.length > 0}>
        <h4>{exceptionTitle}</h4>
        {warnings.length > 0 && <ul aria-label="Warnings">{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
        {gaps.length > 0 && <ul aria-label="Missing data">{gaps.map(gap => <li key={gap}>{gap}</li>)}</ul>}
    </div>;

    return (
        <dialog
            ref={dialogRef}
            className={`${styles.quickPeekDrawer} ${discover.drawer}`}
            aria-labelledby={titleId}
            data-testid="discover-quick-peek-drawer"
            onCancel={event => { event.preventDefault(); onClose(); }}
            onClick={event => {
                if (event.target !== event.currentTarget) return;
                const box = event.currentTarget.getBoundingClientRect();
                if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
            }}
        >
                <div className={styles.quickPeekBody} tabIndex={-1}>
                    <div className={styles.quickPeekHead}>
                        <div className={styles.quickPeekIdentity}>
                            <div className={styles.quickPeekTitleRow}>
                                <h2 id={titleId} className={styles.quickPeekTitle}>{row.symbol}</h2>
                                {contender && <span className={styles.quickPeekDeltaPill} data-tone="new">Contender</span>}
                                {isSaved && <span className={styles.quickPeekSavedPill} data-testid="quick-peek-saved-badge">Saved</span>}
                                {badges.map(({ label, tone, title }) => (
                                    <span key={title} className={styles.quickPeekDeltaPill} data-tone={tone} title={title}>
                                        {label}
                                    </span>
                                ))}
                            </div>
                            <p className={styles.quickPeekSub}>{row.name}</p>
                            <p className={styles.quickPeekMeta}>{row.sector} · {stockProfiles[row.category][0]}</p>
                            {generatedAt && <>
                                <p className={styles.quickPeekMeta}>Scan from <time dateTime={generatedAt}>{retrievedAt(generatedAt)}</time></p>
                                <ScanCacheNote key={generatedAt} generatedAt={generatedAt} compact showRecent={v10Evidence} />
                            </>}
                        </div>
                        <ActionIconButton icon="close" label="Close preview" className={styles.quickPeekClose} onClick={onClose} />
                    </div>

                    <div className={`${styles.quickPeekPriceCard} ${discover.drawerPrice}`}>
                        <div>
                            <small>Last price</small>
                            <div className={styles.quickPeekPrice}>${row.price.toFixed(2)}</div>
                            {v10Evidence && <small>{row.priceObservedAt
                                ? <>Price observed <time dateTime={row.priceObservedAt}>{retrievedAt(row.priceObservedAt)}</time></>
                                : 'Price observation date unavailable'}</small>}
                        </div>
                        <div className={styles.quickPeekTrendStats}>
                            <TrendStat label="3M trend" value={row.momentum3MonthPercent} available={row.momentum3MonthAvailable} />
                            <TrendStat label="6M trend" value={row.momentum6MonthPercent} available={row.momentum6MonthAvailable} />
                            <div>
                                <small>vs 50D avg</small>
                                <strong>{row.riskMissingChecks?.includes('distanceFromMa50Percent') ? 'Unavailable' : signedPercent(row.distanceFromMa50Percent)}</strong>
                            </div>
                        </div>
                    </div>

                    {researchOrigin?.origin.symbol === row.symbol && <ResearchOrigin {...researchOrigin} current={reading} />}
                    {ranking && <section className={`${styles.quickPeekSection} ${discover.rankContext}`} aria-label="Ranking context" data-testid="discover-rank-context">
                        <h3>Why it ranks #{ranking.rank}</h3>
                        <p>{row.reasons.length ? row.reasons.join(' · ') : `Trend score ${row.trendScore}/100`}
                            {row.qualityScore === null ? ' · Quality unavailable' : ` · Quality ${row.qualityScore}/100`}</p>
                        {ranking.newSince && <p className={discover.visitContext}>New since last visit. Checked and unranked in the scan from <time dateTime={ranking.newSince}>{retrievedAt(ranking.newSince)}</time>.</p>}
                        {ranking.prior && <p className={styles.quickPeekMeta}>
                            {ranking.prior.previousRank === null ? 'Checked and unranked' : `Ranked #${ranking.prior.previousRank}`} in the comparable scan from <time dateTime={ranking.prior.at}>{retrievedAt(ranking.prior.at)}</time>.
                            {ranking.prior.peers.length > 0 && ranking.prior.previousRank !== null &&
                                ` Now ${ranking.prior.previousRank > ranking.rank ? 'ahead of' : 'behind'} ${ranking.prior.peers.slice(0, 3).join(', ')}${ranking.prior.peers.length > 3 ? ` and ${ranking.prior.peers.length - 3} more` : ''}.`}
                            {ranking.prior.previousRank !== ranking.rank && ' Rank also depends on the other stocks in the scan.'}
                            {ranking.prior.partial && ' At least one scan had incomplete coverage.'}
                        </p>}
                    </section>}
                    {v10Evidence && <section className={`${styles.quickPeekSection} ${discover.catalystRisk}`} aria-label="Catalyst and risk" data-testid="discover-catalyst-risk">
                        <div><h3>Earnings catalyst</h3>{earningsDetails}</div>
                        <div><h3>Potential risks</h3>
                            <p>{tradingRiskSummary(discoveryTechnicalRiskEvidence(row))}</p>
                            {(warnings[0] || gaps[0]) && <p className={discover.riskLead}>{warnings[0] ?? gaps[0]}</p>}
                            {exceptions && <details className={discover.qualityDetail}>
                                <summary>Trading, valuation and data gaps</summary>
                                {exceptions}
                            </details>}
                        </div>
                    </section>}
                    <section className={styles.quickPeekSection} aria-label="Candidate summary">
                        <h3>{recovery ? 'Short-term rebound' : contender ? 'Why it’s a contender' : 'Why it stands out'}</h3>
                        {contender ? <p>{row.contenderReason}</p> : <p>{stage}
                            {row.qualityScore !== null && (growth != null
                                ? ` · Revenue growth ${signedPercent(growth)}` : ` · Business quality ${row.qualityScore}/100`)}
                        </p>}
                        {!v10Evidence && exceptions}
                        {!recovery && <ScreenChanges key={row.symbol} row={row} list={list} generatedAt={generatedAt}
                            showEarnings={!enrichmentPending && !earningsPending && !retainedEarnings} />}
                    </section>
                    {!recovery && <section className={styles.quickPeekSection} aria-label={rankingTitle}>
                        <h3>{rankingTitle}</h3>
                        <div className={styles.quickPeekEvidence}><PreviewRankingEvidence row={row} list={list} /></div>
                    </section>}
                    <section className={styles.quickPeekSection} aria-label="Score and quality breakdown">
                        <h3><ScanHelp term="score">Score</ScanHelp> · <ScanHelp term="trend">Trend</ScanHelp> · <ScanHelp term="quality">Quality</ScanHelp></h3>
                        <div className={styles.quickPeekEvidence}>
                            <strong>Discovery score {row.discoveryScore}</strong>
                            <span data-score-meter="" aria-hidden="true"><i style={{ width: `${row.discoveryScore}%` }} /></span>
                            <ScoreContributions row={row} />
                        </div>
                        <QualityCoverage coverage={row.qualityCoverage} statementLink={statementLink} />
                        {row.qualityReasons.length > 0 && (
                            <ul className={styles.quickPeekReasons}>
                                {row.qualityReasons.slice(0, 4).map(reason => <li key={reason}>{reason}</li>)}
                            </ul>
                        )}
                    </section>

                    <section className={styles.quickPeekSection} aria-label="Trading risk checks">
                        <h3><ScanHelp term="risk">Trading risk checks</ScanHelp></h3>
                        <div className={styles.quickPeekEvidence}><TechnicalRiskEvidence row={row} preview /></div>
                    </section>

                    <section className={styles.quickPeekSection} aria-label="Valuation context">
                        <h3>Valuation screen</h3>
                        <div className={styles.quickPeekEvidence}><ValuationEvidence valuation={row.valuation} /></div>
                        {(row.valuation.priceEarnings === null || row.valuation.priceSales === null || row.valuation.freeCashFlowYieldPercent === null)
                            && statementLink?.('v10-valuation-ratios', 'Valuation inputs and calculations', 'valuation')}
                        <small>{valuationScreenScope}</small>
                        {row.valuation.secShare && !row.valuation.secShare.inline && <p>SEC outstanding shares reported {row.valuation.secShare.reportingDate} · {row.valuation.secShare.namespace}:{row.valuation.secShare.concept}</p>}
                        {row.valuation.guardrail === 'unavailable' && <a href={`https://www.sec.gov/edgar/search/#/q=${encodeURIComponent(row.symbol)}`} target="_blank" rel="noreferrer">Search SEC filings for {row.symbol}</a>}
                    </section>

                    {!v10Evidence && <section className={styles.quickPeekSection} aria-label="Earnings">
                        <h3>Earnings</h3>
                        {earningsDetails}
                    </section>}

                    <section className={styles.quickPeekSection} aria-label="Institutional ownership">
                        <h3>Institutional ownership</h3>
                        <p className={styles.quickPeekMeta}>{holderFilingsText(row.ownership, enrichmentPending)}
                            {row.ownership?.reportPeriod && <> · Latest listed holder report {row.ownership.reportPeriod}</>}
                        </p>
                    </section>

                    {!recovery && !enrichmentPending && <DiscoveryRankHistory columns={[{ symbol: row.symbol, entries: history }]} />}
                </div>

                <div className={styles.quickPeekFooter}>
                    {saveError && <p className={styles.quickPeekError} role="alert">{saveError}</p>}
                    <div className={styles.quickPeekActions}>
                        <TrackButton symbol={row.symbol} className={styles.quickPeekSecondary} />
                        {canSave && onSaveToWatchlist && (
                            <button
                                type="button"
                                className={styles.quickPeekSecondary}
                                disabled={isSaved || saving}
                                onClick={() => onSaveToWatchlist(row.symbol, row.name)}
                            >
                                {isSaved ? 'Saved in watchlist' : saving ? 'Saving…' : 'Save to watchlist'}
                            </button>
                        )}
                        <button
                            type="button"
                            className={styles.quickPeekPrimary}
                            onClick={() => {
                                onClose();
                                onOpenResearch(row.symbol, reading);
                            }}
                        >
                            Open full research →
                        </button>
                    </div>
                </div>
        </dialog>
    );
}
