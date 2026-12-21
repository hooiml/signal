'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { V9Navigation } from './v9-navigation';
import { retrievedAt } from '../shared/research-connected-data';
import { formatDiscoveryBadges } from '@/lib/research/discover-v9';
import type { DiscoveryContender, DiscoveryRankedList, DiscoveryRankHistoryEntry, QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { DiscoveryRankHistory } from './DiscoveryRankHistory';
import { RankingEvidence, ScoreContributions, TechnicalRiskEvidence, ValuationEvidence, valuationScreenScope } from './DiscoveryCandidateEvidence';
import { ScanHelp } from './DiscoveryScanHelp';
import { QualityCoverage } from './DiscoveryQualityCoverage';
import { discoveryConditions, earningsCheckpoint } from './assessment-conditions';
import { candidateSummary, discoveryTrendText, earningsTimingText, hasDiscoveryTrend, holderFilingsText, signedPercent, stockProfiles } from './discovery-evidence-text';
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
        <summary>What could change this assessment?</summary>
        <p>Discovery screens for trends. Research checks the company’s annual figures separately.</p>
        <ul className={styles.quickPeekReasons}>
            {discoveryConditions(row, list, generatedAt, openedAt).map(line => <li key={line}>{line}</li>)}
        </ul>
        <p>Recheck on the next completed scan. {checkpoint}</p>
    </details>;
}

