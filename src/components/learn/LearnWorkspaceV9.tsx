'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { GameLoader } from './games/GameLoader';
import { PlayIcon } from './games/GameLinks';
import gameStyles from './games/links.module.css';
import { findGlossaryTerm, glossaryTerms, v10GlossaryTerms, type GlossaryTerm } from '@/lib/learn/glossary';
import { parseLearnMetric } from '@/lib/learn/metric-links';
import { isResearchCalendarDate, isResearchCalendarSymbol } from '@/lib/research/calendar-input';
import { financialPeriodLabel, formatResearchTimestamp } from '@/lib/research/metric-provenance';
import { useV10, type V9Href } from '@/components/v9/v9-navigation';
import { LearnDashboardV1, learnTrackFor } from './LearnDashboardV1';
import { rememberV10Course, V10CourseOverview } from './V10CourseOverview';
import styles from './learn-v8.module.css';

const destinationNames = { market: 'Market Pulse', research: 'Stock Research', portfolio: 'Portfolio', discover: 'Discover' } as const;
const focusHeading = (element: HTMLHeadingElement | null) => element?.focus({ preventScroll: true });
const searchText = (text: string) => text.toLowerCase().replace(/\s*\/\s*/g, '/').replace(/\bpe\b/g, 'p/e').replace(/-/g, ' ');

function researchReading(entry: GlossaryTerm | undefined, single: (key: string) => string | null, href: V9Href) {
    if (!entry || !['pe', 'fcf-yield', 'operating-margin'].includes(entry.id)) return null;
    const market = single('market'), ticker = single('ticker'), reading = single('reading');
    if ((market !== 'US' && market !== 'MY') || !ticker || !isResearchCalendarSymbol(ticker) || !reading) return null;
    const unit = entry.id === 'pe' ? '×' : '%';
    const missing = reading === 'Unavailable' || reading === 'Not applicable';
    if (!missing) {
        const amount = reading.slice(0, -1);
        if (!reading.endsWith(unit) || amount.length > 32 || !/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/.test(amount) || !Number.isFinite(Number(amount))) return null;
    }
    const period = single('reported');
    const observed = single('observed');
    const quoteTime = observed && isResearchCalendarDate(observed.slice(0, 10)) ? formatResearchTimestamp(observed) : 'Unavailable';
    return <section aria-label="Research reading" className={styles.researchReading}>
        <p>{market} · {ticker} · {entry.label}{missing && ` (${unit})`} <strong>{reading}</strong></p>
        <p>{financialPeriodLabel(period && isResearchCalendarDate(period) ? period : null)}
            {entry.id !== 'operating-margin' && ` · ${quoteTime === 'Unavailable' ? 'Quote observation unavailable' : `Quote observed ${quoteTime}`}`}
        </p>
        {entry.id !== 'operating-margin' && <p>{entry.definition}</p>}
        <Link href={href('research', { market, ticker })} prefetch={false}>Back to {ticker}</Link>
    </section>;
}

