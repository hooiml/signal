'use client';

import { useEffect, useMemo, useState } from 'react';
import type { ResearchWatchlistItem } from '@/components/research/ResearchDashboardV2';
import { PortfolioWhatIfSandboxV6 } from '@/components/v6/PortfolioWhatIfSandboxV6';
import type { ResearchThemeV6 } from '@/components/v6/research-v6';
import { buildPortfolioActualSummary, reconcilePortfolioHoldings } from '@/lib/portfolio/holdings';
import {
    loadPortfolioHoldingsSnapshot,
    PORTFOLIO_HOLDINGS_CHANGE_EVENT,
    PORTFOLIO_HOLDINGS_STORAGE_KEY,
    type PortfolioHoldingsLoadResult,
} from '@/lib/portfolio/holdings-client';
import type { ResearchRecord } from '@/lib/types/research';
import type { V9QuoteBatchState } from './useV9QuoteBatch';
import styles from './v9-workspace.module.css';

const emptyRecords: readonly ResearchRecord[] = [];
const priceDrops = [10, 20] as const;

const formatMoney = (value: number, currency: string) =>
    new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 2 })
        .format(value === 0 ? 0 : value);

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
    const stressGroups = useMemo(() => {
        if (!snapshot) return [];
        const holdings = reconcilePortfolioHoldings(snapshot, savedRecords, quotes);
        return buildPortfolioActualSummary(snapshot, holdings)
            .flatMap((summary) => {
                const count = holdings.filter((row) => row.holding.currency === summary.currency).length;
                return count > 0 ? [{ ...summary, count }] : [];
            });
    }, [snapshot, savedRecords, quotes]);

    const pricingStatus = records === null
        ? 'Saved research matches are currently unavailable.'
        : quoteBatch.status === 'loading' ? 'Loading live prices…'
            : quoteBatch.status === 'error' ? quoteBatch.error : '';

    return (
        <div className="grid min-w-0 gap-[18px] [&>section]:mt-0">
            <PortfolioWhatIfSandboxV6 records={savedRecords} items={items} holdingsState={holdingsState} theme={theme} />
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
