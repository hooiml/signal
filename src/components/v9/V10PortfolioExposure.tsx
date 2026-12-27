import { useEffect, useState } from 'react';
import { accountExposures, dividendProjection, priceStress, reversePriceStress } from '@/lib/portfolio/position-exposure';
import { DIVIDEND_CASH_FLOW_CHANGE_EVENT, DIVIDEND_CASH_FLOW_STORAGE_KEY, loadDividendCashFlowSnapshot } from '@/lib/portfolio/dividend-cashflow-client';
import type { PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import type { PortfolioHoldingsSnapshot } from '@/lib/types/portfolio-holdings';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { V10PortfolioRisk } from './V10PortfolioRisk';
import styles from './v10-portfolio-exposure.module.css';
import stress from './v10115-stress.module.css';

type Account = ReturnType<typeof accountExposures>[number];
const whole = new Intl.NumberFormat('en');
const money = (account: Account, cents: number) => account.currency + ' ' + whole.format(Math.floor(cents / 100))
    + '.' + String(cents % 100).padStart(2, '0');
const sectorName = (sector: string) => sector === 'ETF' ? 'ETFs · direct holdings' : sector === 'Unknown' ? 'Unclassified' : sector;

function requiredDrop(percent: number) {
    if (percent > 0 && percent < 0.01) return '<0.01%';
    if (percent > 99.99 && percent < 100) return '>99.99%';
    return percent.toLocaleString('en', { maximumFractionDigits: 2 }) + '%';
}

function Scenario({ account }: { account: Account }) {
    const [target, setTarget] = useState('all');
    const [decline, setDecline] = useState(10);
    const [reverse, setReverse] = useState(false);
    const [loss, setLoss] = useState('');
    const calculation = reverse ? reversePriceStress(account, target, loss) : null;
    const result = calculation?.status === 'ready' ? calculation : !reverse && priceStress(account, target, decline);
    const unavailable = calculation ? calculation.status === 'unavailable' : !result;
    const amount = (cents: number) => money(account, cents);
    return <div>
        <h3>Price stress test</h3>
        <div className={styles.fields}>
            <label>Apply to
                <select value={target} onChange={event => setTarget(event.target.value)}>
                    {unavailable && <option value={target} disabled>Selection unavailable</option>}
                    <option value="all">All priced positions</option>
                    <optgroup label="Groups">{account.sectors.map(([sector]) =>
                        <option key={sector} value={'sector:' + sector}>{sectorName(sector)}</option>)}</optgroup>
                    <optgroup label="Listings">{account.priced.map(({ listing }) =>
                        <option key={listing} value={listing}>{listing}</option>)}</optgroup>
                </select>
            </label>
        </div>
        <div className={styles.fields}>
            <label>Start with
                <select value={reverse ? 'loss' : 'percent'} onChange={event => setReverse(event.target.value === 'loss')}>
                    <option value="percent">Percentage</option>
                    <option value="loss">Loss amount</option>
                </select>
            </label>
            {reverse ? <label>Loss ({account.currency})
                <input className={stress.amount} inputMode="decimal" size={10} placeholder="0.00" autoComplete="off"
                    value={loss} onChange={event => setLoss(event.target.value)} aria-describedby="stress-result"
                    aria-invalid={calculation?.status === 'invalid' || calculation?.status === 'unreachable'} />
            </label> : <label>Price drop
                <select value={decline} onChange={event => setDecline(Number(event.target.value))}>
                    {[5, 10, 20, 30, 50].map(value => <option key={value} value={value}>{value}%</option>)}
                </select>
            </label>}
        </div>
        <div role="status" id="stress-result">
            {calculation?.status === 'empty' && <p>Enter a loss up to {amount(calculation.exposed)}.</p>}
            {calculation?.status === 'invalid' && <p>Enter zero or a positive amount with up to two decimal places.</p>}
            {calculation?.status === 'zero' && <p>The selected value is zero. Choose a position with a positive price.</p>}
            {calculation?.status === 'unreachable' && <p>A 100% drop would lose only {amount(calculation.exposed)}. Choose a smaller loss.</p>}
            {unavailable && <p>Choose a priced target.</p>}
            {result && <>
                <p>Positions affected · {result.count} of {account.priced.length} priced</p>
                {calculation?.status === 'ready' ? <>
                    <strong>Required drop · {requiredDrop(calculation.decline)}</strong>
                    <p>{amount(result.loss)} loss on {amount(result.exposed)}</p>
                </> : <p>{amount(result.exposed)} × {decline}% = <b data-tone="down">{amount(result.loss)} loss</b></p>}
                <p>Priced value before → after</p>
                <strong>{amount(account.cents)} → {amount(result.after)}</strong>
            </>}
            {reverse && account.missing.length > 0 && <p>Missing prices · {account.missing.length} excluded from account value.</p>}
        </div>
        <p>Hypothetical drop only. Other prices stay fixed.</p>
    </div>;
}

function Dividends({ account, snapshot, today }: { account: Account; snapshot: PortfolioHoldingsSnapshot; today: string }) {
    const [saved, setSaved] = useState(loadDividendCashFlowSnapshot);
    useEffect(() => {
        const refresh = () => setSaved(loadDividendCashFlowSnapshot());
        const storage = (event: StorageEvent) => {
            if (event.key === null || event.key === DIVIDEND_CASH_FLOW_STORAGE_KEY) refresh();
        };
        window.addEventListener('storage', storage);
        window.addEventListener(DIVIDEND_CASH_FLOW_CHANGE_EVENT, refresh);
        return () => {
            window.removeEventListener('storage', storage);
            window.removeEventListener(DIVIDEND_CASH_FLOW_CHANGE_EVENT, refresh);
        };
    }, []);
    if (!saved.snapshot) return <p role="status">Dividend projection unavailable. {saved.message}</p>;
    const { end, payments, gross, covered, excluded } = dividendProjection(account, snapshot, saved.snapshot.events, today);
    return <div>
        <h3>Projected gross dividends</h3>
        <p>90 days · {today} to {end} UTC</p>
        {gross === null ? <p>No eligible saved payments. Add events in Manage → Dividends &amp; cash.</p> : <>
            <strong>{money(account, gross)}</strong>
            <p>Positions covered · {covered} of {account.priced.length + account.missing.length} · {payments.length} {payments.length === 1 ? 'payment' : 'payments'}</p>
            <p>Uses quantities from {snapshot.updatedAt.slice(0, 10)}, even without prices. Before tax. Eligibility unverified.</p>
        </>}
        {(payments.length > 0 || excluded.length > 0) && <details>
            <summary>Payment details · {excluded.length} excluded</summary>
            {payments.map(item => <p key={item.id}><b>{item.date} · {item.listing}</b> · {item.status}<br />{item.arithmetic}</p>)}
            {excluded.map((reason, index) => <p key={index}>Excluded · {reason}</p>)}
        </details>}
    </div>;
}

export function V10PortfolioExposure({ rows, quotes, snapshot, today, pending }: {
    rows: readonly PortfolioReconciledHolding[];
    quotes?: ReadonlyMap<string, ResearchSnapshot['quote']>;
    snapshot: PortfolioHoldingsSnapshot;
    today: string;
    pending: boolean;
}) {
    const [selection, setSelection] = useState('');
    const accounts = accountExposures(rows, quotes);
    const account = accounts.find(group => group.key === selection) ?? accounts[0];
    if (!account) return null;
    return <section className={styles.panel} aria-labelledby="account-exposure-title">
        <header>
            <h2 id="account-exposure-title">Account exposure</h2>
            <label>Account and currency
                <select value={account.key} onChange={event => setSelection(event.target.value)}>
                    {accounts.map(group => <option key={group.key} value={group.key}>{group.accountLabel} · {group.currency}</option>)}
                </select>
            </label>
        </header>
        <div className={styles.grid} key={account.key}>
            <div>
                <h3>Sector concentration</h3>
                {pending ? <p role="status">Checking prices…</p> : <>
                    <p>{account.priced.length} of {account.priced.length + account.missing.length} priced · cash excluded</p>
                    {account.cents > 0 ? account.sectors.map(([sector, cents]) => {
                        const percent = cents / account.cents * 100;
                        const weight = percent > 0 && percent < 0.1 ? '<0.1' : percent > 99.9 && percent < 100 ? '>99.9' : percent.toFixed(1);
                        return <details key={sector}>
                            <summary>{sectorName(sector)} · {weight}% · {money(account, cents)}
                                <span className={styles.track} aria-hidden="true"><i style={{ width: percent + '%' }} /></span>
                            </summary>
                            {account.priced.filter(item => item.sector === sector).map(item =>
                                <p key={item.listing}>{item.listing} · {money(account, item.cents)}</p>)}
                        </details>;
                    }) : <p>No positive priced value for weights or stress.</p>}
                    {account.missing.length > 0 && <details><summary>{account.missing.length} unpriced · excluded</summary>
                        <p>{account.missing.join(', ')}</p></details>}
                    {account.cents > 0 && <p>Quote sectors or US discovery groups. ETFs shown as held.</p>}
                </>}
            </div>
            {!pending && account.cents > 0 && (Number.isSafeInteger(account.cents)
                ? <Scenario account={account} />
                : <p>Account value is too large to stress in cents.</p>)}
            <Dividends account={account} snapshot={snapshot} today={today} />
        </div>
        {!pending && <V10PortfolioRisk key={JSON.stringify([account.key, account.priced, today])}
            account={account} today={today} />}
    </section>;
}