export function LearnWorkspaceV9({ href }: { href: V9Href }) {
    const params = useSearchParams();
    const v10 = useV10();
    const single = (key: string) => params.getAll(key).length === 1 ? params.get(key) : null;
    const ticker = single('ticker');
    const track = single('track');
    const lessonId = v10 || (track === 'v0.2' && single('lesson') === 'cash-flow') ? single('lesson') : null;
    const practice = track === 'v0.4' && single('exercise') === 'practice';
    const concept = parseLearnMetric(single('concept') ?? undefined);
    const term = findGlossaryTerm(single('term'), v10);
    const glossary = params.get('tab') === 'glossary' || params.has('term');
    const [query, setQuery] = useState('');
    const overview = v10 && !glossary && !concept && !track;
    const searchInput = useRef<HTMLInputElement>(null);
    const learnHref = (options: Record<string, string> = {}) => href('learn', { ...(ticker && { ticker }), ...options });
    const courseParams: Record<string, string> = concept ? { concept } : track
        ? { track: learnTrackFor(undefined, track), ...(practice && { exercise: 'practice' }), ...(lessonId && { lesson: lessonId }) } : {};
    const indexHref = learnHref({ ...courseParams, tab: 'glossary' });
    const openScreen = (entry: GlossaryTerm) => (
        <Link href={href(entry.view, { ...(ticker && entry.view === 'research' && { ticker }), ...entry.params })} prefetch={false}>
            Open in {destinationNames[entry.view]}
        </Link>
    );
    const lesson = findGlossaryTerm(concept);
    const reading = researchReading(glossary ? term : lesson, single, href);
    const keywords = searchText(query).trim().split(/\s+/).filter(Boolean);
    const terms = v10 ? v10GlossaryTerms : glossaryTerms;
    const categories = [...new Set(terms.map(entry => entry.category))];
    const matches = terms.filter(entry => {
        const text = searchText(`${entry.label} ${entry.category} ${entry.definition} ${entry.id}`);
        return keywords.every(keyword => keyword.includes('/')
            ? text.split(/[^a-z0-9/]+/).includes(keyword)
            : text.includes(keyword));
    });
    useEffect(() => {
        if (v10 && !glossary && (track || concept)) rememberV10Course(learnTrackFor(concept, track));
    }, [concept, glossary, track, v10]);

    return <div className={`${styles.shell} ${styles.embedded}`}>
        <nav aria-label="Learn sections" className={styles.sections}>
            <Link href={learnHref(v10 ? {} : courseParams)} prefetch={false} aria-current={!glossary ? 'page' : undefined}>Courses</Link>
            <Link href={indexHref} prefetch={false} aria-current={glossary ? 'page' : undefined}>Glossary</Link>
            {overview && <OverviewGames cashFlow={() => window.history.pushState(null, '', learnHref({ track: 'v0.2', lesson: 'cash-flow' }))} />}
        </nav>
        {glossary ? term ? (
            <section className={styles.term} aria-labelledby="glossary-term">
                <Link className={styles.allTerms} href={indexHref} prefetch={false}>All terms</Link>
                <p className={styles.category}>{term.category}</p>
                <h1 key={term.id} id="glossary-term" tabIndex={-1} ref={focusHeading}>{term.label}</h1>
                <p className={styles.definition}>{term.definition}</p>
                {reading ?? <div className={styles.termLinks}>
                    {openScreen(term)}
                    {parseLearnMetric(term.id) && <Link href={learnHref({ concept: term.id })} prefetch={false}>Open lesson</Link>}
                </div>}
            </section>
        ) : (
            <section className={styles.index} aria-labelledby="glossary-title">
                <h1 id="glossary-title">Glossary</h1>
                {params.has('term') && <p className={styles.missingTerm}>This term couldn’t be found. Search or browse all terms below.</p>}
                <div className={styles.search}>
                    <label htmlFor="glossary-search">Search glossary</label>
                    <div className={styles.searchControls}>
                        <input id="glossary-search" ref={searchInput} type="search" placeholder="Try RSI or operating margin"
                            value={query} onChange={event => setQuery(event.target.value)} />
                        {query && <button type="button" onClick={() => {
                            setQuery('');
                            searchInput.current?.focus();
                        }}>Clear search</button>}
                    </div>
                </div>
                <div className={styles.searchStatus} role="status">
                    {matches.length ? `${matches.length} of ${terms.length} terms` : 'No matching terms. Try a shorter search or clear it to see all terms.'}
                </div>
                {matches.length > 0 && <div className={styles.groups}>
                    {categories.map(category => {
                        const entries = matches.filter(entry => entry.category === category);
                        if (!entries.length) return null;
                        return <section key={category} className={styles.group}>
                            <h2>{category}</h2>
                            <ul>{entries.map(entry => <li key={entry.id}>
                                <Link href={learnHref({ ...courseParams, term: entry.id })} prefetch={false}>{entry.label}</Link>
                            </li>)}</ul>
                        </section>;
                    })}
                </div>}
            </section>
        ) : overview ? <V10CourseOverview href={learnHref} /> : (
            <>
                {reading ?? (lesson && <div className={styles.lessonReturn}>{openScreen(lesson)}</div>)}
                {!concept && !track && <nav className={styles.tasks} aria-label="Start learning">
                    <p>Start with a task</p>
                    <Link href={learnHref({ term: 'market-score' })} prefetch={false}>Understand a score</Link>
                    <Link href={learnHref({ track: 'v0.2' })} prefetch={false}>Read a company report</Link>
                    <Link href={learnHref({ track: 'v0.4', exercise: 'practice' })} prefetch={false}>Practice a trade</Link>
                </nav>}
                <LearnDashboardV1 key={concept ?? (practice ? 'practice' : lessonId ? `${track}:${lessonId}` : 'courses')} initialConcept={concept}
                    embedded={{ href: learnHref, track, lessonId, practice: !concept && practice }} />
            </>
        )}
    </div>;
}

function OverviewGames({ cashFlow }: { cashFlow: () => void }) {
    const [game, launch] = useState<string | null>();
    return <>
        <button className={gameStyles.all} type="button" onClick={() => launch('library')}><PlayIcon />All games</button>
        {game !== undefined && <GameLoader game={game} navigate={launch} cashFlow={cashFlow} />}
    </>;
}
