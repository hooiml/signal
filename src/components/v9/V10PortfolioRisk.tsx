import { useEffect, useRef, useState } from 'react';
import { loadCandidateFit, loadRiskHistory, riskBasket, RiskUnavailable } from '@/lib/portfolio/portfolio-risk';
import valuation from './v10-account-valuation.module.css';
import styles from './v10-portfolio-exposure.module.css';

type History = Awaited<ReturnType<typeof loadRiskHistory>>;
type Fit = Awaited<ReturnType<typeof loadCandidateFit>>;
const percent = (value: number) => (value * 100).toFixed(1) + '%';
const weights = (members: History['basket']['members']) => members.map(member => member.symbol + ' ' + percent(member.weight)).join(' · ');

function RiskResults({ result }: { result: History['risk'] }) {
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

function useHistoryRequest<T>() {
    const active = useRef<AbortController | null>(null);
    const [state, setState] = useState<{ result: T } | 'loading' | { error: string } | null>(null);
    useEffect(() => () => {
        active.current?.abort();
        active.current = null;
    }, []);

    function clear() {
        active.current?.abort();
        active.current = null;
        setState(null);
    }

    async function load(read: (signal: AbortSignal) => Promise<T>) {
        if (active.current) return;
        const controller = new AbortController();
        active.current = controller;
        const timeout = setTimeout(() => controller.abort(), 20_000);
        setState('loading');
        try {
            const result = await read(controller.signal);
            if (active.current === controller) setState({ result });
        } catch (error) {
            if (active.current === controller) setState({ error: error instanceof RiskUnavailable ? error.message
                : controller.signal.aborted ? 'Chart request timed out.' : 'Could not verify all chart histories.' });
        } finally {
            clearTimeout(timeout);
            controller.abort();
            if (active.current === controller) active.current = null;
        }
    }
    return { state, load, clear };
}

function Change({ label, before, after }: { label: string; before: number; after: number }) {
    const delta = Math.round((after - before) * 1000) / 10;
    return <div>{label}<br /><strong>{percent(before)} → {percent(after)}</strong>
        <p>{delta > 0 && '+'}{delta.toFixed(1)} percentage points</p>
    </div>;
}

function CandidateResults({ fit }: { fit: Fit }) {
    const { candidate, proposed, before, after, highest } = fit;
    return <>
        <p><b>Current basket → with {percent(candidate.weight)} in {candidate.symbol}</b></p>
        <p>{fit.start} to {fit.end} · {fit.count} shared returns · {fit.gaps} intervals skipped</p>
        <p>Both baskets use only these intervals, so the starting figures may differ from the full history above.</p>
        <div className={styles.grid}>
            <Change label="Annualized volatility" before={before.volatility} after={after.volatility} />
            <Change label="Maximum drawdown" before={before.drawdown} after={after.drawdown} />
            <div>Highest correlation with {candidate.symbol}<br />
                <strong>{highest ? `${highest.symbol} · ${highest.correlation.toFixed(2)}` : 'No variation'}</strong>
                <p>Pairs with no variation are excluded.</p>
            </div>
        </div>
        <p>Hypothetical weights · {weights(proposed)}</p>
    </>;
}

function CandidateFit({ history }: { history: History }) {
    const [symbol, setSymbol] = useState('');
    const [weight, setWeight] = useState('10');
    const { state, load, clear } = useHistoryRequest<Fit>();
    const { market, currency } = history.basket;
    if (!history.marketConfirmed) return <p>Candidate fit unavailable. Some charts lack a matching {market} exchange time zone.</p>;
    return <details onToggle={event => { if (!event.currentTarget.open) clear(); }}>
        <summary>Check candidate fit</summary>
        <p>Try a {market} listing in {currency}. A 10% allocation leaves 90% for the current holdings in the same proportions.</p>
        <p>This historical example leaves holdings unchanged. At least 20 shared returns are required.</p>
        <form aria-label="Candidate portfolio fit" className={valuation.fields} onSubmit={event => {
            event.preventDefault();
            if (state === 'loading') return clear();
            void load(signal => loadCandidateFit(history, symbol, Number(weight), signal));
        }}>
            <label>Candidate symbol
                <input value={symbol} autoComplete="off" spellCheck={false}
                    onChange={event => { clear(); setSymbol(event.target.value); }} />
            </label>
            <label>Weight (%)
                <input type="number" min="1" max="99" step="1" inputMode="numeric" value={weight}
                    onChange={event => { clear(); setWeight(event.target.value); }} />
            </label>
            <button type="submit">{state === 'loading' ? 'Cancel comparison' : 'Compare baskets'}</button>
        </form>
        <div role="status">
            {state === 'loading' ? 'Checking candidate history…' : state && ('error' in state ? state.error
                : <CandidateResults fit={state.result} />)}
        </div>
    </details>;
}

export function V10PortfolioRisk({ account, today }: { account: History['account']; today: string }) {
    return <RiskPanel key={JSON.stringify(account.missing)} account={account} today={today} />;
}

function RiskPanel({ account, today }: { account: History['account']; today: string }) {
    const basket = riskBasket(account);
    const { state, load } = useHistoryRequest<History>();

    return <section className={styles.risk} aria-label="Historical portfolio risk">
        <header>
            <h3>Historical portfolio risk</h3>
            {basket && <button type="button" onClick={() => load(signal => loadRiskHistory(account, today, signal))} disabled={state === 'loading'}>
                {!state ? 'Load risk history' : state === 'loading' ? 'Loading history…' : 'error' in state ? 'Retry risk history' : 'Refresh risk history'}
            </button>}
        </header>
        {!basket ? <p>Requires at least two distinct, positive positions in one market with matching currency.</p> : <>
            <p>{basket.members.length} of {account.priced.length + account.missing.length} positions · {percent(basket.coverage)} of priced {basket.currency} value · cash excluded</p>
            <p>Current basket weights · {weights(basket.members)}</p>
            <p>Uses up to six largest priced positions. Loads Yahoo Finance daily closes for the prior 365 days, excluding today. Dividends excluded. Split adjustments unverified.</p>
            <div role="status">
                {state === 'loading' ? 'Matching daily closes…' : state && ('error' in state ? state.error
                    : <RiskResults result={state.result.risk} />)}
            </div>
            {state && state !== 'loading' && 'result' in state ? <CandidateFit history={state.result} />
                : <p>Load risk history to check how a new listing would fit this basket.</p>}
        </>}
    </section>;
}
