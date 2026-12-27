import Link from 'next/link';
import { useEffect, useId, useState } from 'react';
import type { DiscoveryResponse, QualityDiscoveryResult } from '@/lib/types/research-discovery';
import type { V9Href } from './v9-navigation';
import { ideaQuestions, trendingIdeaSummary, type Idea } from './trending-ideas';
import type { OutsidePeer } from './v1067-idea-peer';
import { V1067IdeaPeer } from './V1067IdeaPeer';
import ui from './v10-trending-ideas.module.css';

const labels = { emerging: 'Emerging trend', quality: 'Strong financials', improving: 'Improving contender' };

// V10Rankings restores focus to the link marked with the returning symbol.
// Remember only which question to mark, scoped to this scan and its filters.
let pendingQuestion: { symbol: string; id: Idea['id']; generatedAt: string; scope: string } | undefined;

type Remember = (symbol: string, idea: { reason: string; concern: string }) => void;

function IdeaQuestions({ primary, additional, generatedAt, href, remember }: {
    primary: Idea;
    additional: Idea[];
    generatedAt: string;
    href: V9Href;
    remember: Remember;
}) {
    const { symbol } = primary;
    const [resume] = useState(() => pendingQuestion?.symbol === symbol && pendingQuestion.generatedAt === generatedAt
        && pendingQuestion.scope === href('discover') && new URLSearchParams(location.search).get('scanRow') === symbol
        ? pendingQuestion : undefined);
    const returning = additional.find(item => item.id === resume?.id);
    const [open, setOpen] = useState(!!returning);
    useEffect(() => {
        if (pendingQuestion === resume) pendingQuestion = undefined;
    }, [resume]);

    function question({ id, reason, concern }: Idea) {
        const focusId = open && returning ? returning.id : primary.id;
        return <Link prefetch={false} data-idea-symbol={id === focusId ? symbol : undefined}
            onNavigate={() => {
                pendingQuestion = id === primary.id ? undefined : { symbol, id, generatedAt, scope: href('discover') };
                remember(symbol, { reason, concern });
            }}
            href={href('research', { market: 'US', ticker: symbol, scanRow: symbol, idea: id })}
            aria-label={symbol + ' research · ' + ideaQuestions[id]}>
            {ideaQuestions[id]} <span aria-hidden="true">→</span>
        </Link>;
    }

    return <>
        {question(primary)}
        {!!additional.length && <details className={ui.additional} open={open} onToggle={event => setOpen(event.currentTarget.open)}>
            <summary>Also qualifies for ({additional.length})</summary>
            {open && additional.map(item => <div key={item.id} data-additional-idea={item.id}>
                <strong>{labels[item.id]}</strong>
                <p>{item.reason}</p>
                <p><strong>Concern</strong> {item.concern}</p>
                {question(item)}
            </div>)}
        </details>}
    </>;
}

function explanation({ ageMinutes, counts, status, ideas, filterGaps }: ReturnType<typeof trendingIdeaSummary>, filtered: boolean) {
    if (status === 'unknown') return 'Scan age unknown. Ideas need a valid scan time.';
    if (status === 'expired') return 'Scan expired. It is at least an hour old.';
    const age = ageMinutes ? `Scanned ${ageMinutes} min ago.` : 'Scanned less than a minute ago.';
    if (status === 'session') return `${age} The US trading dates are missing or out of date.`;
    const { returned, incomplete, highRisk, missed, overlap, alternatives } = counts;
    if (!returned) return `${age} The scan returned no ranked stocks.`;
    return [
        age,
        filtered ? `${returned - counts.filtered - filterGaps} of ${returned} ranked ${returned === 1 ? 'stock' : 'stocks'} passed the active filters for ideas.`
            : `${returned} ranked ${returned === 1 ? 'stock' : 'stocks'} checked.`,
        filterGaps && `${filterGaps} lacked current data for the active filters.`,
        incomplete > filterGaps && `${incomplete - filterGaps} had incomplete or outdated evidence.`,
        highRisk && `${highRisk} had high risk.`,
        missed && `${missed} met none of the idea rules.`,
        overlap && `${overlap} ${overlap === 1 ? 'stock' : 'stocks'} qualified for multiple ideas. Each stock appears once.`,
        alternatives && `${alternatives} more qualified for the same idea. Only the highest rank appears.`,
        ideas.length === 1 && !overlap && !alternatives && 'Only one stock qualified.',
    ].filter(Boolean).join(' ');
}

