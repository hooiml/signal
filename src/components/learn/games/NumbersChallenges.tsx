'use client';

import { useId, useState, type ReactNode } from 'react';
import { newsCases, scoreBand, simulateScore } from '@/lib/learn/games/news';
import type { ChallengeProps } from './NewsChallenge';
import styles from './news.module.css';
import controls from './numbers.module.css';

const rebuildPuzzles = [
    {
        id: 'US-2020-03-16',
        prompt: 'Find the lowest average that reaches the highest score this exercise can produce.',
        target: null,
        edge: 'first',
        explanation: 'VIX rose from 57.83 to 82.69. Its weight was already capped at 60%, and its normalized score was already close to zero. The missing 40% can bring the rounded score as high as 40, which it first reaches at an average of 99.',
    },
    {
        id: 'US-2020-03-23',
        prompt: 'Find the highest average that still gives a score below 20.',
        target: 20,
        edge: 'before',
        explanation: 'An average of 48 puts the raw score near 19.31, which rounds to 19. At 49 it reaches 19.71 and rounds to 20. The small band change comes entirely from the missing inputs in this exercise.',
    },
    {
        id: 'US-2024-08-05',
        prompt: 'Use the closing VIX. Find the first whole-number average that lifts the replay into Neutral.',
        target: 40,
        edge: 'first',
        explanation: 'VIX closed at 38.57, giving it about 58.8% of the formula. Its intraday spike would have hit the 60% weight cap. With the closing reading fixed, 85 is the first whole-number average that rounds the replay up to 40.',
    },
    {
        id: 'MY-2025-04-10',
        prompt: 'Start at 50 and move down. Find the first average that takes the replay below 65.',
        target: 65,
        edge: 'before',
        explanation: 'Even a trend reading of 100 supplies only 35 points. At 46, the replay rounds to 65. At 45, it rounds to 64. The other 65% of the calculation is still an assumption, and the Bursa-wide counts do not fill Signal’s monitored breadth input.',
    },
] as const;

const ratePuzzles = [
    {
        id: 'US-2022-09-13',
        prompt: 'Trace a test of the inflation surprise, from the release to the policy path, the long yield and the stock market.',
        steps: ['Check the ten-year yield: 3.37% → 3.42%', 'Read August core CPI: +0.6% month over month', 'Compare the same-session S&P 500 move', 'Test whether expectations for Fed policy changed'],
        order: [1, 3, 0, 2],
        question: 'What would show whether the expected policy path shifted around the release?',
        evidence: ['The monthly gasoline reading alone', 'Rate expectations immediately before and after the release', 'The closing VIX alone'],
        answer: 1,
        explanation: 'The ten-year yield rose 5 basis points, or 0.05 percentage points, while stocks fell. Expectations around the release could test the proposed link. The daily moves alone leave room for other drivers, and the partial Market Pulse replay uses VIX.',
    },
    {
        id: 'US-2024-09-18',
        prompt: 'Start with what traders expected. Then check the decision, longer yields and borrower quotes.',
        steps: ['Read the Fed decision: −50 basis points', 'Check what lenders quoted borrowers', 'Establish the pre-announcement policy expectation', 'Check the ten-year yield: 3.65% → 3.70%'],
        order: [2, 0, 3, 1],
        question: 'What evidence do you need to call the decision a surprise?',
        evidence: ['The size of the announced cut on its own', 'The next session’s equity return', 'Time-stamped rate expectations from before the statement'],
        answer: 2,
        explanation: 'The Fed cut its overnight target by 50 basis points while the ten-year yield rose 5. The surprise depends on what was priced in, and a borrower’s rate depends on the loan and lender. Read each line separately from the VIX-based Pulse replay.',
    },
    {
        id: 'MY-2025-07-09',
        prompt: 'Build a test of a bank’s exposure. Work from the policy move through contract resets and interest flows to earnings.',
        steps: ['Compare the changes in interest income and deposit expense', 'Assess the effect on bank earnings', 'Check when the bank’s loans and deposits reset', 'Read the OPR decision: 3.00% → 2.75%'],
        order: [3, 2, 0, 1],
        question: 'What record best tests how quickly the policy cut reaches this bank?',
        evidence: ['The bank’s loan and deposit repricing schedules', 'Bursa’s total number of rising stocks', 'The KLCI’s closing level alone'],
        answer: 0,
        explanation: 'A cut of 25 basis points equals 0.25 percentage points. Loan income and deposit costs may respond at different speeds. The KLCI trend in this Pulse exercise cannot establish the bank’s margin change.',
    },
    {
        id: 'US-2020-03-16',
        prompt: 'Check the policy action, then the long yield, then the company’s funding terms and capacity to pay bills.',
        steps: ['Read Monday’s ten-year yield: 0.94% → 0.73%', 'Read Sunday’s cut to a 0–0.25% Fed target', 'Check the company’s available funding and terms', 'Compare cash and available funding with bills coming due'],
        order: [1, 0, 2, 3],
        question: 'Which evidence would let you evaluate whether a company can cover its bills?',
        evidence: ['The Fed’s target range by itself', 'The company’s cash, committed funding and payment schedule', 'The VIX-based Pulse score alone'],
        answer: 1,
        explanation: 'The policy target and the ten-year Treasury yield describe different borrowing terms. A company still needs funding at rates it can access and enough cash for its obligations. The broad Pulse score adds market context.',
    },
] as const;

