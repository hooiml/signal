import Link from 'next/link';
import { useContext, useId, useState, type ReactElement } from 'react';
import { earningsTicketContext, earningsTimingLabel } from '@/lib/research/earnings-ticket';
import { researchListingKey, researchSavedListingLimit } from '@/lib/research/listing-identity';
import { watchlistReview } from '@/lib/research/watchlist-review';
import type { ResearchMarket } from '@/lib/types/research';
import { isEarningsSource } from '@/lib/types/research-discovery';
import { V9Navigation } from './v9-navigation';
import { briefPersonalChanges } from './brief-personal';
import { briefOpeningMoves, briefThesisChecks, type ThesisCheck } from './brief-review';
import type { BriefWorkspace, useBriefEvidence } from './useBriefEvidence';
import type { V9QuoteBatchState } from './useV9QuoteBatch';
import styles from './v9-daily-brief.module.css';
import reviewStyles from './brief-attention.module.css';

type Item = {
    symbol: string;
    tab: 'review' | 'filings' | 'calendar' | 'monitoring' | 'overview' | 'gap' | 'holdings' | 'financials' | 'range' | 'fx';
    title: string;
    reason?: string;
    details?: string[];
    magnitude?: number;
    source: string;
    date: string;
    priority: number;
};

type Props = BriefWorkspace & {
    market: ResearchMarket;
    day: string;
    evidence: ReturnType<typeof useBriefEvidence>;
    quoteBatch?: V9QuoteBatchState;
    close: () => void;
};

const myt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' });
const previewLimit = 3;

function MoreHighlights({ links }: { links: ReactElement[] }) {
    const [expanded, setExpanded] = useState(false);
    const id = useId();
    return <>
        <button type="button" className={reviewStyles.toggle} aria-expanded={expanded} aria-controls={id}
            onClick={() => setExpanded(!expanded)}>
            {expanded ? `Show top ${previewLimit} only` : `Show ${links.length} more highlight${links.length === 1 ? '' : 's'}`}
        </button>
        <div id={id} hidden={!expanded}>{expanded && links}</div>
    </>;
}

