'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import {
    clearQuarterlyQuestion, evaluateQuarterlyQuestion, nextFiscalQuarter, quarterlyEvidence, quarterlyMetrics,
    quarterlyQuestionKey, quarterlyQuestionLength, quarterlyQuestionLimit, quarterlyQuestionsChanged,
    readQuarterlyQuestions, saveQuarterlyQuestion, type QuarterlyQuestion,
} from '@/lib/research/v1086-quarterly-questions';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import layout from './v9-workspace.module.css';
import styles from './v10-research-questions.module.css';

const number = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 17 });
const targetLabel = (target: QuarterlyQuestion['target']) => `Fiscal ${target.fiscalPeriod} starting ${target.start}`;
const anchor = 'v1086-quarterly-questions';
const draftEvent = 'v1090-draft-quarterly-question';
type Metric = QuarterlyQuestion['metric'];
type Draft = { text?: string; metric: Metric; direction: QuarterlyQuestion['direction'] | ''; target: string; report: string };
type Reversal = { metric: Metric; source: HTMLButtonElement };

export function openQuarterlyQuestion(metric: Metric, source: HTMLButtonElement) {
    document.getElementById(anchor)?.dispatchEvent(new CustomEvent(draftEvent, { detail: { metric, source } }));
}

function openInbox() {
    const inbox = document.querySelector<HTMLDetailsElement>('#v10-research-inbox');
    if (!inbox) return;
    inbox.open = true;
    inbox.querySelector('summary')?.focus({ preventScroll: true });
    inbox.scrollIntoView({ block: 'start' });
}

function Figure({ label, row }: { label: string; row: QuarterlyQuestion['baseline'] }) {
    const filing = (accession: string) => `https://www.sec.gov/Archives/edgar/data/${Number(row.cik)}/${accession.replaceAll('-', '')}/${accession}-index.html`;
    return <div>
        <p>{label} · {row.fiscalPeriod} ending {row.end} · <strong>{number.format(row.value)}%</strong></p>
        <p>Sales USD {number.format(row.revenue)} · {row.priorEnd
            ? `Year-ago sales (${row.priorEnd}) USD ${number.format(row.input)}`
            : `Operating income USD ${number.format(row.input)}`}</p>
        <small><a href={filing(row.accession)} target="_blank" rel="noopener noreferrer">SEC {row.form} filed {row.filed}</a>
            {row.form.endsWith('/A') && ' · Amended filing'}
            {row.priorAccession && row.priorAccession !== row.accession && <> · <a href={filing(row.priorAccession)}
                target="_blank" rel="noopener noreferrer">Year-ago filing</a></>} · Retrieved {formatResearchTimestamp(row.fetchedAt)}</small>
    </div>;
}

