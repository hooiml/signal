import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { DiscoveryResponse, QualityDiscoveryResult } from '@/lib/types/research-discovery';
import type { V9Href } from './v9-navigation';
import { ideaQuestions, ideaTimeLeft, trendingIdeas } from './trending-ideas';
import ui from './v10-trending-ideas.module.css';

const labels = { emerging: 'Emerging trend', quality: 'Strong financials', improving: 'Improving contender' };

export function V10TrendingIdeas({ data, matched, leaderCount, href, remember, retry, clearFilters, checking, showRankings }: {
    data: DiscoveryResponse;
    matched: readonly (QualityDiscoveryResult & { rank: number })[];
    leaderCount: number;
    href: V9Href;
    remember: (symbol: string, idea: { reason: string; concern: string }) => void;
    retry: () => void;
    clearFilters?: () => void;
    checking: boolean;
    showRankings: () => void;
}) {
    const [now, setNow] = useState(() => Date.now());
    const remaining = ideaTimeLeft(data.generatedAt, now);
    useEffect(() => {
        if (!remaining) return;
        const timer = setTimeout(() => setNow(Date.now()), remaining);
        return () => clearTimeout(timer);
    }, [remaining]);
    const ideas = trendingIdeas(data, matched, leaderCount, now);
    if (!ideas.length) {
        const reset = remaining > 0 && clearFilters;
        return <div className={ui.empty} role="status">
            <span>{!remaining ? 'Ideas need a scan less than an hour old.' : reset
                ? 'No ideas meet these filters and evidence checks.' : 'No ranked stocks have enough evidence for an idea.'}</span>
            {reset ? <button type="button" onClick={reset}>Clear scan filters</button>
                : <button type="button" disabled={checking} onClick={retry}>{checking ? 'Checking…' : 'Refresh scan'}</button>}
        </div>;
    }
    return <section className={ui.ideas} aria-label="Ideas to investigate">
        <div className={ui.heading}>
            <h3>Ideas to investigate</h3>
            <button type="button" onClick={showRankings}>Rankings ↓</button>
        </div>
        <div className={ui.cards}>
            {ideas.map(({ id, symbol, rank, reason, concern }) => <article key={id} data-idea={id}>
                <h4>{symbol} <span>#{rank} · {labels[id]}</span></h4>
                <p>{reason}</p>
                <p><strong>Concern</strong> {concern}</p>
                <Link prefetch={false} data-idea-symbol={symbol} onNavigate={() => remember(symbol, { reason, concern })}
                    href={href('research', { market: 'US', ticker: symbol, scanRow: symbol, idea: id })}
                    aria-label={symbol + ' research · ' + ideaQuestions[id]}>
                    {ideaQuestions[id]} <span aria-hidden="true">→</span>
                </Link>
            </article>)}
        </div>
    </section>;
}
