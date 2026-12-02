'use client';

import { useEffect, useId, useRef } from 'react';
import { formatDiscoveryBadges } from '@/lib/research/discover-v9';
import type { DiscoveryContender, DiscoveryRankHistoryEntry, QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { DiscoveryRankHistory } from './DiscoveryRankHistory';
import { QualityCoverage } from './DiscoveryQualityCoverage';
import { discoveryTrendText, earningsTimingText, hasDiscoveryTrend, signedPercent } from './discovery-evidence-text';
import styles from './v9-workspace.module.css';

function TrendStat({ label, value, available }: { label: string; value: number; available?: boolean }) {
    const direction = hasDiscoveryTrend(value, available) && value !== 0 ? (value < 0 ? 'down' : 'up') : undefined;
    return <div><small>{label}</small><strong data-direction={direction}>{discoveryTrendText(value, available)}</strong></div>;
}

export function V9DiscoverQuickPeekDrawer({
    row,
    history,
    isSaved,
    saving,
    saveError,
    canSave,
    onClose,
    onOpenResearch,
    onSaveToWatchlist,
}: {
    readonly row: QualityDiscoveryResult | DiscoveryContender | null;
    readonly history: readonly DiscoveryRankHistoryEntry[];
    readonly isSaved: boolean;
    readonly saving: boolean;
    readonly saveError: string;
    readonly canSave: boolean;
    readonly onClose: () => void;
    readonly onOpenResearch: (symbol: string) => void;
    readonly onSaveToWatchlist?: (symbol: string, name: string) => void;
}) {
    const titleId = useId();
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
    const valuationMetrics = [
        { label: 'Guardrail', value: row.valuation.guardrail },
        { label: 'P/E Ratio', value: row.valuation.priceEarnings === null ? 'Unavailable' : `${row.valuation.priceEarnings.toFixed(1)}×` },
        { label: 'P/S Ratio', value: row.valuation.priceSales === null ? 'Unavailable' : `${row.valuation.priceSales.toFixed(1)}×` },
        { label: 'FCF Yield', value: row.valuation.freeCashFlowYieldPercent === null ? 'Unavailable' : `${row.valuation.freeCashFlowYieldPercent.toFixed(1)}%` },
    ];

    return (
        <dialog
            ref={dialogRef}
            className={styles.quickPeekDrawer}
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
                            <p className={styles.quickPeekMeta}>{row.sector} · {row.category}</p>
                        </div>
                        <button
                            autoFocus
                            type="button"
                            className={styles.quickPeekClose}
                            aria-label="Close quick peek"
                            onClick={onClose}
                        >
                            ✕
                        </button>
                    </div>

                    <div className={styles.quickPeekPriceCard}>
                        <div>
                            <small>Last price</small>
                            <div className={styles.quickPeekPrice}>${row.price.toFixed(2)}</div>
                        </div>
                        <div className={styles.quickPeekTrendStats}>
                            <TrendStat label="3M trend" value={row.momentum3MonthPercent} available={row.momentum3MonthAvailable} />
                            <TrendStat label="6M trend" value={row.momentum6MonthPercent} available={row.momentum6MonthAvailable} />
                            <div>
                                <small>vs 50D avg</small>
                                <strong>{signedPercent(row.distanceFromMa50Percent)}</strong>
                            </div>
                        </div>
                    </div>

                    <section className={styles.quickPeekSection} aria-label="Score and quality breakdown">
                        <h3>Score &amp; Quality Breakdown</h3>
                        <div className={styles.quickPeekStatGrid}>
                            <div>
                                <small>Discovery score</small>
                                <strong>{row.discoveryScore}</strong>
                            </div>
                            <div>
                                <small>Trend score</small>
                                <strong>{row.trendScore}</strong>
                            </div>
                            <div>
                                <small>Quality score</small>
                                <strong>{row.qualityScore ?? 'Unavailable'}</strong>
                            </div>
                            <div>
                                <small>Risk profile</small>
                                <strong style={{ textTransform: 'capitalize' }}>{row.risk} ({row.riskScore})</strong>
                            </div>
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
                        {row.flags.length > 0 && (
                            <p className={styles.quickPeekFlags}>Flags: {row.flags.join(' · ')}</p>
                        )}
                    </section>

                    <section className={styles.quickPeekSection} aria-label="Valuation context">
                        <h3>Valuation Guardrail</h3>
                        {row.valuation.secShare && <p>SEC outstanding shares reported {row.valuation.secShare.reportingDate} · {row.valuation.secShare.namespace}:{row.valuation.secShare.concept}</p>}
                        <div className={styles.quickPeekStatGrid}>
                            {valuationMetrics.map(item => (
                                <div key={item.label}>
                                    <small>{item.label}</small>
                                    <strong style={{ textTransform: 'capitalize' }}>{item.value}</strong>
                                </div>
                            ))}
                        </div>
                    </section>

                    <section className={styles.quickPeekSection} aria-label="Catalyst date">
                        <h3>Upcoming Catalyst</h3>
                        {row.catalyst ? (
                            <p className={styles.quickPeekCatalyst}>
                                <strong>Earnings · {row.catalyst.date}</strong> · {earningsTimingText(row.catalyst.timing)}
                                <span>Unconfirmed · {row.catalyst.source}</span>
                            </p>
                        ) : (
                            <p className={styles.quickPeekMeta}>No upcoming earnings date supplied.</p>
                        )}
                    </section>

                    <DiscoveryRankHistory columns={[{ symbol: row.symbol, entries: history }]} />
                    {'contenderReason' in row && (
                        <p className={styles.quickPeekMeta}>Contender note: {row.contenderReason}</p>
                    )}
                </div>

                <div className={styles.quickPeekFooter}>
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
