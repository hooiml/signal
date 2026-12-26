import { useId, useState } from 'react';
import { marketReadingLabel, marketTimestampLabel } from '@/lib/market-display';
import type { MarketSignal } from '@/lib/types/signal-v2';
import { scoreSimulation } from '@/lib/v10-score-simulator';
import styles from './v10-score-simulator.module.css';

const percent = (weight: number) => `${(weight * 100).toFixed(1)}%`;

function Simulation({ signal, date, limited }: { signal: MarketSignal; date: string | null; limited: boolean }) {
    const [draft, setDraft] = useState<Record<string, string>>({});
    const id = useId();
    const result = scoreSimulation(signal, draft);
    if (!result) return <p>The current model, input units or weights could not be verified for simulation.</p>;
    const { fields, hypothetical, fixed } = result;
    const delta = hypothetical ? hypothetical.composite_score - signal.composite_score : 0;
    const reserve = hypothetical?.metadata.coverage_adjustment;
    return <div className={styles.body}>
        <p>Current score <b>{signal.composite_score}/100</b>{date && ` · ${marketTimestampLabel(date)}`}
            {limited && ' · Limited evidence'}. Changes here leave the score and settings untouched.</p>
        <p>Only inputs with matching units and scoring rules are editable.
            {signal.metadata.market === 'US' && fields.some(field => field.item.name === 'vix') && ' Changing VIX also recalculates the model weights.'}</p>
        {fields.map(({ item, text, min, max, unit, valid }) => <div className={styles.field} key={item.name}>
            <label htmlFor={`${id}-${item.name}`}>{item.display_name} · {unit}</label>
            <input id={`${id}-${item.name}`} type="number" inputMode="decimal" min={min} max={max} step="any"
                value={text} aria-invalid={!valid} aria-describedby={`${id}-${item.name}-help`}
                onChange={event => setDraft({ ...draft, [item.name]: event.target.value })} />
            <span id={`${id}-${item.name}-help`}>Current {item.value} · {max === undefined ? 'Enter a positive ratio' : `Range ${min}–${max}`}
                {' · '}Weight {percent(item.weight)}{hypothetical && ` → ${percent(hypothetical.components[item.name].weight)}`}</span>
        </div>)}
        {fixed.length > 0 && <p>Held at current readings · {fixed.map(item => item.display_name).join(', ')}</p>}
        <div className={styles.result} role="status">
            {hypothetical ? <>
                <strong>Hypothetical score {hypothetical.composite_score}/100</strong>
                <span>{delta > 0 ? '+' : ''}{delta} pts · {marketReadingLabel(hypothetical.tier)}</span>
                {reserve && reserve.missing_weight > 1e-8 && <span>Missing inputs retain {percent(reserve.missing_weight)} weight at 50/100.</span>}
            </> : 'Enter a valid value in each field to see the hypothetical score.'}
        </div>
        <button type="button" onClick={() => setDraft({})}>Reset to current inputs</button>
    </div>;
}

export function V10ScoreSimulator({ signal, date, ready, limited }: {
    signal: MarketSignal; date: string | null; ready: boolean; limited: boolean;
}) {
    return <details className={styles.simulator}>
        <summary>Hypothetical score simulator</summary>
        {ready ? <Simulation signal={signal} date={date} limited={limited} />
            : <p>Simulation needs a current reading with verified weights and fresh evidence.</p>}
    </details>;
}
