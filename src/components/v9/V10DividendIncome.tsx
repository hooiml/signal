'use client';

import { useEffect, useState } from 'react';
import { dividendAccounts, dividendIncome, incomeScenario, incomeYears } from '@/lib/portfolio/dividend-income';
import { DIVIDEND_CASH_FLOW_CHANGE_EVENT, DIVIDEND_CASH_FLOW_STORAGE_KEY, loadDividendCashFlowSnapshot } from '@/lib/portfolio/dividend-cashflow-client';
import { loadPortfolioHoldingsSnapshot, PORTFOLIO_HOLDINGS_CHANGE_EVENT, PORTFOLIO_HOLDINGS_STORAGE_KEY } from '@/lib/portfolio/holdings-client';
import { loadPortfolioTransactionSnapshot, PORTFOLIO_TRANSACTIONS_CHANGE_EVENT, PORTFOLIO_TRANSACTIONS_STORAGE_KEY } from '@/lib/portfolio/transactions-client';
import { useReviewDay } from '@/lib/research/use-review-day';
import portfolio from './v9-portfolio.module.css';
import styles from './v9-workspace.module.css';

const field = 'mt-1 block min-h-11 w-full min-w-0 rounded-md border border-[var(--line-strong)] bg-[var(--surface)] px-2 text-base text-[var(--ink)]';
const summary = 'min-h-11 cursor-pointer py-3 font-semibold text-[var(--link)]';
const muted = 'text-[var(--muted)]';
const number = new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amount = (cents: number) => number.format(cents / 100);
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function readIncome() {
    const holdings = loadPortfolioHoldingsSnapshot();
    const ledger = loadPortfolioTransactionSnapshot();
    const plans = loadDividendCashFlowSnapshot();
    const accounts = dividendAccounts(holdings.snapshot?.holdings ?? [], ledger.snapshot?.transactions ?? [], plans.snapshot?.events ?? []);
    const errors = [holdings, ledger, plans].flatMap(state => 'message' in state ? [state.message] : []);
    return { accounts, errors, snapshotDate: holdings.snapshot?.updatedAt.slice(0, 10) };
}

function Scenario({ received, currency }: { received: number; currency: string }) {
    const [target, setTarget] = useState('');
    const [price, setPrice] = useState('');
    const result = incomeScenario(received, target, price);
    const error = 'Use a positive amount with up to 12 digits and two decimal places.';
    return <div className={portfolio.scenarioTile}>
        <h3 className="font-semibold">Income target &amp; reinvestment</h3>
        <p className={muted}>Uses recorded receipts only. Changing accounts, years or views clears the inputs.</p>
        <div className="mt-3 grid min-w-0 gap-3">
            <label className="min-w-0">Annual target ({currency})
                <input className={field} inputMode="decimal" placeholder="Optional" value={target}
                    aria-invalid={result.invalidGoal} onChange={event => setTarget(event.target.value)} />
            </label>
            <p role="status">{result.invalidGoal ? error : result.progress !== null && result.remaining !== null &&
                <>{result.progress.toFixed(1)}% reached · {currency} {amount(result.remaining)} remaining</>}</p>
            <label className="min-w-0">Assumed share price ({currency})
                <input className={field} inputMode="decimal" placeholder="Optional" value={price}
                    aria-invalid={result.invalidPrice} onChange={event => setPrice(event.target.value)} />
            </label>
            <p role="status">{result.invalidPrice ? error : result.shares !== null &&
                <>About {result.shares < 0.0001 ? '<0.0001' : result.shares.toFixed(4)} shares if all receipts were reinvested.</>}</p>
        </div>
        <p className={muted}>Illustration only. Assumes fractional shares and ignores taxes and fees.</p>
    </div>;
}

type Account = ReturnType<typeof dividendAccounts>[number];