const benchmarkPuzzles = [
    {
        id: 'MY-2024-09-09',
        prompt: 'You bought 99 Speed Mart at the opening price and held to the close. Choose your entry and calculate your return before costs.',
        comparisons: ['IPO offer price · RM1.65', 'Opening price · RM1.85', 'Closing price · RM1.88'],
        results: ['+13.94%', '+12.12%', '+1.62%'],
        comparison: 1,
        result: 2,
        explanation: '(RM1.88 − RM1.85) ÷ RM1.85 is about 1.62%. The IPO buyer’s return uses RM1.65 as its base. The KLCI move on Pulse describes a different basket.',
    },
    {
        id: 'US-2025-02-27',
        prompt: 'NVIDIA reported on 26 February. Choose the broad US equity benchmark for the next session and calculate its close-to-close return.',
        comparisons: ['VIX close · 19.10 → 21.13', 'US ten-year yield · 4.25% → 4.29%', 'S&P 500 close · 5,956.06 → 5,861.57'],
        results: ['−94.49%', '−1.59%', '+1.59%'],
        comparison: 2,
        result: 1,
        explanation: '(5,861.57 − 5,956.06) ÷ 5,956.06 is about −1.59%. The index measures the broad session. A company-specific return requires NVIDIA’s own price series. The Pulse replay uses implied volatility as its single measured input.',
    },
    {
        id: 'MY-2025-04-07',
        prompt: 'What share of Bursa stocks that moved finished lower? Pick the comparison group and calculate the share.',
        comparisons: ['Reported gainers and decliners · 122 + 1,296', 'Reported gainers only · 122', 'Stocks tracked by Market Pulse · split unavailable'],
        results: ['About 91%', 'About 9%', 'About 10.6%'],
        comparison: 0,
        result: 0,
        explanation: '1,296 ÷ 1,418 is about 91%. This group excludes unchanged stocks. Market Pulse uses its own monitored list for breadth, so an exchange-wide share supplies context rather than a replacement input.',
    },
    {
        id: 'MY-2024-09-09',
        context: 'December membership review. 99 Speed Mart’s KLCI inclusion took effect on 23 December 2024.',
        prompt: 'An editor is revisiting 99 Speed Mart’s 9 September debut. Choose the roster for that session and decide if the stock contributed directly to the KLCI.',
        comparisons: ['December’s KLCI roster', 'KLCI roster effective on 9 September', 'All Bursa listings on 9 September'],
        results: ['Include it from the opening auction', 'Include it after the first close', 'Exclude it from the September index calculation'],
        comparison: 1,
        result: 2,
        explanation: 'The September replay uses the September index basket. KLCI membership began on 23 December, so the debut had no direct weight. This exercise uses the KLCI move reported for that session.',
    },
] as const;

