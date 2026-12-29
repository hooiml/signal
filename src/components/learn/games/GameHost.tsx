'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GameDialog, type HostProps } from './GameLoader';
import packs from '@/lib/learn/games/packs.json';
import { deskRounds } from '@/lib/learn/games/desk';
import { deskIds, emptyRound, gameSizes, parseGameBook, progressKey, updateGame, type GameBook, type GameProgress } from '@/lib/learn/games/progress';
import { BakeryGame } from './BakeryGame';
import { CommitteeGame } from './CommitteeGame';
import { GameLibrary, titles } from './GameLibrary';
import { QuestionGame, RoundProgress } from './QuestionGame';
import { PackGame } from './PackGame';
import { newsCases, newsChallenges } from '@/lib/learn/games/news';
import { NewsLibrary, NewsReplay } from './NewsReplay';
import { NewsChallenge } from './NewsChallenge';
import styles from './games.module.css';

function readBook() {
    try { return { book: parseGameBook(localStorage.getItem(progressKey)), temporary: false }; }
    catch { return { book: parseGameBook(null), temporary: true }; }
}

export default function GameHost({ game, navigate, cashFlow }: HostProps) {
    const [{ book, temporary }, setStored] = useState(readBook);
    const [sound, setSound] = useState(false);
    const audio = useRef<AudioContext | null>(null);
    const pending = useRef(0);
    useEffect(() => () => { void audio.current?.close(); }, []);
    useEffect(() => {
        function refresh(event: StorageEvent) {
            if (!pending.current && (event.key === progressKey || event.key === null)) setStored(readBook());
        }
        window.addEventListener('storage', refresh);
        return () => window.removeEventListener('storage', refresh);
    }, []);

    function playSound(win: boolean) {
        if (!sound || !window.AudioContext) return;
        try {
            const context = audio.current ??= new AudioContext();
            const oscillator = context.createOscillator();
            const volume = context.createGain();
            oscillator.frequency.value = win ? 740 : 330;
            volume.gain.value = 0.04;
            volume.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.14);
            oscillator.connect(volume).connect(context.destination);
            oscillator.start();
            oscillator.stop(context.currentTime + 0.15);
        } catch { /* Sound is optional. */ }
    }

    async function save(next: GameBook | null) {
        const local = next ?? { rounds: {} };
        setStored({ book: local, temporary });
        pending.current++;
        function write() {
            if (!next?.last) {
                localStorage.removeItem(progressKey);
                return local;
            }
            // Other tabs may have advanced unrelated rounds since this render.
            const latest = parseGameBook(localStorage.getItem(progressKey));
            const merged = { last: next.last, rounds: { ...latest.rounds, [next.last]: next.rounds[next.last] } };
            localStorage.setItem(progressKey, JSON.stringify({ version: 1, ...merged }));
            return merged;
        }
        try {
            const saved = navigator.locks?.request ? await navigator.locks.request(progressKey, write) : write();
            if (pending.current === 1) setStored({ book: saved, temporary: false });
        } catch {
            if (pending.current === 1) setStored({ book: local, temporary: true });
        } finally { pending.current--; }
    }

    if (!game) return null;
    const progress = book.rounds[game] ?? emptyRound();
    const change = (next: GameProgress, restart = false) => save(updateGame(book, game, next,
        restart || (progress.index === gameSizes.get(game) && next.index === 0)));
    return <GameDialog close={() => navigate(null)}>
        <GameScreen key={game} game={game} book={book} navigate={navigate} cashFlow={cashFlow}
            temporary={temporary} reset={() => game === 'library' ? save(null) : change(emptyRound(), true)}
            sound={sound} toggleSound={() => setSound(!sound)} playSound={playSound}
            progress={progress} onChange={change} />
    </GameDialog>;
}

