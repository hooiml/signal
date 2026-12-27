'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { deskRounds, type Question } from '@/lib/learn/games/desk';
import type { GameProgress } from '@/lib/learn/games/progress';
import { GameArt } from './GameArt';
import { ScoreDial } from './ScoreDial';
import styles from './questions.module.css';

interface QuestionGameProps {
    cards: readonly Question[];
    scene: 'market' | 'score' | 'research';
    progress: GameProgress;
    onChange: (next: GameProgress) => void;
    playSound: (win: boolean) => void;
    activity?: ReactNode;
    onContinue?: () => void;
}

export function RoundProgress({ progress, length }: { progress: GameProgress; length: number }) {
    const count = progress.index + Number(progress.solved);
    return <div className={styles.progress}>
        <div className={styles.split}>
            <span>Round progress</span>
            <strong>{count} / {length}</strong>
        </div>
        <div className={styles.tracks} aria-hidden="true">
            {Array.from({ length }, (_, step) => (
                <span key={step} data-step={step < count ? 'done' : step === progress.index ? 'current' : undefined} />
            ))}
        </div>
    </div>;
}

export function QuestionGame({ cards, scene, progress, onChange, playSound, activity, onContinue }: QuestionGameProps) {
    const { index, solved, missed, pick, hint, best } = progress;
    const question = cards[index];
    const firstTry = cards.length - missed.length;
    const desk = deskRounds.find((round) => round.cards === cards);
    const data = question ? question.data : ['Solved', `${cards.length} / ${cards.length}`, 'First try', String(firstTry), 'Retried', String(missed.length)];
    const feedback = question && (hint ? question.hint : pick !== undefined ? question.notes[pick] : undefined);
    const feedbackId = useId();
    const heading = useRef<HTMLHeadingElement>(null);
    const nextButton = useRef<HTMLButtonElement>(null);
    const feedbackBox = useRef<HTMLDivElement>(null);
    const viewTarget = useRef<'heading' | 'next' | 'feedback' | null>(null);

    useEffect(() => {
        const target = viewTarget.current;
        viewTarget.current = null;
        if (target === 'heading') heading.current?.focus();
        if (target === 'next') nextButton.current?.focus();
        if (target === 'feedback') feedbackBox.current?.scrollIntoView({ block: 'nearest' });
    }, [progress]);

    function choose(choice: number) {
        if (!question || solved) return;
        const correct = choice === question.answer;
        viewTarget.current = correct ? 'next' : 'feedback';
        onChange({
            ...progress,
            pick: choice,
            hint: false,
            solved: correct,
            missed: correct || missed.includes(index) ? missed : [...missed, index],
        });
        playSound(correct);
    }

    function moveTo(nextIndex: number, nextMissed: number[]) {
        viewTarget.current = 'heading';
        onChange({ index: nextIndex, solved: false, missed: nextMissed, best });
    }

    function toggleHint() {
        if (!hint) viewTarget.current = 'feedback';
        onChange({ ...progress, hint: !hint });
    }

    return (
        <div className={styles.game}>
            <div className={styles.layout}>
                <section className={styles.clues} aria-label="Market clues">
                    <div className={styles.scene}>
                        <GameArt scene={scene} happy={solved || !question} step={index} />
                        {desk && <span className={styles.clock}>{desk.place}</span>}
                    </div>
                    {question && activity ? activity : (
                        <div className={styles.figures}>
                            <h3>{question ? desk?.board ?? 'Case figures' : 'Round results'}</h3>
                            <dl className={styles.balances}>
                                {data.filter((_, position) => position % 2 === 0).map((label, position) => (
                                    <div key={label}>
                                        <dt>{label}</dt>
                                        <dd>{data[position * 2 + 1]}</dd>
                                    </div>
                                ))}
                            </dl>
                            {desk && (
                                <ScoreDial
                                    key={index}
                                    initial={scene === 'score' && data[0] === 'Score' ? Number.parseInt(data[1], 10) : 72}
                                />
                            )}
                        </div>
                    )}
                </section>
                <section className={styles.ticket} aria-label={question ? 'Your decision' : 'Round recap'}>
                    {question ? (
                        <>
                            <div className={styles.ticketHead}>
                                <span>Question {index + 1} of {cards.length}</span>
                                {!solved && (
                                    <button
                                        type="button"
                                        className={styles.link}
                                        aria-pressed={Boolean(hint)}
                                        aria-controls={feedbackId}
                                        onClick={toggleHint}
                                    >
                                        Hint
                                    </button>
                                )}
                            </div>
                            <h2 ref={heading} tabIndex={-1}>{question.title}</h2>
                            <p className={styles.prompt}>{question.prompt}</p>
                            <div className={styles.answers}>
                                {question.options.map((option, choice) => (
                                    <button
                                        key={option}
                                        type="button"
                                        className={styles.option}
                                        data-result={pick === choice ? solved ? 'correct' : 'wrong' : undefined}
                                        aria-pressed={pick === choice}
                                        disabled={solved}
                                        onClick={() => choose(choice)}
                                    >
                                        <span className={styles.letter} aria-hidden="true">{String.fromCharCode(65 + choice)}</span>
                                        <span>{option}</span>
                                        {pick === choice && <span className={styles.outcome} aria-hidden="true">{solved ? '✓' : '×'}</span>}
                                    </button>
                                ))}
                            </div>
                            <div ref={feedbackBox} role="status" id={feedbackId} className={styles.feedback} data-solved={solved || undefined}>
                                {feedback && (
                                    <>
                                        <strong>{solved ? 'Exactly right!' : hint ? 'A little clue' : 'Try another answer'}</strong>
                                        {feedback}
                                    </>
                                )}
                            </div>
                            {solved && (
                                <button type="button" className={styles.primary} ref={nextButton} onClick={() => moveTo(index + 1, missed)}>
                                    {index === cards.length - 1 ? 'See results' : 'Next question'} <span aria-hidden="true">→</span>
                                </button>
                            )}
                            <p className={styles.status}>
                                {solved ? 'Question solved' : pick === undefined ? 'Choose one answer' : 'You can try again'}
                            </p>
                        </>
                    ) : (
                        <>
                            <div className={styles.ticketHead}>Round complete</div>
                            <div className={styles.recap}>
                                <div className={styles.medal}>{firstTry}/{cards.length}</div>
                                <h2 ref={heading} tabIndex={-1}>Nice work!</h2>
                                <p>{firstTry} correct on your first try. Every case solved.</p>
                                <p className={styles.status}>A correct answer counts as a first try if it comes before any wrong submission. You can still use a hint.</p>
                            </div>
                            <details className={styles.review}>
                                <summary>Review answers</summary>
                                <ol>
                                    {cards.map((card, step) => (
                                        <li key={card.title}>
                                            <strong>{card.title}{missed.includes(step) ? ' · Retried' : ''}</strong>
                                            <p>{card.notes[card.answer]}</p>
                                        </li>
                                    ))}
                                </ol>
                            </details>
                            <button
                                type="button"
                                className={onContinue ? styles.secondary : styles.primary}
                                onClick={() => moveTo(0, [])}
                            >
                                Play this round again
                            </button>
                            {onContinue && <button type="button" className={styles.primary} onClick={onContinue}>Next round <span aria-hidden="true">→</span></button>}
                        </>
                    )}
                </section>
            </div>
            {desk && <p className={styles.footer}>Practice data only · No live quotes or price forecasts</p>}
        </div>
    );
}
