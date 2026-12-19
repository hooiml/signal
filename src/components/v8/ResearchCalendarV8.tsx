'use client';

import { useContext, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { V9Navigation } from '@/components/v9/v9-navigation';
import { V9CalendarDownload } from '@/components/v9/V9CalendarDownload';
import { getHomeSessionContext } from '@/lib/home-schedule';
import type { PortfolioHoldingsLoadResult } from '@/lib/portfolio/holdings-client';
import {
    DIVIDEND_CASH_FLOW_CHANGE_EVENT,
    DIVIDEND_CASH_FLOW_STORAGE_KEY,
    loadDividendCashFlowSnapshot,
    type DividendCashFlowLoadResult,
} from '@/lib/portfolio/dividend-cashflow-client';
import { buildResearchCalendarRequest } from '@/lib/research/calendar-request';
import { isResearchCalendarSymbol } from '@/lib/research/calendar-input';
import { parseResearchCalendarResponse } from '@/lib/research/calendar-response';
import { earningsCalendarInput, earningsTimingLabel, nextEarningsEvent, type EarningsCalendarTarget } from '@/lib/research/earnings-ticket';
import { checkedSavedListings, researchListingKey } from '@/lib/research/listing-identity';
import type { ResearchCalendarRange, ResearchCalendarResponse } from '@/lib/types/research-calendar';
import { DISCOVERY_EARNINGS_UNAVAILABLE_WARNING, EARNINGS_COVERAGE_PARTIAL_WARNING, type DiscoveryResponse } from '@/lib/types/research-discovery';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import { retrievedAt } from './research-v8-connected-data';
import { SavedListingScope, useSavedListingScope } from './SavedListingScope';
import styles from './research-discover-v8.module.css';

type Kind = 'earnings' | 'review' | 'stale' | 'trending' | 'macro' | 'dividend';
type KindFilter = 'all' | 'earnings' | 'reviews' | 'macro' | 'trending' | 'dividend';
type Item = { id: string; date: string; kind: Kind; symbol?: string; market?: ResearchMarket; title: string; detail: string; href?: string; source?: string; action?: boolean };

const kindLabel: Record<Kind, string> = { earnings: 'Earnings', review: 'Review', stale: 'Overdue review', trending: 'Discovery earnings', macro: 'Macro', dividend: 'Dividend' };
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const visibleChips = 3;
const kindOrder: readonly Kind[] = ['earnings', 'trending', 'review', 'stale', 'macro', 'dividend'];
// Six weeks hold any 30-day window from today; a 90-day window pages in six-week blocks.
const weeksPerPage = 6;

const addDays = (value: string, days: number) => {
    const date = new Date(`${value}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
};
const weekday = (value: string) => new Date(`${value}T00:00:00Z`).getUTCDay();
const shortDate = (value: string, year = false) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
const dayLabel = (value: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
const formatAmountPerShare = (amount: number | null, currency: string) =>
    amount === null ? null : `${currency} ${amount.toFixed(4).replace(/\.?0+$/, '')}/sh`;

export function ResearchCalendarV8({ records, trending, trendingPending, target, portfolioHoldings, onSelect }: { records: readonly ResearchRecord[] | null; trending: DiscoveryResponse | null; trendingPending?: boolean; target?: EarningsCalendarTarget; portfolioHoldings?: PortfolioHoldingsLoadResult | null; onSelect: (symbol: string, market: ResearchMarket) => void }) {
    const isV9 = Boolean(useContext(V9Navigation));
    const searchParams = useSearchParams();
    const windowRange = isV9 && searchParams.get('window') === '90' && !target ? 90 : 30;
    const [rangeChoice, setRangeChoice] = useState<{ requested: ResearchCalendarRange; selected: ResearchCalendarRange } | null>(null);
    const range = rangeChoice?.requested === windowRange ? rangeChoice.selected : windowRange;
    const [now] = useState(() => Date.now());
    const today = new Date(now).toISOString().slice(0, 10);
    const [page, setPage] = useState(0);
    const targetInRange = !!target && target.date >= today && target.date <= addDays(today, 30);
    const [selectedDay, setSelectedDay] = useState(targetInRange ? target!.date : today);
    const [kindFilter, setKindFilter] = useState<KindFilter>('all');
    const [showDividends, setShowDividends] = useState(false);
    const [dividendState, setDividendState] = useState<DividendCashFlowLoadResult | null>(null);
    const [showEmptyGrid, setShowEmptyGrid] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState<{ key: string; data: ResearchCalendarResponse | null; error: string } | null>(null);
    const checkedRecords = useMemo(() => checkedSavedListings(records ?? []), [records]);
    const listingScope = useSavedListingScope(checkedRecords, portfolioHoldings);
    const showScope = !target && portfolioHoldings !== undefined;
    const body = useMemo(() => JSON.stringify(target ? earningsCalendarInput(target.symbol, target.market)
        : buildResearchCalendarRequest(checkedRecords)), [checkedRecords, target]);
    const discoveryListings = useMemo(() => new Map(target || !trending ? [] : [
        ...trending.candidates, ...trending.contenders, ...trending.emergingCandidates, ...(trending.recoveryCandidates ?? []),
    ].filter(({ symbol }) => isResearchCalendarSymbol(symbol)).map(({ symbol, name }) => [symbol, name])), [target, trending]);
    const params = new URLSearchParams({ range: String(range) });
    if (target) {
        params.set('type', 'earnings');
        params.set('market', target.market);
        params.set('ticker', target.symbol);
    } else if (discoveryListings.size) {
        params.set('discoverySymbols', [...discoveryListings.keys()].sort().join(','));
    }
    const query = params.toString();
    const key = `${query}:${body}:${attempt}`;
    const shouldLoad = target ? target.market === 'US' : records !== null;
    useEffect(() => {
        if (!shouldLoad) return;
        const controller = new AbortController();
        const timeout = setTimeout(() => { controller.abort(); setResult({ key, data: null, error: 'The calendar is unavailable.' }); }, 15_000);
        fetch(`/api/research/calendar?${query}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: controller.signal })
            .then(async response => { if (!response.ok) throw new Error('The calendar is unavailable.'); return parseResearchCalendarResponse(await response.json()); })
            .then(data => { if (target) nextEarningsEvent(data, target.symbol, target.market, today); if (!controller.signal.aborted) setResult({ key, data, error: '' }); })
            .catch(cause => { if (!controller.signal.aborted) setResult({ key, data: null, error: cause instanceof Error ? cause.message : 'The calendar is unavailable.' }); })
            .finally(() => clearTimeout(timeout));
        return () => { clearTimeout(timeout); controller.abort(); };
    }, [shouldLoad, query, body, key, target, today]);

    useEffect(() => {
        if (!isV9 || target || !showDividends) return;
        const refresh = () => setDividendState(loadDividendCashFlowSnapshot());
        const timer = window.setTimeout(refresh, 0);
        const onStorage = (event: StorageEvent) => {
            if (event.key === null || event.key === DIVIDEND_CASH_FLOW_STORAGE_KEY) refresh();
        };
        window.addEventListener(DIVIDEND_CASH_FLOW_CHANGE_EVENT, refresh);
        window.addEventListener('storage', onStorage);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener(DIVIDEND_CASH_FLOW_CHANGE_EVENT, refresh);
            window.removeEventListener('storage', onStorage);
        };
    }, [isV9, showDividends, target]);

    const current = result?.key === key ? result : null;
    const end = addDays(today, range);
    const firstWeek = addDays(today, -weekday(today));
    const pageCount = Math.ceil((weekday(today) + range + 1) / 7 / weeksPerPage);
    const activePage = Math.min(page, pageCount - 1);
    const sessionContext = useMemo(() => isV9 ? getHomeSessionContext(new Date(now)) : null, [isV9, now]);

    const allItems: Item[] = [];
    const watchlistEvents = current?.data?.events ?? [];
    const scopedEvents = showScope ? watchlistEvents.filter(event => listingScope.listingKeys.has(researchListingKey(event.market, event.symbol))) : watchlistEvents;
    for (const event of scopedEvents) {
        allItems.push({ id: event.id, date: event.displayDate, kind: event.type, symbol: event.symbol, market: event.market, title: event.title, detail: target && event.type === 'earnings' ? `${earningsTimingLabel(event.earningsTiming)} · Date unconfirmed` : event.detail, source: event.freshness === 'overdue' ? `${event.source} · due ${event.sourceDate}` : event.source, action: event.urgency === 'action' });
    }
    // Only a visible saved event can replace its Discovery copy.
    const scheduledEarnings = new Set((isV9 && kindFilter === 'trending' ? [] : scopedEvents)
        .filter(event => event.type === 'earnings').map(event => researchListingKey(event.market, event.symbol)));
    for (const event of target ? [] : current?.data?.discoveryEarnings ?? []) {
        const name = discoveryListings.get(event.symbol);
        const listing = researchListingKey('US', event.symbol);
        if (name === undefined || event.displayDate < today || event.displayDate > end || scheduledEarnings.has(listing)) continue;
        allItems.push({ id: `trending:${event.id}`, date: event.displayDate, kind: 'trending', symbol: event.symbol, market: 'US', title: `${name || event.symbol} earnings`, detail: `${earningsTimingLabel(event.earningsTiming)} · Date unconfirmed`, source: event.source });
        scheduledEarnings.add(listing);
    }
    for (const event of current?.data?.macroEvents ?? []) allItems.push({ id: event.id, date: event.date, kind: 'macro', market: event.market, title: event.title, detail: event.timeLabel ?? 'Time not supplied', href: event.sourceUrl, source: event.source });

    if (isV9 && !target && showDividends && dividendState?.status === 'ready') {
        for (const event of dividendState.snapshot.events) {
            if (event.kind !== 'dividend') continue;
            const perShare = formatAmountPerShare(event.amountPerShare, event.currency);
            if (event.exDate && event.exDate >= today && event.exDate <= end) {
                allItems.push({
                    id: `dividend-ex:${event.id}`,
                    date: event.exDate,
                    kind: 'dividend',
                    symbol: event.symbol,
                    market: event.market,
                    title: `${event.symbol} ex-dividend`,
                    detail: perShare ? `Ex-dividend · ${perShare}` : 'Ex-dividend date',
                    source: 'Local dividend plan',
                });
            }
            if (event.paymentDate && event.paymentDate >= today && event.paymentDate <= end) {
                allItems.push({
                    id: `dividend-pay:${event.id}`,
                    date: event.paymentDate,
                    kind: 'dividend',
                    symbol: event.symbol,
                    market: event.market,
                    title: `${event.symbol} dividend payment`,
                    detail: perShare ? `Payment · ${perShare}` : 'Dividend payment date',
                    source: 'Local dividend plan',
                });
            }
        }
    }

    const listings = new Set((records ?? []).map(record => researchListingKey(record.market, record.symbol)));
    const savedListingCount = listings.size;
    for (const { symbol, market } of allItems) {
        if (symbol && market) listings.add(researchListingKey(market, symbol));
    }
    const itemLabel = (item: Item) => item.symbol && item.market && listings.has(researchListingKey(item.market === 'US' ? 'MY' : 'US', item.symbol))
        ? `${item.symbol} · ${item.market}`
        : item.symbol ?? item.title;

    allItems.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
    const effectiveFilter: KindFilter = (!showDividends && kindFilter === 'dividend') ? 'all' : kindFilter;
    const showsTrending = effectiveFilter === 'all' || effectiveFilter === 'trending';
    const calendarWarnings = current?.data?.warnings ?? [];
    const earningsIncomplete = calendarWarnings.includes(DISCOVERY_EARNINGS_UNAVAILABLE_WARNING) || calendarWarnings.includes(EARNINGS_COVERAGE_PARTIAL_WARNING);
    const discoveryUnavailable = !target && !trending && !trendingPending;
    const items = (isV9 && !target && effectiveFilter !== 'all')
        ? allItems.filter(item => {
            if (effectiveFilter === 'reviews') return item.kind === 'review' || item.kind === 'stale';
            return item.kind === effectiveFilter;
        })
        : allItems;
    const byDay = items.reduce((days, item) => days.set(item.date, [...(days.get(item.date) ?? []), item]), new Map<string, Item[]>());

    const gridStart = addDays(firstWeek, activePage * weeksPerPage * 7);
    const pageWeeks = Math.min(weeksPerPage, Math.ceil((weekday(today) + range + 1) / 7) - activePage * weeksPerPage);
    const gridDays = Array.from({ length: pageWeeks * 7 }, (_, index) => addDays(gridStart, index));
    const pageFrom = gridDays[0] < today ? today : gridDays[0];
    const pageTo = gridDays[gridDays.length - 1] > end ? end : gridDays[gridDays.length - 1];
    const shownKinds = kindOrder.filter(kind => items.some(item => item.kind === kind));
    const selectedItems = byDay.get(selectedDay) ?? [];
    const upcoming = items.filter(item => item.date >= today).length;
    const status = !target && records === null ? 'Loading watchlist…'
        : shouldLoad && !current ? 'Loading calendar dates…'
            : current?.error ? current.error : null;

    const filterOptions: readonly { readonly id: KindFilter; readonly label: string }[] = [
        { id: 'all', label: 'All' },
        { id: 'earnings', label: 'Earnings' },
        { id: 'reviews', label: 'Reviews' },
        { id: 'macro', label: 'Macro' },
        { id: 'trending', label: 'Discovery earnings' },
        ...(showDividends ? [{ id: 'dividend' as const, label: 'Dividends' }] : []),
    ];

    return <div className={styles.calendar}>
        <div className={styles.resultHead}>
            <div className={styles.calendarLead}>
                <p className={styles.meta}>{target ? `${target.symbol} · ${target.market} earnings` : 'Earnings, reviews and macro releases'} · {upcoming} {upcoming === 1 ? 'date' : 'dates'} in the next {range} days. Dates are UTC.</p>
                {isV9 && !target && sessionContext && (
                    <span className={styles.sessionPill} data-weekend={sessionContext.isWeekend ? 'true' : undefined} data-testid="calendar-session-rhythm">
                        {sessionContext.sessionLabel} · {sessionContext.secondaryLabel}
                    </span>
                )}
            </div>
            {!target && <div className={styles.segment} aria-label="Calendar range">{([30, 90] as const).map(value => <button key={value} aria-pressed={range === value} onClick={() => setRangeChoice({ requested: windowRange, selected: value })}>{value} days</button>)}</div>}
        </div>
        {showScope && <SavedListingScope {...listingScope} holdings={portfolioHoldings} calendar />}
        {isV9 && (target || listingScope.scope === 'all' || listingScope.available) &&
            (current?.data?.rangeDays === range || (!target && records?.length === 0)) && (
            <V9CalendarDownload events={scopedEvents} generatedAt={current?.data?.generatedAt ?? today}
                warnings={current?.data?.warnings ?? []} today={today} end={end} range={range}
                target={target} scopeLabel={listingScope.scopeLabel} checkedCount={checkedRecords.length}
                savedCount={savedListingCount} scopedRecords={listingScope.scopedRecords} />
        )}
        {showScope && records && listingScope.scope !== 'all' && listingScope.available && listingScope.scopedRecords.length === 0
            && <p className={styles.meta}>No saved listings in this scope.</p>}
        {isV9 && !target && (
            <div className={styles.calendarToolbar}>
                <div className={styles.filterBar} data-testid="calendar-kind-filters" role="group" aria-label="Filter calendar event kinds">
                    {filterOptions.map(option => (
                        <button
                            key={option.id}
                            type="button"
                            className={styles.filterChip}
                            aria-pressed={effectiveFilter === option.id}
                            onClick={() => setKindFilter(option.id)}
                        >
                            {option.label}
                        </button>
                    ))}
                </div>
                <button
                    type="button"
                    className={styles.filterChip}
                    data-testid="calendar-dividend-toggle"
                    aria-pressed={showDividends}
                    onClick={() => setShowDividends(value => !value)}
                >
                    Local dividend dates
                </button>
            </div>
        )}
        {isV9 && !target && showDividends && dividendState && dividendState.status !== 'ready' && (
            <p className={styles.meta} role={dividendState.status === 'invalid' ? 'alert' : 'status'}>
                {dividendState.status === 'empty'
                    ? 'No local dividend dates saved on this device.'
                    : dividendState.message}
            </p>
        )}
        {target && !targetInRange && <p className={styles.meta}>The linked date is outside the current 30-day window. Showing current dates.</p>}
        {target?.market === 'MY' && <p className={styles.meta}>Malaysia earnings coverage is unavailable.</p>}
        {!target && records?.length === 0 && <p className={styles.meta}>Add stocks to your watchlist to see their earnings and review dates here.</p>}
        {showsTrending && trendingPending && !trending && <p role="status" className={styles.meta}>Loading Discovery listings…</p>}
        {showsTrending && discoveryUnavailable && <p className={styles.meta}>Discovery listings are unavailable.</p>}
        {status && <p role={current?.error ? 'alert' : 'status'} className={styles.meta}>{status}{current?.error && <> <button className={styles.link} onClick={() => setAttempt(value => value + 1)}>Retry calendar</button></>}</p>}
        {shownKinds.length > 0 && <ul className={styles.calendarLegend} aria-label="Calendar legend">{shownKinds.map(kind => <li key={kind} data-kind={kind}><i aria-hidden="true" />{kindLabel[kind]}</li>)}</ul>}
        {!target && !status && !(showsTrending && trendingPending && !trending) && items.length === 0 && !showEmptyGrid ? (
            <section className={styles.agenda} aria-label="Empty calendar">
                <p className={styles.meta}>
                    {effectiveFilter === 'trending'
                        ? <>{!earningsIncomplete && !discoveryUnavailable && `No Discovery earnings dates supplied in the next ${range} days. `}<button type="button" className={styles.link} onClick={() => setKindFilter('all')}>Show all events</button></>
                        : allItems.length > 0 && effectiveFilter !== 'all'
                            ? <>No matching events in this filter for the next {range} days. <button type="button" className={styles.link} onClick={() => setKindFilter('all')}>Show all events</button></>
                            : showScope && listingScope.scope !== 'all' ? `No events in this view for the next ${range} days.`
                                : calendarWarnings.length > 0 || (showsTrending && discoveryUnavailable) ? `No events from available sources in the next ${range} days.`
                                : `No earnings, reviews, or macro releases are scheduled in the next ${range} days.`}
                </p>
                {allItems.length === 0 && <button type="button" className={styles.link} onClick={() => setShowEmptyGrid(true)}>Show full calendar grid</button>}
            </section>
        ) : <>
        <div className={styles.monthBar} role="group" aria-label="Calendar weeks">
            <button type="button" className={styles.todayButton} onClick={() => { setPage(0); setSelectedDay(today); }}>Today</button>
            {pageCount > 1 && <button type="button" aria-label="Earlier weeks" disabled={activePage === 0} onClick={() => setPage(activePage - 1)}>‹</button>}
            <h3 aria-live="polite">{shortDate(pageFrom)} – {shortDate(pageTo, true)}</h3>
            {pageCount > 1 && <button type="button" aria-label="Later weeks" disabled={activePage >= pageCount - 1} onClick={() => setPage(activePage + 1)}>›</button>}
        </div>
        <div className={styles.monthGrid} data-testid="research-calendar-grid">
            {weekdays.map((day, index) => <span key={day} className={styles.weekday} data-weekend={isV9 && (index === 0 || index === 6) ? 'true' : undefined} aria-hidden="true">{day}</span>)}
            {gridDays.map(date => {
                const dayItems = byDay.get(date) ?? [];
                const inRange = date >= today && date <= end;
                const dayOfWeek = weekday(date);
                return <button key={date} type="button" className={styles.dayCell} data-in-range={inRange} data-today={date === today} data-weekend={isV9 && (dayOfWeek === 0 || dayOfWeek === 6) ? 'true' : undefined} aria-pressed={date === selectedDay}
                    aria-label={`${dayLabel(date)}: ${dayItems.length ? dayItems.map(item => `${itemLabel(item)} ${kindLabel[item.kind]}`).join(', ') : 'no events'}`}
                    onClick={() => setSelectedDay(date)}>
                    <time dateTime={date}>{date.endsWith('-01') || date === gridDays[0] ? shortDate(date) : Number(date.slice(-2))}</time>
                    {dayItems.slice(0, visibleChips).map(item => <span key={item.id} className={styles.chip} data-kind={item.kind}>{item.symbol ? itemLabel(item) : kindLabel[item.kind]}</span>)}
                    {dayItems.length > visibleChips && <span className={styles.more}>+{dayItems.length - visibleChips}</span>}
                </button>;
            })}
        </div>
        <section className={styles.agenda} aria-label="Selected day">
            <h3>{selectedDay === today ? `Today · ${dayLabel(selectedDay)}` : dayLabel(selectedDay)}</h3>
            {selectedItems.length === 0 ? <p className={styles.meta}>{(showScope && (status || listingScope.scope !== 'all')) || calendarWarnings.length > 0 || (showsTrending && (trendingPending || discoveryUnavailable))
                ? 'No events from available sources on this day.' : 'Nothing scheduled. Pick a day with a marker.'}</p>
                : <ul>{selectedItems.map(item => <li key={item.id} data-urgency={item.action ? 'action' : undefined}>
                    <span className={styles.badge} data-type={item.kind}>{kindLabel[item.kind]}</span>
                    {item.symbol && item.market ? <button className={styles.link} onClick={() => onSelect(item.symbol!, item.market!)}>{itemLabel(item)}</button> : <span />}
                    <span><b>{item.title}</b><small>{item.detail}{item.source ? ` · ${item.source}` : ''}{item.href && <> · <a href={item.href} target="_blank" rel="noopener noreferrer">Source ↗</a></>}</small></span>
                </li>)}</ul>}
        </section>
        </>}
        {calendarWarnings.map(warning => <p key={warning} className={styles.meta}>{warning}</p>)}
        {current?.data && <p className={styles.meta}>{target ? 'Earnings' : 'Calendar'} dates retrieved {retrievedAt(current.data.generatedAt)}.</p>}
    </div>;
}
