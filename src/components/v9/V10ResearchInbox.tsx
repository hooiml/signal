'use client';

import Link from 'next/link';
import { useContext, useEffect, useRef, useState } from 'react';
import { readResearchSnapshot } from '@/components/shared/read-research-snapshot';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import {
    quarterlyInboxRow, quarterlyQuestionKey, quarterlyQuestionsChanged, readQuarterlyQuestions,
    updateQuarterReview, type QuarterlyQuestion,
} from '@/lib/research/v1086-quarterly-questions';
import { V1087QuarterReview } from './V1087QuarterReview';
import {
    annualInboxRows, annualReviewKey, annualReviewLimit, changeAnnualReview, readAnnualReviews, type AnnualReview, type ReviewAction,
} from '@/lib/research/v10-annual-reviews';
import { listingVisitKey, readListingVisits, type ListingVisit } from '@/lib/research/v10-listing-visit';
import { inboxGroups, inboxKey, inboxListings, inboxReading, statementAnchor } from '@/lib/research/v10-research-inbox';
import { annualMetrics, isQuestionStorageKey, questionStorageKey, questionsChanged, readQuestions, type ResearchQuestion } from '@/lib/research/v10-research-questions';
import { V9Navigation } from './v9-navigation';
import layout from './v9-workspace.module.css';
import styles from './v10-research-questions.module.css';

const groups = [...inboxGroups, 'Reviewed'] as const;
const number = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 17 });

function amount({ metric, baseline }: ResearchQuestion, value: number) {
    const figure = number.format(value);
    return metric === 'margin' || metric === 'conversion' ? figure + '%' : baseline.currency + ' ' + figure;
}

function Figures({ question, latest }: { question: ResearchQuestion; latest: ResearchQuestion['baseline'] | null }) {
    const { baseline } = question;
    return <>
        <p>Baseline · {baseline.period} · {amount(question, baseline.value)}
            {latest && <><br />Comparison · {latest.period} · {amount(question, latest.value)}</>}</p>
        <small>Retrieved {formatResearchTimestamp(baseline.fetchedAt)}
            {latest && ` → ${formatResearchTimestamp(latest.fetchedAt)}`}</small>
    </>;
}