function Calendar({ account, today, snapshotDate }: { account: Account; today: string; snapshotDate?: string }) {
    const [selection, setSelection] = useState('');
    const years = incomeYears(account, today);
    const year = years.includes(selection) ? selection : today.slice(0, 4);
    const { currency } = account;
    const data = dividendIncome(account, year, today);
    const display = (value: number) => value ? amount(value) : '—';
    return <>
        <label className="min-w-0">Calendar year
            <select className={field} value={year} onChange={event => setSelection(event.target.value)}>
                {years.map(item => <option key={item}>{item}</option>)}
            </select>
        </label>
        <div className="col-span-full grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,280px),1fr))] gap-5" key={year}>
            <div className="min-w-0">
                <table className="w-full table-fixed text-right tabular-nums [&_th]:font-semibold [&_td]:py-1">
                    <caption className="pb-2 text-left font-semibold">{year} dividend calendar · {currency}</caption>
                    <thead><tr><th scope="col" className="w-1/4 text-left">Month</th><th scope="col">Received</th><th scope="col">Expected gross</th></tr></thead>
                    <tbody>{data.months.map((row, index) => <tr key={index} className="border-b border-[var(--line)]">
                        <th scope="row" className="text-left">{months[index]}</th>
                        <td>{display(row.received)}</td><td>{display(row.expected)}</td>
                    </tr>)}</tbody>
                    <tfoot className="bg-[var(--surface-subtle)] font-semibold">
                        <tr><th scope="row" className="text-left">Year</th><td>{display(data.received)}</td><td>{display(data.expected)}</td></tr>
                    </tfoot>
                </table>
                <p className={'mt-2 ' + muted}>— means no eligible records. Receipts use transaction dates through {today} UTC.
                    {' '}Expected gross uses saved payment dates from today onward{snapshotDate && ' and quantities from ' + snapshotDate}.
                    {' '}Eligibility is unverified. No forecast or currency conversion.</p>
                {data.payments.length > 0 && <details>
                    <summary className={summary}>Expected payments · {data.payments.length}</summary>
                    {data.payments.map(item => <p key={item.listing + item.date}>{item.date} · {item.listing} · {item.status}
                        <br />{item.quantity} shares × {currency} {item.rate} = {currency} {amount(item.gross)}</p>)}
                </details>}
                {data.gaps.length > 0 && <details>
                    <summary className={summary}>Excluded records · {data.gaps.length}</summary>
                    {data.gaps.map((gap, index) => <p key={index}>{gap}</p>)}
                </details>}
            </div>
            <div className="grid min-w-0 content-start gap-3">
                <div>
                    <h3 className="font-semibold">Received income growth</h3>
                    {data.growth === null ? <p>Comparable receipts unavailable.</p> : <p>
                        <b>{data.growth > 0 ? '+' : ''}{data.growth.toFixed(1)}%</b> · {data.priorYear} to {year} through {data.through}
                        <br />{currency} {amount(data.previous)} → {currency} {amount(data.received)}</p>}
                    <p className={muted}>Imports may be incomplete. Position changes can affect income.</p>
                </div>
                {data.received > 0 && <div>
                    <h3 className="font-semibold">Share of receipts</h3>
                    {data.concentration.map(([listing, value]) => <div className={portfolio.stressReadout} key={listing}>
                        <span>{listing}</span><b>{currency} {amount(value)} · {(value / data.received * 100).toFixed(1)}%</b>
                    </div>)}
                </div>}
                <div>
                    <h3 className="font-semibold">Lower dividends per share</h3>
                    <p>{data.comparisons ? `${data.reductions.length} lower out of ${data.comparisons} compared.`
                        : 'No comparable per-share records.'}</p>
                    {data.reductions.map(row => <p key={row.listing + row.to}><b>{row.listing}</b> · {row.from} → {row.to}
                        <br />{currency} {row.before} → {currency} {row.after} per share</p>)}
                    <p className={muted}>Requires one saved payment per listing in the same month a year apart.
                        {' '}Check splits and special dividends before treating a decrease as a cut.</p>
                </div>
                {data.received ? <Scenario received={data.received} currency={currency} />
                    : <p className={muted}>Import dividend receipts for this year to see concentration, target progress and reinvestment.</p>}
            </div>
        </div>
    </>;
}

export function V10DividendIncome() {
    const today = useReviewDay();
    const [saved, setSaved] = useState(readIncome);
    const [selection, setSelection] = useState('');
    useEffect(() => {
        const refresh = () => setSaved(readIncome());
        const keys = [PORTFOLIO_HOLDINGS_STORAGE_KEY, PORTFOLIO_TRANSACTIONS_STORAGE_KEY, DIVIDEND_CASH_FLOW_STORAGE_KEY];
        const events = [PORTFOLIO_HOLDINGS_CHANGE_EVENT, PORTFOLIO_TRANSACTIONS_CHANGE_EVENT, DIVIDEND_CASH_FLOW_CHANGE_EVENT];
        const storage = (event: StorageEvent) => {
            if (!event.key || keys.includes(event.key)) refresh();
        };
        window.addEventListener('storage', storage);
        for (const name of events) window.addEventListener(name, refresh);
        return () => {
            window.removeEventListener('storage', storage);
            for (const name of events) window.removeEventListener(name, refresh);
        };
    }, []);
    const account = saved.accounts.find(item => item.key === selection) ?? saved.accounts[0];
    return <section aria-labelledby="dividend-income-title" className={`${styles.card} ${portfolio.panel}`}>
        <div className={styles.sectionHead}><h2 id="dividend-income-title">Dividend income</h2></div>
        <div className="grid min-w-0 grid-cols-1 items-end gap-3 text-sm wrap-anywhere tabular-nums sm:grid-cols-[minmax(0,1fr)_minmax(0,0.5fr)]">
            {saved.errors.map((message, index) => <p className="col-span-full" role="alert" key={index}>{message}</p>)}
            {!account ? <p className="col-span-full">Import dividend transactions or save a dividend below to see your local income calendar.</p> : <>
                <label className="min-w-0">Income account and currency
                    <select className={field} value={account.key} onChange={event => setSelection(event.target.value)}>
                        {saved.accounts.map(item => <option key={item.key} value={item.key}>{item.accountLabel} · {item.currency}</option>)}
                    </select>
                </label>
                <Calendar key={account.key} account={account} today={today} snapshotDate={saved.snapshotDate} />
            </>}
        </div>
    </section>;
}
