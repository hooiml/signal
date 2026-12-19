'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { PortfolioActualCurrencySummary, PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import { isResearchCalendarSymbol } from '@/lib/research/calendar-input';
import { parseResearchCalendarResponse } from '@/lib/research/calendar-response';
import { earningsCalendarInput } from '@/lib/research/earnings-ticket';
import { researchListingKey } from '@/lib/research/listing-identity';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchCalendarEvent } from '@/lib/types/research-calendar';
import { EARNINGS_COVERAGE_PARTIAL_WARNING, isEarningsSource } from '@/lib/types/research-discovery';
import type { V9Href } from './v9-navigation';
import type { V9AlertsScanState } from './useV9AlertsScan';
import { V9HoldingEvents } from './V9HoldingEvents';
import styles from '../v8/research-holdings-v8.module.css';

const calendarBatchLimit = 50;
const money = (value: number, currency: string) =>
    new Intl.NumberFormat('en', { style: 'currency', currency }).format(value);

function useEarningsCalendar(records: readonly ResearchRecord[] | null) {
    // Query the saved list independently of the local positions, as Holdings does for quotes.
    const symbols = [...new Set((records ?? []).filter(record =>
        record.market === 'US' && record.monitoringRules.earningsWithinDays !== null && isResearchCalendarSymbol(record.symbol)
    ).map(record => record.symbol))].sort();
    const listingKey = symbols.join(',');
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState<{
        key: string; events: ResearchCalendarEvent[]; unavailable: Set<string>; partial: Set<string>;
    } | null>(null);
    const [today, setToday] = useState(() => new Date().toISOString().slice(0, 10));
    useEffect(() => {
        const tomorrow = new Date(`${today}T00:00:00Z`);
        tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
        const timer = setTimeout(() => setToday(new Date().toISOString().slice(0, 10)), Math.max(0, tomorrow.getTime() - Date.now()));
        return () => clearTimeout(timer);
    }, [today]);
    const key = `${today}:${attempt}:${listingKey}`;
    useEffect(() => {
        if (!listingKey) return;
        let cancelled = false;
        let active: AbortController;
        async function load() {
            const requested = listingKey.split(',');
            const events: ResearchCalendarEvent[] = [];
            const unavailable = new Set<string>();
            const partial = new Set<string>();
            for (let offset = 0; offset < requested.length && !cancelled; offset += calendarBatchLimit) {
                const batch = requested.slice(offset, offset + calendarBatchLimit);
                active = new AbortController();
                const timeout = setTimeout(() => active.abort(), 15_000);
                try {
                    const response = await fetch('/api/research/calendar?range=30&type=earnings&market=US', {
                        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: active.signal,
                        body: JSON.stringify(batch.flatMap(symbol => earningsCalendarInput(symbol, 'US'))),
                    });
                    if (!response.ok) throw new Error('Calendar request failed.');
                    const data = parseResearchCalendarResponse(await response.json());
                    if (data.rangeDays !== 30 || data.warnings.some(warning => warning !== EARNINGS_COVERAGE_PARTIAL_WARNING)) throw new Error('Calendar coverage unavailable.');
                    if (data.warnings.length) for (const symbol of batch) partial.add(symbol);
                    events.push(...data.events.filter(event => batch.includes(event.symbol)));
                } catch {
                    for (const symbol of batch) unavailable.add(symbol);
                } finally {
                    clearTimeout(timeout);
                }
            }
            if (!cancelled) setResult({ key, events, unavailable, partial });
        }
        void load();
        return () => { cancelled = true; active.abort(); };
    }, [key, listingKey]);
    const current = result?.key === key ? result : null;
    return {
        today, events: current?.events ?? [], unavailable: current?.unavailable, partial: current?.partial,
        loading: symbols.length > 0 && !current,
        retry: () => setAttempt(value => value + 1),
    };
}