function GameScreen({ game, book, navigate, cashFlow, temporary, reset, sound, toggleSound, playSound, progress, onChange }:
    HostProps & { game: string; book: GameBook; temporary: boolean; reset: () => void; sound: boolean; toggleSound: () => void;
        playSound: (win: boolean) => void; progress: GameProgress; onChange: (next: GameProgress) => void }) {
    const [panel, show] = useState<'help' | 'reset' | null>(null);
    const heading = useRef<HTMLHeadingElement>(null);
    useLayoutEffect(() => {
        heading.current?.focus({ preventScroll: true });
        heading.current?.closest('dialog')?.scrollTo(0, 0);
    }, [progress.turn]);
    const library = game === 'library';
    const news = game === 'news';
    const replay = newsCases.find(item => item.id === game);
    const format = newsChallenges.find(item => item.id === game);
    const deskIndex = deskIds.findIndex(id => id === game);
    const desk = deskRounds[deskIndex];
    const pack = packs.find(item => item.id === game);
    const next = desk ? deskIds[deskIndex + 1] : pack && packs[packs.indexOf(pack) + 1];
    const nextId = typeof next === 'string' ? next : next?.course === pack?.course ? next?.id : undefined;
    const shared = { progress, onChange, playSound, onContinue: nextId ? () => navigate(nextId) : undefined };

    return <>
        <header className={styles.toolbar} data-news-round={Boolean(replay || format)}>
            <button type="button" aria-label="Back to lesson" onClick={() => navigate(null)}>← Back<span className={styles.longLabel}> to lesson</span></button>
            {!library && <button type="button" onClick={() => navigate('library')}>All games</button>}
            {(replay || format) && <button type="button" onClick={() => navigate('news')}>News Replay</button>}
            <div className={styles.tools}>
                <button type="button" aria-pressed={sound} onClick={toggleSound}>Sound {sound ? 'on' : 'off'}</button>
                <button type="button" aria-expanded={panel === 'help'} onClick={() => show(panel === 'help' ? null : 'help')}>Help</button>
                {!news && (!library || Object.keys(book.rounds).length > 0) && <button type="button" aria-expanded={panel === 'reset'}
                    onClick={() => show(panel === 'reset' ? null : 'reset')}>{library ? 'Clear progress' : 'Restart'}</button>}
            </div>
        </header>
        <div className={styles.content}>
            {temporary && <p role="status">Storage unavailable. Progress is temporary in this tab.</p>}
            {panel === 'help' && <div className={styles.notice}>
                {news || replay ? 'Choose once at each step. The outcome opens after three decisions. The score uses one historical input for practice. Each case explains what was missing.'
                    : format ? 'Complete four challenges. A missed attempt counts once. Revisit your reasoning and try again.' + (game === 'news-question' ? ' The file you open stays locked. Choosing a weaker source costs your first try.' : '')
                    : game === 'bakery' ? 'Predict how cash, profit and bank debt move. Check all three, then post the receipt. Undo takes you back one receipt.'
                    : 'Explore the example, then choose an answer. Hints are free. Retry a missed question to continue. First try counts answers solved before a wrong submission.'}
                {' '}Progress saves on this browser. Escape returns to your lesson.
            </div>}
            {panel === 'reset' && <div className={styles.notice}>
                {library ? 'Clear all game rounds and achievements on this browser? Course progress stays intact.' : 'Start this round over? Your best result stays saved.'}
                <div className={styles.tabs}>
                    <button type="button" onClick={() => { show(null); reset(); }}>{library ? 'Clear all game progress' : 'Restart round'}</button>
                    <button type="button" onClick={() => show(null)}>Cancel</button>
                </div>
            </div>}
            <div className={styles.heading}>
                <div>
                    <small className={styles.kicker}>{replay ? replay.desk : format ? 'News Replay · Challenge' : desk ? 'The Market Desk' : pack?.label ?? 'Signal Learn'}</small>
                    <h2 id="game-title" tabIndex={-1} ref={heading}>{titles.get(game)}</h2>
                </div>
                {!library && !news && <RoundProgress progress={progress} length={gameSizes.get(game)!} />}
            </div>
            {library && <GameLibrary book={book} open={navigate} />}
            {news && <NewsLibrary book={book} open={navigate} />}
            {replay && <NewsReplay key={progress.turn} {...shared} item={replay} open={navigate} />}
            {format && <NewsChallenge key={progress.turn} {...shared} format={format} open={navigate} />}
            {game === 'bakery' && <BakeryGame key={progress.turn} {...shared} onLesson={cashFlow} />}
            {game === 'committee' && <CommitteeGame key={progress.turn} {...shared} />}
            {desk && <>
                <div className={styles.tabs} role="group" aria-label="Desk rounds">
                    {deskRounds.map((round, i) => <button key={round.title} type="button" aria-pressed={i === deskIndex}
                        onClick={() => navigate(deskIds[i])}>{round.name}</button>)}
                </div>
                <QuestionGame {...shared} cards={desk.cards} scene={deskIndex === 0 ? 'market' : deskIndex === 1 ? 'score' : 'research'} />
            </>}
            {pack && <PackGame key={progress.turn} {...shared} pack={pack} />}
            {nextId && progress.index === gameSizes.get(game) && <p className={styles.note}>Next round · {titles.get(nextId)}</p>}
        </div>
    </>;
}