function Board({ id, context, children }: { id: string; context?: string; children: ReactNode }) {
    const item = newsCases.find((entry) => entry.id === id);
    if (!item) return null;

    return <div className={styles.board}>
        <section className={styles.paper} aria-label="Case evidence">
            <p className={styles.eyebrow}>{item.market === 'MY' ? 'Malaysia' : 'United States'} · {item.date}</p>
            <h3>{item.title}</h3>
            <p>{item.headline}</p>
            {context && <p>{context}</p>}
            <dl className={controls.observations}>
                {item.observations.map(([label, value]) => <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                </div>)}
            </dl>
        </section>
        <section className={styles.ticket} aria-label="Your decision">{children}</section>
    </div>;
}

function Feedback({ solved, retry, explanation }: { solved: boolean; retry: string; explanation: string }) {
    return <div role="status" aria-atomic="true">
        {solved && <p className={styles.positive}>{explanation}</p>}
        {!solved && retry && <p className={styles.negative}>{retry}</p>}
    </div>;
}

function ScorePuzzle({ index, solved, onCheck }: ChallengeProps) {
    const puzzle = rebuildPuzzles[index];
    const item = newsCases.find((entry) => entry.id === puzzle?.id);
    const [average, setAverage] = useState(50);
    const [retry, setRetry] = useState('');
    const sliderId = useId();
    if (!puzzle || !item) return null;

    const target = puzzle.target ?? simulateScore(item, 100);
    const crossing = Array.from({ length: 101 }, (_, value) => value)
        .findIndex((value) => simulateScore(item, value) >= target);
    const answer = puzzle.edge === 'first' ? crossing : crossing - 1;
    const chosen = solved ? answer : average;
    const score = simulateScore(item, chosen);
    const observed = (100 * item.weight).toFixed(1);
    const missing = (100 * (1 - item.weight)).toFixed(1);
    const input = item.market === 'MY' ? 'KLCI daily trend' : 'Normalized closing VIX';

    function check() {
        const correct = average === answer;
        if (!correct) {
            const direction = average < answer ? 'Raise' : 'Lower';
            setRetry(`${direction} the missing-input average and watch when the rounded score changes.`);
        }
        onCheck(correct);
    }

    return <Board id={puzzle.id}>
        <h3>{puzzle.prompt}</h3>
        <p className={styles.muted}>Recalculated Market Pulse exercise · Standard bands</p>
        <dl className={controls.observations}>
            <div><dt>{input} · {observed}% weight</dt><dd>{item.input} / 100</dd></div>
            <div><dt>Original with missing inputs at 50 · {missing}% weight missing</dt><dd>{item.score} · {scoreBand(item.score)}</dd></div>
        </dl>
        <label className={controls.sliderLabel} htmlFor={sliderId}>Missing-input average <strong>{chosen} / 100</strong></label>
        <input className={controls.slider} id={sliderId} type="range" min={0} max={100} step={1} value={chosen} disabled={solved} onChange={(event) => {
            setAverage(Number(event.target.value));
            setRetry('');
        }} />
        <output className={controls.simulation} htmlFor={sliderId}>Simulated score <strong>{score} · {scoreBand(score)}</strong></output>
        <button className={styles.action} type="button" disabled={solved} onClick={check}>Check score</button>
        <Feedback solved={solved} retry={retry} explanation={puzzle.explanation} />
    </Board>;
}

function Choices({ legend, options, value, onChange, disabled, kind }: {
    legend: string;
    options: readonly string[];
    value: number | null;
    onChange: (value: number) => void;
    disabled: boolean;
    kind: 'evidence' | 'comparison' | 'result';
}) {
    const name = useId();
    return <fieldset className={`${styles.options} ${controls.choices}`} disabled={disabled}>
        <legend>{legend}</legend>
        {options.map((option, index) => <label key={option} className={controls.choice}>
            <input
                name={name}
                type="radio"
                checked={value === index}
                onChange={() => onChange(index)}
                data-news-rate-evidence={kind === 'evidence' ? index : undefined}
                data-news-benchmark-comparison={kind === 'comparison' ? index : undefined}
                data-news-benchmark-result={kind === 'result' ? index : undefined}
            />
            {option}
        </label>)}
    </fieldset>;
}

