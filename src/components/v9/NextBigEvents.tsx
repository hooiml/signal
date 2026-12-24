'use client';

import Link from 'next/link';
import { useContext, useEffect, useState } from 'react';
import type { MarketExposureWorkspace } from '../shared/MarketExposure';
import { parseResearchCalendarResponse } from '@/lib/research/calendar-response';
import { priorRelease, releaseSeries, sessionMove, upcomingReleases } from '@/lib/research/event-history';
import { sectorForSymbol } from '@/lib/research/discovery-sectors';
import type { ResearchCalendarResponse, ResearchMacroEvent } from '@/lib/types/research-calendar';
import { V9Navigation } from './v9-navigation';
import styles from './next-big-events.module.css';
import { V10MarketIcon } from './V10MarketTools';
import v10Styles from './v10-market.module.css';

const dayLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

const context = {
    inflation: { why: 'Inflation can change rate expectations and the cost of financing.', sectors: ['Consumer', 'Technology', 'Real Estate', 'Utilities', 'Software'] },
    employment: { why: 'Hiring gives a read on household demand and wage pressure.', sectors: ['Consumer', 'Industrials', 'Financials'] },
    growth: { why: 'Economic growth gives context for sales and earnings across cyclical industries.', sectors: ['Industrials', 'Materials', 'Energy', 'Consumer'] },
    'monetary-policy': { why: 'Interest rates affect lending margins, borrowing costs and valuations.', sectors: ['Financials', 'Real Estate', 'Technology', 'Utilities'] },
};
const shortNames = { cpi: 'Consumer prices (CPI)', jobs: 'US jobs report', pce: 'PCE inflation', gdp: 'US GDP' };
const units = { cpi: '% MoM', jobs: 'k jobs MoM', pce: '% MoM', gdp: '% annualized' };

function eventName(event: ResearchMacroEvent) {
    if (event.indicator) return shortNames[event.indicator] + (event.releaseStage ? ' · ' + event.releaseStage + ' estimate' : '');
    return event.title.replace('BNM Monetary Policy Committee decision', 'BNM rate decision').replace('FOMC interest-rate decision', 'FOMC rate decision');
}

function ReleaseHistory({ event, today }: { event: ResearchMacroEvent; today: string }) {
    const date = priorRelease(event, today);
    const indicator = event.market === 'US' ? event.indicator : undefined;
    const [history, setHistory] = useState<{ move: ReturnType<typeof sessionMove>; readings: string } | null>(null);
    useEffect(() => {
        if (!date && !indicator) return;
        const controller = new AbortController();
        const query = new URLSearchParams({ market: event.market, ...(indicator && { indicator }) });
        void fetch('/api/signals/event-history?' + query, { signal: controller.signal })
            .then(async response => {
                if (!response.ok) throw new Error();
                const data = await response.json();
                if (controller.signal.aborted || data.market !== event.market || data.indicator !== (indicator ?? null)) throw new Error();
                const move = date && Array.isArray(data.points) ? sessionMove(data.points, date) : null;
                const readings = indicator && Array.isArray(data.observations) && data.observations.length === 2
                    && data.observations.every((r: { period: string; change: number }) => typeof r?.period === 'string' && Number.isFinite(r.change))
                    ? data.observations.map((r: { period: string; change: number }, i: number) =>
                        `${i ? 'Latest' : 'Previous'} (${r.period}) ${r.change > 0 ? '+' : ''}${r.change}${units[indicator]}`).join(' · ') : '';
                setHistory({ move, readings });
            }).catch(() => { if (!controller.signal.aborted) setHistory({ move: null, readings: '' }); });
        return () => controller.abort();
    }, [date, event.market, indicator]);
    if (!date && !indicator) return null;
    if (!history) return <p role="status">Checking past data…</p>;
    const { move, readings } = history;
    const bls = indicator === 'jobs' || indicator === 'cpi';
    return <>
        {indicator && <p>{readings || 'Latest readings unavailable'} · <a href={(bls ? 'https://data.bls.gov/timeseries/' : 'https://fred.stlouisfed.org/series/') + releaseSeries[indicator]} target="_blank" rel="noreferrer">{bls ? 'BLS' : 'FRED'} ↗</a> · Figures may be revised</p>}
        {date && <p>Previous scheduled date · {date} · {event.market === 'US' ? 'S&P 500' : 'KLCI'} {move
            ? <>{move.percent > 0 ? '+' : ''}{move.percent.toFixed(2)}% from the {move.start} close to the {move.end} close (Yahoo Finance). Other news may have contributed.</>
            : 'closing comparison unavailable.'}</p>}
    </>;
}

