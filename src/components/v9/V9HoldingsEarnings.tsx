'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { earningsWeight as weight } from '@/lib/portfolio/earnings-concentration';
import { earningsExposure } from '@/lib/portfolio/earnings-exposure';
import type { PortfolioActualCurrencySummary, PortfolioReconciledHolding } from '@/lib/portfolio/holdings';
import { isResearchCalendarSymbol } from '@/lib/research/calendar-input';
import { parseResearchCalendarResponse } from '@/lib/research/calendar-response';
import { earningsCalendarInput } from '@/lib/research/earnings-ticket';
import { researchSavedListingLimit as calendarBatchLimit } from '@/lib/research/listing-identity';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchCalendarEvent } from '@/lib/types/research-calendar';
import { EARNINGS_COVERAGE_PARTIAL_WARNING } from '@/lib/types/research-discovery';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { useV10, type V9Href } from './v9-navigation';
import type { V9AlertsScanState } from './useV9AlertsScan';
import { V9HoldingEvents } from './V9HoldingEvents';
import { V10EarningsConcentration } from './V10EarningsConcentration';
import styles from '../shared/research-holdings.module.css';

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

export function V9HoldingsEarnings({ records, rows, summaries, href, alerts, recordsFailed, quotes, quotesLoading }: {
    readonly quotes?: ReadonlyMap<string, ResearchSnapshot['quote']>;
    readonly quotesLoading: boolean;
    readonly alerts?: V9AlertsScanState;
    readonly recordsFailed?: boolean;
    readonly records: readonly ResearchRecord[] | null;
    readonly rows: readonly PortfolioReconciledHolding[];
    readonly summaries: readonly PortfolioActualCurrencySummary[];
    readonly href: V9Href;
}) {
    const [days, setDays] = useState<7 | 14 | 30>(7);
    const v10 = useV10();
    const calendar = useEarningsCalendar(recordsFailed ? null : records);
    const ready = !recordsFailed && records !== null && !calendar.loading;
    const { lastDay, nextByListing, currencies, watchlist } = earningsExposure(calendar, days, records ?? [], rows, summaries, quotes);
    return <>
    <fieldset className={styles.groupBy}>
        <legend>Upcoming events and earnings</legend>
        {([7, 14, 30] as const).map(range => <label key={range}>
            <input type="radio" name="portfolio-event-window" checked={days === range} onChange={() => setDays(range)} /> {range} days
        </label>)}
    </fieldset>
    {alerts && <V9HoldingEvents rows={rows} alerts={alerts} earnings={nextByListing} href={href}
        today={calendar.today} lastDay={lastDay} recordsFailed={recordsFailed} records={records} loading={calendar.loading} />}
    <section className={styles.earnings} aria-labelledby="portfolio-earnings-title">
        <h3 id="portfolio-earnings-title">Earnings in the next {days === 7 ? 'seven' : days} days</h3>
        <p>{calendar.today} to {lastDay} (UTC). Earnings dates are estimates without issuer confirmation.</p>
        {recordsFailed ? <p role="status">Saved listings unavailable for earnings.</p>
            : !ready ? <p role="status">Checking earnings coverage…</p> : null}
        {!!calendar.unavailable?.size && <p role="status">Calendar coverage unavailable.</p>}
        {!!calendar.partial?.size && <p role="status">Earnings coverage is partial. Some dates could not be checked.</p>}
        {(!!calendar.unavailable?.size || !!calendar.partial?.size) &&
            <button type="button" className={styles.stockLink} onClick={calendar.retry}>Retry earnings</button>}
        {v10 && days !== 30 && <p>Select 30 days to see earnings concentration.</p>}
        {v10 && days === 30 && ready && !quotesLoading &&
            <V10EarningsConcentration key={calendar.today} today={calendar.today} currencies={currencies} />}
        {ready && watchlist.total > 0 && <p><strong>Watchlist only</strong> · {watchlist.total} {watchlist.total === 1 ? 'listing' : 'listings'}
            {watchlist.total > watchlist.gaps && ` · ${watchlist.reporting} with estimates in this window`}
            {watchlist.gaps > 0 && ` · ${watchlist.gaps} missing coverage`} · excluded from weights</p>}
        <div className={styles.earningsCurrencies}>{currencies.map(({ summary, reporting, reportingValue, hasShare, gaps, sectors }) => {
            const { currency, knownMarketValue: denominator, missingMarketValues } = summary;
            const showShare = ready && hasShare && !quotesLoading;
            return <div key={currency}>
                <h4>{currency} · {showShare ? `${weight(reportingValue, denominator)} of priced holdings with listed earnings` : 'Share unavailable'}
                    {ready && <span className={styles.coverageCount}> · {gaps.length} {gaps.length === 1 ? 'listing' : 'listings'} missing earnings coverage</span>}
                </h4>
                {quotesLoading ? <p>Loading prices…</p> : <>
                    <p>{showShare ? `${money(reportingValue, currency)} reporting / ` : ''}{money(denominator, currency)} in priced holdings · cash excluded</p>
                    {missingMarketValues > 0 && <p>Missing prices exclude {missingMarketValues} {missingMarketValues === 1 ? 'position' : 'positions'} from the calculation.</p>}
                </>}
                {showShare && sectors.some(([name]) => name !== 'Unknown') && <p><strong>By sector</strong> · {sectors.map(([name, value]) =>
                    `${name} ${weight(value, denominator)}`).join(' · ')}</p>}
                {ready && reporting.map(({ event, name, sector, value }) =>
                    <p key={event.symbol}><Link prefetch={false} href={href('discover', { discover: 'calendar', ticker: event.symbol, market: event.market, calendarDate: event.sourceDate })}>
                        {name} ({event.symbol}) · {event.sourceDate}</Link> · Estimated · {event.source}
                        {sector !== 'Unknown' && ` · ${sector}`}
                        {!quotesLoading && (value === null ? ' · price unavailable' : denominator > 0 && ` · ${weight(value, denominator)} of priced ${currency} holdings`)}</p>)}
                {ready && gaps.length > 0 && <details><summary>Missing earnings coverage ({gaps.length})</summary>
                    <ul>{gaps.map(gap => <li key={gap}>{gap}</li>)}</ul></details>}
            </div>;
        })}</div>
        <p><Link prefetch={false} className={styles.stockLink} href={href('discover', { discover: 'calendar' })}>View scheduled macro events in Calendar</Link>
            {' '}· Select Macro to compare rate decisions and inflation releases with earnings dates. Stock-specific effects are uncertain.</p>
    </section></>;
}