function RatesPuzzle({ index, solved, onCheck }: ChallengeProps) {
    const puzzle = ratePuzzles[index];
    const [order, setOrder] = useState<number[]>([]);
    const [evidence, setEvidence] = useState<number | null>(null);
    const [retry, setRetry] = useState('');
    if (!puzzle) return null;

    const selected: readonly number[] = solved ? puzzle.order : order;

    function check() {
        const firstMismatch = puzzle.order.findIndex((step, position) => order[position] !== step);
        const correct = firstMismatch === -1 && evidence === puzzle.answer;
        if (firstMismatch !== -1) {
            setRetry(`Revisit link ${firstMismatch + 1}. Use the sequence in the prompt and keep each item tied to what it measures.`);
        } else if (!correct) {
            setRetry('The chain is in order. Look for a record that would directly test the link in the evidence question.');
        }
        onCheck(correct);
    }

    return <Board id={puzzle.id}>
        <h3>{puzzle.prompt}</h3>
        <p className={styles.muted}>Select the cards in order. The chain is a hypothesis to test.</p>
        <ol className={controls.chain} aria-label="Rate chain" aria-live="polite">
            {puzzle.steps.map((step, slot) => <li key={step}>{puzzle.steps[selected[slot]] ?? 'Empty link'}</li>)}
        </ol>
        <div role="group" className={`${styles.options} ${controls.stepOptions}`} aria-label="Rate chain cards">
            {puzzle.steps.map((step, number) => <button key={step} type="button" disabled={solved || selected.includes(number)} data-news-rate-step={number} onClick={() => {
                setOrder([...order, number]);
                setRetry('');
            }}>{step}</button>)}
        </div>
        {!solved && <button className={controls.undo} type="button" disabled={!order.length} onClick={() => {
            setOrder(order.slice(0, -1));
            setRetry('');
        }}>Undo last link</button>}
        <p>{puzzle.question}</p>
        <Choices legend="Evidence to request" kind="evidence" options={puzzle.evidence} value={solved ? puzzle.answer : evidence} disabled={solved} onChange={(value) => {
            setEvidence(value);
            setRetry('');
        }} />
        <button className={styles.action} type="button" disabled={solved || order.length !== puzzle.steps.length || evidence === null} onClick={check}>Check chain</button>
        <Feedback solved={solved} retry={retry} explanation={puzzle.explanation} />
    </Board>;
}

function BenchmarkPuzzle({ index, solved, onCheck }: ChallengeProps) {
    const puzzle = benchmarkPuzzles[index];
    const [comparison, setComparison] = useState<number | null>(null);
    const [result, setResult] = useState<number | null>(null);
    const [retry, setRetry] = useState('');
    if (!puzzle) return null;

    function check() {
        const correct = comparison === puzzle.comparison && result === puzzle.result;
        if (comparison !== puzzle.comparison) {
            setRetry('Check the comparison first. Match the price, market or roster to the date and group in the prompt.');
        } else if (!correct) {
            setRetry('The comparison fits. Use that starting value, group size or effective date to check the result.');
        }
        onCheck(correct);
    }

    return <Board id={puzzle.id} context={'context' in puzzle ? puzzle.context : undefined}>
        <h3>{puzzle.prompt}</h3>
        <Choices legend="Comparison" kind="comparison" options={puzzle.comparisons} value={solved ? puzzle.comparison : comparison} disabled={solved} onChange={(value) => {
            setComparison(value);
            setRetry('');
        }} />
        <Choices legend="Result" kind="result" options={puzzle.results} value={solved ? puzzle.result : result} disabled={solved} onChange={(value) => {
            setResult(value);
            setRetry('');
        }} />
        <button className={styles.action} type="button" disabled={solved || comparison === null || result === null} onClick={check}>Check benchmark</button>
        <Feedback solved={solved} retry={retry} explanation={puzzle.explanation} />
    </Board>;
}

export function NumbersChallenges(props: ChallengeProps) {
    if (props.game === 'news-rebuild') return <ScorePuzzle {...props} />;
    if (props.game === 'news-rates') return <RatesPuzzle {...props} />;
    if (props.game === 'news-benchmark') return <BenchmarkPuzzle {...props} />;
    return null;
}