export function V10TrendingIdeas({ data, matched, outside, unknownFilters, leaderCount, href, remember, retry, clearFilters, checking, returningSymbol }: {
    data: DiscoveryResponse;
    outside: readonly OutsidePeer[];
    matched: readonly (QualityDiscoveryResult & { rank: number })[];
    unknownFilters: ReadonlySet<string>;
    leaderCount: number;
    href: V9Href;
    remember: Remember;
    retry: () => void;
    clearFilters?: () => void;
    checking: boolean;
    returningSymbol?: string;
}) {
    const [now, setNow] = useState(() => Date.now());
    const summary = trendingIdeaSummary(data, matched, leaderCount, now, unknownFilters);
    const { ideas, status, counts, remaining } = summary;
    const moreId = useId();
    const [expanded, setExpanded] = useState(() => ideas.findIndex(idea => idea.symbol === returningSymbol) > 0);
    useEffect(() => {
        if (!remaining) return;
        // Keep the age current even if a filter later narrows three cards to one.
        const timer = setTimeout(() => setNow(Date.now()), remaining % 60_000 || 60_000);
        return () => clearTimeout(timer);
    }, [remaining]);
    const reset = status === 'ready' && counts.filtered > 0 && !summary.filterGaps && clearFilters;
    const refresh = status !== 'ready' || !!summary.filterGaps || !counts.returned || counts.incomplete === counts.returned;
    if (!ideas.length) return <div className={ui.empty} role="status" data-idea-summary={status}>
        <span><strong>No ideas.</strong> {explanation(summary, !!clearFilters)}</span>
        {reset ? <button type="button" onClick={reset}>Clear scan filters</button>
            : refresh && <button type="button" disabled={checking} onClick={retry}>{checking ? 'Checking…' : 'Refresh scan'}</button>}
    </div>;
    function card(idea: Idea) {
        const { id, symbol, rank, reason, concern } = idea;
        return <article key={symbol + ':' + id} data-idea={id}>
            <h4>{symbol} <span>#{rank} · {labels[id]}</span></h4>
            <p>{reason}</p>
            <p><strong>Concern</strong> {concern}</p>
            <IdeaQuestions primary={idea} additional={summary.additional.get(symbol) ?? []}
                generatedAt={data.generatedAt} href={href} remember={remember} />
            <V1067IdeaPeer key={JSON.stringify([symbol, matched.map(row => row.symbol), outside.map(row => row.symbol)])}
                outside={outside}
                symbol={symbol} matched={matched} href={href} onNavigate={() => remember(symbol, { reason, concern })} />
        </article>;
    }

    const [first, ...more] = ideas;
    return <section className={ui.ideas} aria-label="Ideas to investigate">
        <h3 className={ui.heading}>Ideas to investigate</h3>
        {ideas.length === 1 && <p className={ui.summary} data-idea-summary={status}>{explanation(summary, !!clearFilters)}</p>}
        <div className={ui.cards}>
            {card(first)}
            {!!more.length && <>
                <button type="button" className={ui.moreToggle} aria-expanded={expanded} aria-controls={moreId}
                    onClick={() => setExpanded(value => !value)}>
                    {expanded ? 'Show fewer ideas' : `Show ${more.length} more ${more.length === 1 ? 'idea' : 'ideas'}`}
                </button>
                <div id={moreId} className={ui.moreCards}>{more.map(card)}</div>
            </>}
        </div>
    </section>;
}
