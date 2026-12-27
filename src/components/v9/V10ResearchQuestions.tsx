'use client';

import Link from 'next/link';
import { useContext, useEffect, useEffectEvent, useRef, useState } from 'react';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import type { ListingVisit } from '@/lib/research/v10-listing-visit';
import {
    annualMetrics, clearQuestion, compareQuestion, ideaQuestionDraft, isQuestionStorageKey, questionEvidence, questionLength,
    questionLimit, questionStorageKey, questionsChanged, readQuestions, saveQuestion, type Direction, type QuestionMetric, type ResearchQuestion,
} from '@/lib/research/v10-research-questions';
import { V9Navigation } from './v9-navigation';
import layout from './v9-workspace.module.css';
import styles from './v10-research-questions.module.css';

const metrics = Object.keys(annualMetrics) as QuestionMetric[];
const anchor = 'v10-research-questions';
const draftEvent = 'v10-draft-idea-question';
const number = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 17 });
const definitions = {
    revenue: 'Total sales reported for the fiscal year.',
    income: 'Profit or loss after expenses and taxes for the fiscal year.',
    flow: 'Operating cash flow minus capital spending for the fiscal year.',
    margin: 'Operating income divided by revenue for the same year, as a percentage.',
    conversion: 'Free cash flow divided by positive net income for the same year, as a percentage.',
};

export function openIdeaQuestion() {
    document.getElementById(anchor)?.dispatchEvent(new Event(draftEvent));
}

const percent = (metric: QuestionMetric) => metric === 'margin' || metric === 'conversion';

function figure(metric: QuestionMetric, evidence: ResearchQuestion['baseline']) {
    const amount = number.format(evidence.value);
    return `${evidence.period} · ${percent(metric) ? amount + '%' : evidence.currency + ' ' + amount}`;
}

