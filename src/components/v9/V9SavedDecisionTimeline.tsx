'use client';

import { useEffect, useMemo, useState } from 'react';
import { readResearchChart } from '@/components/v8/read-research-chart';
import { decisionPeriodReturns, reviewUtcDate, savedDecisionTimelines, type SavedDecisionTimeline } from '@/lib/research/outcome-analytics';
import type { ResearchRecord, ResearchReviewSnapshot } from '@/lib/types/research';
import styles from './v9-saved-decision.module.css';

const reasoningFields = [
    ['whyInterested', 'Thesis'], ['bullCase', 'Bull case'], ['bearCase', 'Bear case'],
    ['buyTrigger', 'Buy trigger'], ['sellTrigger', 'Sell trigger'], ['thesisBreak', 'Thesis invalidation'],
    ['notes', 'Notes'],
] as const;

function Reasoning({ snapshot, previous }: { snapshot: ResearchReviewSnapshot; previous?: ResearchReviewSnapshot }) {
    const fields = reasoningFields.filter(([field]) => previous
        ? snapshot[field] !== previous[field] : snapshot[field].trim());
    if (!fields.length) return <p>{previous ? 'Reasoning unchanged.' : 'Saved reasoning unavailable.'}</p>;
    return <dl className={styles.fields}>{fields.map(([field, label]) => <div key={field}>
        <dt>{label}</dt><dd>{snapshot[field].trim() || 'Removed in this review.'}</dd>
    </div>)}</dl>;
}

function ReviewEvidence({ evidence, original, review }: {
    evidence: Pick<ResearchRecord, 'acceptedEvidence' | 'documentEvidence'>;
    original: ResearchReviewSnapshot | null;
    review: ResearchReviewSnapshot | null;
}) {
    const entries = [
        ...evidence.acceptedEvidence.filter(item => !original?.acceptedEvidence.some(old =>
            old.id === item.id && JSON.stringify(old) === JSON.stringify(item)))
            .map(item => ({ key: 'finding:' + item.id, at: item.acceptedAt, title: item.title, text: item.summary })),
        ...evidence.documentEvidence.citations.filter(item => !original?.documentEvidence.citations.some(old =>
            old.id === item.id && old.contentDigest === item.contentDigest))
            .map(item => ({ key: 'citation:' + item.id, at: item.capturedAt, title: item.title, text: item.excerpt })),
    ].filter(item => review ? Date.parse(item.at) <= Date.parse(review.reviewedAt)
        : original && Date.parse(item.at) > Date.parse(original.reviewedAt))
        .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    if (!entries.length) return null;
    return <details><summary>{review ? 'Evidence saved with this review' : 'Evidence saved since this decision'} ({entries.length})</summary>
        <ul>{entries.map(item => <li key={item.key}><time dateTime={item.at}>{reviewUtcDate(item.at)}</time> · <strong>{item.title}</strong> · {item.text}</li>)}</ul>
    </details>;
}

const signed = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;