export function V1086QuarterlyQuestions({ snapshot, now }: { readonly snapshot: ResearchSnapshot; readonly now: number }) {
    const [questions, setQuestions] = useState<QuarterlyQuestion[] | null>(null);
    const disclosure = useRef<HTMLDetailsElement>(null);
    const inboxButton = useRef<HTMLButtonElement>(null);
    const [source, setSource] = useState<HTMLButtonElement | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [conflict, setConflict] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    // Compare the filing and inputs, not the retrieval time of a refreshed snapshot.
    const q = snapshot.quarterly;
    const report = JSON.stringify(q && [q.cik, q.revenueConcept, q.fiscalPeriod, q.current, q.prior]);
    const changed = !!draft && draft.report !== report;
    const fields: Draft = draft ?? { text: '', report, metric: quarterlyEvidence(snapshot, 'growth', now) ? 'growth' : 'margin',
        direction: 'higher', target: '' };
    const { metric, direction, target } = fields;
    const threshold = target.trim() ? Number(target) : undefined;
    const invalid = threshold !== undefined && (!Number.isFinite(threshold) || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(target.trim()));
    const baseline = quarterlyEvidence(snapshot, metric, now);
    const text = fields.text ?? `Will ${metric === 'growth' ? 'sales growth' : 'operating margin'} rise or fall?`;
    const local = questions?.filter(item => item.symbol === snapshot.symbol) ?? [];

    function edit(change: Partial<Draft>) {
        setMessage('');
        setConflict(false);
        setDraft({ ...fields, ...change });
    }

    function load() {
        setMessage('');
        try {
            setQuestions(readQuarterlyQuestions(window.localStorage));
            setError('');
        } catch {
            setQuestions(null);
            setError('Cannot read quarterly questions. Retry storage or clear the quarterly list to start over.');
        }
    }

    const startDraft = useEffectEvent(({ metric, source }: Reversal) => {
        const panel = disclosure.current;
        if (!panel) return;
        setSource(source);
        setMessage('');
        if ((!questions || questions.length < quarterlyQuestionLimit) && quarterlyEvidence(snapshot, metric, now)) {
            setConflict(!!draft);
            if (!draft) setDraft({ metric, direction: '', target: '', report });
        }
        panel.open = true;
        (panel.querySelector('input') ?? panel.querySelector('summary'))?.focus({ preventScroll: true });
        panel.scrollIntoView({ block: 'start' });
    });

    useEffect(() => {
        const panel = disclosure.current;
        const open = (event: Event) => startDraft((event as CustomEvent<Reversal>).detail);
        panel?.addEventListener(draftEvent, open);
        const timer = window.setTimeout(load, 0);
        const sync = (event: StorageEvent) => {
            if (event.key === null || event.key === quarterlyQuestionKey) load();
        };
        window.addEventListener('storage', sync);
        window.addEventListener(quarterlyQuestionsChanged, load);
        return () => {
            panel?.removeEventListener(draftEvent, open);
            window.clearTimeout(timer);
            window.removeEventListener('storage', sync);
            window.removeEventListener(quarterlyQuestionsChanged, load);
        };
    }, []);

    function save() {
        if (changed || !text.trim() || !direction || !baseline || invalid) return;
        try {
            setQuestions(saveQuarterlyQuestion(window.localStorage, snapshot, { text, metric, direction, threshold }));
            window.dispatchEvent(new Event(quarterlyQuestionsChanged));
            setDraft(null);
            setConflict(false);
            setError('');
            setMessage('Quarterly question saved on this device.');
            window.requestAnimationFrame(() => inboxButton.current?.focus());
        } catch {
            setMessage('');
            setError('Question not saved. Check browser storage and refresh the listing if needed.');
        }
    }

    function clear(savedAt: string | null) {
        if (savedAt === null && !window.confirm('Clear quarterly questions and their reviews for all listings in this browser?')) return;
        try {
            setQuestions(clearQuarterlyQuestion(window.localStorage, savedAt));
            window.dispatchEvent(new Event(quarterlyQuestionsChanged));
            setError('');
            setMessage(savedAt ? 'Quarterly question cleared.' : 'All quarterly questions cleared.');
        } catch {
            setMessage('');
            setError('Could not clear quarterly questions. Check browser storage and try again.');
        }
    }

    return <details ref={disclosure} className={styles.questions} id={anchor}>
        <summary>Next-quarter questions{local.length > 0 && ` · ${local.length} saved for ${snapshot.symbol}`}</summary>
        <p>Check the next reported fiscal quarter. Anyone using this browser profile can see saved questions.</p>
        {local.length > 0 && <p>These are the original tests. Review and carry them forward in Research inbox.
            Clearing a question also clears its reviews.</p>}
        {questions && (questions.length >= quarterlyQuestionLimit
            ? <p>All {quarterlyQuestionLimit} quarterly spaces are in use. Clear a question to save another.</p>
            : !snapshot.quarterly && !draft ? <p>No separate SEC quarter is available to start a test.</p>
                : <form autoComplete="off" onSubmit={event => { event.preventDefault(); save(); }}>
                    {changed ? <p role="alert">The quarterly figures changed. Your draft is unchanged. Check the new baseline before saving.</p>
                        : conflict && <p role="status">Your draft is unchanged. Save or discard it before starting another question.</p>}
                    <label>Quarterly question for US {snapshot.symbol}
                        <input required spellCheck={false} value={text} maxLength={quarterlyQuestionLength}
                            onChange={event => edit({ text: event.target.value })} placeholder="What do you want to check?" />
                    </label>
                    <div className={styles.fields}>
                        <label>Quarterly figure
                            <select value={metric} onChange={event => edit({ metric: event.target.value as Metric, target: '' })}>
                                <option value="growth">{quarterlyMetrics.growth}</option>
                                <option value="margin">{quarterlyMetrics.margin}</option>
                            </select>
                        </label>
                        <label>Look for
                            <select required value={direction} onChange={event => edit({ direction: event.target.value as Draft['direction'] })}>
                                <option value="" disabled>Choose a direction</option>
                                <option value="higher">Higher than</option>
                                <option value="lower">Lower than</option>
                            </select>
                        </label>
                        <label>Threshold (%) · optional
                            <input inputMode="decimal" placeholder="Use baseline" value={target} aria-invalid={invalid}
                                onChange={event => edit({ target: event.target.value })} />
                        </label>
                    </div>
                    <p>{metric === 'growth' ? 'Sales growth compares each quarter with the same fiscal quarter a year earlier.'
                        : 'Operating margin is operating income divided by sales for that quarter.'}</p>
                    {baseline ? <>
                        <p>{targetLabel(nextFiscalQuarter(baseline))} · {quarterlyMetrics[metric]}
                            {direction && !invalid && ` ${direction} than ${number.format(threshold ?? baseline.value)}%`}</p>
                        <Figure label="Baseline" row={baseline} />
                    </> : <p>Baseline unavailable for this figure. Try the other quarterly figure.</p>}
                    {invalid && <p role="alert">Enter a percentage without the % sign or leave the threshold blank.</p>}
                    <div className={styles.actions}>
                        {changed && baseline && <button type="button" className={layout.ghostBtn}
                            onClick={() => edit({ report, direction: '' })}>Use new baseline</button>}
                        <button type="submit" className={layout.primaryBtn} disabled={changed || !text.trim() || !direction || !baseline || invalid}>Save quarterly question</button>
                        {draft && <button type="button" className={layout.ghostBtn} onClick={() => {
                            setDraft(null);
                            setConflict(false);
                            setMessage('Draft discarded.');
                            disclosure.current?.querySelector('input')?.focus();
                        }}>Discard draft</button>}
                    </div>
                </form>)}
        <div role="status">{message}</div>
        {error && <p role="alert">{error}</p>}
        <div className={styles.actions}>
            {local.length > 0 && <button ref={inboxButton} type="button" className={layout.ghostBtn} onClick={openInbox}>Open Research inbox</button>}
            {source && <button type="button" className={layout.ghostBtn} onClick={() => {
                const target = source.isConnected ? source : document.getElementById('v10-quarter-vs-year') ?? document.getElementById('v10-latest-quarter');
                target?.focus({ preventScroll: true });
                target?.scrollIntoView({ block: 'center' });
            }}>Back to reversal</button>}
        </div>
        {local.map(item => {
            // A save or inbox review can follow the snapshot check in this same visit.
            const last = item.reviews?.at(-1);
            const changedAt = last?.carriedAt ?? last?.reviewedAt ?? item.savedAt;
            const result = evaluateQuarterlyQuestion(item, snapshot, Math.max(now, Date.parse(changedAt)));
            const reviewed = item.reviews?.[0];
            return <article key={item.savedAt}>
                <h3>{item.text}</h3>
                <small>US {item.symbol} · Saved {formatResearchTimestamp(item.savedAt)}</small>
                <p>{targetLabel(item.target)} · {quarterlyMetrics[item.metric]} {item.direction} than {number.format(item.threshold ?? item.baseline.value)}%</p>
                <Figure label="Saved" row={item.baseline} />
                {result.latest && result.kind !== 'waiting' && <Figure label={result.checkedLater || reviewed ? 'Target' : 'Latest'} row={result.latest} />}
                {reviewed && <small>Reviewed {formatResearchTimestamp(reviewed.reviewedAt)}</small>}
                <p><strong>{result.status}</strong></p>
                <button type="button" className={layout.ghostBtn} onClick={() => clear(item.savedAt)}>Clear quarterly question</button>
            </article>;
        })}
        <div className={styles.actions}>
            {error && <button type="button" className={layout.ghostBtn} onClick={load}>Retry storage</button>}
            {(!!questions?.length || (!questions && error)) &&
                <button type="button" className={layout.ghostBtn} onClick={() => clear(null)}>Clear all quarterly questions</button>}
        </div>
    </details>;
}
