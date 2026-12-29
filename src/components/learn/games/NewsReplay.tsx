import { useContext, useEffect, useRef, useState } from 'react';
import { V9Navigation } from '@/components/v9/v9-navigation';
import { newsCases, newsChallenges, scoreBand, sessionDate, simulateScore, type NewsCase } from '@/lib/learn/games/news';
import { emptyRound, type GameBook, type GameProgress } from '@/lib/learn/games/progress';
import { GameArt } from './GameArt';
import games from './games.module.css';
import styles from './news.module.css';

export type NewsProps = {
    progress: GameProgress;
    onChange: (next: GameProgress) => void;
    playSound: (win: boolean) => void;
    open: (id: string) => void;
};

export function NewsLibrary({ book, open }: { book: GameBook; open: NewsProps['open'] }) {
    const [filter, setFilter] = useState('All');
    const [search, setSearch] = useState('');
    const query = search.toLowerCase().trim();
    const cases = newsCases.filter(item => (filter === 'All' || item.market === filter)
        && [item.title, item.headline, item.date, item.market, item.desk, sessionDate(item)].some(s => s.toLowerCase().includes(query)));
    const formats = newsChallenges.filter(item => (filter === 'All' || filter === 'Challenges')
        && [item.title, item.description].some(s => s.toLowerCase().includes(query)));
    const complete = [...newsCases, ...newsChallenges].filter(item => book.rounds[item.id]?.best !== undefined).length;

    function status(id: string) {
        const round = book.rounds[id];
        if (!round) return 'Play →';
        if (round.index === 4) return 'Complete · Best ' + round.best + '/4';
        return 'Continue · ' + (round.index + Number(round.solved)) + '/4';
    }

    return <>
        <div className={styles.intro}>
            <GameArt scene="research" happy step={0} />
            <div><b>15 cases · 6 challenges · {complete} / 21 complete</b>
                <p>Investigate real events in the US and Malaysia. Make your call before the next session is revealed.</p>
                <p className={styles.muted}>Scores use one historical indicator for practice. They are reconstructions, separate from archived Signal readings.</p>
                <button type="button" className={styles.action} onClick={() => open(newsCases[0].id)}>Featured · {newsCases[0].title} →</button>
            </div>
        </div>
        <div className={games.blockTitle}>
            <div className={games.tabs} role="group" aria-label="Filter news">
                {['All', 'US', 'MY', 'Challenges'].map(f => <button type="button" key={f} aria-pressed={filter === f}
                    onClick={() => setFilter(f)}>{f === 'MY' ? 'Malaysia' : f}</button>)}
            </div>
            <input type="search" aria-label="Search news" placeholder="Search news or dates" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        {formats.length > 0 && <><h3>Challenges</h3><div className={games.grid}>
            {formats.map(item => <button type="button" key={item.id} data-game-id={item.id} onClick={() => open(item.id)}>
                <small>Challenge · 4 puzzles</small>
                <strong>{item.title}</strong>{item.description}<span>{status(item.id)}</span>
            </button>)}
        </div></>}
        {cases.length > 0 && <><h3>Case files</h3><div className={games.grid}>
            {cases.map(item => <button type="button" key={item.id} data-game-id={item.id} onClick={() => open(item.id)}>
                <small>{item.market} · {sessionDate(item)}</small>
                <strong>{item.title}</strong>{item.desk}<span>{status(item.id)}</span>
            </button>)}
        </div></>}
        {!cases.length && !formats.length && <p role="status">No matches. <button type="button" className={games.link}
            onClick={() => { setFilter('All'); setSearch(''); }}>Show all news</button></p>}
    </>;
}

export function NewsSources({ items }: { items: NewsCase[] }) {
    const links = new Map(items.flatMap(c => c.refs.map(([label, href]) => [href, label] as const)));
    return <details className={styles.sources}>
        <summary>Sources &amp; further reading ({links.size})</summary>
        <p>Includes later reports. Daily data may be revised. Links open in a new tab.</p>
        {Array.from(links, ([href, label]) => <a key={href} href={href} target="_blank" rel="noopener noreferrer">{label} ↗</a>)}
    </details>;
}

const percent = (n: number) => (100 * n).toFixed(1) + '%';

function Evidence({ item }: { item: NewsCase }) {
    const [average, setAverage] = useState(50);
    const us = item.market === 'US';
    const hypothetical = simulateScore(item, average);
    return <>
        <div className={styles.eyebrow}>Session evidence {us && '· Prior close → close'}</div>
        <dl>{item.observations.map(([name, value], i) => <div key={name} className={styles.stat}>
            <dt>{name}<small className={styles.muted}> · {item.refs[item.observationSources[i]][0].split(' · ')[0]}</small></dt><dd>{value}</dd>
        </div>)}</dl>
        <div className={styles.score} data-testid="replay-score">
            <small>Market Pulse · One-input exercise</small>
            <div className={styles.row}><strong>{item.previous !== null && item.previous + ' → '}{item.score} / 100</strong>{scoreBand(item.score)}</div>
            <div className={styles.bar}><span style={{ width: percent(item.weight) }} /></div>
            <small>{percent(item.weight)} from {us ? 'VIX' : 'KLCI trend'} · {percent(1 - item.weight)} filled at 50</small>
        </div>
        <p className={styles.muted}>Practice reconstruction. Only {us ? 'VIX' : 'the KLCI daily move'} contributed data.
            One indicator cannot show agreement. No archived Signal score is shown.</p>
        <details className={styles.sources}>
            <summary>How the score works · Try other inputs</summary>
            <p>{us ? 'VIX reflects expected volatility over about 30 days. Its weight rises between 25 and 40, up to 60%. US v2.2 with social off. Put/call and the AAII investor survey are missing.'
                : 'With no 52-week range, the trend uses 50 plus 12 times the daily percentage change, rounded and limited to 0–100. Currency stress (30%), tracked breadth (20%) and news sentiment (15%) are missing.'}</p>
            <b>{item.input} × {percent(item.weight)} + 50 × {percent(1 - item.weight)} ≈ {item.score}</b>
            <p>Weights shown rounded. Standard mode uses 0–19 strongly negative, 20–39 leaning negative, 40–64 neutral, 65–84 leaning positive and 85–100 strongly positive.</p>
            <label>Missing inputs averaging {average}
                <input type="range" min={0} max={100} value={average} onChange={e => setAverage(e.target.valueAsNumber)} />
            </label>
            <output>Hypothetical score · {hypothetical} · {scoreBand(hypothetical)}</output>
            <p>The slider leaves the original evidence and grading unchanged.</p>
        </details>
    </>;
}

