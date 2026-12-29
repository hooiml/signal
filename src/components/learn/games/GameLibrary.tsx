import { useState } from 'react';
import packs from '@/lib/learn/games/packs.json';
import { deskRounds } from '@/lib/learn/games/desk';
import { deskIds, gameSizes, type GameBook } from '@/lib/learn/games/progress';
import { GameArt } from './GameArt';
import { newsCases, newsChallenges } from '@/lib/learn/games/news';
import { groups, PlayIcon } from './GameLinks';
import styles from './games.module.css';

export const titles = new Map([
    ['library', 'All games'], ['news', 'News Replay'], ['bakery', 'Friday at the Bakery'], ['committee', 'The committee meeting'],
    ...[...newsCases, ...newsChallenges].map(item => [item.id, item.title]),
    ...deskRounds.map((round, i) => [deskIds[i], round.title]),
    ...packs.map(pack => [pack.id, pack.title]),
] as [string, string][]);

export function GameLibrary({ book, open }: { book: GameBook; open: (id: string) => void }) {
    const [course, filter] = useState('');
    const [text, search] = useState('');
    const query = text.trim().toLowerCase();
    const newsMatches = query && !course ? [...newsCases, ...newsChallenges].filter(item =>
        ['News Replay', item.title, ...('market' in item ? [item.market, item.date, item.headline, item.desk] : [item.description])]
            .some(value => value.toLowerCase().includes(query))) : [];
    const matches = packs.filter(pack => (!course || pack.course === course)
        && [pack.title, pack.label, pack.topic, groups[pack.course as keyof typeof groups]]
            .some(value => value.toLowerCase().includes(text.trim().toLowerCase())));
    const done = (id: string) => book.rounds[id]?.best !== undefined;
    const count = packs.filter(pack => done(pack.id)).length;
    const badges = [
        ['Bakery closer', done('bakery')], ['Desk regular', deskIds.every(done)],
        ...Object.entries(groups).map(([key, label]) => [label, packs.filter(p => p.course === key).every(p => done(p.id))] as const),
        ['Committee chair', done('committee')],
        ['News analyst', newsCases.every(item => done(item.id))],
        ['Evidence editor', newsChallenges.every(item => done(item.id))],
    ] as const;
    const resume = book.last && book.rounds[book.last].index !== gameSizes.get(book.last) ? book.last
        : Object.keys(book.rounds).find(id => book.rounds[id].index !== gameSizes.get(id));

    function status(id: string, fallback: string) {
        const round = book.rounds[id];
        if (!round) return fallback;
        const length = gameSizes.get(id);
        if (round.index === length) return 'Complete · Best ' + round.best + '/' + length;
        return 'Continue · ' + (round.index + Number(round.solved)) + '/' + length;
    }

    return <>
        <div className={styles.subtitle}>
            <span>Practise with short examples or investigate a real market event.</span>
            {resume && <button type="button" className={styles.resume} onClick={() => open(resume)}><PlayIcon />Continue · {titles.get(resume)}</button>}
        </div>
        <div className={styles.features}>
            <button type="button" className={styles.feature} data-game-id="bakery" onClick={() => open('bakery')}>
                <GameArt scene="bakery" happy step={0} />
                <span><small>Business foundations</small><strong>Friday at the Bakery</strong>Run the till. Where did the profit go?<b>{status('bakery', '4 receipts + 2 questions')} →</b></span>
            </button>
            <div className={styles.feature}>
                <GameArt scene="market" happy step={0} />
                <span><small>Three rounds · 6 questions each</small><strong>The Market Desk</strong>
                    {deskIds.map(id => <button type="button" key={id} data-game-id={id} onClick={() => open(id)}>{titles.get(id)} {status(id, '→')}</button>)}
                </span>
            </div>
        </div>
        <button type="button" data-game-id="news" className={styles.newsLink} onClick={() => open('news')}>
            <span><small>US &amp; Malaysia · 15 real cases · 6 challenges</small><strong>News Replay →</strong></span>
            <span>Test the headline against Market Pulse before revealing what happened next.</span>
        </button>
        <div className={styles.blockTitle}>
            <h3>Topic games <small>{count} / {packs.length} complete</small></h3>
            <input type="search" aria-label="Search games" placeholder="Search games or topics" value={text} onChange={event => search(event.target.value)} />
        </div>
        <div className={styles.tabs} aria-label="Filter games" role="group">
            {Object.entries({ '': 'All', ...groups }).map(([key, label]) =>
                <button key={key} type="button" aria-pressed={course === key} onClick={() => filter(key)}>{label}</button>)}
        </div>
        <div className={styles.grid}>
            {newsMatches.map(item => <button type="button" data-game-id={item.id} key={item.id} onClick={() => open(item.id)}>
                <small>News Replay · {'market' in item ? item.market + ' · ' + item.date : 'Challenge'}</small>
                <strong>{item.title}</strong><span><PlayIcon />{status(item.id, 'Play')}</span>
            </button>)}
            {matches.map(pack => <button type="button" data-game-id={pack.id} key={pack.id} onClick={() => open(pack.id)}>
                <small>{groups[pack.course as keyof typeof groups]} · {pack.label}</small>
                <strong>{pack.title}</strong>
                <span><PlayIcon />{status(pack.id, '4 questions')}</span>
            </button>)}
        </div>
        {!matches.length && !newsMatches.length && <p role="status">No matching games. <button type="button" className={styles.link} onClick={() => { filter(''); search(''); }}>Show all games</button></p>}
        <button className={styles.finale} type="button" data-game-id="committee" onClick={() => open('committee')}>
            <small>Final challenge · {status('committee', '3 companies')}</small>
            <strong>The committee meeting →</strong>Spend one follow-up question, defend your brief and revise it as evidence arrives.
        </button>
        <h3>Achievements</h3>
        <ul className={styles.badges}>{badges.map(([label, earned]) => <li key={label} data-earned={earned}>
            {earned ? '✓ ' : '○ '}{label}
        </li>)}</ul>
        <p className={styles.note}>Finish a featured game or every round in a group to earn its badge. Game results stay separate from course completion.</p>
    </>;
}
