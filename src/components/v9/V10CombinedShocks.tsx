'use client';

import { useEffect, useMemo, useState } from 'react';
import { malaysiaDay } from '@/lib/portfolio/account-valuation';
import { neutralShocks, previewShocks, shockPositions } from '@/lib/portfolio/combined-shocks';
import { DIVIDEND_CASH_FLOW_CHANGE_EVENT, DIVIDEND_CASH_FLOW_STORAGE_KEY, loadDividendCashFlowSnapshot } from '@/lib/portfolio/dividend-cashflow-client';
import type { PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import type { PortfolioHoldingsLoadResult } from '@/lib/portfolio/holdings-client';
import { addUtcDays, utcDate } from '@/lib/research/calendar-reviews';
import type { V9QuoteBatchState } from './useV9QuoteBatch';
import { V9PortfolioLoading } from './V9PortfolioLoading';
import portfolio from './v9-portfolio.module.css';
import styles from './v9-workspace.module.css';

const field = 'mt-1 block min-h-11 w-full min-w-0 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2 text-base text-[var(--ink)] disabled:opacity-50';
const number = new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (cents: number) => number.format(cents / 100);

function Comparison({ label, amount }: { label: string; amount: { before: number; after: number } | null }) {
    if (!amount) return <p className="mt-2 text-[var(--muted)]">{label} · Unavailable</p>;
    const loss = amount.before - amount.after;
    return <div className="mt-2 flex flex-wrap justify-between gap-x-3">
        <span>{label}</span>
        <span>{money(amount.before)} → {money(amount.after)}</span>
        <strong className={loss > 0 ? 'text-[var(--down)]' : loss < 0 ? 'text-[var(--up)]' : ''}>
            {loss === 0 ? 'Unchanged' : (loss > 0 ? 'Loss ' : 'Gain ') + money(Math.abs(loss))}
        </strong>
    </div>;
}

export function V10CombinedShocks({ state, holdings, quotes, pricingStatus, pricingPending }: {
    state: PortfolioHoldingsLoadResult | null;
    holdings: readonly PortfolioReconciledHolding[];
    quotes: V9QuoteBatchState['quotes'];
    pricingStatus: string;
    pricingPending: boolean;
}) {
    const [draft, setDraft] = useState(neutralShocks);
    const [saved, setSaved] = useState(loadDividendCashFlowSnapshot);
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const refresh = () => setSaved(loadDividendCashFlowSnapshot());
        const storage = (event: StorageEvent) => {
            if (event.key === null || event.key === DIVIDEND_CASH_FLOW_STORAGE_KEY) refresh();
        };
        const timer = window.setInterval(() => setNow(new Date()), 60_000);
        window.addEventListener('storage', storage);
        window.addEventListener(DIVIDEND_CASH_FLOW_CHANGE_EVENT, refresh);
        return () => {
            window.clearInterval(timer);
            window.removeEventListener('storage', storage);
            window.removeEventListener(DIVIDEND_CASH_FLOW_CHANGE_EVENT, refresh);
        };
    }, []);
    const snapshot = state?.snapshot;
    const today = utcDate(now);
    const localDay = malaysiaDay(now.getTime());
    const data = useMemo(() => snapshot && shockPositions(snapshot, holdings, quotes, saved.snapshot?.events ?? [], today),
        [snapshot, holdings, quotes, saved, today]);
    const result = data && previewShocks(data, draft, localDay);
    const hasUsd = data?.positions.some(row => row.currency === 'USD');
    const input = (key: keyof typeof draft, label: string, disabled = false) =>
        <label className="min-w-0">{label}
            <input className={field} type={key === 'date' ? 'date' : 'text'} disabled={disabled}
                inputMode={key === 'date' || key === 'fx' ? undefined : 'decimal'} max={key === 'date' ? localDay : undefined}
                value={draft[key]} onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
        </label>;

    return <section className={`${styles.card} ${portfolio.panel}`} data-tone="amber" aria-labelledby="combined-shocks-title">
        <div className={styles.sectionHead}>
            <div>
                <h2 id="combined-shocks-title">Combined shocks</h2>
                <p>Test a custom scenario across all accounts. Cash stays out. Nothing is saved and no orders are sent.</p>
            </div>
        </div>
        {!state || (holdings.length > 0 && pricingPending) ? <V9PortfolioLoading message={pricingStatus || 'Loading holdings…'} />
            : !data || !holdings.length || !result ? <p role="status">{'message' in state ? state.message : 'Import holdings in Manage to test shocks.'}</p>
            : <div className="grid min-w-0 gap-3 text-sm wrap-anywhere tabular-nums">
                {pricingStatus && <p role="status">{pricingStatus}</p>}
                <div className="flex flex-wrap gap-2">
                    <button type="button" className={`${styles.segBtn} min-h-11!`} onClick={() =>
                        setDraft({ ...neutralShocks, us: '20', my: '10', cut: '25' })}>Try a downturn</button>
                    <button type="button" className={`${styles.segBtn} min-h-11!`} onClick={() => setDraft(neutralShocks)}>Reset shocks</button>
                </div>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                    {input('us', 'US drop %')}
                    {input('my', 'MY drop %')}
                    <label className="min-w-0">Sector
                        <select className={field} value={draft.sector} onChange={event =>
                            setDraft({ ...draft, sector: event.target.value, extra: event.target.value ? draft.extra : '0' })}>
                            <option value="">None</option>
                            {data.sectors.map(name => <option key={name} value={name}>{name === 'ETF' ? 'Direct ETFs' : name}</option>)}
                        </select>
                    </label>
                    {input('extra', 'Extra drop %', !draft.sector)}
                    {input('cut', 'Dividend cut %')}
                </div>
                <p>Market drops apply first, then the sector drop applies to the remaining value. Sectors come from quotes or US discovery groups. ETFs count as direct holdings. Unclassified positions receive only the market drop.</p>
                {hasUsd && <>
                    <div className="grid gap-3 sm:grid-cols-3">
                        {input('rate', 'Base MYR per USD')}
                        {input('date', 'Base rate date')}
                        {input('fx', 'USD move %')}
                    </div>
                    <p>Optional MYR view. A negative move weakens USD. Only USD amounts are translated, once, after native shocks.</p>
                </>}
                {!saved.snapshot && <p role="status">Income unavailable. {saved.message}</p>}
                {saved.snapshot && !data.positions.some(row => row.income !== null) &&
                    <p role="status">No covered payments. Check saved events in Manage → Dividends &amp; cash.</p>}
                <p className="text-[var(--muted)]">Gross dividends · {today} to {addUtcDays(today, 89)} UTC. Uses saved payments and quantities from {snapshot?.updatedAt.slice(0, 10)}, even without prices. Eligibility unverified. Income stays separate from holdings.</p>
                {data.excluded.length > 0 && <details>
                    <summary>Excluded payments · {data.excluded.length}</summary>
                    {data.excluded.map((reason, index) => <p key={index}>{reason}</p>)}
                </details>}
                {'error' in result ? <p role="status">{result.error}</p> : <>
                    {result.fxError && <p role="status">{result.fxError} Native results only.</p>}
                    {result.combined && <section className={portfolio.scenarioTile} aria-label="Combined MYR" aria-live="polite">
                        <h3>Combined MYR · before → after</h3>
                        <p>{result.combined.stale && 'Stale FX · '}{result.combined.rate.date} · {result.combined.rate.myrPerUsd} → {result.combined.afterRate} MYR per USD</p>
                        <Comparison label="Priced holdings" amount={result.combined.value} />
                        <Comparison label="Covered dividends" amount={result.combined.income} />
                    </section>}
                    <div className="grid gap-3 lg:grid-cols-2">
                        {result.groups.map(group => <section className={portfolio.scenarioTile} key={group.currency} aria-label={group.currency + ' shocks'}>
                            <h3>{group.currency} · before → after</h3>
                            <p>{group.members.filter(row => row.value).length} of {group.members.length} priced · {group.members.filter(row => row.income).length} with dividends</p>
                            <Comparison label="Priced holdings" amount={group.value} />
                            <Comparison label="Covered dividends" amount={group.income} />
                            {result.combined && group.currency === 'USD' && <>
                                <Comparison label="Holdings in MYR" amount={group.myrValue} />
                                <Comparison label="Dividends in MYR" amount={group.myrIncome} />
                            </>}
                            <details className="mt-3">
                                <summary>Position losses · {group.members.length}</summary>
                                {group.members.map(row => <div className="border-t border-[var(--line)] py-3" key={row.accountLabel + ':' + row.listing}>
                                    <b>{row.listing} · {row.accountLabel}</b>
                                    <p>{row.value ? `${row.marketDrop}% market · ${row.sector} · ${row.sectorDrop}% extra` : 'Unpriced · excluded from holdings'}</p>
                                    <Comparison label={group.currency} amount={row.value} />
                                    <Comparison label="Dividends" amount={row.income} />
                                    {result.combined && group.currency === 'USD' && <>
                                        <Comparison label="Holdings in MYR" amount={row.myrValue} />
                                        <Comparison label="Dividends in MYR" amount={row.myrIncome} />
                                    </>}
                                </div>)}
                            </details>
                        </section>)}
                    </div>
                </>}
            </div>}
    </section>;
}
