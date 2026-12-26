'use client';

import { useMemo, useState } from 'react';
import { deploymentListings, guardrailComparison, planFreshCash, type CashAllocation } from '@/lib/portfolio/fresh-cash';
import { assessHoldingQuote } from '@/lib/portfolio/holding-quote';
import { portfolioCashIdentity } from '@/lib/portfolio/holdings';
import type { PortfolioSimulationResearchInput } from '@/lib/portfolio/simulation';
import { buildPortfolioSimulationPreviews } from '@/lib/portfolio/simulation-preview';
import type { InvestmentPolicy } from '@/lib/research/investment-policy';
import type { PortfolioCurrency, PortfolioHoldingsSnapshot } from '@/lib/types/portfolio-holdings';
import { PortfolioWhatIfPreviewV6 } from './PortfolioWhatIfPreviewV6';
import { getThemeV6, type ResearchThemeV6 } from './research-v6';
import v9Styles from './portfolio-what-if-v9.module.css';

const blankRow = (): CashAllocation => ({ listing: '', amount: '', price: '' });

export function FreshCashPlanner({ snapshot, accounts, research, recordsAvailable, policy, theme, presentation }: {
    snapshot: PortfolioHoldingsSnapshot; accounts: readonly string[]; research: readonly PortfolioSimulationResearchInput[];
    recordsAvailable: boolean; policy: InvestmentPolicy; theme: ResearchThemeV6; presentation?: 'v9';
}) {
    const [account, setAccount] = useState('');
    const [currency, setCurrency] = useState<PortfolioCurrency>('USD');
    const [deposit, setDeposit] = useState('');
    const [rows, setRows] = useState([blankRow(), blankRow()]);
    const styles = getThemeV6(theme);
    const field = 'mt-1 block min-h-10 w-full rounded-md border px-2 ' + styles.panelSolid;
    const listings = useMemo(() => deploymentListings(snapshot, research, account), [snapshot, research, account]);
    const plan = useMemo(() => planFreshCash(snapshot, research, policy, account, currency, deposit, rows),
        [snapshot, research, policy, account, currency, deposit, rows]);
    const selected = portfolioCashIdentity({ accountLabel: account, currency });
    const previews = useMemo(() => recordsAvailable && plan.result
        ? buildPortfolioSimulationPreviews(plan.result, research, policy).filter(p => portfolioCashIdentity(p) === selected)
        : [], [plan.result, research, recordsAvailable, policy, selected]);
    const money = (amount: number) => new Intl.NumberFormat('en', { style: 'currency', currency }).format(amount);
    const change = (index: number, patch: Partial<CashAllocation>) =>
        setRows(current => current.map((row, i) => i === index ? { ...row, ...patch } : row));
    const clear = () => {
        setAccount('');
        setCurrency('USD');
        setDeposit('');
        setRows([blankRow(), blankRow()]);
    };
    const before = plan.result?.before.buckets.find(b => portfolioCashIdentity(b) === selected);
    const after = plan.result?.after.buckets.find(b => portfolioCashIdentity(b) === selected);
    return (
        <details className={presentation === 'v9' ? v9Styles.option : 'mt-4 rounded-md border p-3 text-sm ' + styles.panelUtility}>
            <summary className="cursor-pointer font-semibold">{presentation === 'v9' ? 'Plan new cash' : 'Fresh-cash deployment planner'}</summary>
            <p className={'my-2 ' + styles.textMuted}>Illustrate a deposit and purchases in one currency. Amounts buy fractional quantities at your assumed prices.</p>
            <div className="grid gap-3 sm:grid-cols-3">
                <label>Funding account<select className={field} value={account} onChange={e => setAccount(e.target.value)}>
                    <option value="">Select account</option>{accounts.map(a => <option key={a}>{a}</option>)}
                </select></label>
                <label>Funding currency<select className={field} value={currency} onChange={e => {
                    setCurrency(e.target.value as PortfolioCurrency);
                    setDeposit('');
                    setRows([blankRow(), blankRow()]);
                }}><option>USD</option><option>MYR</option></select></label>
                <label>Hypothetical new cash<input className={field} type="number" step="0.01" min="0" value={deposit} onChange={e => setDeposit(e.target.value)} /></label>
            </div>
            {rows.map((row, index) => {
                const selected = listings.get(row.listing);
                const observed = assessHoldingQuote(selected?.research?.quote, currency);
                return <fieldset key={index} className="mt-3 min-w-0">
                    <legend className="font-semibold">Allocation {index + 1}</legend>
                    <div className="grid gap-3 sm:grid-cols-3">
                        <label>Listing<select className={field} value={row.listing} onChange={e => change(index, { listing: e.target.value, price: '' })}>
                            <option value="">Select listing</option>{Array.from(listings.keys()).sort().map(key => <option key={key}>{key}</option>)}
                        </select></label>
                        <label>Allocate ({currency})<input className={field} type="number" min="0" step="0.01" value={row.amount} onChange={e => change(index, { amount: e.target.value })} /></label>
                        <label>Assumed price ({currency})<input className={field} type="number" min="0" step="any" value={row.price} onChange={e => change(index, { price: e.target.value })} /></label>
                    </div>
                    {selected && <p className={'mt-1 text-xs ' + styles.textMuted}>
                        {observed.price === null ? `Quote unavailable (${observed.reason.replaceAll('-', ' ')}).` : `Quoted price ${money(observed.price)}.`}
                        {' '}{guardrailComparison(selected.research, currency, Number(row.price))}
                        {plan.result && ` Simulated quantity: ${plan.result.legs[index]?.quantity}.`}
                    </p>}
                </fieldset>;
            })}
            <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={'rounded-md border px-3 py-2 ' + styles.panelAction}
                    onClick={() => setRows(current => current.length === 2 ? [...current, blankRow()] : current.slice(0, 2))}>
                    {rows.length === 2 ? 'Add third listing' : 'Remove third listing'}
                </button>
                <button type="button" onClick={clear} className={'rounded-md border px-3 py-2 ' + styles.panelSolid}>Clear deployment</button>
            </div>
            <div role="status" className="mt-3">
                {plan.remainder !== null && after ? <>
                    <p className="font-bold">Unallocated new cash: {money(plan.remainder)}</p>
                    <p>Account cash: {money(before?.cashBalance ?? 0)} → {money(after.cashBalance)}</p>
                    <p>Largest position: {before?.largestPosition ? `${before.largestPosition.symbol} ${before.largestPosition.weightPercent}%` : 'Unavailable'} → {after.largestPosition ? `${after.largestPosition.symbol} ${after.largestPosition.weightPercent}%` : 'Unavailable'}</p>
                </> : <p>{plan.error}</p>}
            </div>
            {previews.length > 0 && <PortfolioWhatIfPreviewV6 previews={previews} theme={theme} />}
            {!recordsAvailable && <p>Saved research is unavailable for guardrails and factor exposure.</p>}
        </details>
    );
}