export function V9DiscoverQuickPeekDrawer({
    list,
    generatedAt,
    row,
    history,
    enrichmentPending,
    earningsPending,
    earningsUnavailable,
    isSaved,
    saving,
    saveError,
    canSave,
    onClose,
    onOpenResearch,
    onSaveToWatchlist,
}: {
    readonly list: DiscoveryRankedList;
    readonly generatedAt?: string;
    readonly row: QualityDiscoveryResult | DiscoveryContender | null;
    readonly history: readonly DiscoveryRankHistoryEntry[];
    readonly enrichmentPending: boolean;
    readonly earningsPending?: boolean;
    readonly earningsUnavailable: boolean;
    readonly isSaved: boolean;
    readonly saving: boolean;
    readonly saveError: string;
    readonly canSave: boolean;
    readonly onClose: () => void;
    readonly onOpenResearch: (symbol: string) => void;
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
        return () => {
            dialog.close();
            if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
        };
    }, [hasRow]);

    if (!row) return null;

    const badges = formatDiscoveryBadges(row);
    const summary = candidateSummary(row);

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
                <div className={styles.quickPeekBody}>
                    <div className={styles.quickPeekHead}>
                        <div className={styles.quickPeekIdentity}>
                            <div className={styles.quickPeekTitleRow}>
                                <h2 id={titleId} className={styles.quickPeekTitle}>{row.symbol}</h2>
                                {isSaved && <span className={styles.quickPeekSavedPill} data-testid="quick-peek-saved-badge">Saved</span>}
                                {badges.map(({ label, tone, title }) => (
                                    <span key={title} className={styles.quickPeekDeltaPill} data-tone={tone} title={title}>
                                        {label}
                                    </span>
                                ))}
                            </div>
                            <p className={styles.quickPeekSub}>{row.name}</p>
                            <p className={styles.quickPeekMeta}>{row.sector} · {stockProfiles[row.category][0]}</p>
                            {generatedAt && <p className={styles.quickPeekMeta}>Scan from <time dateTime={generatedAt}>{retrievedAt(generatedAt)}</time></p>}
                        </div>
                        <ActionIconButton icon="close" label="Close quick peek" autoFocus className={styles.quickPeekClose} onClick={onClose} />
                    </div>

                    <div className={`${styles.quickPeekPriceCard} ${discover.drawerPrice}`}>
                        <div>
                            <small>Last price</small>
                            <div className={styles.quickPeekPrice}>${row.price.toFixed(2)}</div>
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

                    <section className={styles.quickPeekSection} aria-label="Candidate summary">
                        <h3>Why it stands out</h3>
                        <p>{summary.standout}</p>
                        <h3>What to investigate</h3>
                        <p>{summary.investigate}</p>
                        <ScreenChanges key={row.symbol} row={row} list={list} generatedAt={generatedAt}
                            showEarnings={!enrichmentPending && !earningsPending && !earningsUnavailable} />
                    </section>
                    <section className={styles.quickPeekSection} aria-label="Why it ranked">
                        <h3>Why it ranked</h3>
                        <div className={styles.quickPeekEvidence}><RankingEvidence row={row} list={list} /></div>
                        <p className={styles.quickPeekMeta}><b>{stockProfiles[row.category][0]}</b> · {stockProfiles[row.category][1]}</p>
                    </section>
                    <section className={styles.quickPeekSection} aria-label="Score and quality breakdown">
                        <h3><ScanHelp term="score">Score</ScanHelp> · <ScanHelp term="trend">Trend</ScanHelp> · <ScanHelp term="quality">Quality</ScanHelp></h3>
                        <div className={styles.quickPeekEvidence}>
                            <strong>Discovery score {row.discoveryScore}</strong>
                            <span data-score-meter="" aria-hidden="true"><i style={{ width: `${row.discoveryScore}%` }} /></span>
                            <ScoreContributions row={row} />
                        </div>
                        <QualityCoverage coverage={row.qualityCoverage} />
                        {row.qualityReasons.length > 0 && (
                            <ul className={styles.quickPeekReasons}>
                                {row.qualityReasons.slice(0, 4).map(reason => <li key={reason}>{reason}</li>)}
                            </ul>
                        )}
                        {row.reasons.length > 0 && (
                            <ul className={styles.quickPeekReasons}>
                                {row.reasons.slice(0, 3).map(reason => <li key={reason}>{reason}</li>)}
                            </ul>
                        )}
                    </section>

                    <section className={styles.quickPeekSection} aria-label="Trading risk checks">
                        <h3><ScanHelp term="risk">Trading risk checks</ScanHelp></h3>
                        <div className={styles.quickPeekEvidence}><TechnicalRiskEvidence row={row} /></div>
                    </section>

                    <section className={styles.quickPeekSection} aria-label="Valuation context">
                        <h3>Valuation screen</h3>
                        <div className={styles.quickPeekEvidence}><ValuationEvidence valuation={row.valuation} /></div>
                        <small>{valuationScreenScope}</small>
                        {row.valuation.secShare && !row.valuation.secShare.inline && <p>SEC outstanding shares reported {row.valuation.secShare.reportingDate} · {row.valuation.secShare.namespace}:{row.valuation.secShare.concept}</p>}
                        {row.valuation.guardrail === 'unavailable' && <a href={`https://www.sec.gov/edgar/search/#/q=${encodeURIComponent(row.symbol)}`} target="_blank" rel="noreferrer">Search SEC filings for {row.symbol}</a>}
                    </section>

                    <section className={styles.quickPeekSection} aria-label="Catalyst date">
                        <h3>Upcoming Catalyst</h3>
                        {enrichmentPending || (earningsPending && !row.nextEarnings) ? <p className={styles.quickPeekMeta}>Earnings loading…</p> : row.nextEarnings ? (
                            <p className={styles.quickPeekCatalyst}>
                                <strong>Earnings · {row.nextEarnings.date}</strong> · {earningsTimingText(row.nextEarnings.timing)}
                                <span>Unconfirmed · {row.nextEarnings.source}</span>
                                {href && <Link prefetch={false} href={href('discover', { discover: 'calendar', market: 'US', ticker: row.symbol, calendarDate: row.nextEarnings.date, window: '90' })}>View in Calendar →</Link>}
                            </p>
                        ) : (
                            <p className={styles.quickPeekMeta}>{earningsUnavailable ? 'Earnings coverage incomplete' : 'No earnings date supplied within 90 days.'}</p>
                        )}
                    </section>

                    <section className={styles.quickPeekSection} aria-label="Institutional ownership">
                        <h3>Institutional ownership</h3>
                        <p className={styles.quickPeekMeta}>{holderFilingsText(row.ownership, enrichmentPending)}
                            {row.ownership?.reportPeriod && <> · Latest listed holder report {row.ownership.reportPeriod}</>}
                        </p>
                    </section>

                    {!enrichmentPending && <DiscoveryRankHistory columns={[{ symbol: row.symbol, entries: history }]} />}
                    {'contenderReason' in row && (
                        <p className={styles.quickPeekMeta}>Contender note: {row.contenderReason}</p>
                    )}
                </div>

                <div className={`${styles.quickPeekFooter} ${discover.drawerFooter}`}>
                    {saveError && <p className={styles.quickPeekError} role="alert">{saveError}</p>}
                    <div className={styles.quickPeekActions}>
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
                                onOpenResearch(row.symbol);
                            }}
                        >
                            Open full research →
                        </button>
                    </div>
                </div>
        </dialog>
    );
}