const stages = ['Read the headline', 'Read Market Pulse', 'Check the evidence', 'Review the outcome'];
const nextLabels = ['Open Market Pulse', 'Test the evidence', 'Reveal what happened', 'See my results'];

export function NewsReplay({ item, progress, open, playSound, onChange }: NewsProps & { item: NewsCase }) {
    const { index, solved, missed, pick, decisions = [] } = progress;
    const question = item.questions[index];
    const related = newsCases.find(c => c.id === item.related)!;
    const href = useContext(V9Navigation);
    const marketHref = href?.('market', { market: item.market }) ?? '/main-v8?market=' + item.market;
    const lessonHref = '/v10?' + new URLSearchParams({ view: 'learn', market: item.market, track: item.track, lesson: item.lesson });
    const next = useRef<HTMLButtonElement>(null);
    const top = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (solved) next.current?.focus();
        else if (index) top.current?.focus();
    }, [index, solved]);

    function lock(choice: number) {
        if (solved) return;
        const correct = choice === question.answer;
        onChange({ index, solved: true, pick: choice, decisions: [...decisions, choice], missed: correct ? missed : [...missed, index] });
        playSound(correct);
    }

    return <div tabIndex={-1} ref={top} className={styles.board}>
        <section className={styles.paper}>
            <div className={styles.eyebrow}>{sessionDate(item)} · {item.cutoff}</div>
            <p>{item.headline}</p>
            {index === 0 ? <GameArt scene="market" happy={solved && pick === question.answer} step={0} /> : <Evidence item={item} />}
            {index >= 3 && <>
                <p className={styles.muted}>Figures use end-of-day records for {item.zone}. Exact release times for the daily series are unverified.</p>
                <NewsSources items={[item]} />
            </>}
        </section>
        <section className={styles.ticket} aria-label={question ? 'Your decision' : 'Round recap'}>
            {index >= 3 && <div data-testid="replay-outcome" className={styles.negative}><b>{item.when}</b><p>{item.outcome}</p></div>}
            {question ? <>
                <div className={styles.eyebrow}>{stages[index]}</div>
                <h3>{question.prompt}</h3>
                <div className={styles.options}>
                    {question.options.map(({ text }, i) => <button key={text} type="button" data-replay-option={i}
                        disabled={solved} aria-pressed={pick === i} data-correct={solved && i === question.answer}
                        onClick={() => lock(i)}>{text}</button>)}
                </div>
                {solved && pick !== undefined ? <>
                    <div role="status" className={pick === question.answer ? styles.positive : styles.negative}>
                        <b>{pick === question.answer ? 'Correct' : 'Review'} · {question.options[pick].feedback}</b>
                        {pick !== question.answer && <p>Best answer · {question.options[question.answer].text}</p>}
                        <p>{question.explanation}</p>
                    </div>
                    <button type="button" className={styles.action} ref={next}
                        onClick={() => onChange({ index: index + 1, solved: false, decisions, missed })}>{nextLabels[index]} →</button>
                </> : <p className={styles.muted}>Choose once. Points reward your reasoning, regardless of the next market move.</p>}
            </> : <>
                <h3>{item.questions.length - missed.length} / {item.questions.length} decisions correct</h3>
                <p>Personal best · {progress.best} / {item.questions.length}</p>
                <div className={styles.row}>
                    <button type="button" className={styles.action} onClick={() => open(related.id)}>Compare · {related.title} →</button>
                    <button type="button" className={games.link} onClick={() => onChange(emptyRound())}>Play again</button>
                </div>
                {item.questions.map((q, i) => <details key={q.prompt} className={styles.sources}>
                    <summary>{missed.includes(i) ? 'Revisit' : 'Correct'} · {stages[i]}</summary>
                    <p>{q.prompt}</p><p>Your answer · {q.options[decisions[i]].text}</p>
                    {missed.includes(i) && <p>Best answer · {q.options[q.answer].text}</p>}
                    <p>{q.explanation}</p>
                </details>)}
                <div className={styles.row}>
                    <a className={games.link} href={lessonHref} rel="noopener noreferrer" target="_blank">Lesson · {item.lessonLabel} ↗</a>
                    <a className={games.link} href={marketHref} rel="noopener noreferrer" target="_blank">Today’s {item.market} Market Pulse ↗</a>
                </div>
            </>}
        </section>
    </div>;
}
