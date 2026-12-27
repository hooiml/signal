'use client';

import { useEffect, useState } from 'react';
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
    const [text, setText] = useState('');
    const [metric, setMetric] = useState<QuarterlyQuestion['metric']>(() => quarterlyEvidence(snapshot, 'growth', now) ? 'growth' : 'margin');
    const [direction, setDirection] = useState<QuarterlyQuestion['direction']>('higher');
    const [target, setTarget] = useState('');
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const threshold = target.trim() ? Number(target) : undefined;
    const invalid = threshold !== undefined && (!Number.isFinite(threshold) || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(target.trim()));
    const baseline = quarterlyEvidence(snapshot, metric, now);
    const local = questions?.filter(item => item.symbol === snapshot.symbol) ?? [];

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

    useEffect(() => {
        const timer = window.setTimeout(load, 0);
        const sync = (event: StorageEvent) => {
            if (event.key === null || event.key === quarterlyQuestionKey) load();
        };
        window.addEventListener('storage', sync);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('storage', sync);
        };
    }, []);

    function save() {
        if (!text.trim() || !baseline || invalid) return;
        try {
            setQuestions(saveQuarterlyQuestion(window.localStorage, snapshot, { text, metric, direction, threshold }));
            window.dispatchEvent(new Event(quarterlyQuestionsChanged));
            setText('');
            setTarget('');
            setError('');
            setMessage('Quarterly question saved on this device.');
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

    return <details className={styles.questions} id="v1086-quarterly-questions">
        <summary>Next-quarter questions{local.length > 0 && ` · ${local.length} saved for ${snapshot.symbol}`}</summary>
        <p>Check the next reported fiscal quarter. Anyone using this browser profile can see saved questions.</p>
        {local.length > 0 && <p>These are the original tests. Review and carry them forward in Research inbox.
            Clearing a question also clears its reviews.</p>}
        {questions && (questions.length >= quarterlyQuestionLimit
            ? <p>All {quarterlyQuestionLimit} quarterly spaces are in use. Clear a question to save another.</p>
            : !snapshot.quarterly ? <p>No separate SEC quarter is available to start a test.</p>
                : <form autoComplete="off" onSubmit={event => { event.preventDefault(); save(); }}>
                    <label>Quarterly question for US {snapshot.symbol}
                        <input required spellCheck={false} value={text} maxLength={quarterlyQuestionLength}
                            onChange={event => setText(event.target.value)} placeholder="What do you want to check?" />
                    </label>
                    <div className={styles.fields}>
                        <label>Quarterly figure
                            <select value={metric} onChange={event => { setMetric(event.target.value as QuarterlyQuestion['metric']); setTarget(''); }}>
                                <option value="growth">{quarterlyMetrics.growth}</option>
                                <option value="margin">{quarterlyMetrics.margin}</option>
                            </select>
                        </label>
                        <label>Look for
                            <select value={direction} onChange={event => setDirection(event.target.value as QuarterlyQuestion['direction'])}>
                                <option value="higher">Higher than</option>
                                <option value="lower">Lower than</option>
                            </select>
                        </label>
                        <label>Threshold (%) · optional
                            <input inputMode="decimal" placeholder="Use baseline" value={target} aria-invalid={invalid}
                                onChange={event => setTarget(event.target.value)} />
                        </label>
                    </div>
                    <p>{metric === 'growth' ? 'Sales growth compares each quarter with the same fiscal quarter a year earlier.'
                        : 'Operating margin is operating income divided by sales for that quarter.'}</p>
                    {baseline ? <>
                        <Figure label="Baseline" row={baseline} />
                        {!invalid && <p>{targetLabel(nextFiscalQuarter(baseline))} · {quarterlyMetrics[metric]} {direction} than {number.format(threshold ?? baseline.value)}%</p>}
                    </> : <p>Baseline unavailable for this figure. Try the other quarterly figure.</p>}
                    {invalid && <p role="alert">Enter a percentage without the % sign or leave the threshold blank.</p>}
                    <button type="submit" className={layout.primaryBtn} disabled={!text.trim() || !baseline || invalid}>Save quarterly question</button>
                </form>)}
        <div role="status">{message}</div>
        {error && <p role="alert">{error}</p>}
        {local.map(item => {
            // An explicit save can follow the snapshot check in this same visit.
            const result = evaluateQuarterlyQuestion(item, snapshot, Math.max(now, Date.parse(item.savedAt)));
            return <article key={item.savedAt}>
                <h3>{item.text}</h3>
                <small>US {item.symbol} · Saved {formatResearchTimestamp(item.savedAt)}</small>
                <p>{targetLabel(item.target)} · {quarterlyMetrics[item.metric]} {item.direction} than {number.format(item.threshold ?? item.baseline.value)}%</p>
                <Figure label="Saved" row={item.baseline} />
                {result.latest && result.kind !== 'waiting' && <Figure label="Latest" row={result.latest} />}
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
