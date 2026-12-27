'use client';

import { useId, useState } from 'react';
import { businessPractices, valuationPractices } from './foundationBusiness';
import { investingPractices } from './foundationInvesting';
import type { Practice, PracticeControl } from './foundationPractice';
import styles from './foundationPractice.module.css';

const practices: Readonly<Record<string, Practice | undefined>> = {
    ...valuationPractices,
    ...businessPractices,
    ...investingPractices,
};

function PracticeInput({ control, value, disabled, onChange }: {
    control: PracticeControl;
    value: number;
    disabled: boolean;
    onChange: (value: number) => void;
}) {
    return (
        <label className={styles.control}>
            <span>{control.label}</span>
            {control.kind === 'range' ? (
                <>
                    <span className={styles.inputValue} aria-hidden="true">{control.format(value)}</span>
                    <input type="range" min={control.min} max={control.max} step={control.step} value={value}
                        aria-valuetext={control.format(value)} disabled={disabled}
                        onChange={event => onChange(event.currentTarget.valueAsNumber)} />
                </>
            ) : (
                <select value={value} disabled={disabled} onChange={event => onChange(Number(event.currentTarget.value))}>
                    {control.options.map((option, index) => <option key={option} value={index}>{option}</option>)}
                </select>
            )}
        </label>
    );
}

export function PracticePanel({ practice, topic, market = false }: { practice: Practice; topic: string; market?: boolean }) {
    const labelId = useId();
    const [values, setValues] = useState(() => practice.controls.map(control => control.initial));
    const [revealed, setRevealed] = useState(false);
    const { reveal } = practice;
    const reading = reveal && !revealed ? reveal.preview?.(values) : practice.read(values);

    return (
        <section className={styles.panel} aria-labelledby={labelId} data-foundation-lab={market ? undefined : topic} data-market-lab={market ? topic : undefined}>
            <h3 id={labelId} className={styles.label}>Optional practice</h3>
            <p className={styles.intro}>{practice.intro}</p>
            <div className={styles.controls}>
                {practice.controls.map((control, index) => (
                    <PracticeInput key={control.label} control={control} value={values[index]} disabled={revealed}
                        onChange={value => setValues(previous => previous.map((item, position) => position === index ? value : item))} />
                ))}
            </div>
            <div className={styles.reading} role="status" aria-atomic="true">
                {reading?.metrics && (
                    <dl className={styles.metrics}>
                        {reading.metrics.map(([label, value]) => (
                            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
                        ))}
                    </dl>
                )}
                {reading?.note && <p className={styles.note}>{reading.note}</p>}
            </div>
            {reveal && (
                <button type="button" className={styles.action} onClick={() => setRevealed(previous => !previous)}>
                    {revealed ? reveal.retry : reveal.action}
                </button>
            )}
        </section>
    );
}

export function FoundationLab({ topic }: { topic: string }) {
    const practice = Object.hasOwn(practices, topic) ? practices[topic] : undefined;
    return practice ? <PracticePanel key={topic} topic={topic} practice={practice} /> : null;
}
