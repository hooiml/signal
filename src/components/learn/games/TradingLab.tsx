'use client';

import { useId, useState } from 'react';
import type { Practice, PracticeReading } from './foundationPractice';
import { chartPractices } from './tradingLabCharts';
import { processPractices } from './tradingLabProcess';
import styles from './tradingLab.module.css';

export type TradingReading = PracticeReading & {
    strip?: {
        label: string;
        values: readonly { value: number; label: string; marked?: boolean; faded?: boolean }[];
    };
};

export type TradingPractice = Omit<Practice, 'read' | 'reveal'> & {
    read: (values: readonly number[]) => TradingReading;
    reveal?: NonNullable<Practice['reveal']> & { preview?: (values: readonly number[]) => TradingReading };
};

const practices: Readonly<Record<string, TradingPractice | undefined>> = { ...chartPractices, ...processPractices };

function PriceStrip({ strip }: { strip: NonNullable<TradingReading['strip']> }) {
    const amounts = strip.values.map(({ value }) => value);
    const min = Math.min(...amounts);
    const max = Math.max(...amounts);
    return (
        <div className={styles.figure}>
            <p>{strip.label}</p>
            <ol aria-label={strip.label}>
                {strip.values.map(({ label, value, marked, faded }, index) => (
                    <li key={index} data-marked={marked || undefined} data-faded={faded || undefined}>
                        <span style={{ height: `${Math.round(8 + (value - min) / (max - min || 1) * 26)}px` }} aria-hidden="true" />
                        {label}{marked && <span className={styles.sr}> marked</span>}
                    </li>
                ))}
            </ol>
        </div>
    );
}

function TradingPanel({ topic, practice }: { topic: string; practice: TradingPractice }) {
    const labId = useId();
    const [values, setValues] = useState(() => practice.controls.map((control) => control.initial));
    const [revealed, setRevealed] = useState(false);
    const reading: TradingReading | undefined = practice.reveal && !revealed
        ? practice.reveal.preview?.(values)
        : practice.read(values);

    function update(index: number, value: number) {
        setValues((previous) => previous.map((current, position) => position === index ? value : current));
    }

    return (
        <section className={styles.panel} aria-labelledby={labId} data-trading-lab={topic}>
            <h3 id={labId}>Optional practice</h3>
            <p>{practice.intro}</p>
            <div className={styles.controls}>
                {practice.controls.map((control, index) => (
                    <label key={control.label}>
                        <span>{control.label}</span>
                        {control.kind === 'range' ? (
                            <>
                                <span aria-hidden="true" className={styles.inputValue}>{control.format(values[index])}</span>
                                <input
                                    type="range"
                                    min={control.min}
                                    max={control.max}
                                    step={control.step}
                                    value={values[index]}
                                    aria-valuetext={control.format(values[index])}
                                    disabled={revealed}
                                    onChange={(event) => update(index, event.currentTarget.valueAsNumber)}
                                />
                            </>
                        ) : (
                            <select
                                value={values[index]}
                                disabled={revealed}
                                onChange={(event) => update(index, Number(event.currentTarget.value))}
                            >
                                {control.options.map((option, position) => <option value={position} key={option}>{option}</option>)}
                            </select>
                        )}
                    </label>
                ))}
            </div>
            {reading?.strip && <PriceStrip strip={reading.strip} />}
            <div role="status" aria-atomic="true">
                {reading?.metrics && (
                    <dl className={styles.metrics}>
                        {reading.metrics.map(([label, value]) => (
                            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                        ))}
                    </dl>
                )}
                {reading?.note && <p>{reading.note}</p>}
            </div>
            {practice.reveal && (
                <button type="button" className={styles.reveal} onClick={() => setRevealed((previous) => !previous)}>
                    {revealed ? practice.reveal.retry : practice.reveal.action}
                </button>
            )}
        </section>
    );
}

export function TradingLab({ topic }: { topic: string }) {
    const practice = Object.hasOwn(practices, topic) ? practices[topic] : undefined;
    return practice ? <TradingPanel key={topic} topic={topic} practice={practice} /> : null;
}
