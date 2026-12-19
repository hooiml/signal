'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { reviewUtcDate, savedDecisionTimelines, type SavedDecisionTimeline } from '@/lib/research/outcome-analytics';
import type { ResearchRecord, ResearchReviewSnapshot } from '@/lib/types/research';
import { DecisionTimelineDetails, Reasoning } from './DecisionTimelineDetails';
import { V9RecordedPriceChanges } from './V9RecordedPriceChanges';
import styles from './v9-saved-decision.module.css';

function OriginalEvidence({ original }: { original: ResearchReviewSnapshot }) {
    const cutoff = Date.parse(original.reviewedAt);
    const entries = [
        ...original.acceptedEvidence.filter(item => Date.parse(item.acceptedAt) <= cutoff
            && !item.sources.some(source => source.reportingPeriod && Date.parse(source.reportingPeriod) > cutoff))
            .map(item => ({ key: 'finding:' + item.id, title: item.title, text: item.summary })),
        ...original.documentEvidence.citations.filter(item =>
            Date.parse(item.capturedAt) <= cutoff && Date.parse(item.publicationDate) <= cutoff)
            .map(item => ({ key: 'citation:' + item.id, title: item.title, text: item.excerpt })),
    ];
    return <section className={styles.evidence}>
        <h3>Evidence at the decision</h3>
        {entries.length ? <ul>{entries.map(item =>
            <li key={item.key}><strong>{item.title}</strong> · {item.text}</li>)}</ul>
            : <p>No evidence was recorded for this date.</p>}
    </section>;
}

type ReplayDecision = SavedDecisionTimeline & { original: ResearchReviewSnapshot };

// A decision can have several linked reviews. Give it one blind choice, independent
// of the number, dates and outcomes of those reviews.
function replayOptions(choices: SavedDecisionTimeline[], initial?: SavedDecisionTimeline) {
    const originals = new Map<string, ReplayDecision>();
    for (const item of choices) {
        if (!item.original) continue;
        const id = JSON.stringify([item.market, item.symbol, item.original.id]);
        if (!originals.has(id) || item.key === initial?.key) originals.set(id, { ...item, original: item.original });
    }
    return [...originals.values()].sort((a, b) => a.symbol.localeCompare(b.symbol) || a.market.localeCompare(b.market)
        || Date.parse(a.original.reviewedAt) - Date.parse(b.original.reviewedAt) || a.original.id.localeCompare(b.original.id));
}

function ReplayAnswer({ decision, record }: { decision: ReplayDecision; record?: ResearchRecord }) {
    const [answer, setAnswer] = useState('');
    const [revealed, setRevealed] = useState(false);
    const outcomeHeading = useRef<HTMLHeadingElement>(null);
    useLayoutEffect(() => { if (revealed) outcomeHeading.current?.focus(); }, [revealed]);

    return revealed ? <>
        <h3 ref={outcomeHeading} tabIndex={-1}>Your answer</h3>
        <p className={styles.authored}>{answer}</p>
        <DecisionTimelineDetails selected={decision} record={record} />
    </> : <>
        <h3>Original reasoning · <time dateTime={decision.original.reviewedAt}>{reviewUtcDate(decision.original.reviewedAt)}</time></h3>
        <Reasoning snapshot={decision.original} />
        <OriginalEvidence original={decision.original} />
        <label>What would you decide, and why?
            <textarea value={answer} onChange={event => setAnswer(event.target.value)} rows={3} aria-describedby="replay-session-note" />
        </label>
        <p id="replay-session-note">Your answer lasts until you switch decisions or close the replay.</p>
        <button className={styles.action} type="button" disabled={!answer.trim()} onClick={() => setRevealed(true)}>Reveal outcome</button>
    </>;
}

