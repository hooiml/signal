import { useEffect, useRef, useState } from 'react';
import { marketRouteConfig } from '@/lib/legacy-routes';
import { MARKET_SCORE_MODEL_VERSION } from '@/lib/market-calibration';
import { marketReadingLabel } from '@/lib/market-display';
import type { PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import { loadReplayPeriods, replayAccounts, replayMarketPeriod, ReplayUnavailable } from '@/lib/portfolio/market-period-replay';
import { riskBasket } from '@/lib/portfolio/portfolio-risk';
import { isSignalConfig, type SignalConfig } from '@/lib/signal-config';
import type { V9Href } from './v9-navigation';
import styles from './v10-portfolio-exposure.module.css';

type Basket = NonNullable<ReturnType<typeof riskBasket>>;
type Result = Awaited<ReturnType<typeof replayMarketPeriod>>;
type Periods = Awaited<ReturnType<typeof loadReplayPeriods>>;
const signed = (value: number) => (value > 0 ? '+' : '') + value.toFixed(2);
const percent = (weight: number) => (weight * 100).toFixed(1) + '%';

function ReplayResults({ result }: { result: Result }) {
    const { start, end, count, holdings, total, benchmark, comparison } = result;
    return <>
        <p>{start} to {end} · {count} shared closing dates · Model v{MARKET_SCORE_MODEL_VERSION}</p>
        <div className={styles.grid}>
            <div>Hypothetical basket<br /><strong>{signed(total)}%</strong></div>
            <div>{benchmark}<br /><strong>{comparison === null ? 'Unavailable' : signed(comparison) + '%'}</strong>
                {comparison === null && <p>Could not verify both benchmark closes on the same dates.</p>}</div>
        </div>
        <p>Contribution in percentage points (pp) equals starting weight × price change.</p>
        <dl className={styles.pairs}>{holdings.map(({ symbol, weight, move, contribution }) =>
            <div key={symbol}>
                <dt><b>{symbol}</b> · {percent(weight)} weight<br />Price {signed(move)}%</dt>
                <dd>{signed(contribution)} pp</dd>
            </div>)}</dl>
    </>;
}

function ReplayControls({ basket, config, today }: { basket: Basket; config: SignalConfig; today: string }) {
    const [periods, setPeriods] = useState<Periods>([]);
    const [selected, setSelected] = useState(0);
    const [result, setResult] = useState<Result | string | null>(null);
    const [loading, setLoading] = useState(false);
    const active = useRef<AbortController | null>(null);
    useEffect(() => () => { active.current?.abort(); }, []);
    const period = periods[selected];

    async function load() {
        if (active.current) return;
        const controller = new AbortController();
        active.current = controller;
        const timeout = setTimeout(() => controller.abort(), 30_000);
        setLoading(true);
        setResult(null);
        try {
            if (period) {
                setResult(await replayMarketPeriod(basket, config, period, today, controller.signal));
            } else {
                const runs = await loadReplayPeriods(config, today, controller.signal);
                setPeriods(runs);
                if (!runs.length) setResult('No observed score band covers two consecutive dates before today.');
            }
        } catch (error) {
            setResult(controller.signal.aborted ? 'Request timed out. Try again.'
                : error instanceof ReplayUnavailable ? error.message : 'History unavailable. Try again.');
        } finally {
            clearTimeout(timeout);
            controller.abort();
            active.current = null;
            setLoading(false);
        }
    }

    return <div className={styles.risk}>
        <p>{config.market} · {config.mode === 'standard' ? 'Momentum' : 'Contrarian'} · {config.market === 'MY' ? 'News' : 'Social'} {config.enableSocial ? 'on' : 'off'}</p>
        <p>Uses today’s weights at the first shared close, with no rebalancing. Prices exclude dividends and fees. Split adjustments are unverified.</p>
        {period && <div className={styles.fields}>
            <label>Recorded Pulse period
                <select value={selected} disabled={loading} onChange={event => {
                    setSelected(Number(event.target.value));
                    setResult(null);
                }}>
                    {periods.map((run, index) => <option key={run[0].date} value={index}>
                        {marketReadingLabel(run[0].tier)} · {run[0].date} – {run.at(-1)!.date}
                    </option>)}
                </select>
            </label>
        </div>}
        {period && <p>{period[0].date} to {period.at(-1)!.date} · Checks {period.length} archived dates for matching model settings, then loads public charts individually.</p>}
        <button type="button" onClick={load} disabled={loading}>{loading ? 'Loading…' : period ? 'Replay period' : 'Load Pulse periods'}</button>
        <div role="status">{loading ? <p>{period ? 'Checking scores and matching closes…' : 'Reading archived scores…'}</p>
            : typeof result === 'string' ? <p>{result}</p> : result && <ReplayResults result={result} />}</div>
    </div>;
}

export function V10PortfolioReplay({ rows, today, href }: {
    rows: readonly PortfolioReconciledHolding[]; today: string; href: V9Href;
}) {
    const [selection, setSelection] = useState('');
    const accounts = replayAccounts(rows, today);
    const account = accounts.find(group => group.key === selection) ?? accounts[0];
    if (!account) return null;
    const basket = riskBasket(account);
    const market = account.currency === 'USD' ? 'US' : 'MY';
    const config = marketRouteConfig(new URLSearchParams(href('market', { market }).split('?')[1]));
    const outside = account.priced.filter(row => !basket?.members.some(member => member.listing === row.listing));
    return <section className={styles.panel} aria-label="Portfolio replay">
        <details>
            <summary>Replay today’s holdings during a Market Pulse period</summary>
            <p>Hypothetical price returns only. Your actual trades and cash are excluded.</p>
            <label>Account for replay
                <select value={account.key} onChange={event => setSelection(event.target.value)}>
                    {accounts.map(group => <option key={group.key} value={group.key}>{group.accountLabel} · {group.currency}</option>)}
                </select>
            </label>
            {account.missing.length > 0 && <p>Excluded · missing, undated, future or over four days old · {account.missing.join(', ')}</p>}
            {!basket || !isSignalConfig(config) ? <p>Requires at least two distinct positive positions with recent prices in one market and currency.</p> : <>
                <p>Up to six largest positions · {percent(basket.coverage)} of recently priced {basket.currency} value</p>
                <p>Today’s basket · {basket.members.map(row => row.symbol + ' ' + percent(row.weight)).join(' · ')}</p>
                {outside.length > 0 && <p>Outside the basket · {outside.map(row => row.listing).join(', ')}</p>}
                <ReplayControls key={JSON.stringify([account.key, basket, config, today])} basket={basket} config={config} today={today} />
            </>}
        </details>
    </section>;
}
