import Link from 'next/link';
import { useContext } from 'react';
import { researchListingKey, researchSavedListingLimit } from '@/lib/research/listing-identity';
import { watchlistReview } from '@/lib/research/watchlist-review';
import type { ResearchMarket } from '@/lib/types/research';
import { isEarningsSource } from '@/lib/types/research-discovery';
import { V9Navigation } from './v9-navigation';
import type { BriefWorkspace, useBriefEvidence } from './useBriefEvidence';
import styles from './v9-daily-brief.module.css';

type Item = {
    symbol: string;
    tab: 'review' | 'filings' | 'calendar' | 'monitoring' | 'overview';
    title: string;
    reason?: string;
    source: string;
    date: string;
    priority: number;
};

type Props = BriefWorkspace & {
    market: ResearchMarket;
    day: string;
    evidence: ReturnType<typeof useBriefEvidence>;
    close: () => void;
};

const myt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' });

export function BriefAttention({ records, access, holdings, alerts, utcDay, day, market, evidence, close }: Props) {
    const href = useContext(V9Navigation)!;
    const { saved, reviews, calendar, filings } = evidence;
    const listings = saved.filter(record => record.market === market);
    const bothMarkets = saved.some(record => record.market !== market);
    const scope = bothMarkets ? 'both markets' : market + ' stocks';
    const held = new Set(holdings?.snapshot?.holdings.filter(row => row.market === market)
        .map(row => researchListingKey(row.market, row.symbol)));
    const hasHolding = (symbol: string) => held.has(researchListingKey(market, symbol));
    const items: Item[] = [];
    const notes: string[] = [];
    const loading = calendar.loading || filings.loading;
    const current = (stamp: string) => {
        const time = Date.parse(stamp);
        return Number.isFinite(time) && time <= new Date().getTime() + 60_000
            && myt.format(time) === day && new Date(time).toISOString().slice(0, 10) === utcDay;
    };

    if (access === 'owner') for (const record of listings) {
        const review = watchlistReview(record, utcDay);
        if (review.date && review.date <= utcDay) items.push({
            symbol: record.symbol, tab: 'review', date: review.date, priority: 3,
            title: review.status === 'overdue' ? 'Review overdue' : 'Review due today',
            source: 'Research journal · deadline (UTC)',
        });
    }

    const earnings = calendar.data;
    const calendarError = earnings === null || (!!earnings && (earnings.rangeDays !== 30 || !current(earnings.generatedAt)));
    let filingError = filings.data === null;
    if (market === 'US') {
        if (calendarError) notes.push('Earnings unavailable or out of date.');
        else if (earnings) {
            if (earnings.warnings.length) notes.push('Earnings coverage is partial.');
            for (const event of earnings.events) {
                const record = listings.find(row => row.symbol === event.symbol);
                const windowDays = record?.monitoringRules.earningsWithinDays;
                if (!windowDays || event.type !== 'earnings' || event.market !== market || !isEarningsSource(event.source)
                    || event.sourceDate !== event.displayDate || event.freshness !== 'scheduled') continue;
                const days = (Date.parse(event.sourceDate) - Date.parse(utcDay)) / 86_400_000;
                if (days >= 0 && days <= Math.min(6, windowDays)) items.push({
                    symbol: event.symbol, tab: 'calendar', title: 'Estimated earnings', date: event.sourceDate,
                    source: `${event.source} (UTC)`, priority: days <= 1 ? 1 : 2,
                });
            }
        }
        if (reviews.size > 3) notes.push('SEC checks cover the first 3 reviewed US listings.');
        let partial = false;
        for (const { symbol, result } of filings.data ?? []) {
            const reviewed = reviews.get(symbol);
            if (result.status !== 'ready' || !reviewed) { filingError = true; continue; }
            const reports = result.filings.filter(row => ['10-K', '10-Q', '8-K'].includes(row.form));
            const latest = reports.filter(row => row.filingDate > reviewed && row.filingDate <= utcDay)
                .sort((a, b) => b.filingDate.localeCompare(a.filingDate))[0];
            if (latest) items.push({
                symbol, tab: 'filings', title: `${latest.form} since your ${reviewed} review (ET)`,
                date: latest.filingDate, source: 'SEC EDGAR', priority: 1,
            });
            if (result.hasInvalidRows || reports.some(row => row.filingDate === reviewed || row.filingDate > utcDay)
                || !result.filings.some(row => row.filingDate < reviewed)) partial = true;
        }
        if (partial) notes.push('Partial SEC history. Only filings after the review date are shown.');
        if (filingError) notes.push('Some SEC filings are unavailable.');
    } else if (listings.length) notes.push('SEC filings and earnings dates cover US listings only.');

    const scan = alerts.data;
    if (listings.length) {
        if (alerts.status === 'error') notes.push('Alerts unavailable.');
        if (scan && !current(scan.generatedAt)) notes.push('Alert check out of date.');
        else if (scan) {
            if (scan.warnings.length || scan.monitoredCount !== alerts.monitoredCount
                || scan.triggerCoverage.some(row => row.market === market && row.status === 'unavailable')) notes.push('Alert coverage is partial.');
            for (const alert of alerts.sortedAlerts) {
                if (alert.market !== market || alert.kind !== 'market-condition' || !listings.some(row => row.symbol === alert.symbol)) continue;
                items.push({ symbol: alert.symbol, tab: 'overview', title: alert.title, reason: alert.detail, date: utcDay,
                    source: 'Alerts · checked (UTC)', priority: alert.severity === 'risk' ? 0 : 2 });
            }
            if (access === 'owner') for (const trigger of alerts.matchedTriggers) {
                const record = listings.find(row => row.symbol === trigger.symbol);
                const { rule, observed } = trigger;
                if (trigger.market !== market || !rule.enabled || !record?.monitoringRules.structuredTriggers.rules.some(saved => saved.enabled
                    && saved.id === rule.id && saved.purpose === rule.purpose && saved.metric === rule.metric
                    && saved.operator === rule.operator && saved.threshold === rule.threshold)) continue;
                if (!observed?.observedAt || !Number.isFinite(Date.parse(observed.observedAt)) || observed.value === null
                    || (rule.metric !== 'earnings-within-days' && observed.observedAt.slice(0, 10) > utcDay)) {
                    notes.push('Rule evidence unavailable.');
                    continue;
                }
                items.push({ symbol: trigger.symbol, tab: 'monitoring', title: trigger.title, priority: trigger.severity === 'risk' ? 0 : 2,
                    reason: trigger.detail, source: 'Monitoring rules · checked (UTC)', date: utcDay });
            }
        }
    }
    if (records && records.length > researchSavedListingLimit) notes.push(`Only the first ${researchSavedListingLimit} saved listings are checked.`);
    if (holdings?.status === 'invalid' || holdings?.status === 'unavailable') notes.push('Portfolio unavailable.');
    else if (held.size > listings.filter(row => hasHolding(row.symbol)).length) notes.push('Holdings outside the checked watchlist are excluded.');

    items.sort((a, b) => a.priority - b.priority || Number(hasHolding(b.symbol)) - Number(hasHolding(a.symbol))
        || (a.tab === 'filings' && b.tab === 'filings' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date))
        || a.symbol.localeCompare(b.symbol));
    const top = new Map<string, Item>();
    for (const item of items) {
        const key = item.symbol + ':' + item.tab;
        if (!top.has(key)) top.set(key, item);
        if (top.size === 3) break;
    }
    return <section className={styles.attention} aria-label="Needs your attention">
        <div className={styles.meta}>
            <h3>Needs your attention</h3>
            {!!listings.length && <button type="button" disabled={alerts.status === 'loading'} onClick={alerts.scan}
                aria-describedby="brief-alert-scope">
                {alerts.status === 'loading' ? 'Checking alerts…' : 'Check alerts'}
            </button>}
        </div>
        {!!listings.length && <p id="brief-alert-scope" className={styles.alertScope}>
            {market} highlights · Checks {scope}
        </p>}
        {access === 'unavailable' ? <p>Watchlist unavailable.</p>
            : !records || access === 'checking' ? <p role="status">Loading watchlist…</p>
                : <>
                    {!listings.length ? <p>No saved {market} listings in this brief.</p>
                        : !top.size && !loading && alerts.status !== 'loading' && <p>
                            No highlights from the available evidence.{alerts.status === 'idle' && ' Alerts haven’t been checked yet.'}
                        </p>}
                    {[...top].map(([key, item]) => <Link key={key} prefetch={false} onNavigate={close}
                        href={item.tab === 'calendar'
                            ? href('discover', { market, ticker: item.symbol, discover: 'calendar', calendarDate: item.date })
                            : href('research', { market, ticker: item.symbol, tab: item.tab })}>
                        <span><b>{item.symbol} · {market}</b>{hasHolding(item.symbol) && <em>· Held</em>}</span>
                        <span><strong>{item.title}</strong>
                            {item.reason && <small>{item.reason}</small>}
                            <small>{item.source} · {item.date}</small>
                            {hasHolding(item.symbol) && <small>Holdings updated {holdings?.snapshot?.updatedAt.slice(0, 10)}</small>}</span>
                        <span aria-hidden="true">→</span>
                    </Link>)}
                    {loading && <p role="status">Checking saved listings…</p>}
                    {notes.length > 0 && <p className={styles.coverage}>{[...new Set(notes)].join(' ')}{' '}
                        {market === 'US' && (calendarError || filingError) && <button type="button" onClick={() => {
                            if (calendarError) calendar.retry();
                            if (filingError) filings.retry();
                        }}>Retry</button>}
                    </p>}
                    {!!listings.length && bothMarkets && <p className={styles.coverage}>Open the bell for alerts across both markets.</p>}
                </>}
    </section>;
}
