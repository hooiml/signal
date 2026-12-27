'use client';

import { useId, useState } from 'react';
import { marketReadingLabel } from '@/lib/market-display';
import { MARKET_SCORE_TIER_THRESHOLDS } from '@/lib/market-score-thresholds';
import { tierForMarketScore } from '@/lib/market-sensitivity';
import styles from './questions.module.css';

const { neutralLower, neutralUpper } = MARKET_SCORE_TIER_THRESHOLDS;

export function ScoreDial({ initial }: { initial: number }) {
    const [score, setScore] = useState(initial);
    const id = useId();
    return (
        <details className={styles.dial}>
            <summary>Score dial</summary>
            <div className={styles.dialBody}>
                <p>Move the same score through both modes.</p>
                <label htmlFor={id}>Signal score</label>
                <output className={styles.dialValue} htmlFor={id} aria-live="off">{score} / 100</output>
                <input
                    id={id}
                    className={styles.slider}
                    type="range"
                    min={0}
                    max={100}
                    value={score}
                    onChange={(event) => setScore(event.currentTarget.valueAsNumber)}
                />
                <div className={styles.band} aria-hidden="true">
                    <span>0</span>
                    <span>Neutral {neutralLower}–{neutralUpper - 1}</span>
                    <span>100</span>
                </div>
                <dl className={styles.readings} aria-live="polite">
                    <div><dt>Momentum</dt><dd>{marketReadingLabel(tierForMarketScore(score, 'standard'))}</dd></div>
                    <div><dt>Contrarian</dt><dd>{marketReadingLabel(tierForMarketScore(score, 'contrarian'))}</dd></div>
                </dl>
                <p>Momentum follows the direction of the reading. Contrarian looks for stretched sentiment. Neither mode predicts the next price.</p>
            </div>
        </details>
    );
}
