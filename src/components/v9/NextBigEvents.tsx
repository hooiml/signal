'use client';

import Link from 'next/link';
import { useContext, useEffect, useState } from 'react';
import type { MarketExposureWorkspace } from '../v8/MarketV8Exposure';
import { parseResearchCalendarResponse } from '@/lib/research/calendar-response';
import { priorRelease, releaseClock, releaseSeries, sessionMove } from '@/lib/research/event-history';
import { sectorForSymbol } from '@/lib/research/discovery-sectors';
import type { ResearchCalendarResponse, ResearchMacroEvent } from '@/lib/types/research-calendar';
import { V9Navigation } from './v9-navigation';
import styles from './next-big-events.module.css';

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

export function NextBigEvents({ market, workspace }: { market: 'US' | 'MY'; workspace?: MarketExposureWorkspace }) {
    const href = useContext(V9Navigation)!;
    const [data, setData] = useState<ResearchCalendarResponse | null>();
    const [revision, setRevision] = useState(0);
    const [selected, setSelected] = useState('');
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 60_000);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15_000);
        let active = true;
        // No private symbols or journal data leave the browser for macro events.
        void fetch('/api/research/calendar?range=90', { method: 'POST', body: '[]', headers: { 'Content-Type': 'application/json' }, signal: controller.signal })
            .then(async response => {
                if (!response.ok) throw new Error();
                const calendar = parseResearchCalendarResponse(await response.json());
                if (calendar.rangeDays !== 90) throw new Error();
                if (active) setData(calendar);
            }).catch(() => { if (active) setData(null); }).finally(() => clearTimeout(timeout));
        return () => { active = false; controller.abort(); clearTimeout(timeout); window.clearInterval(timer); };
    }, [revision]);
    const upcoming = (data?.macroEvents ?? []).filter(event => event.market === market)
        .map(event => ({ event, clock: releaseClock(event, now) })).filter(item => !item.clock.elapsed)
        .sort((a, b) => a.event.date.localeCompare(b.event.date) || (a.clock.at ?? Infinity) - (b.clock.at ?? Infinity)).slice(0, 4);
    const open = upcoming.find(item => item.event.id === selected)?.event;
    const sectors = open && context[open.category].sectors;
    const matches = workspace?.status === 'ready' && market === 'US' && sectors
        ? workspace.records.filter(row => row.market === market && sectors.includes(sectorForSymbol(row.symbol))) : [];
    return <section className={styles.panel} aria-label="Next big events">
        <header><h2>Next big events</h2><span>{market} · 90 days</span>
            <Link prefetch={false} href={href('discover', { discover: 'calendar', window: '90' })}>Full calendar →</Link>
        </header>
        {!upcoming.length && <p role="status">{data === undefined ? 'Checking release dates…' : data === null
            ? <>Calendar unavailable. <button onClick={() => { setData(undefined); setRevision(n => n + 1); }}>Retry</button></>
            : 'No upcoming dates from available sources.'}</p>}
        <div className={styles.events}>
            {upcoming.map(({ event, clock }) => <button key={event.id} type="button" aria-expanded={event === open}
                onClick={() => setSelected(event === open ? '' : event.id)}>
                <strong>{eventName(event)}</strong><span>{clock.label}</span>
            </button>)}
        </div>
        {open && <div className={styles.detail}>
            <b>{open.title}</b> · <a href={open.sourceUrl} target="_blank" rel="noreferrer">{open.source} ↗</a>
            <p>Scheduled for {open.date} {open.timeLabel ?? '· time pending'} · {open.category === 'monetary-policy' && /strategy/i.test(open.title) ? 'Policy discussion' : 'High priority'} · Editorial assessment</p>
            <p>{open.detail} {context[open.category].why}</p>
            <p>Watch sectors · {sectors?.join(', ')}</p>
            {!!matches.length && <p>Saved in these sectors · {matches.map(row => <Link key={row.symbol} href={href('research', { ticker: row.symbol, market })} prefetch={false}>{row.symbol} </Link>)}</p>}
            <ReleaseHistory key={open.id} event={open} today={new Date(now).toISOString().slice(0, 10)} />
        </div>}
        {!!data?.warnings.length && <details><summary>Calendar coverage notes ({data.warnings.length})</summary>
            {data.warnings.map(warning => <p key={warning}>{warning}</p>)}
        </details>}
    </section>;
}
