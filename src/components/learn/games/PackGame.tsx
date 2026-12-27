import { useEffect, useState } from 'react';
import type packs from '@/lib/learn/games/packs.json';
import type { GameProgress } from '@/lib/learn/games/progress';
import type { Question } from '@/lib/learn/games/desk';
import { FoundationLab } from './FoundationLab';
import { MarketLab } from './MarketLab';
import { TradingLab } from './TradingLab';
import { QuestionGame } from './QuestionGame';
import styles from './games.module.css';

type Card = { prompt: string; options: string[]; answer: number; hint: string; explanation: string };
const stages = ['Warm-up', 'Put it to work', 'Spot the trap', 'A new case'];

function question(card: Card, index: number, turn: number): Question {
    const options = [...card.options.slice(turn), ...card.options.slice(0, turn)];
    const answer = options.indexOf(card.options[card.answer]);
    return {
        title: stages[index], prompt: card.prompt, data: [], options, answer, hint: card.hint,
        notes: options.map((_, i) => i === answer ? card.explanation : card.hint),
    };
}

export function PackGame({ pack, progress, onChange, playSound, onContinue }: {
    pack: typeof packs[number]; progress: GameProgress; onChange: (next: GameProgress) => void;
    playSound: (win: boolean) => void; onContinue?: () => void;
}) {
    const [cards, setCards] = useState<Card[] | null>();
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        let live = true;
        import(`@/lib/learn/games/cards/${pack.id}.json`)
            .then(data => { if (live) setCards(data.default.cards); })
            .catch(() => { if (live) setCards(null); });
        return () => { live = false; };
    }, [pack.id, retry]);
    if (cards === undefined) return <p role="status">Opening game…</p>;
    if (cards === null) return <p role="alert">Couldn’t load the questions. <button type="button" className={styles.link}
        onClick={() => { setCards(undefined); setRetry(retry + 1); }}>Try again</button></p>;

    const Lab = pack.course === 'v0.4' ? TradingLab : ['metrics', 'signal'].includes(pack.course) ? MarketLab : FoundationLab;
    return <QuestionGame cards={cards.map((card, i) => question(card, i, progress.turn ?? 0))}
        scene={pack.course === 'signal' ? 'score' : pack.course === 'v0.3' ? 'research' : 'market'}
        activity={<Lab topic={pack.topic} />}
        progress={progress} onChange={onChange} playSound={playSound} onContinue={onContinue} />;
}
