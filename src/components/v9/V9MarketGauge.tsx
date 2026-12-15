import { MARKET_SCORE_TIER_THRESHOLDS } from '@/lib/market-score-thresholds';
import loading from './v9-loading.module.css';
import styles from './v9-market-pulse.module.css';

const { neutralLower, neutralUpper } = MARKET_SCORE_TIER_THRESHOLDS;
const placeholder = `${loading.bone} ${styles.placeholder}`;
const sectors = [
    { start: 1.8, end: neutralLower - 2, color: 'var(--pulse-defensive)' },
    { start: neutralLower + 2, end: neutralUpper - 2, color: 'var(--caution)' },
    { start: neutralUpper + 2, end: 98.2, color: 'var(--pulse-constructive)' },
];

function gaugePoint(value: number, radius: number) {
    const angle = Math.PI * (1 - value / 100);
    return [150 + radius * Math.cos(angle), 151 - radius * Math.sin(angle)];
}

export function V9MarketGauge({ score, mode, label, tone, testId }: {
    mode: 'standard' | 'contrarian';
    score: number | null;
    label: string;
    tone: 'up' | 'neutral' | 'down';
    testId?: string;
}) {
    const marker = score === null ? null : gaugePoint(Math.max(1.8, Math.min(98.2, score)), 132);
    return <div className={styles.v9RadialGauge} data-tone={tone} data-loading={score === null || undefined}
        role={score === null ? undefined : 'img'} aria-hidden={score === null || undefined}
        aria-label={score === null ? undefined : `${Math.round(score)} out of 100. ${label}. Neutral range ${neutralLower} to ${neutralUpper - 1}.`}>
        <svg viewBox="0 0 300 153" aria-hidden="true">
            {sectors.map(({ start, end }, index) => <path key={start}
                d={`M${gaugePoint(start, 132).join(' ')} A132 132 0 0 1 ${gaugePoint(end, 132).join(' ')}`}
                fill="none" stroke={sectors[mode === 'contrarian' ? sectors.length - 1 - index : index].color} strokeWidth="5.5" strokeLinecap="round" />)}
            {Array.from({ length: 51 }, (_, index) => {
                const major = index % 5 === 0;
                const [x1, y1] = gaugePoint(index * 2, major ? 108 : 112);
                const [x2, y2] = gaugePoint(index * 2, 117);
                return <line key={index} x1={x1} x2={x2} y1={y1} y2={y2} stroke="var(--muted)" opacity={major ? 0.8 : 0.42} />;
            })}
            {marker && <>
                <circle cx={marker[0]} cy={marker[1]} r="11" fill="var(--gauge-tone)" opacity=".19" />
                <circle cx={marker[0]} cy={marker[1]} r="7" fill="var(--surface)" stroke="var(--ink)" strokeWidth="2" />
                <circle cx={marker[0]} cy={marker[1]} r="3" fill="var(--gauge-tone)" />
            </>}
        </svg>
        <div className={styles.gaugeReading} aria-hidden="true">
            {score === null ? <><span className={placeholder} /><span className={placeholder} /></> : <>
                <strong data-testid={testId}>{Math.round(score)}</strong>
                <span>{label}</span>
            </>}
        </div>
        <div className={styles.v9RadialScaleLabels} aria-hidden="true"><span>0</span><span>Neutral {neutralLower}–{neutralUpper - 1}</span><span>100</span></div>
    </div>;
}
