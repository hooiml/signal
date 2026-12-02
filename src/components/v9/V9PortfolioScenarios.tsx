'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ResearchWatchlistItem } from '@/components/research/ResearchDashboardV2';
import { PortfolioWhatIfSandboxV6 } from '@/components/v6/PortfolioWhatIfSandboxV6';
import type { ResearchThemeV6 } from '@/components/v6/research-v6';
import { buildPortfolioActualSummary, reconcilePortfolioHoldings, type PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import {
    loadPortfolioHoldingsSnapshot,
    PORTFOLIO_HOLDINGS_CHANGE_EVENT,
    PORTFOLIO_HOLDINGS_STORAGE_KEY,
    type PortfolioHoldingsLoadResult,
} from '@/lib/portfolio/holdings-client';
import { researchFactorTaxonomy } from '@/lib/research/factor-exposure';
import { researchFactorIds, type ResearchFactorId, type ResearchRecord } from '@/lib/types/research';
import type { V9QuoteBatchState } from './useV9QuoteBatch';
import styles from './v9-workspace.module.css';

const emptyRecords: readonly ResearchRecord[] = [];
const priceDrops = [10, 20] as const;

const formatMoney = (value: number, currency: string) =>
    new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 2 })
        .format(value === 0 ? 0 : value);

const listingNames = (rows: readonly PortfolioReconciledHolding[]) =>
    [...new Set(rows.map(({ holding }) => `${holding.market} · ${holding.symbol}`))].sort().join(', ') || 'None';

function V9FactorStressScenario({ holdings, recordsAvailable, pricingStatus }: {
    readonly holdings: readonly PortfolioReconciledHolding[];
    readonly recordsAvailable: boolean;
    readonly pricingStatus: string;
}) {
    const [selection, setSelection] = useState<ResearchFactorId | undefined>();
    const [declineInput, setDeclineInput] = useState('10');
    const factors = researchFactorIds.filter(id => holdings.some(row =>
        row.researchRecord?.factorAssumptions.assumptions.some(tag => tag.factor === id)));
    const factor = selection && factors.includes(selection) ? selection : factors[0];
    const decline = declineInput === '' ? NaN : Number(declineInput);
    const validDecline = Number.isFinite(decline) && decline >= 0 && decline <= 100;
    const currencies = [...new Set(holdings.map(row => row.holding.currency))].sort();
    const fieldClass = 'mt-1 block min-h-10 w-full rounded-md border border-[var(--line)] bg-[var(--surface)] px-3 text-[var(--ink)]';

    return (
        <section className={styles.card} aria-labelledby="factor-stress-title">
            <div className={styles.factorHead}>
                <div>
                    <h2 id="factor-stress-title">Factor stress test</h2>
                    <p>Apply the same hypothetical price decline to priced holdings tagged “Benefits when factor rises”.</p>
                </div>
            </div>
            {pricingStatus && <p className={styles.factorEmpty} role="status">{pricingStatus}</p>}
            {factor ? (
                <div className="grid gap-3 text-sm sm:grid-cols-2">
                    <label>Declared factor
                        <select className={fieldClass} value={factor} onChange={event => setSelection(event.target.value as ResearchFactorId)}>
                            {factors.map(id => <option key={id} value={id}>{researchFactorTaxonomy[id].label}</option>)}
                        </select>
                    </label>
                    <label>Assumed price decline (%)
                        <input className={fieldClass} type="number" inputMode="decimal" min="0" max="100" step="any"
                            value={declineInput} onChange={event => setDeclineInput(event.target.value)}
                            aria-invalid={!validDecline} aria-describedby={validDecline ? undefined : 'decline-error'} />
                    </label>
                    {!validDecline && <p id="decline-error" role="status">Enter a decline from 0% to 100%.</p>}
                </div>
            ) : recordsAvailable && (
                <p className={styles.factorEmpty}>{holdings.length ? 'No factors declared for these holdings.' : 'No holdings in the accepted snapshot.'}</p>
            )}
            {recordsAvailable && <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {currencies.map(currency => {
                    const positions = holdings.filter(row => row.holding.currency === currency);
                    const unassessed: PortfolioReconciledHolding[] = [];
                    const included: PortfolioReconciledHolding[] = [];
                    let value = 0;
                    for (const row of positions) {
                        const tag = row.researchRecord?.factorAssumptions.assumptions.find(item => item.factor === factor);
                        if (!tag) unassessed.push(row);
                        else if (tag.direction === 'benefits-when-rises' && row.marketValue !== null) {
                            included.push(row);
                            value += row.marketValue;
                        }
                    }
                    return (
                        <section key={currency} aria-label={`${currency} factor scenario`} className="min-w-0 rounded-lg border border-[var(--line)] p-3">
                            <div className={styles.factorGroupHead}><h3>{currency}</h3></div>
                            <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-2 text-sm [&>dd]:wrap-anywhere [&>dd]:text-right">
                                {factor && <>
                                    <dt>Included listings</dt><dd>{listingNames(included)}</dd>
                                    <dt>Included value</dt><dd>{included.length ? formatMoney(value, currency) : 'Unavailable'}</dd>
                                    <dt>Assumed decline</dt><dd>{validDecline ? `${decline}%` : 'Unavailable'}</dd>
                                    <dt>Illustrated loss</dt><dd className="font-semibold tabular-nums">{included.length && validDecline ? formatMoney(value * decline / 100, currency) : 'Unavailable'}</dd>
                                </>}
                                <dt>Missing prices</dt><dd>{listingNames(positions.filter(row => row.marketValue === null))}</dd>
                                <dt>Unassessed holdings</dt><dd>{listingNames(unassessed)}</dd>
                            </dl>
                        </section>
                    );
                })}
            </div>}
        </section>
    );
}

