'use client';

import Link from 'next/link';
import { useContext, useEffect, useRef, useState } from 'react';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import type { ListingVisit } from '@/lib/research/v10-listing-visit';
import {
    annualMetrics, clearQuestion, compareQuestion, questionEvidence, questionKey, questionLength, questionLimit,
    readQuestions, saveQuestion, type Direction, type QuestionMetric, type ResearchQuestion,
} from '@/lib/research/v10-research-questions';
import { V9Navigation } from './v9-navigation';
import layout from './v9-workspace.module.css';
import styles from './v10-research-questions.module.css';

const metrics = Object.keys(annualMetrics) as QuestionMetric[];
const anchor = 'v10-research-questions';
const number = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 17 });

function figure(metric: QuestionMetric, evidence: ResearchQuestion['baseline']) {
    const amount = number.format(evidence.value);
    return `${evidence.period} · ${metric === 'margin' ? amount + '%' : evidence.currency + ' ' + amount}`;
}

export function V10ResearchQuestions({ current, listing = current, financialsHref }: {
    readonly current: ListingVisit | null;
    readonly listing?: Pick<ListingVisit, 'market' | 'symbol'> | null;
    readonly financialsHref: string;
}) {
    const href = useContext(V9Navigation);
    const disclosure = useRef<HTMLDetailsElement>(null);
    const [questions, setQuestions] = useState<ResearchQuestion[] | null>(null);
    const [metric, setMetric] = useState<QuestionMetric>(() => metrics.find(key => questionEvidence(current, key)) ?? 'revenue');
    const [direction, setDirection] = useState<Direction>('higher');
    const [text, setText] = useState('');
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const baseline = questionEvidence(current, metric);

    function load() {
        setMessage('');
        try {
            setQuestions(readQuestions(window.localStorage, Date.now()));
            setError('');
        } catch {
            setQuestions(null);
            setError('Cannot read saved questions. Check browser storage or clear the saved questions to start over.');
        }
    }

    useEffect(() => {
        const timer = window.setTimeout(() => {
            load();
            const panel = disclosure.current;
            if (panel && window.location.hash === '#' + anchor) {
                panel.open = true;
                panel.querySelector('summary')?.focus({ preventScroll: true });
                panel.scrollIntoView({ block: 'start' });
            }
        }, 0);
        const sync = (event: StorageEvent) => {
            if (event.key === null || event.key === questionKey) load();
        };
        window.addEventListener('storage', sync);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('storage', sync);
        };
    }, []);

    function save() {
        if (!current || !baseline || !text.trim()) return;
        try {
            setQuestions(saveQuestion(window.localStorage, {
                text: text.trim(), metric, direction, baseline, market: current.market,
                symbol: current.symbol,
            }));
            setText('');
            setError('');
            setMessage('Question saved on this device.');
        } catch {
            setMessage('');
            setError('Question not saved. Check browser storage and try again.');
        }
    }

    function clear(savedAt: string | null) {
        if (savedAt === null && !window.confirm('Clear saved questions for all listings in this browser?')) return;
        try {
            setQuestions(clearQuestion(window.localStorage, savedAt));
            setError('');
            setMessage(savedAt ? 'Question cleared.' : 'All questions cleared.');
        } catch {
            setMessage('');
            setError('Could not clear saved questions. Check browser storage and try again.');
        }
    }

    const here = (item: ResearchQuestion) => !!listing && item.market === listing.market && item.symbol === listing.symbol;
    const local = questions?.filter(here) ?? [];
    const others = new Map(questions?.filter(item => !here(item)).map(item => [item.market + ' ' + item.symbol, item] as const));
    const full = questions?.length === questionLimit;
    return <details className={styles.questions} id={anchor} ref={disclosure}>
        <summary>Research questions{questions?.length ? ` · ${questions.length} saved on this device` : ''}</summary>
        <p>Check the next annual figure against your baseline. You decide if it answers your question.
            Questions stay in this browser and are visible to anyone using this profile.</p>
        {others.size > 0 && href && <nav className={styles.actions} aria-label="Other listings with questions">
            <span>Revisit</span>
            {[...others].map(([label, { symbol, market }]) => <Link key={label} prefetch={false}
                href={href('research', { market, ticker: symbol }) + '#' + anchor}>{label}</Link>)}
        </nav>}
        {questions && !full && current?.annual && <form autoComplete="off" onSubmit={event => { event.preventDefault(); save(); }}>
            <label>Question for {current.market} {current.symbol}
                <input value={text} onChange={event => setText(event.target.value)} maxLength={questionLength} spellCheck={false}
                    required placeholder="Will revenue grow next year?" />
            </label>
            <div className={styles.fields}>
                <label>Annual figure
                    <select value={metric} onChange={event => setMetric(event.target.value as QuestionMetric)}>
                        {metrics.map(key => <option key={key} value={key}>{annualMetrics[key]}</option>)}
                    </select>
                </label>
                <label>Look for
                    <select value={direction} onChange={event => setDirection(event.target.value as Direction)}>
                        <option value="higher">Higher than baseline</option>
                        <option value="lower">Lower than baseline</option>
                    </select>
                </label>
            </div>
            <p>{baseline ? `Baseline · ${figure(metric, baseline)} · ${baseline.source}`
                : 'No verified baseline for this figure. Choose another annual figure.'}</p>
            <button type="submit" className={layout.primaryBtn} disabled={!text.trim() || !baseline}>Save question on this device</button>
        </form>}
        {questions && !current?.annual && <p>{current
            ? 'Saving needs a dated annual figure for this listing. A quote alone cannot answer a financial question.'
            : 'A current research snapshot is needed to save or check a question.'}</p>}
        {full && current?.annual && <p>All {questionLimit} spaces are in use. Clear a question to save another.</p>}
        <div role="status">{message}</div>
        {error && <p role="alert">{error}</p>}
        {local.map(item => {
            const result = current && compareQuestion(item, current);
            const latest = result?.latest;
            return <article key={item.savedAt}>
                <h3>{item.text}</h3>
                <small>{item.market} {item.symbol} · Saved {formatResearchTimestamp(item.savedAt)}</small>
                <p>{annualMetrics[item.metric]} · {item.direction} than baseline</p>
                <p>Saved year · {figure(item.metric, item.baseline)}</p>
                {latest && <p>Current reading · {figure(item.metric, latest)}</p>}
                {!latest && current?.annual && <p>Current reading · {current.annual.period} · {current.annual.source} · Figure unavailable</p>}
                {result && <p><strong>{result.status}</strong></p>}
                <small>{item.baseline.source} · Retrieved {formatResearchTimestamp(item.baseline.fetchedAt)}
                    {latest && latest.fetchedAt !== item.baseline.fetchedAt && ` → ${formatResearchTimestamp(latest.fetchedAt)}`}</small>
                <div className={styles.actions}>
                    {current?.annual && <Link prefetch={false} href={financialsHref}>Review financials</Link>}
                    <button className={layout.ghostBtn} type="button" onClick={() => clear(item.savedAt)}>Clear question</button>
                </div>
            </article>;
        })}
        <div className={styles.actions}>
            {error && <button type="button" className={layout.ghostBtn} onClick={load}>Retry storage</button>}
            {(!!questions?.length || (!questions && error)) &&
                <button type="button" className={layout.ghostBtn} onClick={() => clear(null)}>Clear all saved questions</button>}
        </div>
    </details>;
}
