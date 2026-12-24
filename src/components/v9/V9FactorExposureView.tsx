'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { reconcilePortfolioHoldings } from '@/lib/portfolio/holdings';
import {
    loadPortfolioHoldingsSnapshot,
    PORTFOLIO_HOLDINGS_CHANGE_EVENT,
    type PortfolioHoldingsLoadResult,
} from '@/lib/portfolio/holdings-client';
import {
    buildPortfolioFactorExposure,
    researchFactorDirectionLabels,
    researchFactorMaterialityLabels,
    researchFactorTaxonomy,
    type PortfolioFactorGroup,
} from '@/lib/research/factor-exposure';
import { researchFactorIds, type ResearchFactorDirection, type ResearchFactorId, type ResearchMarket, type ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import type { V9QuoteBatchStatus } from './useV9QuoteBatch';
import styles from './v9-workspace.module.css';
import portfolio from './v9-portfolio.module.css';
import { V9PortfolioLoading } from './V9PortfolioLoading';
import type { HoldingsResearchReadinessContext } from './V9HoldingsResearchReadiness';

const directionShort = (direction: ResearchFactorDirection): string =>
    direction === 'benefits-when-rises' ? 'Benefits' : direction === 'harmed-when-rises' ? 'Harmed' : 'Mixed';

const directionTone = (direction: ResearchFactorDirection): 'up' | 'down' | 'neutral' =>
    direction === 'benefits-when-rises' ? 'up' : direction === 'harmed-when-rises' ? 'down' : 'neutral';

const formatMoney = (value: number, currency: string): string =>
    new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);

