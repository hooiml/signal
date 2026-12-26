import { useEffect, useState } from 'react';
import { accountKey, accountValuation, comparablePosition, malaysiaDay, manualRate, positionAttribution, readRate, staleFx,
    type FxRate } from '@/lib/portfolio/account-valuation';
import { portfolioHoldingIdentity, type PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import type { PortfolioCurrency, PortfolioHoldingsSnapshot } from '@/lib/types/portfolio-holdings';
import styles from './v10-account-valuation.module.css';

const savedRate = 'signal-bnm-1700-usd-v1';
const amount = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const money = (base: PortfolioCurrency, value: number | null) => value === null ? '—' : base + ' ' + amount.format(value);

function RateFields({ label, date, setDate, text, setText, max }: {
    label: string; date: string; setDate: (value: string) => void; text: string; setText: (value: string) => void; max: string;
}) {
    return <>
        <label>{label} MYR per USD<input inputMode="decimal" maxLength={10} value={text}
            onChange={event => setText(event.target.value)} placeholder="e.g. 4.2500" /></label>
        <label>{label} date<input type="date" max={max} value={date} onChange={event => setDate(event.target.value)} /></label>
    </>;
}

function EntryComparison({ row, base, current, today }: {
    row: PortfolioReconciledHolding; base: PortfolioCurrency; current: FxRate; today: string;
}) {
    const [text, setText] = useState('');
    const [date, setDate] = useState('');
    const entry = manualRate(date, text, current.date);
    const result = entry && positionAttribution(row, base, entry, current, today);
    return <>
        <p>Use a single entry rate that covers this entire position. Price change uses current FX. Cash is excluded.</p>
        <div className={styles.fields}>
            <RateFields label="Entry" date={date} setDate={setDate} text={text} setText={setText} max={current.date} />
        </div>
        <p role="status">{result ? <>Price <b>{money(base, result.price)}</b> · FX on cost <b>{money(base, result.fx)}</b>
            {' · '}Unrealized change <b>{money(base, result.change)}</b></>
            : 'Enter a valid rate and a date on or before ' + current.date + '.'}</p>
    </>;
}

function Attribution({ positions, base, current, today }: {
    positions: readonly PortfolioReconciledHolding[]; base: PortfolioCurrency; current: FxRate; today: string;
}) {
    const [selection, setSelection] = useState('');
    const candidates = positions.filter(row => comparablePosition(row, base, current, today));
    const selected = candidates.find(row => portfolioHoldingIdentity(row.holding) === selection);
    return <details className={styles.compare}>
        <summary>Separate price and FX changes</summary>
        <p>Only foreign positions with positive cost and a quote dated {current.date} in the listing’s time zone qualify.</p>
        {candidates.length ? <div className={styles.fields}>
            <label>Position<select value={selected ? selection : ''} onChange={event => setSelection(event.target.value)}>
                <option value="">Choose a position</option>
                {candidates.map(({ holding }) => <option key={portfolioHoldingIdentity(holding)} value={portfolioHoldingIdentity(holding)}>
                    {holding.symbol} · {holding.market} · {holding.accountLabel}
                </option>)}
            </select></label>
        </div> : <p>No comparable positions.</p>}
        {selected && <EntryComparison key={selection} row={selected} base={base} current={current} today={today} />}
    </details>;
}

export function V10AccountValuation({ rows, snapshot, pending, failed }: {
    rows: readonly PortfolioReconciledHolding[]; snapshot: PortfolioHoldingsSnapshot; pending: boolean; failed: boolean;
}) {
    const [open, setOpen] = useState(false);
    const [account, setAccount] = useState('');
    const [base, setBase] = useState<PortfolioCurrency>('MYR');
    const [manual, setManual] = useState(false);
    const [text, setText] = useState('');
    const [date, setDate] = useState('');
    const [today, setToday] = useState(() => malaysiaDay());
    const [official, setOfficial] = useState<FxRate | null>(null);
    const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'fallback' | 'error'>('idle');
    useEffect(() => {
        if (!open) return;
        const timer = window.setInterval(() => setToday(malaysiaDay()), 60_000);
        return () => window.clearInterval(timer);
    }, [open]);

    async function getRate() {
        setStatus('loading');
        try {
            const response = await fetch('/api/portfolio/fx', { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) });
            const json = response.ok && await response.json();
            const rate = json?.success === true && readRate(json.data, malaysiaDay());
            if (!rate) throw new Error('Rate unavailable');
            setOfficial(rate);
            setStatus('ready');
            try { localStorage.setItem(savedRate, JSON.stringify(rate)); } catch { /* Session only. */ }
        } catch {
            let fallback = official;
            try { fallback ??= readRate(JSON.parse(localStorage.getItem(savedRate) ?? 'null'), malaysiaDay()); } catch { /* No usable copy. */ }
            setOfficial(fallback);
            setStatus(fallback ? 'fallback' : 'error');
        }
    }

    const accounts = new Map<string, string>();
    if (open) {
        for (const { accountLabel } of [...snapshot.holdings, ...snapshot.cashBalances]) {
            accounts.set(accountKey(accountLabel), accountLabel);
        }
    }
    const rate = manual ? manualRate(date, text, today) : official;
    const view = open ? accountValuation(snapshot, rows, account, base, rate) : null;
    const stale = rate && staleFx(rate, today);
    return <details className={styles.panel} data-testid="account-valuation"
        onToggle={event => { setOpen(event.currentTarget.open); setToday(malaysiaDay()); }}>
        <summary>Combined account value</summary>
        {view && <>
            <div className={styles.fields}>
                <label>Account<select value={account} onChange={event => setAccount(event.target.value)}>
                    <option value="">All accounts</option>
                    {[...accounts].map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select></label>
                <label>View in<select value={base} onChange={event => setBase(event.target.value === 'USD' ? 'USD' : 'MYR')}>
                    <option>MYR</option><option>USD</option>
                </select></label>
                {view.showFx && <>
                    <label>Exchange rate<select value={manual ? 'manual' : 'bnm'} onChange={event => setManual(event.target.value === 'manual')}>
                        <option value="bnm">BNM · 17:00 MYT</option><option value="manual">Manual override</option>
                    </select></label>
                    {manual ? <RateFields label="Current" date={date} setDate={setDate} text={text} setText={setText} max={today} />
                        : <button type="button" disabled={status === 'loading'} onClick={getRate}>
                            {status === 'loading' ? 'Checking…' : status === 'idle' ? 'Get BNM rate' : 'Refresh rate'}
                        </button>}
                </>}
            </div>
            {view.showFx && <div role="status">
                {!manual && <p><a href="https://data.gov.my/data-catalogue/exchangerates_daily_1700">Bank Negara Malaysia via data.gov.my</a>
                    {' · '}17:00 MYT middle rate · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></p>}
                {!manual && status === 'error' && <p className={styles.warning}>Rate unavailable. Retry later or use a manual override.</p>}
                {!manual && status === 'fallback' && <p className={styles.warning}>Refresh failed. Using the last rate saved on this device.</p>}
                {manual && !rate && <p>Enter 0.01–100 MYR per USD (up to six decimals) and a date through today.</p>}
                {rate && <p>{manual ? 'Manual' : 'BNM'} · {rate.date} · 1 USD = {rate.myrPerUsd} MYR
                    {stale && <b className={styles.warning}> · Stale FX (over 3 days old)</b>}</p>}
            </div>}
            {pending ? <p>Checking prices…</p> : <>
                {failed && <p className={styles.warning}>Price check failed. Coverage may be incomplete.</p>}
                <p>{view.priced} priced · {view.unpriced} unpriced{view.unpriced > 0 && ' excluded'}</p>
                {view.needsFx && !rate ? <p>Choose a dated rate to combine currencies.</p>
                    : view.total === null ? <p>No usable priced value or recorded cash.</p> : <>
                        <div className={styles.totals}>
                            <div>Known value<strong>{money(base, view.total)}</strong></div>
                            <div>Priced holdings<strong>{money(base, view.securities)}</strong></div>
                            <div>Recorded cash<strong>{view.cash === null ? 'Not recorded' : money(base, view.cash)}</strong></div>
                        </div>
                        <p>Currency exposure including cash</p>
                        {view.exposure.map(book => <p key={book.currency}><b>{book.native === null ? book.currency + ' —' : money(book.currency, book.native)}</b>
                            {book.native !== null && book.share !== null && ' · ' + percent.format(book.share) + ' of known value'}</p>)}
                        {view.showFx && rate && !stale && !failed && (manual || status === 'ready') &&
                            <Attribution key={account + ':' + base} positions={view.positions} base={base} current={rate} today={today} />}
                    </>}
            </>}
        </>}
    </details>;
}
