import { useEffect, useState } from 'react';
import { importHealth } from '@/lib/portfolio/import-health';
import type { PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import { loadPortfolioTransactionSnapshot, PORTFOLIO_TRANSACTIONS_CHANGE_EVENT } from '@/lib/portfolio/transactions-client';
import type { PortfolioHoldingsSnapshot } from '@/lib/types/portfolio-holdings';
import styles from './v9-insights.module.css';

const share = (value: number, total: number) => total ? (value / total * 100).toFixed(1) + '%' : '—';

export function V9ImportHealth({ snapshot, previous, invalidPrevious, rows, now, pricing }: {
    snapshot: PortfolioHoldingsSnapshot;
    previous?: PortfolioHoldingsSnapshot;
    invalidPrevious?: boolean;
    rows: readonly PortfolioReconciledHolding[];
    now: number;
    pricing: 'loading' | 'error' | 'ready';
}) {
    const [ledger, setLedger] = useState(loadPortfolioTransactionSnapshot);
    useEffect(() => {
        const refresh = () => setLedger(loadPortfolioTransactionSnapshot());
        window.addEventListener('storage', refresh);
        window.addEventListener(PORTFOLIO_TRANSACTIONS_CHANGE_EVENT, refresh);
        return () => {
            window.removeEventListener('storage', refresh);
            window.removeEventListener(PORTFOLIO_TRANSACTIONS_CHANGE_EVENT, refresh);
        };
    }, []);
    const accounts = importHealth(snapshot, previous, rows, ledger.snapshot?.transactions ?? [], now);
    return <section className={styles.panel} aria-label="Portfolio health">
        <h3>Portfolio health</h3>
        <p>{previous ? <>Imports · {previous.updatedAt.slice(0, 16).replace('T', ' ')} → {snapshot.updatedAt.slice(0, 16).replace('T', ' ')} UTC</>
            : invalidPrevious ? 'The previous import is invalid or out of order. Only current holdings are shown.'
                : 'Save another import to compare quantities, cost and cash by account.'}</p>
        <p>Exposure uses the same recent quotes for both imports. Cash, missing prices and quotes older than four UTC days are excluded.</p>
        {pricing !== 'ready' && <p role="status">{pricing === 'loading' ? 'Checking prices…' : 'Pricing unavailable. Import amounts are still available.'}</p>}
        {accounts.map(account => {
            const { currency, reason, positions, covered, priorCovered, priorCount, total, priorTotal } = account;
            const format = new Intl.NumberFormat('en', { currency, style: 'currency', signDisplay: 'exceptZero' });
            const amount = (value: number) => format.format(value / 100);
            const money = new Intl.NumberFormat('en', { currency, style: 'currency' });
            const showPrice = pricing === 'ready' && positions.length > 0;
            const driver = !reason && showPrice && positions[0]?.change ? positions[0] : null;
            return <details key={account.key} className={styles.currency}>
                <summary>
                    <strong>{account.accountLabel} · {currency}</strong>
                    {showPrice && <> · Recent prices {!reason && priorCount > 0 && <>{priorCovered}/{priorCount} → </>}{covered}/{positions.length}</>}
                    <span className={styles.line}>
                        {reason ? <b>{reason}</b> : showPrice && covered > 0 ? <b>Exposure change {amount(total - priorTotal)}</b>
                            : !positions.length && account.cashChange !== null ? <b>Cash change {amount(account.cashChange)}</b>
                                : <b>Cost change {amount(account.costChange!)}</b>}
                        {driver && <span>Largest change · {driver.holding.market} {driver.holding.symbol} {amount(driver.change!)}</span>}
                        {showPrice && covered < positions.length && <span>{positions.length - covered} pricing {positions.length - covered === 1 ? 'gap' : 'gaps'}</span>}
                    </span>
                </summary>
                {!reason && showPrice && covered > 0 && <p>Covered holdings at current prices · {money.format(priorTotal / 100)} → {money.format(total / 100)}</p>}
                {!reason && <p>Cost change {amount(account.costChange!)} · {account.cashChange === null ? 'Cash comparison unavailable' : 'Cash change ' + amount(account.cashChange)}</p>}
                {positions.map(({ holding, before, change, value, priorValue, gap, observed, retained }) =>
                    <div className={styles.line} key={holding.market + ':' + holding.symbol}>
                        <strong>{holding.market} · {holding.symbol}</strong>
                        <span>{!reason && (before ? before.quantity + ' → ' : 'Added · ')}{holding.quantity} units{retained && ' · carried forward'}</span>
                        {showPrice && (gap ? <span>{gap}</span> : change !== null && <b>{amount(change)} · {share(priorValue!, priorTotal)} → {share(value!, total)}</b>)}
                        {showPrice && observed && <span>Observed {new Date(observed).toISOString().slice(0, 10)}</span>}
                    </div>)}
                {!reason && <div className={styles.gaps}>
                    <p>{ledger.status === 'invalid' || ledger.status === 'unavailable' ? 'Transaction history unavailable.'
                        : account.netRecorded === null ? 'No deposits or withdrawals recorded on full days between imports.'
                            : 'Recorded deposits less withdrawals on full days between imports · ' + amount(account.netRecorded)}</p>
                    {account.flows.map(flow => <p key={flow.id}>{flow.occurredOn} · {flow.type} · {currency} {flow.amount}</p>)}
                </div>}
            </details>;
        })}
        <details>
            <summary>How to read exposure and performance</summary>
            <p>Shares use each account’s covered holdings in that currency. Both counts use today’s price coverage. Undated and future quotes are excluded. A dash means no positive denominator.</p>
            <p>Imports merge rows. Omitted positions stay in the account. A balance change alone cannot identify a deposit or withdrawal. Transaction dates have no time, so both import days are excluded.</p>
            <p>Performance after contributions needs complete dated flows and opening and closing valuations. Neither exposure changes nor unrealized P/L measure that return.</p>
            <p>ETF overlap is unavailable without dated constituent weights and listing identifiers. Each fund counts once as a direct position.</p>
        </details>
    </section>;
}
