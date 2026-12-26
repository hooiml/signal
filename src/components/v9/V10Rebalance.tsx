'use client';

import { useMemo, useState } from 'react';
import type { PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import type { PortfolioHoldingsLoadResult } from '@/lib/portfolio/holdings-client';
import { previewRebalance, rebalanceGroups, type RebalanceDraft } from '@/lib/portfolio/rebalance';
import { formatResearchPrice } from '@/lib/research/price-format';
import { V9PortfolioLoading } from './V9PortfolioLoading';
import portfolio from './v9-portfolio.module.css';
import styles from './v9-workspace.module.css';

const field = 'mt-1 block min-h-11 w-full min-w-0 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 text-base text-[var(--ink)] disabled:opacity-50';
const percent = (value: number | null) => value === null ? '—' : `${value}%`;
const legCash = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 10, signDisplay: 'exceptZero' });
const points = (value: number | null) => value === null ? '—' : `${value > 0 ? '+' : ''}${value} pp`;

function RebalanceBook({ group }: { readonly group: ReturnType<typeof rebalanceGroups>[number] }) {
    const [drafts, setDrafts] = useState<RebalanceDraft>({});
    const { summary, currency, book } = group;
    const preview = useMemo(() => previewRebalance(group, drafts), [group, drafts]);
    const update = (id: string, key: 'quantity' | 'target', value: string) =>
        setDrafts(previous => ({ ...previous, [id]: { ...previous[id], [key]: value } }));
    const amount = (value: number | null, signed = false) => value === null ? '—'
        : `${signed && value > 0 ? '+' : ''}${formatResearchPrice(value, currency)}`;

    return <>
        <div className="flex flex-wrap items-center justify-between gap-2">
            <p>{preview.rows.length - summary.missingMarketValues} of {preview.rows.length} holdings priced</p>
            <button type="button" className={`${styles.segBtn} min-h-11!`} onClick={() => setDrafts({})}>Reset preview</button>
        </div>
        {!preview.complete && <p role="status" className={styles.factorEmpty}>
            {summary.missingMarketValues ? 'Partial coverage. Only priced holdings can change.' : 'Account value must be positive.'}
            {' '}Weights, targets and drift are unavailable.
        </p>}
        <div className={portfolio.scenarioTile} aria-live="polite">
            <dl className="grid gap-2 sm:grid-cols-3 [&_dd]:font-semibold [&_dt]:text-[var(--muted)]">
                <div><dt>Cash before</dt><dd>{amount(summary.cashBalance)}</dd></div>
                <div><dt>Net cash change</dt><dd>{amount(preview.cashDelta, true)}</dd></div>
                <div><dt>Cash after</dt><dd>{amount(preview.cashAfter)}</dd></div>
            </dl>
            {!book.cashBalances.length && <p className="mt-2">No imported cash balance. Starting cash is zero for this preview.</p>}
            {preview.cashAfter !== null && preview.cashAfter < 0 && <p className="mt-2 font-semibold text-[var(--down)]">
                Cash shortfall of {amount(-preview.cashAfter)}. No funding added.
            </p>}
            {preview.error && <p className="mt-2 font-semibold text-[var(--down)]">{preview.error} Preview paused.</p>}
        </div>
        <p className="text-[var(--muted)]">Enter a target to calculate shares, or set final shares to override it. Blank rows stay unchanged.
            Weights include cash. Drift is weight minus target in percentage points.</p>
        <div className="grid gap-3 lg:grid-cols-2">
            {preview.rows.map(row => {
                const { id, holding, currentPrice } = row;
                const tradable = currentPrice !== null && currentPrice > 0;
                const draft = drafts[id];
                return <section key={id} className={portfolio.scenarioTile} aria-label={id}>
                    <div className="flex flex-wrap items-center justify-between gap-1">
                        <h3 className="font-semibold">{holding.symbol} · {holding.market}</h3>
                        <span>{currentPrice === null ? 'No matching price' : currentPrice === 0 ? 'Zero price · fixed' : `${currentPrice} ${currency}`}</span>
                    </div>
                    <div className="my-3 grid grid-cols-2 gap-2">
                        <label>Final shares
                            <input type="text" inputMode="decimal" className={field} disabled={!tradable}
                                placeholder={String(row.afterQuantity ?? holding.quantity)} value={draft?.quantity ?? ''}
                                onChange={event => update(id, 'quantity', event.target.value)} />
                        </label>
                        <label>Target %
                            <input type="text" inputMode="decimal" className={field} disabled={!tradable || !preview.complete}
                                placeholder="Optional" value={draft?.target ?? ''} onChange={event => update(id, 'target', event.target.value)} />
                        </label>
                    </div>
                    <dl>
                        <div className={portfolio.stressReadout}><dt>Shares</dt><dd>{holding.quantity} → {row.afterQuantity ?? '—'}</dd></div>
                        <div className={portfolio.stressReadout}><dt>Weight</dt><dd>{percent(row.weight)} → {percent(row.afterWeight)}</dd></div>
                        {row.target !== null && !preview.error && <div className={portfolio.stressReadout}>
                            <dt>Drift</dt><dd>{points(row.beforeDrift)} → {points(row.afterDrift)}</dd>
                        </div>}
                        <div className={portfolio.stressReadout}><dt>Cash change</dt><dd>{row.cashDelta === null ? '—' : `${legCash.format(row.cashDelta)} ${currency}`}</dd></div>
                    </dl>
                </section>;
            })}
        </div>
    </>;
}

export function V10Rebalance({ state, holdings, pricingPending, pricingStatus }: {
    readonly state: PortfolioHoldingsLoadResult | null;
    readonly holdings: readonly PortfolioReconciledHolding[];
    readonly pricingPending: boolean;
    readonly pricingStatus: string;
}) {
    const [selection, setSelection] = useState('');
    const groups = useMemo(() => state?.snapshot ? rebalanceGroups(state.snapshot, holdings) : [], [state, holdings]);
    const group = groups.find(item => item.key === selection) ?? groups[0];
    return <section aria-labelledby="rebalance-title" className={`${styles.card} ${portfolio.panel}`} data-tone="amber">
        <div className={styles.sectionHead}>
            <div>
                <h2 id="rebalance-title">Rebalance preview</h2>
                <p>Compare current and proposed holdings at matching watchlist quotes. No orders, fees or currency conversion.</p>
            </div>
        </div>
        <div className="grid min-w-0 gap-3 text-sm wrap-anywhere tabular-nums">
            {!state || (group && pricingPending) ? <V9PortfolioLoading message={!state ? 'Loading holdings…' : pricingStatus} />
                : !group ? <p role="status">{'message' in state ? state.message : 'Import holdings in Manage to preview a rebalance.'}</p>
                : <>
                    {pricingStatus && <p role="status">{pricingStatus}</p>}
                    <label className="min-w-0">Account and currency
                        <select className={field} value={group.key} onChange={event => setSelection(event.target.value)}>
                            {groups.map(item => <option key={item.key} value={item.key}>{item.accountLabel} · {item.currency}</option>)}
                        </select>
                    </label>
                    <p className="text-[var(--muted)]">Switching accounts, currencies or views clears this preview.</p>
                    <RebalanceBook key={group.key} group={group} />
                </>}
        </div>
    </section>;
}
