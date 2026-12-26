import { BnmReadings } from '@/components/shared/BnmReadings';
import type { MarketBrief } from '@/lib/market-brief';
import { marketAlignment, marketTimestampLabel } from '@/lib/market-display';
import type { SignalConfig } from '@/lib/signal-config';
import type { MarketSignal } from '@/lib/types/signal-v2';
import { minimumPulseDays, minimumYearDays, pulseConflict, pulseHistory } from '@/lib/v9-pulse-context';
import { V10MalaysiaContext } from './V10MalaysiaContext';
import { V10MalaysiaTrends } from './V10MalaysiaTrends';
import styles from './v9-market-pulse.module.css';

const regimes = new Map([
    ['Risk-On Momentum', 'Risk-on backdrop'],
    ['Risk-Off Negative', 'Risk-off backdrop'],
    ['Mixed / Neutral', 'Mixed conditions'],
    ['High-Volatility Stress', 'Volatility stress'],
]);

export function V9PulseContextReading({ signal, config, brief, freshVolatility, v10 = false }: {
    signal: MarketSignal; config: SignalConfig; brief: MarketBrief; freshVolatility: boolean; v10?: boolean;
}) {
    const history = pulseHistory(signal, config);
    const year = v10 && history ? pulseHistory(signal, config, 365) : null;
    const change = history?.change;
    const alignment = marketAlignment(signal);
    const conflict = pulseConflict(signal, brief);
    const regime = freshVolatility ? regimes.get(signal.metadata.interpretation_context?.regime ?? '') : undefined;
    const vix = signal.components.vix;
    const unit = vix?.metadata?.unit;
    const local = config.market === 'MY' && unit === 'scaled model points';
    const volatility = freshVolatility && vix?.value > 0 && Number.isFinite(vix.value) && (local || unit === 'VIX points')
        ? local ? `FX volatility · ${vix.value.toFixed(2)} model points`
            : `${config.market === 'MY' ? 'US VIX fallback' : 'VIX'} ${vix.value.toFixed(2)} index points` : null;
    const mode = config.mode === 'standard' ? 'Momentum' : 'Contrarian';
    const direction = !change ? 'Recent change unavailable' : change.delta === 0 ? `Score flat in ${change.days}d`
        : `Score ${change.delta > 0 ? 'up' : 'down'} ${Math.abs(change.delta)} in ${change.days}d`;
    const reading = <details className={styles.regime} data-testid="pulse-regime">
        <summary>
            <strong>{regime ?? 'Regime unavailable'}{regime && local && ' (timing unverified)'}{!v10 && ` · ${direction}`}
                {year?.percentile != null && <small className={styles.yearRank}>Past year · percentile&nbsp;{year.percentile}</small>}
            </strong>
            <span>{!v10 && `${volatility ?? 'Volatility unavailable'} · `}{alignment.matching === undefined ? 'Agreement unavailable'
                : v10 ? `${alignment.matching} of ${signal.confidence.source_count} agree` : `${alignment.matching}/${signal.confidence.source_count} agree`}</span>
            {v10 ? <span aria-hidden="true">›</span> : <span>30-day percentile · {history?.percentile == null ? 'Unavailable' : `${history.percentile} / 100`}</span>}
        </summary>
        <div>
            {regime && <p>The backdrop uses volatility, the raw score and index moves. {local && 'It uses US VIX when available, otherwise the local proxy. The VIX observation date is unavailable. The date below applies only to the scored proxy. '}
                {config.mode === 'contrarian' ? 'Contrarian treats a risk-on backdrop as possible crowding and a risk-off backdrop as possible excess fear.'
                    : 'Momentum reads the score in the direction of the trend.'}</p>}
            {volatility && <p>Scored volatility · {volatility} · Observed {marketTimestampLabel(vix.last_updated)}.
                {local && ' Model points measure how much the USD/MYR exchange rate fluctuates.'}</p>}
            <p>Coverage counts the inputs used in the score. Timing tells you when each input was observed.</p>
            {v10 && brief.accountingVerified && brief.reasons.some(reason => reason.code === 'missing') && <p>
                Missing inputs use 50/100 for their share of the score. That leaves less observed evidence.
                Agreement reflects only the inputs that reported a value.
            </p>}
            <p>{alignment.detail}</p>
            {v10 && <p>{direction} · 30-day percentile {history?.percentile == null ? 'unavailable' : `${history.percentile} / 100`}</p>}
            {v10 && <p data-testid="pulse-year-context"><b>Past 365 days</b> · {year
                ? <>{year.atOrBelow} of {year.count} comparable daily scores were at or below {signal.composite_score} from {marketTimestampLabel(year.start)} to {marketTimestampLabel(year.end)}.
                    {' '}{year.percentile == null ? `A percentile needs ${minimumYearDays} observed days.` : 'The rank describes this score, not future returns.'}</>
                : 'No matching series with a verified current observation.'}</p>}
            {conflict && <p>{conflict}</p>}
            {history ? <>
                <p>{change ? `Score change from ${marketTimestampLabel(change.from)} to ${marketTimestampLabel(history.date)}.`
                    : 'No comparable score 5–7 days before this snapshot.'}</p>
                <p>{config.market} · {mode} · {config.market === 'MY' ? 'News' : 'Social'} {config.enableSocial ? 'on' : 'off'} · Model {history.model}{history.news && ` · News policy ${history.news}`}</p>
                <p>Window · {marketTimestampLabel(history.start)} to {marketTimestampLabel(history.end)} UTC.
                    {' '}{history.count} of 30 days had comparable recorded scores{history.count > 0 && ` (${history.first} to ${history.last})`}. Reconstructed and recalculated scores are excluded.</p>
                <p>{history.percentile === null ? `The percentile needs at least ${minimumPulseDays} days.`
                    : `${history.atOrBelow} of ${history.count} scores were at or below ${signal.composite_score} on ${marketTimestampLabel(history.date)}. This rank describes past scores only.`}</p>
            </> : <p>The snapshot date, matching recorded score or model settings could not be verified. Comparisons need matching observations from the prior 30 calendar days.</p>}
        </div>
    </details>;
    if (!v10 || config.market !== 'MY') return reading;
    const context = signal.metadata.market_context;
    return <>
        {reading}
        <V10MalaysiaContext rates={context?.market === 'MY' ? context.malaysia_rates : null}>
            {context?.market === 'MY' && context.malaysia_series
                ? <BnmReadings series={context.malaysia_series} /> : null}
        </V10MalaysiaContext>
        <V10MalaysiaTrends />
    </>;
}