export function V9FactorExposureView({
    records,
    recordsStatus,
    quotes,
    quoteStatus,
    manageHref,
    stressHref,
    onOpenStock,
}: {
    readonly records: readonly ResearchRecord[] | null;
    readonly recordsStatus: HoldingsResearchReadinessContext['recordsStatus'];
    readonly quotes?: ReadonlyMap<string, ResearchSnapshot['quote']>;
    readonly quoteStatus?: V9QuoteBatchStatus;
    readonly manageHref: string;
    readonly stressHref?: string;
    readonly onOpenStock: (symbol: string, market: ResearchMarket) => void;
}) {
    const [materialityFilter, setMaterialityFilter] = useState<'all' | 'high'>('all');
    const [selectedCell, setSelectedCell] = useState<{
        readonly account: string;
        readonly symbol: string;
        readonly factor: ResearchFactorId;
    } | null>(null);
    const cellTrigger = useRef<HTMLButtonElement>(null);

    const [loaded, setLoaded] = useState<PortfolioHoldingsLoadResult | null>(null);

    useEffect(() => {
        const refresh = () => setLoaded(loadPortfolioHoldingsSnapshot());
        const timer = window.setTimeout(refresh, 0);
        window.addEventListener('storage', refresh);
        window.addEventListener(PORTFOLIO_HOLDINGS_CHANGE_EVENT, refresh);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('storage', refresh);
            window.removeEventListener(PORTFOLIO_HOLDINGS_CHANGE_EVENT, refresh);
        };
    }, []);

    const groups = useMemo<readonly PortfolioFactorGroup[]>(() => {
        if (!loaded || loaded.status !== 'ready') return [];
        const reconciled = reconcilePortfolioHoldings(loaded.snapshot, records ?? [], quotes);
        return buildPortfolioFactorExposure(reconciled);
    }, [loaded, quotes, records]);

    if (!loaded || (loaded.status === 'ready' && recordsStatus === 'loading')) {
        return (
            <section className={`${styles.card} ${portfolio.panel}`} data-tone="indigo" aria-label="Portfolio factor exposure" data-testid="v9-factor-exposure">
                <div className={styles.factorHead}><h2>Factor exposure</h2></div>
                <V9PortfolioLoading message={loaded ? 'Loading saved factor assumptions…' : 'Loading local holdings snapshot…'} layout="matrix" />
            </section>
        );
    }

    if (loaded.status === 'empty') {
        return (
            <section className={styles.card} aria-label="Portfolio factor exposure" data-testid="v9-factor-exposure">
                <div className={styles.sectionHead}>
                    <div>
                        <h2>Factor exposure</h2>
                        <p>See your saved factors by account and currency.</p>
                    </div>
                </div>
                <p className={styles.factorEmpty}>
                    Import holdings to match them with your saved research.
                </p>
                <div style={{ marginTop: 12 }}>
                    <Link className={styles.primaryBtn} href={manageHref}>Import holdings →</Link>
                </div>
            </section>
        );
    }

    if (loaded.status !== 'ready') {
        return (
            <section className={styles.card} aria-label="Portfolio factor exposure" data-testid="v9-factor-exposure">
                <div className={styles.sectionHead}>
                    <div>
                        <h2>Factor exposure</h2>
                        <p>Local holdings snapshot could not be read.</p>
                    </div>
                </div>
                <p role="alert" className={styles.factorEmpty}>{loaded.message}</p>
            </section>
        );
    }

    const declaredFactors = new Set(groups.flatMap(group => group.factors));
    const assessedPositions = groups.reduce((total, group) => total + group.rows.length - group.unmatchedCount - group.noAssumptionCount, 0);
    const anyDeclaredFactors = declaredFactors.size > 0;

    return (
        <section className={`${styles.card} ${portfolio.panel}`} data-tone="indigo" aria-label="Portfolio factor exposure" data-testid="v9-factor-exposure">
            <div className={styles.factorHead}>
                <div>
                    <h2>Factor exposure</h2>
                    <p>
                        Uses your saved assumptions for exact market and symbol matches. Accounts and currencies stay separate.
                        {quoteStatus === 'loading' ? ' · Loading live prices…' : ''}
                    </p>
                </div>
                {stressHref && <Link className={styles.ghostBtn} href={stressHref}>Open factor stress</Link>}
                {anyDeclaredFactors && (
                    <div className={styles.segWrap} role="group" aria-label="Materiality filter">
                        <button
                            type="button"
                            className={styles.segBtn}
                            aria-pressed={materialityFilter === 'all'}
                            onClick={() => setMaterialityFilter('all')}
                        >
                            All levels
                        </button>
                        <button
                            type="button"
                            className={styles.segBtn}
                            aria-pressed={materialityFilter === 'high'}
                            onClick={() => setMaterialityFilter('high')}
                        >
                            High materiality
                        </button>
                    </div>
                )}
            </div>

            {records !== null && (
                <div className={portfolio.factorCoverage} role="group" aria-label="Factor assessment coverage">
                    {materialityFilter === 'high' && <span>Across all levels</span>}
                    <span><b>{assessedPositions} of {loaded.snapshot.holdings.length}</b> {loaded.snapshot.holdings.length === 1 ? 'position has' : 'positions have'} factors</span>
                    <span><b>{declaredFactors.size}</b> {declaredFactors.size === 1 ? 'factor' : 'factors'} used</span>
                </div>
            )}
            {!anyDeclaredFactors ? (
                <div className={styles.factorTaxonomyEmpty}>
                    {records === null ? <p className={styles.factorEmpty} role="status">Factor assumptions are unavailable until saved research loads.</p> : <p className={styles.factorEmpty}>
                        Your local holdings snapshot has {loaded.snapshot.holdings.length} {loaded.snapshot.holdings.length === 1 ? 'holding' : 'holdings'}, but none of their matched saved research records have declared factor assumptions yet.
                    </p>}
                    <div className={`${styles.factorTaxonomyGrid} ${portfolio.taxonomy}`} aria-label="Supported 10-factor taxonomy">
                        {researchFactorIds.map(factorId => (
                            <div key={factorId} className={styles.factorTaxonomyItem}>
                                <strong>{researchFactorTaxonomy[factorId].label}</strong>
                                <span>{researchFactorTaxonomy[factorId].description}</span>
                            </div>
                        ))}
                    </div>
                </div>
            ) : (
                <div className={styles.factorGroups}>
                    {groups.map(group => {
                        const visibleFactors = group.factors.filter(factor =>
                            materialityFilter === 'all'
                            || group.rows.some(row => row.cells[factor]?.assumption.materiality === 'high'),
                        );
                        const activeDetail = selectedCell && selectedCell.account === `${group.accountLabel}:${group.currency}`
                            ? group.rows.find(row => row.holding.symbol === selectedCell.symbol)?.cells[selectedCell.factor] ?? null
                            : null;
                        const valueWeighted = group.knownValue > 0;

                        return (
                            <article key={`${group.accountLabel}:${group.currency}`} className={`${styles.factorGroup} ${portfolio.factorGroup}`}>
                                <div className={styles.factorGroupHead}>
                                    <div>
                                        <h3>{group.accountLabel} · {group.currency}</h3>
                                        <p>
                                            {group.rows.length} {group.rows.length === 1 ? 'holding' : 'holdings'}
                                            {valueWeighted ? ` · ${formatMoney(group.knownValue, group.currency)} priced · By value` : ' · By count'}
                                            {group.unmatchedCount > 0 ? ` · ${group.unmatchedCount} unmatched` : ''}
                                            {group.noAssumptionCount > 0 ? ` · ${group.noAssumptionCount} without factors` : ''}
                                            {group.missingPriceCount > 0 ? ` · ${group.missingPriceCount} without a live price` : ''}
                                        </p>
                                    </div>
                                </div>

                                {visibleFactors.length === 0 ? (
                                    <p className={styles.factorEmpty}>No {materialityFilter === 'high' ? 'high-materiality ' : ''}factor assumptions declared in this account.</p>
                                ) : (
                                    <>
                                        <div className={styles.factorSummaryBars} aria-label={`${group.accountLabel} factor concentration`}>
                                            {visibleFactors.map(factor => {
                                                const matchingCells = group.rows.flatMap(row => {
                                                    const cell = row.cells[factor];
                                                    if (!cell) return [];
                                                    if (materialityFilter === 'high' && cell.assumption.materiality !== 'high') return [];
                                                    return [cell];
                                                });
                                                const benefits = matchingCells.filter(c => c.assumption.direction === 'benefits-when-rises');
                                                const harmed = matchingCells.filter(c => c.assumption.direction === 'harmed-when-rises');
                                                const mixed = matchingCells.filter(c => c.assumption.direction === 'mixed');

                                                if (valueWeighted) {
                                                    const sumVal = (cells: typeof matchingCells) => cells.reduce((sum, cell) => sum + (cell.marketValue ?? 0), 0);
                                                    const benefitsVal = sumVal(benefits);
                                                    const harmedVal = sumVal(harmed);
                                                    const mixedVal = sumVal(mixed);
                                                    const coveredVal = benefitsVal + harmedVal + mixedVal;
                                                    const pct = (val: number) => Math.round((val / group.knownValue) * 100);
                                                    return (
                                                        <div key={factor} className={styles.factorBarRow}>
                                                            <div className={styles.factorBarLabel}>
                                                                <strong>{researchFactorTaxonomy[factor].label}</strong>
                                                                <span>
                                                                    {pct(coveredVal)}% of priced value · {matchingCells.length}/{group.rows.length} holdings
                                                                    {benefitsVal > 0 ? ` · ${pct(benefitsVal)}% benefits` : ''}
                                                                    {harmedVal > 0 ? ` · ${pct(harmedVal)}% harmed` : ''}
                                                                    {mixedVal > 0 ? ` · ${pct(mixedVal)}% mixed` : ''}
                                                                </span>
                                                            </div>
                                                            <div className={styles.factorBarTrack} aria-hidden="true">
                                                                {benefitsVal > 0 && <span className={styles.factorSegUp} style={{ width: `${(benefitsVal / group.knownValue) * 100}%` }} />}
                                                                {mixedVal > 0 && <span className={styles.factorSegMixed} style={{ width: `${(mixedVal / group.knownValue) * 100}%` }} />}
                                                                {harmedVal > 0 && <span className={styles.factorSegDown} style={{ width: `${(harmedVal / group.knownValue) * 100}%` }} />}
                                                            </div>
                                                        </div>
                                                    );
                                                }

                                                const total = Math.max(1, group.rows.length);
                                                return (
                                                    <div key={factor} className={styles.factorBarRow}>
                                                        <div className={styles.factorBarLabel}>
                                                            <strong>{researchFactorTaxonomy[factor].label}</strong>
                                                            <span>
                                                                {matchingCells.length}/{group.rows.length} holdings
                                                                {benefits.length > 0 ? ` · ${benefits.length} benefits` : ''}
                                                                {harmed.length > 0 ? ` · ${harmed.length} harmed` : ''}
                                                                {mixed.length > 0 ? ` · ${mixed.length} mixed` : ''}
                                                            </span>
                                                        </div>
                                                        <div className={styles.factorBarTrack} aria-hidden="true">
                                                            {benefits.length > 0 && <span className={styles.factorSegUp} style={{ width: `${(benefits.length / total) * 100}%` }} />}
                                                            {mixed.length > 0 && <span className={styles.factorSegMixed} style={{ width: `${(mixed.length / total) * 100}%` }} />}
                                                            {harmed.length > 0 && <span className={styles.factorSegDown} style={{ width: `${(harmed.length / total) * 100}%` }} />}
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>

                                        <div className={styles.factorTableScroll} tabIndex={0} role="region" aria-label={`Scroll factor matrix for ${group.accountLabel} ${group.currency}`}>
                                            <table className={styles.factorTable} aria-label={`Factor matrix for ${group.accountLabel} ${group.currency}`}>
                                                <thead>
                                                    <tr>
                                                        <th scope="col">Holding</th>
                                                        {visibleFactors.map(factor => (
                                                            <th scope="col" key={factor}>{researchFactorTaxonomy[factor].label}</th>
                                                        ))}
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {group.rows.map(row => (
                                                        <tr key={`${row.holding.market}:${row.holding.symbol}`}>
                                                            <th scope="row">
                                                                {row.matched ? (
                                                                    <button
                                                                        type="button"
                                                                        className={styles.textLink}
                                                                        onClick={() => onOpenStock(row.holding.symbol, row.holding.market)}
                                                                    >
                                                                        {row.holding.symbol}
                                                                    </button>
                                                                ) : (
                                                                    <span>{row.holding.symbol}</span>
                                                                )}
                                                                <small>{row.holding.market}{!row.matched ? ' · Unmatched' : ''}</small>
                                                            </th>
                                                            {visibleFactors.map(factor => {
                                                                const cell = row.cells[factor];
                                                                if (!cell || (materialityFilter === 'high' && cell.assumption.materiality !== 'high')) {
                                                                    return (
                                                                        <td key={factor} className={styles.factorDash}>
                                                                            <span aria-hidden="true">—</span>
                                                                            <span className={styles.visuallyHidden}>{cell ? 'Below selected materiality' : 'No assessment'}</span>
                                                                        </td>
                                                                    );
                                                                }
                                                                const isSelected = selectedCell?.account === `${group.accountLabel}:${group.currency}`
                                                                    && selectedCell.symbol === row.holding.symbol
                                                                    && selectedCell.factor === factor;
                                                                return (
                                                                    <td key={factor}>
                                                                        <button
                                                                            type="button"
                                                                            className={styles.factorCellBtn}
                                                                            data-tone={directionTone(cell.assumption.direction)}
                                                                            aria-label={`${row.holding.symbol}, ${researchFactorTaxonomy[factor].label}, ${researchFactorDirectionLabels[cell.assumption.direction]}, ${researchFactorMaterialityLabels[cell.assumption.materiality]} materiality`}
                                                                            aria-pressed={isSelected}
                                                                            onClick={event => {
                                                                                cellTrigger.current = event.currentTarget;
                                                                                setSelectedCell(isSelected ? null : {
                                                                                    account: `${group.accountLabel}:${group.currency}`,
                                                                                    symbol: row.holding.symbol,
                                                                                    factor,
                                                                                });
                                                                            }}
                                                                        >
                                                                            <b>{directionShort(cell.assumption.direction)}</b>
                                                                            <small>{researchFactorMaterialityLabels[cell.assumption.materiality]}</small>
                                                                        </button>
                                                                    </td>
                                                                );
                                                            })}
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>

                                        {activeDetail && selectedCell && (
                                            <div className={styles.factorDetailBar} role="status" data-testid="v9-factor-detail">
                                                <div>
                                                    <strong>
                                                        {selectedCell.symbol} · {researchFactorTaxonomy[selectedCell.factor].label}
                                                    </strong>
                                                    <span>
                                                        {researchFactorDirectionLabels[activeDetail.assumption.direction]} · {researchFactorMaterialityLabels[activeDetail.assumption.materiality]} materiality · Dated {activeDetail.assumption.evidenceDate}
                                                        {activeDetail.marketValue !== null ? ` · Market value ${formatMoney(activeDetail.marketValue, group.currency)}` : ''}
                                                    </span>
                                                    {activeDetail.assumption.evidenceNote && <p>{activeDetail.assumption.evidenceNote}</p>}
                                                </div>
                                                <button type="button" className={styles.ghostBtn} onClick={() => {
                                                    setSelectedCell(null);
                                                    cellTrigger.current?.focus();
                                                }}>
                                                    Close detail
                                                </button>
                                            </div>
                                        )}
                                    </>
                                )}
                            </article>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
