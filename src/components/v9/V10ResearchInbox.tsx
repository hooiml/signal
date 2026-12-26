'use client';

import Link from 'next/link';
import { useContext, useEffect, useRef, useState } from 'react';
import { readResearchSnapshot } from '@/components/shared/read-research-snapshot';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import { listingVisitKey, readListingVisits, type ListingVisit } from '@/lib/research/v10-listing-visit';
import { inboxGroups, inboxKey, inboxListings, inboxReading, inboxRows, statementAnchor } from '@/lib/research/v10-research-inbox';
import { annualMetrics, isQuestionStorageKey, questionStorageKey, questionsChanged, readQuestions, type ResearchQuestion } from '@/lib/research/v10-research-questions';
import { V9Navigation } from './v9-navigation';
import layout from './v9-workspace.module.css';
import styles from './v10-research-questions.module.css';

export function V10ResearchInbox({ current }: { readonly current: ListingVisit | null }) {
    const href = useContext(V9Navigation);
    const [questions, setQuestions] = useState<ResearchQuestion[] | null>([]);
    const [visits, setVisits] = useState<ListingVisit[]>([]);
    const [refreshed, setRefreshed] = useState(new Map<string, ListingVisit | null>());
    const [pending, setPending] = useState('');
    const request = useRef<AbortController | null>(null);

    function load() {
        const now = Date.now();
        try {
            setQuestions(readQuestions(window.localStorage, now));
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
            if (isQuestionStorageKey(event.key)) load();
        };
        // Storage events only reach other tabs. The editor signals successful writes in this tab.
        window.addEventListener('storage', sync);
        window.addEventListener(questionsChanged, load);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('storage', sync);
            window.removeEventListener(questionsChanged, load);
            request.current?.abort();
        };
    }, []);

    const listings = inboxListings(questions ?? []);
    const rows = inboxRows(questions ?? [], visits, current, refreshed);
    async function refresh(key: string) {
        const listing = listings.get(key);
        if (!listing || request.current) return;
        const controller = new AbortController();
        request.current = controller;
        setPending(key);
        let reading: ListingVisit | null = null;
        try {
            const snapshot = await readResearchSnapshot(listing.symbol, listing.market, controller.signal);
            reading = inboxReading(snapshot, Date.now());
        } catch {
            // Keep the saved baseline and make a failed check distinct from unchanged evidence.
        } finally {
            if (!controller.signal.aborted) {
                setRefreshed(previous => new Map(previous).set(key, reading));
                request.current = null;
                setPending('');
            }
        }
    }

    return <details id="v10-research-inbox" className={styles.questions} onToggle={event => {
        if (event.currentTarget.open) load();
    }}>
        <summary>Research inbox{rows.length > 0 && ` · ${rows.filter(row => row.group === inboxGroups[0]).length} with new evidence`}</summary>
        {!questions ? <p role="alert">Cannot read this device’s questions. Open Research questions to retry or clear them.</p>
            : !rows.length ? <p>Save a question in Research questions above to compare annual figures across listings.</p>
                : <>
                    <p>Using readings from this tab. Refresh one listing to check all its questions. Manage or clear them in Research questions above.</p>
                    <div className={styles.actions}>
                        {[...listings].map(([key, { market, symbol }]) => <button type="button" className={layout.ghostBtn}
                            key={key} disabled={!!pending} onClick={() => refresh(key)}>Refresh {market} {symbol}</button>)}
                    </div>
                    <div role="status">{pending ? `Checking ${pending.replace(':', ' ')}…`
                        : inboxGroups.map(group => `${group} · ${rows.filter(row => row.group === group).length}`).join(' / ')}</div>
                    {inboxGroups.map(group => {
                        const entries = rows.filter(row => row.group === group);
                        return entries.length > 0 && <section key={group} aria-label={group}>
                            <h3>{group}</h3>
                            {entries.map(({ question, latest, reason }) => {
                                const { market, symbol, metric, baseline } = question;
                                return <article key={questionStorageKey(question) + ':' + question.savedAt}>
                                    <small>{market} {symbol} · {annualMetrics[metric]} · {baseline.source}</small>
                                    <strong>{question.text}</strong>
                                    <p>{reason}</p>
                                    <small>Saved year ending {baseline.period}
                                        {latest && ` → ${latest.period} · Retrieved ${formatResearchTimestamp(latest.fetchedAt)}`}</small>
                                    {href && listings.has(inboxKey(question)) && <div className={styles.actions}>
                                        <Link prefetch={false} href={href('research', { market, ticker: symbol, tab: 'financials' })
                                            + '#' + statementAnchor(metric)}>Open {market} {symbol} statement</Link>
                                    </div>}
                                </article>;
                            })}
                        </section>;
                    })}
                </>}
    </details>;
}