export function V9HoldingsEarnings({ records, rows, summaries, href, alerts, recordsFailed }: {
    readonly alerts?: V9AlertsScanState;
    readonly recordsFailed?: boolean;
    readonly records: readonly ResearchRecord[] | null;
    readonly rows: readonly PortfolioReconciledHolding[];
    readonly summaries: readonly PortfolioActualCurrencySummary[];
    readonly href: V9Href;
}) {
    const calendar = useEarningsCalendar(records);
    const end = new Date(`${calendar.today}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 6);
    const lastDay = end.toISOString().slice(0, 10);
    const nextByListing = new Map<string, ResearchCalendarEvent>();
    for (const event of calendar.events) {
        if (event.type !== 'earnings' || !isEarningsSource(event.source) || event.market !== 'US'
            || event.sourceDate !== event.displayDate || event.sourceDate < calendar.today) continue;
        const key = researchListingKey(event.market, event.symbol);
        const previous = nextByListing.get(key);
        if (!previous || event.sourceDate < previous.sourceDate) nextByListing.set(key, event);
    }
    return <>
    {alerts && <V9HoldingEvents rows={rows} alerts={alerts} earnings={nextByListing} href={href}
        today={calendar.today} lastDay={lastDay} recordsFailed={recordsFailed} records={records} loading={calendar.loading} />}
    <section className={styles.earnings} aria-labelledby="portfolio-earnings-title">
        <h3 id="portfolio-earnings-title">Earnings in the next seven days</h3>
        <p>{calendar.today} to {lastDay} (UTC). Earnings dates are estimates without issuer confirmation.</p>
        {recordsFailed ? <p role="status">Saved listings unavailable for earnings.</p>
            : records === null || calendar.loading ? <p role="status">Checking earnings coverage…</p> : null}
        {!!calendar.unavailable?.size && <p role="status">Calendar coverage unavailable. <button className={styles.stockLink} onClick={calendar.retry}>Retry earnings</button></p>}
        {!!calendar.partial?.size && <p role="status">Earnings coverage is partial. Some dates could not be checked. <button className={styles.stockLink} onClick={calendar.retry}>Retry earnings</button></p>}
        <div className={styles.earningsCurrencies}>{summaries.map(summary => {
            const positions = rows.filter(row => row.holding.currency === summary.currency);
            if (!positions.length) return null;
            const reporting = new Map<string, { event: ResearchCalendarEvent; name: string; priced: boolean }>();
            const gaps = new Set<string>();
            let reportingValue = 0;
            for (const { holding, researchRecord, marketValue } of positions) {
                const listing = researchListingKey(holding.market, holding.symbol);
                const event = nextByListing.get(listing);
                if (holding.market !== 'US') gaps.add(`${listing} · market outside Calendar coverage`);
                else if (!researchRecord) gaps.add(`${listing} · no saved match`);
                else if (researchRecord.monitoringRules.earningsWithinDays === null) gaps.add(`${listing} · earnings monitoring off`);
                else if (!isResearchCalendarSymbol(holding.symbol)) gaps.add(`${listing} · symbol outside Calendar coverage`);
                else if (calendar.unavailable?.has(holding.symbol)) gaps.add(`${listing} · Calendar request failed`);
                else if (calendar.partial?.has(holding.symbol) && (!event || event.sourceDate > lastDay)) gaps.add(`${listing} · Calendar coverage incomplete`);
                else if (!event) gaps.add(`${listing} · no earnings date supplied`);
                else if (event.sourceDate <= lastDay) {
                    reporting.set(listing, { event, name: researchRecord.companyName || holding.symbol, priced: marketValue !== null });
                    if (marketValue !== null) reportingValue += marketValue;
                }
            }
            const denominator = summary.knownMarketValue;
            const ready = records !== null && !calendar.loading;
            const hasShare = ready && denominator > 0 && (reportingValue > 0 || (!summary.missingMarketValues && !gaps.size));
            const percent = denominator > 0 ? reportingValue / denominator * 100 : 0;
            const share = percent > 0 && percent < 0.1 ? '<0.1%' : `${percent.toFixed(1)}%`;
            return <div key={summary.currency}>
                <h4>{summary.currency} · {hasShare ? `${share} of priced holdings with listed earnings` : 'Share unavailable'}
                    {ready && <span className={styles.coverageCount}> · {gaps.size} {gaps.size === 1 ? 'listing' : 'listings'} missing earnings coverage</span>}
                </h4>
                <p>{hasShare ? `${money(reportingValue, summary.currency)} reporting / ` : ''}{money(denominator, summary.currency)} in priced holdings · cash excluded</p>
                {summary.missingMarketValues > 0 && <p>Missing prices exclude {summary.missingMarketValues} {summary.missingMarketValues === 1 ? 'position' : 'positions'} from the calculation.</p>}
                {ready && [...reporting.values()].sort((a, b) => a.event.sourceDate.localeCompare(b.event.sourceDate) || a.event.symbol.localeCompare(b.event.symbol)).map(({ event, name, priced }) =>
                    <p key={event.id}><Link prefetch={false} href={href('discover', { discover: 'calendar', ticker: event.symbol, market: event.market, calendarDate: event.sourceDate })}>
                        {name} ({event.symbol}) · {event.sourceDate}</Link> · Estimated · {event.source}{!priced && ' · price unavailable'}</p>)}
                {ready && gaps.size > 0 && <details><summary>Missing earnings coverage ({gaps.size})</summary>
                    <ul>{[...gaps].map(gap => <li key={gap}>{gap}</li>)}</ul></details>}
            </div>;
        })}</div>
    </section></>;
}
