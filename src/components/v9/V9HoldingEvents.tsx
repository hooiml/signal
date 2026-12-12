import { useEffect, useState } from 'react';
import Link from 'next/link';
import { DIVIDEND_CASH_FLOW_CHANGE_EVENT, loadDividendCashFlowSnapshot } from '@/lib/portfolio/dividend-cashflow-client';
import { portfolioHoldingIdentity, type PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import { dueReviewReasons } from '@/lib/research/due-review';
import { checkedSavedListings, researchListingKey, researchSavedListingLimit } from '@/lib/research/listing-identity';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchCalendarEvent } from '@/lib/types/research-calendar';
import type { V9AlertsScanState } from './useV9AlertsScan';
import type { V9Href } from './v9-navigation';
import styles from './v9-insights.module.css';

type Entry = { date: string; title: string; source: string; url: string };

export function V9HoldingEvents({ rows, records, alerts, earnings, today, lastDay, href, loading, recordsFailed }: {
    rows: readonly PortfolioReconciledHolding[];
    records: readonly ResearchRecord[] | null;
    alerts: V9AlertsScanState;
    earnings: ReadonlyMap<string, ResearchCalendarEvent>;
    today: string;
    lastDay: string;
    href: V9Href;
    loading: boolean;
    recordsFailed?: boolean;
}) {
    const [dividends, setDividends] = useState(loadDividendCashFlowSnapshot);
    useEffect(() => {
        const refresh = () => setDividends(loadDividendCashFlowSnapshot());
        window.addEventListener('storage', refresh);
        window.addEventListener(DIVIDEND_CASH_FLOW_CHANGE_EVENT, refresh);
        return () => {
            window.removeEventListener('storage', refresh);
            window.removeEventListener(DIVIDEND_CASH_FLOW_CHANGE_EVENT, refresh);
        };
    }, []);
    const held = new Map(rows.map(row => [researchListingKey(row.holding.market, row.holding.symbol), row]));
    const checked = new Set(checkedSavedListings(records ?? []).map(record => researchListingKey(record.market, record.symbol)));
    const inScope = [...held.keys()].filter(key => checked.has(key)).length;
    const entries: Entry[] = [];
    for (const [key, { researchRecord: record }] of held) {
        if (!record || recordsFailed) continue;
        const { symbol: ticker, market } = record;
        const event = earnings.get(key);
        if (event && event.sourceDate <= lastDay && record.monitoringRules.earningsWithinDays !== null) {
            entries.push({ date: event.sourceDate, title: key + ' · Earnings estimate', source: 'Nasdaq Calendar',
                url: href('discover', { discover: 'calendar', market, ticker, calendarDate: event.sourceDate }) });
        }
        for (const review of dueReviewReasons(record, lastDay)) {
            if (review.kind === 'stale' && (review.date >= today || review.date === record.decisionJournal.nextReviewAt)) continue;
            entries.push({ date: review.date, title: key + (review.kind === 'scheduled' ? ' · Review' : ' · Review age deadline')
                + (review.date < today ? ' overdue' : ''), source: 'Journal', url: href('research', { market, ticker, tab: 'review' }) });
        }
    }
    const accounts = new Map(rows.map(({ holding }) => [portfolioHoldingIdentity(holding), holding.currency]));
    for (const event of dividends.snapshot?.events ?? []) {
        if (event.kind !== 'dividend' || accounts.get(portfolioHoldingIdentity(event)) !== event.currency) continue;
        for (const [date, kind] of [[event.exDate, 'Ex-dividend'], [event.paymentDate, 'Dividend payment']] as const) {
            if (!date || date < today || date > lastDay) continue;
            entries.push({ date, title: researchListingKey(event.market, event.symbol) + ' · ' + kind + ' · ' + event.accountLabel + ' ' + event.currency,
                source: 'Local dividend plan', url: href('portfolio', { tab: 'manage', planning: 'dividends' }) });
        }
    }
    const conditions = new Map<string, Entry>();
    const stamp = Date.parse(alerts.data?.generatedAt ?? '');
    const scanDate = Number.isFinite(stamp) ? new Date(stamp).toISOString().slice(0, 10) : null;
    const currentScan = scanDate === today && stamp <= new Date().getTime() + 60_000;
    if (scanDate && currentScan && !recordsFailed) {
        for (const item of [...alerts.sortedAlerts, ...alerts.matchedTriggers]) {
            const { symbol: ticker, market } = item;
            const key = researchListingKey(market, ticker);
            if (!held.has(key) || !checked.has(key)) continue;
            const rule = 'rule' in item ? item.rule : item.structuredTrigger?.rule;
            const id = rule ? 'rule:' + rule.id : 'id' in item ? 'alert:' + item.id : item.title;
            conditions.set(key + ':' + id, { date: scanDate, title: key + ' · ' + item.title, source: 'Alert check',
                url: href('research', { market, ticker, tab: rule ? 'monitoring' : 'overview' }) });
        }
    }
    const show = (events: Entry[]) => events.map(({ date, title, source, url }, index) =>
        <div key={index} className={styles.line}>
            <strong>{title}</strong>
            <Link prefetch={false} href={url} aria-label={title + ' · ' + source + ' · ' + date}>{source} · <time dateTime={date}>{date}</time></Link>
        </div>);
    const schedule = entries.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
    const matches = [...conditions.values()];
    const partial = alerts.data && (alerts.data.warnings.length > 0 || alerts.data.monitoredCount !== checked.size ||
        alerts.data.triggerCoverage.some(item => item.status === 'unavailable'));
    return <section className={styles.panel} aria-label="Upcoming events">
        <div className={styles.header}>
            <h3>Upcoming events</h3>
            {alerts.monitoredCount > 0 && !recordsFailed && <button type="button" disabled={alerts.status === 'loading'} onClick={alerts.scan}>
                {alerts.status === 'loading' ? 'Checking…' : 'Check saved conditions'}
            </button>}
        </div>
        <p>Held listings · {today} to {lastDay} UTC and overdue reviews</p>
        {recordsFailed ? <p role="status">Saved events unavailable.</p> : (!records || loading) && <p role="status">Checking saved events…</p>}
        {!dividends.snapshot && <p role="status">Local dividend plan unavailable.</p>}
        {show(schedule.slice(0, 4))}
        {schedule.length > 4 && <details><summary>More dates ({schedule.length - 4})</summary>{show(schedule.slice(4))}</details>}
        {!schedule.length && !loading && records && <p>No dates in the available records. See earnings coverage below.</p>}
        <div className={styles.gaps}>
            <strong>Triggered conditions · {matches.length ? matches.length + (matches.length === 1 ? ' held match' : ' held matches') : 'manual check'}</strong>
            {records && !recordsFailed && <p>{inScope} of {held.size} held listings in scope · first {researchSavedListingLimit} saved listings</p>}
            <p role="status">{!records && !recordsFailed ? 'Loading saved listings…'
                : recordsFailed || !alerts.monitoredCount ? 'No saved list available to check.'
                : alerts.status === 'error' ? 'Check failed. Try again.'
                    : alerts.status === 'loading' ? 'Checking saved listings…'
                        : alerts.status === 'idle' ? 'Not checked yet.'
                            : !currentScan ? 'Check out of date or undated. Run another check.'
                                : 'Checked ' + scanDate + ' · ' + alerts.data?.monitoredCount + ' saved listings'
                                  + (partial ? ' · Partial results' : '') + (matches.length ? '' : ' · No held matches returned')}</p>
            {show(matches.slice(0, 2))}
            {matches.length > 2 && <details><summary>More conditions ({matches.length - 2})</summary>{show(matches.slice(2))}</details>}
        </div>
    </section>;
}