// The score can move between pending, saved and live cards during one calendar read.
export function usePulseCalendar(online: boolean, utcDay: string) {
    const [result, setResult] = useState<{ day: string; data: ResearchCalendarResponse | null }>();
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        if (!online) return;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15_000);
        let active = true;
        // No private symbols or journal data leave the browser for macro events.
        void fetch('/api/research/calendar?range=90', { method: 'POST', body: '[]', headers: { 'Content-Type': 'application/json' }, signal: controller.signal })
            .then(async response => {
                if (!response.ok) throw new Error();
                const calendar = parseResearchCalendarResponse(await response.json());
                if (calendar.rangeDays !== 90) throw new Error();
                if (active) setResult({ day: utcDay, data: calendar });
            }).catch(() => { if (active) setResult({ day: utcDay, data: null }); }).finally(() => clearTimeout(timeout));
        return () => { active = false; controller.abort(); clearTimeout(timeout); };
    }, [online, utcDay, revision]);
    return { data: result?.day === utcDay ? result.data : undefined, retry: () => { setResult(undefined); setRevision(n => n + 1); } };
}

export function NextBigEvents({ market, workspace, calendar, v10 = false }: {
    market: 'US' | 'MY'; workspace?: MarketExposureWorkspace; calendar: ReturnType<typeof usePulseCalendar>; v10?: boolean;
}) {
    const href = useContext(V9Navigation)!;
    const { data, retry } = calendar;
    const [selected, setSelected] = useState('');
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        // Align ticks with release minutes and catch up after a backgrounded tab resumes.
        let timer: number;
        function tick() {
            window.clearTimeout(timer);
            const time = Date.now();
            setNow(time);
            timer = window.setTimeout(tick, 60_000 - time % 60_000);
        }
        timer = window.setTimeout(tick, 0);
        document.addEventListener('visibilitychange', tick);
        return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', tick); };
    }, []);
    const upcoming = upcomingReleases(data?.macroEvents ?? [], market, now);
    const next = upcoming[0];
    const open = upcoming.flatMap(group => group.events).find(event => event.id === selected);
    const sectors = open && context[open.category].sectors;
    const matches = workspace?.status === 'ready' && market === 'US' && sectors
        ? workspace.records.filter(row => row.market === market && sectors.includes(sectorForSymbol(row.symbol))) : [];
    const detail = open && <div className={styles.detail}>
        <b>{open.title}</b> · <a href={open.sourceUrl} target="_blank" rel="noreferrer">{open.source} ↗</a>
        <p>Scheduled for {open.date} {open.timeLabel ?? '· time pending'} · {open.category === 'monetary-policy' && /strategy/i.test(open.title) ? 'Policy discussion' : 'High priority'} · Editorial assessment</p>
        <p>{open.detail} {context[open.category].why}</p>
        <p>Watch sectors · {sectors?.join(', ')}</p>
        {!!matches.length && <p>Saved in these sectors · {matches.map(row => <Link key={row.symbol} href={href('research', { ticker: row.symbol, market })} prefetch={false}>{row.symbol} </Link>)}</p>}
        <ReleaseHistory key={open.id} event={open} today={new Date(now).toISOString().slice(0, 10)} />
    </div>;
    const calendarLink = <Link prefetch={false} href={href('discover', { discover: 'calendar', window: '90' })}>Full calendar →</Link>;
    return <section className={`${styles.panel} ${v10 ? v10Styles.upcoming : ''}`} aria-label="Next big events">
        {(!v10 || !next) && <header><h2>Next up · {market}</h2>
            {calendarLink}
        </header>}
        {!upcoming.length && <p role="status">{data === undefined ? 'Checking release dates…' : data === null
            ? <>Calendar unavailable. <button type="button" onClick={retry}>Retry</button></>
            : 'No upcoming dates from available sources.'}</p>}
        {next && <details className={styles.schedule} onToggle={event => { if (!event.currentTarget.open) setSelected(''); }}>
            <summary>
                {v10 && <><V10MarketIcon name="calendar" /><span className={v10Styles.eventDate}>Next up · {dayLabel.format(new Date(next.events[0].date))}</span></>}
                <strong>{next.events.slice(0, 2).map(eventName).join(' + ')}{next.events.length > 2 && ` + ${next.events.length - 2} more`}</strong>
                {v10 ? <span aria-hidden="true">›</span> : <span>{next.clock.label}</span>}
            </summary>
            {v10 && <header><span>{next.clock.label}</span>{calendarLink}</header>}
            {upcoming.map(({ events, clock }, index) => <div className={styles.events} key={events[0].id}>
                {index > 0 && <span>{clock.label}</span>}
                {events.map(event => <button key={event.id} type="button" aria-expanded={event === open}
                    onClick={() => setSelected(event === open ? '' : event.id)}>
                    <strong>{eventName(event)}</strong>
                </button>)}
                {open && events.includes(open) && detail}
            </div>)}
        </details>}
        {!!data?.warnings.length && <details><summary>Calendar coverage notes ({data.warnings.length})</summary>
            {data.warnings.map(warning => <p key={warning}>{warning}</p>)}
        </details>}
    </section>;
}
