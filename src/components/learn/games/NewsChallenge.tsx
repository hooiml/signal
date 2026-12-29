import { useEffect, useRef } from 'react';
import { newsCases, type NewsFormat } from '@/lib/learn/games/news';
import { emptyRound } from '@/lib/learn/games/progress';
import { NewsSources, type NewsProps } from './NewsReplay';
import { EditorialChallenges } from './EditorialChallenges';
import { NumbersChallenges } from './NumbersChallenges';
import { GameArt } from './GameArt';
import styles from './news.module.css';

export type ChallengeProps = {
    game: string;
    index: number;
    solved: boolean;
    choice?: number;
    onChoose: (choice: number, correct?: boolean) => void;
    onCheck: (correct: boolean) => void;
};

export function NewsChallenge({ format, progress, onChange, playSound, open }: NewsProps & { format: NewsFormat }) {
    const { index, solved, missed, pick } = progress;
    const length = format.sources.length;
    const next = useRef<HTMLButtonElement>(null);
    const start = useRef<HTMLDivElement>(null);
    const game = format.id;
    const Puzzle = ['news-headline', 'news-clock', 'news-question'].includes(game) ? EditorialChallenges : NumbersChallenges;

    useEffect(() => {
        if (solved) next.current?.focus();
        else if (index) start.current?.focus();
    }, [index, solved]);

    function record(correct: boolean, choice?: number) {
        if (solved) return;
        const opening = choice !== undefined;
        onChange({ index, solved: !opening && correct, pick: choice ?? pick,
            missed: correct || missed.includes(index) ? missed : [...missed, index] });
        if (!opening || !correct) playSound(correct);
    }

    const items = newsCases.filter(item => (format.sources[index] ?? format.sources.flat()).includes(item.id));
    return <div tabIndex={-1} ref={start} className={styles.challenge}>
        {index < length ? <>
            <Puzzle key={index} game={game} index={index} solved={solved} choice={pick}
                onChoose={(choice, correct = true) => record(correct, choice)} onCheck={correct => record(correct)} />
            {solved && <div className={styles.foot}>
                <button type="button" className={styles.action} ref={next}
                    onClick={() => onChange({ index: index + 1, solved: false, missed })}>
                    {index === length - 1 ? 'See my results' : 'Next challenge'} →
                </button>
                <NewsSources items={items} />
            </div>}
        </> : <div className={styles.board}>
            <section className={styles.paper}>
                <GameArt scene="score" step={0} happy />
                <h3>Challenge complete</h3>
                <p>First try · {length - missed.length} / {length} · Best {progress.best} / {length}</p>
                <button type="button" className={styles.action} onClick={() => onChange(emptyRound())}>Play again</button>
            </section>
            <section className={styles.ticket}>
                <h3>Explore the case files</h3>
                <div className={styles.options}>{items.map(item => <button type="button" key={item.id} onClick={() => open(item.id)}>
                    {item.market} · {item.title} →
                </button>)}</div>
                <NewsSources items={items} />
            </section>
        </div>}
    </div>;
}
