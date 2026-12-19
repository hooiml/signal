'use client';

import { useContext } from 'react';
import { V9Navigation } from '@/components/v9/v9-navigation';
import type { ResearchMarket } from '@/lib/types/research';
import { earningsTimingLabel } from '@/lib/research/earnings-ticket';
import { useListingEarnings, type ListingEarnings } from '@/lib/research/use-listing-earnings';
import styles from './research-earnings-ticket.module.css';

export function ResearchEarningsTicket({ symbol, market }: { symbol: string; market: ResearchMarket }) {
    const earnings = useListingEarnings(symbol, market);
    return <ResearchEarningsTicketView symbol={symbol} market={market} earnings={earnings} />;
}

export function ResearchEarningsTicketView({ symbol, market, earnings }: {
    symbol: string; market: ResearchMarket; earnings: ListingEarnings;
}) {
    const v9 = useContext(V9Navigation);
    const { supported, current, retry } = earnings;
    const event = current?.event;
    if (!supported) return null;
    if (!current) return <p className={styles.status} data-testid="earnings-ticket" role="status">Earnings · Checking dates…</p>;
    if (current.failed) return <p className={styles.status} data-testid="earnings-ticket">Earnings · {current.timedOut
        ? 'Request timed out.' : current.partial ? 'Partial coverage.' : 'Could not load dates.'} <button type="button" onClick={retry}>Retry earnings</button></p>;
    if (!event) return <p className={styles.status} data-testid="earnings-ticket">Earnings · No date supplied in the next 30 days</p>;
    const label = new Intl.DateTimeFormat('en', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${event.displayDate}T00:00:00Z`));
    const href = v9
        ? v9('discover', { discover: 'calendar', ticker: symbol, market, calendarDate: event.displayDate })
        : `/research-v8?${new URLSearchParams({ ticker: symbol, market, discover: 'calendar', calendarDate: event.displayDate })}#discover`;
    return <a className={styles.ticket} data-testid="earnings-ticket" href={href} target="_blank" rel="noopener noreferrer" aria-label={`${symbol} earnings · ${label} · ${earningsTimingLabel(event.earningsTiming)} · date unconfirmed. Open Calendar in a new tab.`}>
        <span>Earnings · <time dateTime={event.displayDate}>{label}</time> · {earningsTimingLabel(event.earningsTiming)}</span>
        <small>Date unconfirmed · {event.source} · {current.partial && 'Partial coverage · '}Calendar (new tab) ↗</small>
    </a>;
}
