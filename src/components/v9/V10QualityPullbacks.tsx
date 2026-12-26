import { useState } from 'react';
import type { DiscoveryResponse, QualityDiscoveryResult } from '@/lib/types/research-discovery';
import { usePullbackHistory } from '@/components/v9/use-pullback-history';
import { discoveryTechnicalRiskEvidence } from '@/lib/research/discovery-score';
import { signedPercent, tradingRiskSummary } from './discovery-evidence-text';
import ui from './v10-quality-pullbacks.module.css';

type Props = {
    group: string;
    rows: readonly QualityDiscoveryResult[];
    data: DiscoveryResponse;
    onPreview: (row: QualityDiscoveryResult) => void;
};

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 4 });
const noRows: readonly QualityDiscoveryResult[] = [];
type History = ReturnType<typeof usePullbackHistory>;

function FollowUp({ sample, date, price, change, priceGap, risk, margin }: History['outcomes'][number]) {
    const movement = price === null ? priceGap : price >= sample.peak ? 'Recovered to the sampled high or above'
        : price > sample.price ? 'Partial rebound' : price < sample.price ? 'Fell further' : 'Unchanged';
    return <div className={ui.match} aria-live="polite">
        <strong>{sample.symbol} · {sample.date} → {date}</strong>
        <div>Price · {movement}{price !== null && change !== null && <>
            {' · '}{signedPercent(change)} · {usd.format(sample.price)} → {usd.format(price)}
            {' · '}High {usd.format(sample.peak)} on {sample.peakDate}
        </>}</div>
        <div>Trading risk · {risk ?? 'Comparison unavailable'}</div>
        <div>Operating margin · {margin ?? 'No comparable annual figures'}</div>
    </div>;
}

function Results(props: Props & { history: History }) {
    const { history, rows } = props;
    const [symbol, setSymbol] = useState('');
    const selected = history.outcomes.find(item => item.sample.symbol === symbol) ?? history.outcomes[0];
    return <>
        <div className={ui.follow} data-testid="pullback-follow-up">
            <strong>After the pullback</strong>
            <p>{history.unavailable ? 'History is unavailable on this device.'
                : 'This device keeps up to 10 matches seen here. Revisit within 120 days to check all loaded US groups.'}</p>
            {history.outcomes.length > 1 && <label>Past pullback{' '}
                <select value={selected.sample.symbol} onChange={event => setSymbol(event.target.value)}>
                    {history.outcomes.map(({ sample }) => <option key={sample.symbol} value={sample.symbol}>
                        {sample.symbol} · {sample.date}
                    </option>)}
                </select>
            </label>}
            {selected && <FollowUp {...selected} />}
        </div>
        {rows.length > 0 && <CurrentMatches {...props} />}
    </>;
}

function CurrentMatches({ rows, data, onPreview, history }: Props & { history: History }) {
    const date = data.dailyChanges?.date;
    if (!date) return <p>No verified US quote session for this scan.</p>;
    if (!data.rankTimeline?.days.length) return <p>No comparable ranked price history for this scan.</p>;
    const { matches, financialGaps, priceGaps } = history;
    const measured = rows.length - financialGaps - priceGaps;
    return <>
        <p role="status">US · {date} · {measured}/{rows.length} measured · {measured
            ? matches.length + (matches.length === 1 ? ' match' : ' matches') : 'Insufficient evidence'}
            {financialGaps > 0 && <> · {financialGaps} with incomplete or misaligned financial evidence</>}
            {priceGaps > 0 && <> · {priceGaps} without comparable prices, trend or split coverage</>}
        </p>
        {matches.map(({ row, quality, peak, peakDate, samples, change, growth, margin, cashFlow, shareChange, prior, annual, balance }) => {
            const risk = discoveryTechnicalRiskEvidence(row);
            const warnings = [
                growth < 0 && 'Revenue fell',
                growth > 100 && 'Check unusual revenue growth',
                margin <= 0 && 'No operating profit',
                cashFlow <= 0 && 'No positive free cash flow',
                shareChange > 5 && 'Shares rose ' + signedPercent(shareChange),
                ...risk.checks.filter(check => check.status === 'flagged').map(check => check.label + ' ' + check.value),
            ].filter(Boolean);
            return <div className={ui.match} key={row.symbol}>
                <button type="button" aria-haspopup="dialog" onClick={() => onPreview(row)} aria-label={'Preview pullback for ' + row.symbol}>
                    {row.symbol} · Preview
                </button>
                <strong>{signedPercent(change)} from {usd.format(peak)} on {peakDate} to {usd.format(row.price)} on {date}</strong>
                <div>{samples} earlier quote dates · 3M {signedPercent(row.momentum3MonthPercent)} · Quality {quality}/100</div>
                <div>SEC · Year ended {annual} · Operating margin {margin.toFixed(1)}% · Revenue {signedPercent(growth)} vs year ended {prior}
                    {' · '}Cash and debt at {balance}</div>
                <div>Trading risk {row.risk} · {tradingRiskSummary(risk)}</div>
                {warnings.length > 0 && <div className={ui.warning}>Review · {warnings.join(' · ')}</div>}
            </div>;
        })}
    </>;
}

export function V10QualityPullbacks(props: Props) {
    const [open, setOpen] = useState(false);
    const history = usePullbackHistory(open ? props.rows : noRows, props.data);
    const hasRows = props.rows.length > 0;
    if (!hasRows && !history.outcomes.length) return null;
    return <details className={ui.screen} open={open} onToggle={event => setOpen(event.currentTarget.open)}>
        <summary>Quality pullbacks <span>{hasRows ? `${props.group} · 5% or more below a sampled high` : 'Past matches'}</span></summary>
        {open && <>
            {hasRows && <>
                <p>Quality of at least 75/100 with all 7 financial inputs, a positive 3-month return and a price at least 5% below
                    the highest comparable ranked quote in the previous 30 calendar days.</p>
                <p>Requires two earlier US quote dates with split coverage. Scans can miss the market high. Annual reports can lag.
                    A price drop alone cannot establish fair value.</p>
            </>}
            <Results {...props} history={history} />
        </>}
    </details>;
}