export function BriefAttention({ records, access, holdings, alerts, utcDay, day, market, evidence, quoteBatch, close }: Props) {
    const href = useContext(V9Navigation)!;
    const [previousCheck, setPreviousCheck] = useState<ThesisCheck | null>(null);
    const { saved, reviews, calendar, filings } = evidence;
    const listings = saved.filter(record => record.market === market);
    const bothMarkets = saved.some(record => record.market !== market);
    const scope = bothMarkets ? 'both markets' : market + ' stocks';
    const held = new Set(holdings?.snapshot?.holdings.filter(row => row.market === market)
        .map(row => researchListingKey(row.market, row.symbol)));
    const hasHolding = (symbol: string) => held.has(researchListingKey(market, symbol));
    const heldCount = listings.filter(row => hasHolding(row.symbol)).length;
    const personal = quoteBatch && access === 'owner' && records && listings.length
        ? briefPersonalChanges(listings, holdings, quoteBatch, utcDay, new Date().getTime()) : null;
    const items: Item[] = [...(personal?.changes ?? [])];
    const notes: string[] = [];
    const loading = calendar.loading || filings.loading || quoteBatch?.status === 'loading';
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
            reason: quoteBatch ? (review.kind === 'stale' ? 'Thesis review age limit reached' : 'Scheduled thesis review') : undefined,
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
                const heldEvent = personal && hasHolding(event.symbol);
                if (days >= 0 && days <= Math.min(heldEvent ? 30 : 6, windowDays)) items.push({
                    symbol: event.symbol, tab: 'calendar', title: heldEvent ? 'Estimated earnings · held stock' : 'Estimated earnings', date: event.sourceDate,
                    reason: quoteBatch ? [days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `In ${days} days`,
                        earningsTimingLabel(event.earningsTiming), earningsTicketContext(event.detail)].filter(Boolean).join(' · ') : undefined,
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

    if (listings.length && quoteBatch?.status === 'ready') {
        const { covered, moves } = briefOpeningMoves(listings, quoteBatch, utcDay);
        for (const move of moves) items.push({ ...move, tab: 'gap', source: 'Opening date (UTC)', priority: 4 });
        notes.push(covered
            ? `Overnight gaps · ${covered} of ${listings.length} covered. Opens up to four days old. Splits can affect prices.`
            : 'Overnight gaps unavailable. A prior close and a recent open are required.');
    } else if (listings.length && quoteBatch?.status === 'error') notes.push('Overnight gaps unavailable.');

    const scan = alerts.data;
    const thesis = quoteBatch && access === 'owner'
        ? briefThesisChecks(listings, scan && current(scan.generatedAt) ? scan : null, previousCheck) : null;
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
            if (thesis?.incomplete) notes.push('Some thesis rules lack current evidence.');
            for (const { symbol, active, details } of thesis?.highlights ?? []) {
                items.push({ symbol, tab: 'monitoring', title: 'Review thesis rules',
                    details, source: 'Monitoring rules · checked (UTC)', date: utcDay, priority: active ? 0 : 2 });
            }
            if (access === 'owner') for (const trigger of alerts.matchedTriggers) {
                const record = listings.find(row => row.symbol === trigger.symbol);
                const { rule, observed } = trigger;
                if (thesis && rule.purpose === 'thesis-invalidation') continue;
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
    else if (held.size > heldCount) notes.push('Holdings outside the checked watchlist are excluded.');

    items.sort((a, b) => a.priority - b.priority || Number(hasHolding(b.symbol)) - Number(hasHolding(a.symbol))
        || (b.magnitude ?? 0) - (a.magnitude ?? 0)
        || (a.tab === 'filings' && b.tab === 'filings' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date))
        || a.symbol.localeCompare(b.symbol));
    const highlights = new Map<string, Item>();
    for (const item of items) {
        const key = item.symbol + ':' + item.tab;
        if (!highlights.has(key)) highlights.set(key, item);
    }
    const heldEstimates = [...highlights.values()].filter(item => item.tab === 'calendar' && hasHolding(item.symbol)).length;
    function destination({ tab, symbol: ticker, date }: Item) {
        if (tab === 'calendar') return href('discover', { market, ticker, discover: 'calendar', calendarDate: date });
        if (tab === 'holdings') return href('portfolio', { market, ticker, tab: 'holdings' }) + '#research-holdings-title';
        if (tab === 'financials') return href('research', { market, ticker, tab }) + '#v10-financial-evidence';
        if (tab === 'range' || tab === 'fx' || tab === 'gap') {
            const anchor = { range: 'v10-entry-guardrail', fx: 'v10-my-research', gap: 'research-price-chart' }[tab];
            return href('research', { market, ticker, tab: 'overview' }) + '#' + anchor;
        }
        return href('research', { market, ticker, tab });
    }
    const links = [...highlights].map(([key, item]) => <Link key={key} prefetch={false} onNavigate={close}
        href={destination(item)}>
        <span><b>{item.symbol} · {market}</b>{hasHolding(item.symbol) && <em>· Held</em>}</span>
        <span><strong>{item.title}</strong>
            {item.reason && <small>{item.reason}</small>}
            {item.details?.map((detail, index) => <small key={index}>{detail}</small>)}
            <small>{item.source} · {item.date}</small>
            {item.tab !== 'holdings' && hasHolding(item.symbol) && <small>Holdings updated {holdings?.snapshot?.updatedAt.slice(0, 10)}</small>}</span>
        <span aria-hidden="true">→</span>
    </Link>);
    return <section className={styles.attention} aria-label="Needs your attention">
        <div className={styles.meta}>
            <h3>Needs your attention</h3>
            {!!listings.length && <button type="button" disabled={alerts.status === 'loading'} aria-describedby="brief-alert-scope"
                onClick={() => {
                    setPreviousCheck(thesis?.check ?? null);
                    alerts.scan();
                }}>
                {alerts.status === 'loading' ? 'Checking alerts…' : 'Check alerts'}
            </button>}
        </div>
        {!!listings.length && <p id="brief-alert-scope" className={styles.alertScope}>
            {market} highlights · Checks {scope}
            {quoteBatch && access === 'owner' && listings.some(record => record.monitoringRules.structuredTriggers.rules
                .some(rule => rule.enabled && rule.purpose === 'thesis-invalidation')) &&
                <span> · {thesis?.check.size ? 'Check again to compare thesis rules in this brief.' : 'Check alerts to review thesis rules.'}</span>}
        </p>}
        {access === 'unavailable' ? <p>Watchlist unavailable.</p>
            : !records || access === 'checking' ? <p role="status">Loading watchlist…</p>
                : <>
                    {!listings.length ? <p>No saved {market} listings in this brief.</p>
                        : <p className={reviewStyles.summary}>
                            <span>{listings.length} saved {market} {listings.length === 1 ? 'listing' : 'listings'}</span>
                            {holdings?.status === 'ready' && <span>{heldCount} held</span>}
                            {links.length > 0 && <strong>{links.length} {links.length === 1 ? 'highlight' : 'highlights'}</strong>}
                        </p>}
                    {!!listings.length && !links.length && !loading && alerts.status !== 'loading' && <p>
                        No highlights from the available evidence.{alerts.status === 'idle' && ' Alerts haven’t been checked yet.'}
                    </p>}
                    {links.slice(0, previewLimit)}
                    {links.length > previewLimit && <MoreHighlights key={`${market}:${day}:${access}`}
                        links={links.slice(previewLimit)} />}
                    {personal && <details className={reviewStyles.coverage}>
                        <summary>Personal coverage · {utcDay} UTC</summary>
                        {heldCount > 0 && <p>Imported units compared for {personal.quantities} of {heldCount} held listings. Two matching imports are required.
                            Changes can reflect corrections or splits.</p>}
                        {market === 'US' && heldCount > 0 && <p>Held earnings · {calendar.loading ? 'Checking dates…'
                            : calendarError ? 'Dates unavailable.' : `Estimates within saved windows for ${heldEstimates} of ${heldCount} (up to 30 days).`}</p>}
                        <p>Thesis reviews due · {items.filter(item => item.tab === 'review').length} of {listings.length}. Comparable annual figures in the last two reviews
                            for {personal.annual} of {listings.length}. Highlights flag lower free cash flow or net income and higher debt.</p>
                        <p>Buy zones checked at open · {personal.ranges} of {listings.length}. An entry requires a target saved before the opening date
                            and a prior close outside the range.</p>
                        <p>Dated USD/MYR assumptions for {personal.fx} of {listings.length}. No paired exchange rates to measure actual FX effects.</p>
                    </details>}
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