function PeriodReturns({ symbol, market, originalAt, reviewedAt }: Pick<SavedDecisionTimeline, 'symbol' | 'market'> & {
    originalAt: string; reviewedAt: string;
}) {
    const benchmark = market === 'MY' ? 'KLCI' : 'VOO';
    const benchmarkName = market === 'MY' ? 'FBM KLCI' : 'VOO';
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState<{ attempt: number; returns: ReturnType<typeof decisionPeriodReturns> | null }>();
    useEffect(() => {
        const controller = new AbortController();
        const stock = readResearchChart(symbol, market, controller.signal);
        const index = symbol === benchmark ? stock : readResearchChart(benchmark, market, controller.signal);
        Promise.all([stock, index]).then(([stockChart, benchmarkChart]) => {
            if (!controller.signal.aborted) setResult({ attempt,
                returns: decisionPeriodReturns(originalAt, reviewedAt, stockChart.points, benchmarkChart.points) });
        }).catch(() => {
            if (!controller.signal.aborted) setResult({ attempt, returns: null });
        });
        return () => controller.abort();
    }, [attempt, symbol, market, benchmark, originalAt, reviewedAt]);
    const ready = result?.attempt === attempt ? result : null;
    return <div className={styles.returns} role="status">
        <h4>Price returns through {reviewUtcDate(reviewedAt)}</h4>
        {!ready ? <p>Loading closing prices…</p> : !ready.returns
            ? <p>Price comparison unavailable. <button type="button" onClick={() => setAttempt(attempt + 1)}>Retry</button></p>
            : ready.returns.stock.change !== null && ready.returns.benchmark.change !== null ? <>
                <div className={styles.pair}><strong>{symbol} {signed(ready.returns.stock.change)}</strong>
                    <strong>{benchmarkName} {signed(ready.returns.benchmark.change)}</strong></div>
                <p>Closing prices on {reviewUtcDate(originalAt)} and {reviewUtcDate(reviewedAt)}. Excludes dividends.</p>
            </> : <><p>Price comparison unavailable.</p>
                {ready.returns.stock.missing.length > 0 && <p>{symbol} closing price missing for {ready.returns.stock.missing.join(' and ')}.</p>}
                {ready.returns.benchmark.missing.length > 0 && <p>{benchmarkName} closing price missing for {ready.returns.benchmark.missing.join(' and ')}.</p>}
            </>}
    </div>;
}

export function V9SavedDecisionTimeline({ records }: { records: readonly ResearchRecord[] }) {
    const choices = useMemo(() => savedDecisionTimelines(records), [records]);
    const [key, setKey] = useState('');
    const selected = choices.find(item => item.key === key) ?? choices[0];
    const original = selected?.original;
    const review = selected?.review;
    const record = selected && records.find(item => item.market === selected.market && item.symbol === selected.symbol);
    return <section className={styles.timeline} aria-labelledby="decision-timeline-title">
        <h2 id="decision-timeline-title">Saved decision timeline</h2>
        {!selected ? <p>No original decision snapshot is available for a timeline.</p> : <>
            <label>Saved decision<select value={selected.key} onChange={event => setKey(event.target.value)}>
                {choices.map(item => <option key={item.key} value={item.key}>{item.symbol} · {item.market} · {item.original
                    ? `${item.original.decisionJournal.decision} · ${reviewUtcDate(item.original.reviewedAt)}`
                    : 'Original unavailable'} · {item.review ? `Reviewed ${reviewUtcDate(item.review.reviewedAt)}` : 'Pending review'}</option>)}
            </select></label>
            <ol className={styles.steps}>
                <li><h3>Original decision {original && <time dateTime={original.reviewedAt}>{reviewUtcDate(original.reviewedAt)}</time>}</h3>
                    {original ? <><p>{original.decisionJournal.decision} · {original.decisionJournal.confidence} confidence</p>
                        <Reasoning snapshot={original} /></> : <p>Original decision and reasoning unavailable in saved history.</p>}
                </li>
                <li><h3>{review ? 'Linked review' : 'Pending review'} {review && <time dateTime={review.reviewedAt}>{reviewUtcDate(review.reviewedAt)}</time>}</h3>
                    {review ? <><p>Recorded assessment · {review.decisionJournal.priorOutcome}</p>
                        {review.decisionJournal.outcomeNote && <p className={styles.authored}>{review.decisionJournal.outcomeNote}</p>}
                        <Reasoning snapshot={review} previous={original ?? undefined} />
                    </> : <p>No later review links to this decision yet.</p>}
                    {record && <ReviewEvidence evidence={review ?? record} original={original ?? null} review={review ?? null} />}
                </li>
            </ol>
            {original && review && reviewUtcDate(original.reviewedAt) === reviewUtcDate(review.reviewedAt)
                ? <p className={styles.returns}>Price comparison unavailable. Both reviews fall on the same UTC date.</p>
                : original && review ? <PeriodReturns key={selected.key} market={selected.market} symbol={selected.symbol}
                originalAt={original.reviewedAt} reviewedAt={review.reviewedAt} />
                : <p className={styles.returns}>Price comparison unavailable until both dated reviews are present.</p>}
        </>}
    </section>;
}
