'use client';

import { useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import { useV10, V9Navigation } from '@/components/v9/v9-navigation';
import { TrackingContext } from '@/components/v9/V10Tracking';
import tools from '@/components/v9/v10-discover-tools.module.css';
import { V9CalendarDownload } from '@/components/v9/V9CalendarDownload';
import { earningsDateStatus } from '@/components/v9/discovery-evidence-text';
import { fizlandCalendarUrl, isEarningsSource } from '@/lib/types/research-discovery';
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
import { addUtcDays as addDays, calendarReviewEvents } from '@/lib/research/calendar-reviews';
import { earningsCalendarInput, earningsTimingLabel, type EarningsCalendarTarget } from '@/lib/research/earnings-ticket';
import { releaseClock } from '@/lib/research/event-history';
import { checkedSavedListings, researchListingKey } from '@/lib/research/listing-identity';
import { useCalendarRead } from '@/lib/research/use-calendar-read';
import type { DiscoveryEarningsRead } from '@/lib/research/use-discovery-earnings';
import type { ResearchCalendarRange } from '@/lib/types/research-calendar';
import type { DiscoveryResponse } from '@/lib/types/research-discovery';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import { retrievedAt } from './research-connected-data';
import { SavedListingScope, useSavedListingScope } from './SavedListingScope';
import styles from './research-discover.module.css';

type Kind = 'earnings' | 'review' | 'stale' | 'trending' | 'tracked' | 'macro' | 'dividend';
type KindFilter = 'all' | 'earnings' | 'reviews' | 'macro' | 'trending' | 'dividend';
type CalendarScope = 'all' | 'saved' | 'held' | 'watchlist' | 'trending' | 'tracked';
type Item = { id: string; date: string; kind: Kind; symbol?: string; market?: ResearchMarket; title: string; detail: string; href?: string; source?: string; action?: boolean; elapsed?: boolean };

const kindLabel: Record<Kind, string> = { earnings: 'Earnings', review: 'Review', stale: 'Overdue review', trending: 'Discovery earnings', tracked: 'Tracked earnings', macro: 'Macro', dividend: 'Dividend' };
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const visibleChips = 3;
const kindOrder: readonly Kind[] = ['earnings', 'trending', 'tracked', 'review', 'stale', 'macro', 'dividend'];
// Six weeks hold any 30-day window from today; a 90-day window pages in six-week blocks.
const weeksPerPage = 6;

const subscribeOnce = () => () => {};
const weekday = (value: string) => new Date(`${value}T00:00:00Z`).getUTCDay();
const shortDate = (value: string, year = false) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
const dayLabel = (value: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
const formatAmountPerShare = (amount: number | null, currency: string) =>
    amount === null ? null : `${currency} ${amount.toFixed(4).replace(/\.?0+$/, '')}/sh`;

function CalendarStatus({ read, label }: { read: ReturnType<typeof useCalendarRead>; label: string }) {
    if (read.pending) return <p role="status" className={styles.meta}>Checking {label.toLowerCase()}…</p>;
    if (!read.error && !read.data?.warnings.length) return null;
    return <p role={read.error ? 'alert' : 'status'} className={styles.meta}>
        {read.error === 'partial' ? 'Earnings coverage is partial.' : read.error
            ? `${label} ${read.error === 'timeout' ? 'timed out' : 'unavailable'}.` : read.data?.warnings.join(' ')}{' '}
        <button type="button" className={styles.link} onClick={read.retry}>Retry {label.toLowerCase()}</button>
    </p>;
}

export function ResearchCalendarV8({ records, watchlistUnavailable, trending, trendingPending, discoveryEarnings, target, portfolioHoldings, onSelect }: {
    records: readonly ResearchRecord[] | null;
    watchlistUnavailable?: boolean;
    trending: DiscoveryResponse | null;
    trendingPending?: boolean;
    discoveryEarnings?: DiscoveryEarningsRead;
    target?: EarningsCalendarTarget;
    portfolioHoldings?: PortfolioHoldingsLoadResult | null;
    onSelect: (symbol: string, market: ResearchMarket) => void;
}) {
    const isV9 = Boolean(useContext(V9Navigation));
    const v10 = useV10() && !target;
    const tracking = useContext(TrackingContext);
    const searchParams = useSearchParams();
    const windowRange = isV9 && searchParams.get('window') === '90' ? 90 : 30;
    const [rangeChoice, setRangeChoice] = useState<{ requested: ResearchCalendarRange; selected: ResearchCalendarRange } | null>(null);
    const range = rangeChoice?.requested === windowRange ? rangeChoice.selected : windowRange;
    const [now] = useState(() => Date.now());
    const today = new Date(now).toISOString().slice(0, 10);
    const [page, setPage] = useState<number | null>(null);
    const targetInRange = !!target && target.date >= today && target.date <= addDays(today, range);
    const [pickedDay, setPickedDay] = useState<string | null>(targetInRange ? target!.date : null);
    const [kindFilter, setKindFilter] = useState<KindFilter>('all');
    const [source, setSource] = useState<CalendarScope>('all');
    const [fullCalendarOpen, setFullCalendarOpen] = useState(false);
    const [showDividends, setShowDividends] = useState(false);
    const [dividendState, setDividendState] = useState<DividendCashFlowLoadResult | null>(null);
    const [showEmptyGrid, setShowEmptyGrid] = useState(false);
    const checkedRecords = useMemo(() => checkedSavedListings(records ?? []), [records]);
    const listingScope = useSavedListingScope(checkedRecords, portfolioHoldings);
    const showScope = !target && portfolioHoldings !== undefined && checkedRecords.length > 0;
    const inputs = buildResearchCalendarRequest(checkedRecords);
    const monitored = inputs.filter(input => input.market === 'US' && input.earningsWithinDays !== null);
    const savedSymbols = new Set(monitored.map(input => input.symbol));
    const body = JSON.stringify(target ? earningsCalendarInput(target.symbol, target.market)
        : monitored.flatMap(input => earningsCalendarInput(input.symbol, input.market)));
    const discoveryListings = useMemo(() => new Map(target || !trending ? [] : [
        ...trending.candidates, ...trending.contenders, ...trending.emergingCandidates, ...(trending.recoveryCandidates ?? []),
    ].filter(({ symbol }) => isResearchCalendarSymbol(symbol)).map(({ symbol, name }) => [symbol, name])), [target, trending]);
    const params = new URLSearchParams({ range: String(range), type: 'earnings' });
    if (target) {
        params.set('market', target.market);
        params.set('ticker', target.symbol);
    } else if (!isV9 && discoveryListings.size) {
        params.set('discoverySymbols', [...discoveryListings.keys()].sort().join(','));
    }
    const linkedEvent = target?.market === 'US' && windowRange === 90 && discoveryEarnings?.canReuse(now)
        ? discoveryEarnings.events.find(event => event.symbol === target.symbol && event.displayDate === target.date) : undefined;
    const includesSaved = !v10 || ['all', 'saved', 'held', 'watchlist'].includes(source);
    const needsEarnings = target ? target.market === 'US' && !linkedEvent
        : (includesSaved && monitored.length > 0) || (!isV9 && discoveryListings.size > 0);
    const macro = useCalendarRead(!target && (!v10 || source === 'all') ? `range=${range}` : null, '[]', range);
    const earnings = useCalendarRead(needsEarnings ? params.toString() : null, body, range, target && { ...target, today });
    const tracked = tracking?.listings ?? [];
    const trackedUS = new Set(tracked.filter(item => item.market === 'US' && isResearchCalendarSymbol(item.symbol)).map(item => item.symbol));
    const showsTracked = v10 && source === 'tracked' && (kindFilter === 'all' || kindFilter === 'earnings');
    const trackedEarnings = useCalendarRead(showsTracked && trackedUS.size ? `range=${range}&type=earnings` : null,
        JSON.stringify([...trackedUS].flatMap(symbol => earningsCalendarInput(symbol, 'US'))), range);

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

    const end = addDays(today, range);
    const firstWeek = addDays(today, -weekday(today));
    const pageCount = Math.ceil((weekday(today) + range + 1) / 7 / weeksPerPage);
    // The browser and server can be on opposite sides of a market session boundary.
    const hydrated = useSyncExternalStore(subscribeOnce, () => true, () => false);
    const sessionContext = useMemo(() => isV9 && hydrated ? getHomeSessionContext(new Date(now)) : null, [isV9, hydrated, now]);

    const allItems: Item[] = [];
    const savedEarnings = (earnings.data?.events ?? []).filter(event => event.type === 'earnings' && event.market === 'US'
        && isEarningsSource(event.source) && event.sourceDate === event.displayDate
        && event.displayDate >= today && event.displayDate <= end && savedSymbols.has(event.symbol));
    const selectedEvent = linkedEvent ?? earnings.event;
    const watchlistEvents = target ? (selectedEvent ? [selectedEvent] : [])
        : [...calendarReviewEvents(inputs, today, end), ...savedEarnings];
    const scopedEvents = showScope ? watchlistEvents.filter(event => listingScope.listingKeys.has(researchListingKey(event.market, event.symbol))) : watchlistEvents;
    const dateStatus = isV9 ? earningsDateStatus : 'Date unconfirmed';
    for (const event of scopedEvents) {
        const detail = event.type === 'earnings'
            ? `${target ? earningsTimingLabel(event.earningsTiming) : event.detail} · ${dateStatus}` : event.detail;
        allItems.push({ id: event.id, date: event.displayDate, kind: event.type, symbol: event.symbol, market: event.market,
            title: event.title, detail, source: event.freshness === 'overdue' ? `${event.source} · due ${event.sourceDate}` : event.source,
            action: event.urgency === 'action' });
    }
    // Only a visible saved event can replace its Discovery copy.
    const scheduledEarnings = new Set((isV9 && (kindFilter === 'trending' || (v10 && source === 'trending')) ? [] : scopedEvents)
        .filter(event => event.type === 'earnings').map(event => researchListingKey(event.market, event.symbol)));
    const discoveryEvents = isV9 ? discoveryEarnings?.events : earnings.data?.discoveryEarnings;
    const laterEstimates = range === 30 ? discoveryEarnings?.events.filter(event => event.displayDate > end).length : 0;
    for (const event of target ? [] : discoveryEvents ?? []) {
        const name = discoveryListings.get(event.symbol);
        const listing = researchListingKey('US', event.symbol);
        if (name === undefined || event.displayDate < today || event.displayDate > end || scheduledEarnings.has(listing)) continue;
        const retained = discoveryEarnings?.retainedAt.get(event.symbol);
        const detail = `${earningsTimingLabel(event.earningsTiming)} · ${dateStatus}`
            + (retained ? ` · May be stale · Last checked ${retrievedAt(retained)}` : '');
        allItems.push({ id: `trending:${event.id}`, date: event.displayDate, kind: 'trending', symbol: event.symbol, market: 'US', title: `${name || event.symbol} earnings`, detail, source: event.source });
        scheduledEarnings.add(listing);
    }
    if (showsTracked) {
        for (const event of trackedEarnings.data?.events ?? []) {
            if (event.type !== 'earnings' || event.market !== 'US' || !trackedUS.has(event.symbol) || !isEarningsSource(event.source)
                || event.sourceDate !== event.displayDate || event.displayDate < today || event.displayDate > end) continue;
            allItems.push({ id: `tracked:${event.id}`, date: event.displayDate, kind: 'tracked', symbol: event.symbol, market: 'US',
                title: event.title, detail: `${earningsTimingLabel(event.earningsTiming)} · ${dateStatus}`, source: event.source });
        }
    }
    for (const event of macro.data?.macroEvents ?? []) {
        if (event.date < today || event.date > end) continue;
        const clock = releaseClock(event, now);
        const detail = clock.at === null ? event.timeLabel ?? 'Time pending'
            : event.timeLabel?.endsWith(' MYT') ? event.timeLabel : `${clock.localTime} · ${event.timeLabel}`;
        allItems.push({ id: event.id, date: event.date, kind: 'macro', market: event.market, title: event.title, detail, href: event.sourceUrl, source: event.source, elapsed: clock.elapsed });
    }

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
    const hasPortfolioOnlyListings = isV9 && !target && !!portfolioHoldings?.snapshot?.holdings.some(({ market, symbol }) =>
        !listings.has(researchListingKey(market, symbol)));
    for (const { symbol, market } of allItems) {
        if (symbol && market) listings.add(researchListingKey(market, symbol));
    }
    const itemLabel = (item: Item) => item.symbol && item.market && listings.has(researchListingKey(item.market === 'US' ? 'MY' : 'US', item.symbol))
        ? `${item.symbol} · ${item.market}`
        : item.symbol ?? item.title;

    allItems.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind));
    const effectiveFilter: KindFilter = (!showDividends && kindFilter === 'dividend') ? 'all' : kindFilter;
    const showsTrending = !target && (!v10 || source === 'all' || source === 'trending')
        && (effectiveFilter === 'all' || effectiveFilter === 'trending' || (v10 && effectiveFilter === 'earnings'));
    const showsMacro = !target && (!v10 || source === 'all') && (effectiveFilter === 'all' || effectiveFilter === 'macro');
    const showsSaved = !target && includesSaved && ['all', 'reviews', 'earnings'].includes(effectiveFilter);
    const savedEarningsFilter = effectiveFilter === 'earnings';
    const showsEarnings = !!target || (!isV9 && showsTrending && discoveryListings.size > 0)
        || (includesSaved && (effectiveFilter === 'all' || savedEarningsFilter) && listingScope.scopedRecords.some(row =>
            row.market === 'US' && row.monitoringRules.earningsWithinDays !== null));
    const missingMalaysia = target?.market === 'MY' || (includesSaved && savedEarningsFilter && listingScope.scopedRecords.some(row => row.market === 'MY'))
        || (showsTracked && tracked.some(row => row.market === 'MY'));
    const discoveryUnavailable = showsTrending && !trending && !trendingPending;
    const watchlistPending = showsSaved && records === null && !watchlistUnavailable;
    const loading = watchlistPending || (showsTrending && (trendingPending || discoveryEarnings?.pending))
        || (showsMacro && macro.pending) || (showsEarnings && earnings.pending) || (showsTracked && trackedEarnings.pending)
        || ((!v10 || source === 'all') && showDividends && !dividendState && ['all', 'dividend'].includes(effectiveFilter));
    const incomplete = discoveryUnavailable || (showsTrending && discoveryEarnings?.warning) || missingMalaysia || (showsSaved && watchlistUnavailable)
        || (showsMacro && (macro.error || macro.data?.warnings.length))
        || (showsEarnings && (earnings.error || earnings.data?.warnings.length))
        || (showsTracked && (trackedEarnings.error || trackedEarnings.data?.warnings.length))
        || ((!v10 || source === 'all') && showDividends && dividendState?.status === 'invalid' && ['all', 'dividend'].includes(effectiveFilter));
    const sourceItems = v10 ? allItems.filter(item => {
        if (source === 'all') return item.kind !== 'tracked';
        if (source === 'trending' || source === 'tracked') return item.kind === source;
        return item.kind === 'earnings' || item.kind === 'review' || item.kind === 'stale';
    }) : allItems;
    const items = (isV9 && !target && effectiveFilter !== 'all')
        ? sourceItems.filter(item => {
            if (effectiveFilter === 'reviews') return item.kind === 'review' || item.kind === 'stale';
            if (v10 && effectiveFilter === 'earnings') return item.kind === 'earnings' || item.kind === 'trending' || item.kind === 'tracked';
            return item.kind === effectiveFilter;
        })
        : sourceItems;
    const byDay = items.reduce((days, item) => days.set(item.date, [...(days.get(item.date) ?? []), item]), new Map<string, Item[]>());

    const nextDay = items.find(item => !item.elapsed)?.date ?? items[0]?.date;
    const selectedDay = pickedDay && pickedDay <= end ? pickedDay : nextDay ?? today;
    const selectedPage = Math.floor((Date.parse(selectedDay) - Date.parse(firstWeek)) / (86_400_000 * weeksPerPage * 7));
    const activePage = Math.min(page ?? selectedPage, pageCount - 1);
    const gridStart = addDays(firstWeek, activePage * weeksPerPage * 7);
    const pageWeeks = Math.min(weeksPerPage, Math.ceil((weekday(today) + range + 1) / 7) - activePage * weeksPerPage);
    const gridDays = Array.from({ length: pageWeeks * 7 }, (_, index) => addDays(gridStart, index));
    const pageFrom = gridDays[0] < today ? today : gridDays[0];
    const pageTo = gridDays[gridDays.length - 1] > end ? end : gridDays[gridDays.length - 1];
    const shownKinds = kindOrder.filter(kind => items.some(item => item.kind === kind));
    const selectedItems = byDay.get(selectedDay) ?? [];
    const weekStart = addDays(selectedDay, -weekday(selectedDay));
    const weekEnd = addDays(weekStart, 6);
    const weekDays = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
    const count = items.length ? `${items.length} ${items.length === 1 ? 'event' : 'events'} on ${byDay.size} ${byDay.size === 1 ? 'date' : 'dates'}`
        : loading ? 'Checking dates…' : incomplete ? 'Dates unavailable' : 'No matching events';
    const exportWarnings = [...(earnings.data?.warnings ?? [])];
    if (linkedEvent && discoveryEarnings?.warning) exportWarnings.push(discoveryEarnings.warning);
    if (earnings.pending) exportWarnings.push('Earnings check in progress.');
    if (earnings.error) exportWarnings.push('Earnings coverage is unavailable.');
    const showDownload = isV9 && includesSaved && (target ? !!earnings.data || !!linkedEvent
        : records !== null && (listingScope.scope === 'all' || listingScope.available));

    function resetSelection() {
        setPage(null);
        setPickedDay(null);
        setShowEmptyGrid(false);
    }

    const filterOptions: readonly { readonly id: KindFilter; readonly label: string }[] = [
        { id: 'all', label: 'All' },
        { id: 'earnings', label: 'Earnings' },
        { id: 'reviews', label: 'Reviews' },
        { id: 'macro', label: 'Macro' },
        ...(!v10 ? [{ id: 'trending' as const, label: 'Discovery earnings' }] : []),
        ...(showDividends ? [{ id: 'dividend' as const, label: 'Dividends' }] : []),
    ];

    function setCalendarScope(next: CalendarScope) {
        resetSelection();
        setKindFilter('all');
        setSource(next);
        listingScope.setScope(next === 'held' || next === 'watchlist' ? next : 'all');
    }

    function chooseWeek(start: string) {
        setPage(null);
        setPickedDay(start < today ? today : start);
    }

    return <div className={`${styles.calendar} ${v10 ? tools.calendar : ''}`}>
        <div className={styles.resultHead}>
            <div className={styles.calendarLead}>
                <p className={styles.meta} data-testid="calendar-count" aria-live="polite">
                    {target ? `${target.symbol} · ${target.market} earnings · ` : !isV9 && 'Earnings, reviews and macro releases · '}
                    {isV9 && !target ? <strong>{count}</strong> : count}
                    {items.length > 0 && (incomplete || loading) ? ' · Partial coverage' : ''}
                    {' · '}Next {range} days ({isV9 && !target ? 'UTC' : 'UTC window'})
                </p>
                {isV9 && !target && sessionContext && (
                    <span className={styles.sessionPill} data-weekend={sessionContext.isWeekend ? 'true' : undefined} data-testid="calendar-session-rhythm">
                        {sessionContext.sessionLabel} · {sessionContext.secondaryLabel}
                    </span>
                )}
            </div>
            {!target && <div className={styles.segment} aria-label="Calendar range">{([30, 90] as const).map(value => <button key={value} aria-pressed={range === value} onClick={() => { resetSelection(); setRangeChoice({ requested: windowRange, selected: value }); }}>{value} days</button>)}</div>}
        </div>
        {v10 && <div className={tools.calendarFilters}>
            <div className={tools.fields}>
                <label>Show<select value={source} onChange={event => setCalendarScope(event.target.value as CalendarScope)}>
                    <option value="all">All events</option>
                    <option value="saved">All saved</option>
                    <option value="held" disabled={!listingScope.available}>Held in portfolio</option>
                    <option value="watchlist" disabled={!listingScope.available}>Watchlist only</option>
                    <option value="trending">Trending</option>
                    <option value="tracked">Tracked ({tracked.length})</option>
                </select></label>
                <label>Event type<select value={effectiveFilter} onChange={event => { resetSelection(); setKindFilter(event.target.value as KindFilter); }}>
                    {filterOptions.filter(option => option.id === 'all'
                        || (source === 'tracked' || source === 'trending' ? option.id === 'earnings'
                            : source === 'all' || option.id === 'earnings' || option.id === 'reviews'))
                        .map(option => <option key={option.id} value={option.id}>{option.id === 'all' ? 'All types' : option.label}</option>)}
                </select></label>
            </div>
            {source === 'all' && <button type="button" className={styles.filterChip} data-testid="calendar-dividend-toggle"
                aria-pressed={showDividends} onClick={() => { resetSelection(); setShowDividends(value => !value); }}>Local dividend dates</button>}
        </div>}
        {v10 && <section className={tools.week} aria-label="Calendar week">
            <div className={tools.weekNav}>
                <button type="button" aria-label="Previous week" disabled={weekStart <= today} onClick={() => chooseWeek(addDays(weekStart, -7))}>‹</button>
                <strong aria-live="polite">{shortDate(weekStart)} – {shortDate(weekEnd, true)}</strong>
                <button type="button" aria-label="Next week" disabled={weekEnd >= end} onClick={() => chooseWeek(addDays(weekStart, 7))}>›</button>
            </div>
            <div className={tools.weekDays}>
                {weekDays.map((date, index) => {
                    const total = byDay.get(date)?.length ?? 0;
                    return <button key={date} type="button" disabled={date < today || date > end}
                        aria-label={`${dayLabel(date)}: ${total} ${total === 1 ? 'event' : 'events'}`}
                        aria-pressed={date === selectedDay} onClick={() => chooseWeek(date)}>
                        <span>{weekdays[index]}</span><b>{Number(date.slice(-2))}</b>
                        <i aria-hidden="true" data-event={total > 0 || undefined} />
                    </button>;
                })}
            </div>
            <div className={tools.weekActions}>
                <button type="button" className={styles.link} onClick={() => chooseWeek(today)}>Today</button>
                <button type="button" className={styles.link} aria-expanded={fullCalendarOpen} aria-controls="v10-calendar-grid"
                    onClick={() => setFullCalendarOpen(value => !value)}>{fullCalendarOpen ? 'Hide full calendar' : 'Show full calendar'}</button>
            </div>
        </section>}
        {watchlistPending && <p role="status" className={styles.meta}>Loading watchlist…</p>}
        {showsSaved && watchlistUnavailable && <p role="alert" className={styles.meta}>Saved listing coverage is unavailable.</p>}
        {showsTrending && trendingPending && !trending && <p role="status" className={styles.meta}>Loading Discovery listings…</p>}
        {discoveryUnavailable && <p className={styles.meta}>Discovery listings are unavailable.</p>}
        {showsTrending && !!laterEstimates && <p className={styles.meta}>
            {laterEstimates} Discovery {laterEstimates === 1 ? 'estimate falls' : 'estimates fall'} after day 30.{' '}
            <button type="button" className={styles.link} onClick={() => { resetSelection(); setRangeChoice({ requested: windowRange, selected: 90 }); }}>Show 90 days</button>
        </p>}
        {showsMacro && <CalendarStatus read={macro} label="Macro dates" />}
        {showsEarnings && <CalendarStatus read={earnings} label="Earnings" />}
        {showsTracked && <CalendarStatus read={trackedEarnings} label="Tracked earnings" />}
        {v10 && source === 'tracked' && tracked.length === 0 && <p className={styles.meta}>Track a stock from its Discover preview to see its estimated earnings here.</p>}
        {missingMalaysia && <p className={styles.meta}>Malaysia earnings coverage is unavailable.</p>}
        {(v10 || items.length > 0 || pickedDay || showEmptyGrid) && <section className={styles.agenda} aria-label="Selected day">
            <h3>{selectedDay === today ? `Today · ${dayLabel(selectedDay)}` : dayLabel(selectedDay)}</h3>
            {selectedItems.length === 0 ? <p className={styles.meta}>{loading ? 'Checking dates…' : incomplete
                ? 'Coverage incomplete for this day.' : v10 ? 'No events for this day.' : 'Nothing scheduled. Pick a day with a marker.'}</p>
                : <ul>{selectedItems.map(item => <li key={item.id} data-urgency={item.action ? 'action' : undefined}>
                    <span className={styles.badge} data-type={item.kind}>{kindLabel[item.kind]}</span>
                    {item.symbol && item.market ? <button className={styles.link} onClick={() => onSelect(item.symbol!, item.market!)}>{itemLabel(item)}</button> : <span />}
                    <span><b>{item.title}</b><small>{item.detail}{item.source ? ` · ${item.source}` : ''}{item.href && <> · <a href={item.href} target="_blank" rel="noopener noreferrer">Source ↗</a></>}</small></span>
                </li>)}</ul>}
        </section>}
        {!v10 && showScope && <SavedListingScope {...listingScope} setScope={value => { resetSelection(); listingScope.setScope(value); }} holdings={portfolioHoldings} calendar compact={showDownload} />}
        {showDownload && (
            <V9CalendarDownload events={scopedEvents} generatedAt={earnings.data?.generatedAt ?? (linkedEvent && discoveryEarnings?.checkedAt) ?? new Date(now).toISOString()}
                warnings={exportWarnings} today={today} end={end} range={range} expandedScope={v10}
                target={target} scopeLabel={listingScope.scopeLabel} checkedCount={checkedRecords.length}
                savedCount={savedListingCount} scopedRecords={listingScope.scopedRecords} hasPortfolioOnlyListings={hasPortfolioOnlyListings} />
        )}
        {showScope && records && listingScope.scope !== 'all' && listingScope.available && listingScope.scopedRecords.length === 0
            && <p className={styles.meta}>No saved listings in this scope.</p>}
        {isV9 && !target && !v10 && (
            <div className={styles.calendarToolbar}>
                <div className={styles.filterBar} data-testid="calendar-kind-filters" role="group" aria-label="Filter calendar event kinds">
                    {filterOptions.map(option => (
                        <button
                            key={option.id}
                            type="button"
                            className={styles.filterChip}
                            aria-pressed={effectiveFilter === option.id}
                            onClick={() => { resetSelection(); setKindFilter(option.id); }}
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
                    onClick={() => { resetSelection(); setShowDividends(value => !value); }}
                >
                    Local dividend dates
                </button>
            </div>
        )}
        {isV9 && !target && (!v10 || source === 'all') && showDividends && dividendState && dividendState.status !== 'ready' && (
            <p className={styles.meta} role={dividendState.status === 'invalid' ? 'alert' : 'status'}>
                {dividendState.status === 'empty'
                    ? 'No local dividend dates saved on this device.'
                    : dividendState.message}
            </p>
        )}
        {target && !targetInRange && <p className={styles.meta}>The linked date is outside the current {range}-day window. Showing current dates.</p>}
        {!target && includesSaved && !watchlistUnavailable && records?.length === 0 && <p className={styles.meta}>Add stocks to your watchlist to see their earnings and review dates here.</p>}
        {shownKinds.length > 0 && <ul className={styles.calendarLegend} aria-label="Calendar legend">{shownKinds.map(kind => <li key={kind} data-kind={kind}><i aria-hidden="true" />{kindLabel[kind]}</li>)}</ul>}
        {!v10 && !target && items.length === 0 && !showEmptyGrid ? (
            <section className={styles.agenda} aria-label={loading || incomplete ? 'Calendar coverage' : 'Empty calendar'}>
                {!loading && !incomplete && <p className={styles.meta}>
                    {effectiveFilter === 'trending' ? `No Discovery earnings dates supplied in the next ${range} days.`
                        : effectiveFilter !== 'all' ? `No matching events in this filter for the next ${range} days.`
                            : `No events in this view for the next ${range} days.`}
                </p>}
                {effectiveFilter !== 'all' && <button type="button" className={styles.link} onClick={() => { resetSelection(); setKindFilter('all'); }}>Show all events</button>}
                <button type="button" className={styles.link} onClick={() => setShowEmptyGrid(true)}>Show full calendar grid</button>
            </section>
        ) : <div id={v10 ? 'v10-calendar-grid' : undefined} className={v10 ? tools.fullCalendar : undefined} data-open={v10 && fullCalendarOpen || undefined}>
        <div className={styles.monthBar} role="group" aria-label="Calendar weeks">
            <button type="button" className={styles.todayButton} onClick={() => { setPage(0); setPickedDay(today); }}>Today</button>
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
                    aria-label={`${dayLabel(date)}: ${dayItems.length ? dayItems.map(item => `${itemLabel(item)} ${kindLabel[item.kind]}`).join(', ') : loading || incomplete ? 'coverage incomplete' : 'no events'}`}
                    disabled={!inRange} onClick={() => setPickedDay(date)}>
                    <time dateTime={date}>{date.endsWith('-01') || date === gridDays[0] ? shortDate(date) : Number(date.slice(-2))}</time>
                    {dayItems.slice(0, visibleChips).map(item => <span key={item.id} className={styles.chip} data-kind={item.kind}>{item.symbol ? itemLabel(item) : kindLabel[item.kind]}</span>)}
                    {dayItems.length > visibleChips && <span className={styles.more}>+{dayItems.length - visibleChips}</span>}
                </button>;
            })}
        </div>
        </div>}
        {showsMacro && macro.data && <p className={styles.meta}>Macro dates retrieved {retrievedAt(macro.data.generatedAt)}.</p>}
        {showsEarnings && (earnings.data || linkedEvent) && <p className={styles.meta}>Earnings dates retrieved {retrievedAt(linkedEvent ? discoveryEarnings?.checkedAt : earnings.data?.generatedAt)}.</p>}
        {items.some(item => item.source === 'Fizland earnings calendar') && <a className={styles.meta} href={fizlandCalendarUrl} target="_blank" rel="noopener noreferrer">Fizland earnings calendar ↗</a>}
    </div>;
}