export function V9PortfolioScenarios({ records, items, quoteBatch, theme }: {
    readonly records: readonly ResearchRecord[] | null;
    readonly items: readonly ResearchWatchlistItem[];
    readonly quoteBatch: V9QuoteBatchState;
    readonly theme: ResearchThemeV6;
}) {
    const [holdingsState, setHoldingsState] = useState<PortfolioHoldingsLoadResult | null>(null);

    useEffect(() => {
        const refresh = () => setHoldingsState(loadPortfolioHoldingsSnapshot());
        const onStorage = (event: StorageEvent) => {
            if (event.key === PORTFOLIO_HOLDINGS_STORAGE_KEY || event.key === null) refresh();
        };
        const timer = window.setTimeout(refresh, 0);
        window.addEventListener(PORTFOLIO_HOLDINGS_CHANGE_EVENT, refresh);
        window.addEventListener('storage', onStorage);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener(PORTFOLIO_HOLDINGS_CHANGE_EVENT, refresh);
            window.removeEventListener('storage', onStorage);
        };
    }, []);

    const snapshot = holdingsState?.status === 'ready' ? holdingsState.snapshot : null;
    const savedRecords = records ?? emptyRecords;
    const quotes = quoteBatch.quotes;
    const holdings = useMemo(() => snapshot ? reconcilePortfolioHoldings(snapshot, savedRecords, quotes) : [],
        [snapshot, savedRecords, quotes]);
    const stressGroups = useMemo(() => {
        if (!snapshot) return [];
        return buildPortfolioActualSummary(snapshot, holdings)
            .flatMap((summary) => {
                const count = holdings.filter((row) => row.holding.currency === summary.currency).length;
                return count > 0 ? [{ ...summary, count }] : [];
            });
    }, [snapshot, holdings]);

    const pricingStatus = records === null
        ? 'Saved research matches are currently unavailable.'
        : quoteBatch.status === 'loading' ? 'Loading live prices…'
            : quoteBatch.status === 'error' ? quoteBatch.error : '';

    return (
        <div className="grid min-w-0 gap-[18px] [&>section]:mt-0">
            <PortfolioWhatIfSandboxV6 records={savedRecords} items={items} holdingsState={holdingsState} theme={theme} />
            {snapshot && <V9FactorStressScenario holdings={holdings} recordsAvailable={records !== null} pricingStatus={pricingStatus} />}
            {snapshot && (
                <section className={styles.card} aria-labelledby="v9-portfolio-stress-title" data-testid="v9-portfolio-stress">
                    <div className={styles.sectionHead}>
                        <div>
                            <h2 id="v9-portfolio-stress-title">Portfolio stress scenarios</h2>
                            <p>Illustrative price drops on priced holdings. Each currency is shown separately and cash is excluded.</p>
                        </div>
                    </div>
                    {pricingStatus && <p className={styles.factorEmpty} role="status">{pricingStatus}</p>}
                    {stressGroups.length === 0 ? (
                        <p className={styles.factorEmpty}>The accepted snapshot contains no holdings to stress.</p>
                    ) : (
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            {stressGroups.map(({ currency, count, missingMarketValues, knownMarketValue }) => {
                                const priced = count - missingMarketValues;
                                return (
                                    <section key={currency} aria-labelledby={`v9-portfolio-stress-${currency}`} className="min-w-0 rounded-lg border border-[var(--line)] p-3">
                                        <div className={styles.factorGroupHead}>
                                            <h3 id={`v9-portfolio-stress-${currency}`}>{currency}</h3>
                                            <p>{priced} of {count} holdings priced · {missingMarketValues} missing</p>
                                        </div>
                                        <dl className="mt-3 space-y-2 text-sm">
                                            <div className="flex flex-wrap justify-between gap-x-2">
                                                <dt>Priced value</dt>
                                                <dd className="font-mono font-semibold tabular-nums">{priced ? formatMoney(knownMarketValue, currency) : 'Unavailable'}</dd>
                                            </div>
                                            {priceDrops.map((drop) => (
                                                <div key={drop} className="flex flex-wrap justify-between gap-x-2">
                                                    <dt>−{drop}% price impact</dt>
                                                    <dd className="font-mono font-semibold tabular-nums">
                                                        {priced ? formatMoney(Number((-knownMarketValue * drop / 100).toFixed(2)), currency) : 'Unavailable'}
                                                    </dd>
                                                </div>
                                            ))}
                                        </dl>
                                    </section>
                                );
                            })}
                        </div>
                    )}
                </section>
            )}
        </div>
    );
}
