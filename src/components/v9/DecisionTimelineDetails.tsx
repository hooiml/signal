'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChartProvenance } from '@/components/ResearchChartProvenance';
import { readResearchChart } from '@/components/shared/read-research-chart';
import { decisionMarketZone, decisionPeriodReturns, maxSessionShiftDays, reviewUtcDate,
    type DecisionPriceConvention, type SavedDecisionTimeline } from '@/lib/research/outcome-analytics';
import type { ResearchRecord, ResearchReviewSnapshot } from '@/lib/types/research';
import styles from './v9-saved-decision.module.css';

const reasoningFields = [
    ['whyInterested', 'Thesis'], ['bullCase', 'Bull case'], ['bearCase', 'Bear case'],
    ['buyTrigger', 'Buy trigger'], ['sellTrigger', 'Sell trigger'], ['thesisBreak', 'Thesis invalidation'],
    ['notes', 'Notes'],
] as const;

export function Reasoning({ snapshot, previous }: { snapshot: ResearchReviewSnapshot; previous?: ResearchReviewSnapshot }) {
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

function describePriceDate(point: ReturnType<typeof decisionPeriodReturns>['start'], missingDates: readonly string[]) {
    if (point.issue) return point.issue;
    if (!point.date || missingDates.includes(point.date)) return 'Unavailable';
    if (!point.shift) return `${point.date} (exact date)`;
    return `${point.date} (${point.shift} calendar day${point.shift === 1 ? '' : 's'} earlier)`;
}

function PeriodReturns({ symbol, market, originalAt, reviewedAt }: Pick<SavedDecisionTimeline, 'symbol' | 'market'> & {
    originalAt: string; reviewedAt: string;
}) {
    const benchmark = market === 'MY' ? 'KLCI' : 'VOO';
    const benchmarkName = market === 'MY' ? 'FBM KLCI' : 'VOO';
    const [convention, setConvention] = useState<DecisionPriceConvention>('exact-utc');
    const [attempt, setAttempt] = useState(0);
    type Chart = Awaited<ReturnType<typeof readResearchChart>>;
    const [result, setResult] = useState<{ attempt: number; charts: [Chart, Chart] | null }>();
    useEffect(() => {
        const controller = new AbortController();
        const stock = readResearchChart(symbol, market, controller.signal);
        const index = symbol === benchmark ? stock : readResearchChart(benchmark, market, controller.signal);
        Promise.all([stock, index]).then(charts => {
            if (!controller.signal.aborted) setResult({ attempt, charts });
        }).catch(() => {
            if (!controller.signal.aborted) setResult({ attempt, charts: null });
        });
        return () => controller.abort();
    }, [attempt, symbol, market, benchmark]);
    const ready = result?.attempt === attempt ? result : null;
    const returns = useMemo(() => ready?.charts && decisionPeriodReturns(originalAt, reviewedAt,
        ready.charts[0], ready.charts[1], { convention, market }),
    [ready, originalAt, reviewedAt, convention, market]);
    return <div className={styles.returns}>
        <h4>Price returns</h4>
        <label>Comparison dates<select value={convention}
            onChange={event => setConvention(event.target.value === 'prior-session' ? 'prior-session' : 'exact-utc')}>
            <option value="exact-utc">Exact UTC dates</option>
            <option value="prior-session">Prior completed session</option>
        </select></label>
        <p>Decision <time dateTime={originalAt}>{originalAt}</time> · Review <time dateTime={reviewedAt}>{reviewedAt}</time></p>
        <p>{convention === 'exact-utc' ? 'Uses each saved UTC date’s close, which can fall after an intraday entry.'
            : `Uses the latest common session in the prior ${maxSessionShiftDays} calendar days. After midnight in ${decisionMarketZone[market]}, each series needs a later bar or provider confirmation of the close.`} Price only. Excludes dividends.</p>
        <div role="status">{!ready ? <p>Loading closing prices…</p> : !returns
            ? <p>Price comparison unavailable. <button type="button" onClick={() => setAttempt(attempt + 1)}>Retry</button></p>
            : <>
                {returns.stock.change !== null && returns.benchmark.change !== null
                    ? <div className={styles.pair}><strong>{symbol} {signed(returns.stock.change)}</strong>
                        <strong>{benchmarkName} {signed(returns.benchmark.change)}</strong></div>
                    : <p>Price comparison unavailable.</p>}
                {([['Decision', returns.start], ['Review', returns.end]] as const).map(([label, point]) =>
                    <p key={label}>{label} close · {describePriceDate(point, [...returns.stock.missing, ...returns.benchmark.missing])}</p>)}
                {returns.start.date && returns.end.date && !returns.distinct && <p>Two distinct, ordered price dates are required.</p>}
                {returns.stock.missing.length > 0 && <p>{symbol} closing price missing for {returns.stock.missing.join(' and ')}.</p>}
                {returns.benchmark.missing.length > 0 && <p>{benchmarkName} closing price missing for {returns.benchmark.missing.join(' and ')}.</p>}
            </>}
        </div>
        <ChartProvenance provenance={ready?.charts?.[0].provenance} label={`${symbol} chart data source`} />
        {symbol !== benchmark && <ChartProvenance provenance={ready?.charts?.[1].provenance} label={`${benchmarkName} chart data source`} />}
    </div>;
}

export function DecisionTimelineDetails({ selected, record }: { selected: SavedDecisionTimeline; record?: ResearchRecord }) {
    const { status, original, review } = selected;
    return <>
        <ol className={styles.steps}>
            <li><h3>Original decision {original && <time dateTime={original.reviewedAt}>{reviewUtcDate(original.reviewedAt)}</time>}</h3>
                {original ? <><p>{original.decisionJournal.decision} · {original.decisionJournal.confidence} confidence</p>
                    <Reasoning snapshot={original} /></> : <p>{status === 'invalid-link'
                    ? 'The linked snapshot does not contain an earlier recorded decision.'
                    : 'Original decision and reasoning unavailable in saved history.'}</p>}
            </li>
            <li><h3>{status === 'pending' ? 'Pending review' : status === 'reviewed' ? 'Linked review' : 'Unlinked assessment'} {review && <time dateTime={review.reviewedAt}>{reviewUtcDate(review.reviewedAt)}</time>}</h3>
                {review ? <><p>Recorded assessment · {review.decisionJournal.priorOutcome}</p>
                    {review.decisionJournal.decision !== 'Not recorded' && <p>New decision recorded in this review · {review.decisionJournal.decision}</p>}
                    {review.decisionJournal.outcomeNote && <p className={styles.authored}>{review.decisionJournal.outcomeNote}</p>}
                    <Reasoning snapshot={review} previous={original ?? undefined} />
                </> : <p>No later review links to this decision yet.</p>}
                {record && <ReviewEvidence evidence={review ?? record} original={original ?? null} review={review ?? null} />}
            </li>
        </ol>
        {original && review ? <PeriodReturns key={selected.key} market={selected.market} symbol={selected.symbol}
            originalAt={original.reviewedAt} reviewedAt={review.reviewedAt} />
            : <p className={styles.returns}>Price comparison unavailable until both dated reviews are present.</p>}
    </>;
}