export function V10ResearchInbox({ current, snapshot }: {
    readonly current: ListingVisit | null;
    readonly snapshot?: ResearchSnapshot;
}) {
    const href = useContext(V9Navigation);
    const [questions, setQuestions] = useState<ResearchQuestion[] | null>([]);
    const [quarterly, setQuarterly] = useState<QuarterlyQuestion[] | null>([]);
    const [assessedAt, setAssessedAt] = useState(0);
    const [quarterReadings, setQuarterReadings] = useState(new Map<string, ResearchSnapshot | null>());
    const [reviews, setReviews] = useState<AnnualReview[] | null>([]);
    const [hasSavedReviews, setHasSavedReviews] = useState(false);
    const [reviewError, setReviewError] = useState('');
    const [visits, setVisits] = useState<ListingVisit[]>([]);
    const [refreshed, setRefreshed] = useState(new Map<string, ListingVisit | null>());
    const [pending, setPending] = useState('');
    const request = useRef<AbortController | null>(null);
    const focusQuestion = useRef<ResearchQuestion | null>(null);

    function load(changed = false) {
        const now = Date.now();
        setAssessedAt(now);
        try {
            setQuarterly(readQuarterlyQuestions(window.localStorage, now));
        } catch {
            setQuarterly(null);
        }
        setReviewError('');
        try {
            const saved = readQuestions(window.localStorage, now);
            setQuestions(saved);
            try {
                setReviews(readAnnualReviews(window.localStorage, saved, now, changed));
                // Older releases can delete a question while this inbox is closed. Keep clear available.
                setHasSavedReviews(window.localStorage.getItem(annualReviewKey) !== null);
            } catch {
                setReviews(null);
            }
        } catch {
            setQuestions(null);
        }
        try {
            setVisits(readListingVisits(window.sessionStorage.getItem(listingVisitKey), now));
        } catch {
            setVisits([]);
        }
    }

    useEffect(() => {
        const timer = window.setTimeout(load, 0);
        const sync = (event: StorageEvent) => {
            if (isQuestionStorageKey(event.key)) load(true);
            else if (event.key === annualReviewKey || event.key === quarterlyQuestionKey) load();
        };
        const onQuarterlyChanged = () => load();
        const onQuestionsChanged = () => load(true);
        // Storage events only reach other tabs. The editor signals successful writes in this tab.
        window.addEventListener('storage', sync);
        window.addEventListener(questionsChanged, onQuestionsChanged);
        window.addEventListener(quarterlyQuestionsChanged, onQuarterlyChanged);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('storage', sync);
            window.removeEventListener(questionsChanged, onQuestionsChanged);
            window.removeEventListener(quarterlyQuestionsChanged, onQuarterlyChanged);
            request.current?.abort();
        };
    }, []);

    function readingFor(question: QuarterlyQuestion) {
        const key = inboxKey(question);
        if (quarterReadings.has(key)) return quarterReadings.get(key) ?? null;
        return snapshot ?? null;
    }
    const quarterRows = (quarterly ?? []).map(item => quarterlyInboxRow(item, readingFor(item), assessedAt));
    const rows = annualInboxRows(questions ?? [], reviews ?? [], visits, current, refreshed);
    const allRows = [...rows, ...quarterRows];
    const listings = inboxListings(allRows.filter(row => row.group !== 'Reviewed').map(row => row.question));
    const annualLinks = inboxListings(questions ?? []);
    function changeQuarter(item: QuarterlyQuestion, action: 'review' | 'carry' | 'undo') {
        try {
            const now = Date.now();
            setQuarterly(updateQuarterReview(window.localStorage, item, readingFor(item), action, now));
            setAssessedAt(now);
            setReviewError('');
        } catch {
            load();
            setReviewError('Quarterly review not updated. Check the saved question and browser storage, then try again.');
        }
    }
    const full = reviews?.length === annualReviewLimit;
    function change(row: typeof rows[number], action: ReviewAction) {
        try {
            const updated = changeAnnualReview(window.localStorage, row, action);
            focusQuestion.current = row.original;
            setReviews(updated);
            setHasSavedReviews(updated.length > 0);
            setReviewError('');
        } catch {
            load();
            setReviewError('Review not updated. Check the saved question and browser storage, then try again.');
        }
    }

    function clearReviews() {
        if (!window.confirm('Clear all annual reviews and carried baselines in this browser? Your original questions will stay saved.')) return;
        try {
            window.localStorage.removeItem(annualReviewKey);
            load();
        } catch {
            setReviewError('Could not clear annual reviews. Check browser storage and try again.');
        }
    }

    async function refresh(key: string) {
        const listing = listings.get(key);
        if (!listing || request.current) return;
        const controller = new AbortController();
        request.current = controller;
        setPending(key);
        let reading: ListingVisit | null = null;
        let fresh: ResearchSnapshot | null = null;
        try {
            fresh = await readResearchSnapshot(listing.symbol, listing.market, controller.signal);
            reading = inboxReading(fresh, Date.now());
        } catch {
            // Keep the saved baseline and make a failed check distinct from unchanged evidence.
        } finally {
            if (!controller.signal.aborted) {
                setRefreshed(previous => new Map(previous).set(key, reading));
                if (quarterly?.some(item => inboxKey(item) === key)) {
                    setQuarterReadings(previous => new Map(previous).set(key, fresh));
                    setAssessedAt(Date.now());
                }
                request.current = null;
                setPending('');
            }
        }
    }

    return <details id="v10-research-inbox" className={styles.questions} onToggle={event => {
        if (event.currentTarget.open) load();
    }}>
        <summary>Research inbox{allRows.length > 0 && ` · ${allRows.filter(row => row.group === inboxGroups[0]).length} with new evidence`}</summary>
        {!quarterly && <p role="alert">Cannot read quarterly questions. Open Next-quarter questions on a US stock to retry or clear them.</p>}
        {reviewError && <p role="alert">{reviewError}</p>}
        {reviews === null && <p role="alert">Cannot read annual reviews. Showing original questions only. Retry or clear reviews to continue.</p>}
        {full && <p>All {annualReviewLimit} reviews are in use. Undo a review or clear reviews to make space.</p>}
        {(reviews === null || hasSavedReviews) && <div className={styles.actions}>
            {reviews === null && <button type="button" className={layout.ghostBtn} onClick={() => load()}>Retry reviews</button>}
            <button type="button" className={layout.ghostBtn} onClick={clearReviews}>Clear all annual reviews</button>
        </div>}
        {!questions && <p role="alert">Cannot read this device’s questions. Open Research questions to retry or clear them.</p>}
        {!allRows.length ? questions && quarterly && <p>Save a question in Research questions or Next-quarter questions to compare figures across listings.</p>
                : <>
                    <p>Refresh a listing to check its questions. Reviews stay in this browser profile.
                        Carrying forward changes the inbox baseline only. Manage original questions above.</p>
                    <div className={styles.actions}>
                        {[...listings].map(([key, { market, symbol }]) => <button type="button" className={layout.ghostBtn}
                            key={key} disabled={!!pending} onClick={() => refresh(key)}>Refresh {market} {symbol}</button>)}
                    </div>
                    <div role="status">{pending ? `Checking ${pending.replace(':', ' ')}…`
                        : groups.map(group => `${group} · ${allRows.filter(row => row.group === group).length}`).join(' / ')}</div>
                    {groups.map(group => {
                        const entries = rows.filter(row => row.group === group);
                        const quarters = quarterRows.filter(row => row.group === group);
                        return (entries.length + quarters.length > 0) && <section key={group} aria-label={group}>
                            <h3>{group}</h3>
                            {quarters.map(row => <V1087QuarterReview key={row.original.savedAt} row={row}
                                pending={!!pending} change={action => changeQuarter(row.original, action)} />)}
                            {entries.map(row => {
                                const { question, original, latest, reason, history } = row;
                                const { market, symbol, metric, baseline, threshold, direction } = question;
                                const last = history.at(-1);
                                const prior = history.filter(item => item.carriedAt);
                                return <article key={questionStorageKey(original) + ':' + original.savedAt} tabIndex={-1} ref={node => {
                                    // A review moves the question to a different group. Keep keyboard focus with it.
                                    if (node && focusQuestion.current === original) {
                                        focusQuestion.current = null;
                                        node.focus();
                                    }
                                }}>
                                    <small>{market} {symbol} · {annualMetrics[metric]} · {baseline.source}</small>
                                    <strong>{question.text}</strong>
                                    <p>Look for {direction} than {threshold === undefined ? 'baseline' : amount(question, threshold)}</p>
                                    <Figures question={question} latest={latest} />
                                    <p>{reason}</p>
                                    {last && !last.carriedAt && <small>Reviewed {formatResearchTimestamp(last.reviewedAt)}.
                                        Carry forward to use {amount(question, last.latest.value)} as the next baseline{threshold !== undefined && ' and keep the same threshold'}.</small>}
                                    {prior.length > 0 && <details>
                                        <summary>Previous reviews · {prior.length}</summary>
                                        {prior.map(review => <div key={review.latest.period}>
                                            <strong>{review.met ? 'Criterion met' : 'Criterion not met'} · {formatResearchTimestamp(review.reviewedAt)}</strong>
                                            <Figures question={{ ...original, baseline: review.baseline }} latest={review.latest} />
                                        </div>)}
                                    </details>}
                                    <div className={styles.actions}>
                                        {reviews && group === inboxGroups[0] && <button type="button" className={layout.primaryBtn}
                                            disabled={!!pending || full} onClick={() => change(row, 'review')}>Mark reviewed</button>}
                                        {last && !last.carriedAt && <button type="button" className={layout.primaryBtn}
                                            onClick={() => change(row, 'carry')}>Carry forward</button>}
                                        {last && <button type="button" className={layout.ghostBtn}
                                            onClick={() => change(row, 'undo')}>{last.carriedAt ? 'Undo carry' : 'Undo review'}</button>}
                                        {href && annualLinks.has(inboxKey(question)) && <Link prefetch={false}
                                            href={href('research', { market, ticker: symbol, tab: 'financials' })
                                                + '#' + statementAnchor(metric)}>Open {market} {symbol} statement</Link>}
                                    </div>
                                </article>;
                            })}
                        </section>;
                    })}
                </>}
    </details>;
}