function DecisionReplay({ choices, initial, records, onClose }: {
    choices: SavedDecisionTimeline[]; initial?: SavedDecisionTimeline; records: readonly ResearchRecord[]; onClose: () => void;
}) {
    const options = useMemo(() => replayOptions(choices, initial), [choices, initial]);
    const [key, setKey] = useState(initial?.key);
    const selected = options.find(item => item.key === key);
    const dialog = useRef<HTMLDialogElement>(null);
    useLayoutEffect(() => {
        const element = dialog.current!;
        element.showModal();
        return () => element.close();
    }, []);

    return <dialog ref={dialog} className={styles.dialog} aria-labelledby="decision-replay-title"
        onCancel={event => { event.preventDefault(); onClose(); }}>
        <div className={styles.header}><h2 id="decision-replay-title">Decision replay</h2>
            <ActionIconButton icon="close" label="Close replay" className={styles.action} onClick={onClose} /></div>
        <label>Replay decision<select value={selected ? options.indexOf(selected) : ''}
            onChange={event => setKey(options[Number(event.target.value)].key)}>
            {!selected && <option value="" disabled>Choose a decision</option>}
            {options.map((item, index) => <option key={item.key} value={index}>{item.symbol} · {item.market} · Decision {index + 1}</option>)}
        </select></label>
        {selected ? <ReplayAnswer key={selected.key} decision={selected}
            record={records.find(record => record.market === selected.market && record.symbol === selected.symbol)} />
            : initial && <p>The original snapshot for this decision is unavailable. Choose another saved decision to replay.</p>}
    </dialog>;
}

export function DecisionOutcomesEntry({ records, children }: { records: readonly ResearchRecord[]; children: ReactNode }) {
    const choices = useMemo(() => savedDecisionTimelines(records), [records]);
    const [reading, setReading] = useState(false);
    const [replaying, setReplaying] = useState(false);
    return <>
        <section className={styles.timeline} aria-label="Saved decisions">
            <div className={styles.header}>
                {!reading && (choices.some(item => item.original)
                    ? <button className={styles.action} type="button" onClick={() => setReplaying(true)}>Blind replay</button>
                    : <p>No original decisions are available to replay.</p>)}
                <button className={styles.action} type="button" aria-expanded={reading} onClick={() => setReading(!reading)}>
                    {reading ? 'Hide timeline and outcomes' : 'View timeline and outcomes'}
                </button>
            </div>
            {replaying && <DecisionReplay choices={choices} records={records} onClose={() => setReplaying(false)} />}
        </section>
        {reading && children}
    </>;
}

export function V9SavedDecisionTimeline({ records }: { records: readonly ResearchRecord[] }) {
    const choices = useMemo(() => savedDecisionTimelines(records), [records]);
    const [key, setKey] = useState('');
    const [replaying, setReplaying] = useState(false);
    const selected = choices.find(item => item.key === key) ?? choices[0];
    const timeline = <section className={styles.timeline} aria-labelledby="decision-timeline-title">
        <div className={styles.header}><h2 id="decision-timeline-title">Saved decision timeline</h2>
            {choices.some(item => item.original) && <button type="button" className={styles.action}
                onClick={() => setReplaying(true)}>Replay decision</button>}</div>
        {!selected ? <p>No original decision snapshot is available for a timeline.</p> : replaying
            ? <DecisionReplay choices={choices} initial={selected} records={records} onClose={() => setReplaying(false)} />
            : <>
                <label>Saved decision<select value={selected.key} onChange={event => setKey(event.target.value)}>
                    {choices.map(item => <option key={item.key} value={item.key}>{item.symbol} · {item.market} · {item.original
                        ? `${item.original.decisionJournal.decision} · ${reviewUtcDate(item.original.reviewedAt)}`
                        : item.status === 'invalid-link' ? 'Invalid original link' : 'Original unavailable'} · {item.review
                        ? `${item.status === 'reviewed' ? 'Reviewed' : 'Assessment'} ${reviewUtcDate(item.review.reviewedAt)}`
                        : 'Pending review'}</option>)}
                </select></label>
                <DecisionTimelineDetails selected={selected}
                    record={records.find(item => item.market === selected.market && item.symbol === selected.symbol)} />
            </>}
    </section>;
    return <>{!replaying && <V9RecordedPriceChanges timeline={choices} />}{timeline}</>;
}
