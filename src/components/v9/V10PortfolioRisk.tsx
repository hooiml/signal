import { useEffect, useRef, useState } from 'react';
import { loadPortfolioRisk, riskBasket, RiskUnavailable } from '@/lib/portfolio/portfolio-risk';
import styles from './v10-portfolio-exposure.module.css';

type Risk = Awaited<ReturnType<typeof loadPortfolioRisk>>;
const percent = (value: number) => (value * 100).toFixed(1) + '%';

function RiskResults({ result }: { result: Risk }) {
    return <>
        <p>{result.start} to {result.end} · {result.count} aligned returns · {result.gaps} intervals skipped</p>
        <div className={styles.grid}>
            <div>Annualized volatility<br /><strong>{percent(result.volatility)}</strong></div>
            <div>Maximum drawdown<br /><strong>{percent(result.drawdown)}</strong></div>
            <div>Effective holdings<br /><strong>{result.effective.toFixed(2)}</strong></div>
        </div>
        <div className={styles.grid}>
            <div>
                <h3>Pairwise correlations</h3>
                <dl className={styles.pairs}>
                    {result.pairs.map(({ left, right, correlation }) => <div key={left + ':' + right}>
                        <dt>{left} / {right}</dt>
                        <dd>{correlation === null ? 'No variation' : correlation.toFixed(2)}</dd>
                    </div>)}
                </dl>
                <p>+1 moves together, −1 moves in opposite directions.</p>
            </div>
            <div>
                <h3>How to read this</h3>
                <p>Effective holdings shows how concentrated the weights are. Two equal positions score 2. One dominant position brings the score closer to 1.</p>
                <p>Current weights reset each session. Volatility uses 252 sessions per year. Drawdown tracks the largest fall from a peak.</p>
                <p>Missing endpoints and spans over four days are skipped, so losses during gaps can be missed.</p>
            </div>
        </div>
    </>;
}

export function V10PortfolioRisk({ account, today }: { account: Parameters<typeof riskBasket>[0]; today: string }) {
    const basket = riskBasket(account);
    const active = useRef<AbortController | null>(null);
    const [state, setState] = useState<Risk | 'loading' | { error: string } | null>(null);
    useEffect(() => () => { active.current?.abort(); }, []);

    async function load() {
        if (active.current) return;
        const controller = new AbortController();
        active.current = controller;
        const timeout = setTimeout(() => controller.abort(), 20_000);
        setState('loading');
        try {
            const result = await loadPortfolioRisk(account, today, controller.signal);
            setState(result);
        } catch (error) {
            setState({ error: error instanceof RiskUnavailable ? error.message
                : controller.signal.aborted ? 'Chart request timed out.' : 'Could not verify all chart histories.' });
        } finally {
            clearTimeout(timeout);
            controller.abort();
            active.current = null;
        }
    }

    return <section className={styles.risk} aria-label="Historical portfolio risk">
        <header>
            <h3>Historical portfolio risk</h3>
            {basket && <button type="button" onClick={load} disabled={state === 'loading'}>
                {!state ? 'Load risk history' : state === 'loading' ? 'Loading history…' : 'error' in state ? 'Retry risk history' : 'Refresh risk history'}
            </button>}
        </header>
        {!basket ? <p>Requires at least two distinct, positive positions in one market with matching currency.</p> : <>
            <p>{basket.members.length} of {account.priced.length + account.missing.length} positions · {percent(basket.coverage)} of priced {basket.currency} value · cash excluded</p>
            <p>{basket.members.map(member => member.symbol + ' ' + percent(member.weight)).join(' · ')}</p>
            <p>Uses up to six largest priced positions. Loads Yahoo Finance daily closes for the prior 365 days, excluding today. Dividends excluded. Split adjustments unverified.</p>
            <div role="status">
                {state === 'loading' ? 'Matching daily closes…' : state && ('error' in state ? state.error
                    : <RiskResults result={state} />)}
            </div>
        </>}
    </section>;
}