function criterion(metric: QuestionMetric, direction: Direction, currency: string, threshold?: number) {
    const target = threshold === undefined ? 'baseline' : percent(metric) ? threshold + '%' : currency + ' ' + threshold;
    return `${annualMetrics[metric]} · ${direction} than ${target}`;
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
    const [target, setTarget] = useState('');
    const threshold = target.trim() ? Number(target) : undefined;
    const invalid = threshold !== undefined && (!Number.isFinite(threshold) || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(target.trim()));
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

    const draft = useEffectEvent(() => {
        const panel = disclosure.current;
        if (!panel) return;
        const idea = current && ideaQuestionDraft(new URLSearchParams(window.location.search), current);
        const input = panel.querySelector('input');
        if (idea && current?.annual && questions && questions.length < questionLimit) {
            if (!text && !target) {
                setText(idea.text);
                setMetric(idea.metric);
                setDirection('higher');
                setMessage('Draft from Trending. Edit the test before saving.');
            } else setMessage('Your draft is still here. Clear the question and threshold to start from Trending.');
        }
        panel.open = true;
        (input ?? panel.querySelector('summary'))?.focus({ preventScroll: true });
        panel.scrollIntoView({ block: 'start' });
    });

    useEffect(() => {
        const panel = disclosure.current;
        const startDraft = () => draft();
        panel?.addEventListener(draftEvent, startDraft);
        const timer = window.setTimeout(() => {
            load();
            if (panel && window.location.hash === '#' + anchor) {
                panel.open = true;
                panel.querySelector('summary')?.focus({ preventScroll: true });
                panel.scrollIntoView({ block: 'start' });
            }
        }, 0);
        const sync = (event: StorageEvent) => {
            if (isQuestionStorageKey(event.key)) load();
        };
        window.addEventListener('storage', sync);
        return () => {
            window.clearTimeout(timer);
            panel?.removeEventListener(draftEvent, startDraft);
            window.removeEventListener('storage', sync);
        };
    }, []);

    function save() {
        if (!current || !baseline || !text.trim() || invalid) return;
        try {
            setQuestions(saveQuestion(window.localStorage, {
                text: text.trim(), metric, direction, threshold, baseline, market: current.market,
                symbol: current.symbol,
            }));
            window.dispatchEvent(new Event(questionsChanged));
            setText('');
            setTarget('');
            setError('');
            setMessage('Question saved on this device.');
        } catch {
            setMessage('');
            setError('Question not saved. Check browser storage and try again.');
        }
    }

    function clear(question: ResearchQuestion | null) {
        if (question === null && !window.confirm('Clear all annual questions and their reviews in this browser? Quarterly questions will stay saved.')) return;
        try {
            setQuestions(clearQuestion(window.localStorage, question));
            window.dispatchEvent(new Event(questionsChanged));
            setError('');
            setMessage(question ? 'Question cleared.' : 'Annual questions cleared. Quarterly questions are unchanged.');
        } catch {
            setMessage('');
            setError('Could not clear saved questions. Check browser storage and try again.');
        }
    }

    const here = (item: ResearchQuestion) => !!listing && item.market === listing.market && item.symbol === listing.symbol;
    const local = questions?.filter(here) ?? [];
    const others = new Map(questions?.filter(item => !here(item)).map(item => [item.market + ' ' + item.symbol, item] as const));
    const full = questions !== null && questions.length >= questionLimit;
    return <details className={styles.questions} id={anchor} ref={disclosure}>
        <summary>Research questions{questions?.length ? ` · ${questions.length} saved on this device` : ''}</summary>
        <p>Check the next annual figure against your baseline or a threshold you choose.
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
                    <select value={metric} onChange={event => { setMetric(event.target.value as QuestionMetric); setTarget(''); }}>
                        {metrics.map(key => <option key={key} value={key}>{annualMetrics[key]}</option>)}
                    </select>
                </label>
                <label>Look for
                    <select value={direction} onChange={event => setDirection(event.target.value as Direction)}>
                        <option value="higher">Higher than {threshold === undefined ? 'baseline' : 'threshold'}</option>
                        <option value="lower">Lower than {threshold === undefined ? 'baseline' : 'threshold'}</option>
                    </select>
                </label>
                <label>Threshold ({percent(metric) ? '%' : current.annual.currency}) · optional
                    <input inputMode="decimal" value={target} placeholder="Use baseline" aria-invalid={invalid}
                        onChange={event => setTarget(event.target.value)} />
                </label>
            </div>
            <p>{definitions[metric]} {baseline?.start && `Fiscal year from ${baseline.start} to ${baseline.period}.`}</p>
            <p>{baseline ? `Baseline · ${figure(metric, baseline)} · ${baseline.source}`
                : 'No verified baseline for this figure. Choose another annual figure.'}</p>
            {invalid ? <p role="alert">Enter a number without separators or leave the threshold blank.</p>
                : baseline && <p>Next fiscal year · {criterion(metric, direction, baseline.currency, threshold)}</p>}
            <button type="submit" className={layout.primaryBtn} disabled={!text.trim() || !baseline || invalid}>Save question on this device</button>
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
            return <article key={`${questionStorageKey(item)}:${item.savedAt}`}>
                <h3>{item.text}</h3>
                <small>{item.market} {item.symbol} · Saved {formatResearchTimestamp(item.savedAt)}</small>
                <p>{criterion(item.metric, item.direction, item.baseline.currency, item.threshold)}</p>
                <p>Saved year · {figure(item.metric, item.baseline)}</p>
                {latest && <p>Current reading · {figure(item.metric, latest)}</p>}
                {!latest && current?.annual && <p>Current reading · {current.annual.period} · {current.annual.source} · Figure unavailable</p>}
                {result && <p><strong>{result.status}</strong></p>}
                <small>{item.baseline.source} · Retrieved {formatResearchTimestamp(item.baseline.fetchedAt)}
                    {latest && latest.fetchedAt !== item.baseline.fetchedAt && ` → ${formatResearchTimestamp(latest.fetchedAt)}`}</small>
                <div className={styles.actions}>
                    {current?.annual && <Link prefetch={false} href={financialsHref}>Review financials</Link>}
                    <button className={layout.ghostBtn} type="button" onClick={() => clear(item)}>Clear question</button>
                </div>
            </article>;
        })}
        <div className={styles.actions}>
            {error && <button type="button" className={layout.ghostBtn} onClick={load}>Retry storage</button>}
            {(!!questions?.length || (!questions && error)) &&
                <button type="button" className={layout.ghostBtn} onClick={() => clear(null)}>Clear all annual questions</button>}
        </div>
    </details>;
}
