import { useState } from 'react';
import type { GameProgress } from '@/lib/learn/games/progress';
import type { Question } from '@/lib/learn/games/desk';
import { QuestionGame } from './QuestionGame';
import styles from './games.module.css';

const actions = ['Investigate', 'Watch with a condition', 'Defer'];
const companies = [
    {
        name: 'Harbor Freight Services',
        brief: 'Management calls cash generation strong. Operating cash is 90. Capital spending is blank.',
        ask: 'What did Harbor spend?',
        limit: 'I can’t calculate cash left after capital spending.',
        file: 'Harbor spent 75 on equipment.',
        claim: '15 remains after capital spending this period.',
        trap: '90 is available after equipment purchases.',
        gap: 'We need other periods to judge durability.',
        review: 'Check the next cash statement and equipment schedule together.',
        challenge: 'Does this one period establish durability?',
        amendment: 'Keep 15 as a single observation. Check whether spending was unusually low or high.',
    },
    {
        name: 'Pine Software',
        brief: 'Earnings per share grew from 2.00 to 2.40. A headline calls it a positive surprise.',
        ask: 'What was the forecast?',
        limit: 'I can’t say whether earnings beat expectations.',
        file: 'The forecast published before Pine reported was 2.60 for the same period.',
        claim: 'EPS grew 20% and missed the forecast by 0.20.',
        trap: 'A 20% growth rate means a 20% positive surprise.',
        gap: 'We still need to learn what drove the earnings change.',
        review: 'Revisit the growth story when the cost and revenue breakdown arrives.',
        challenge: 'Which forecast belongs in the comparison?',
        amendment: 'Use the pre-release 2.60 for that period. Keep growth separate from the miss.',
    },
    {
        name: 'Vale Components',
        brief: 'Three companies on our study list rely on one customer. Vale announced a new contract.',
        ask: 'Who signed with Vale?',
        limit: 'I can’t say whether the contract diversifies our customer exposure.',
        file: 'Vale signed with the same customer as the three other companies.',
        claim: 'Four businesses now share a customer.',
        trap: 'A fourth business removes our shared customer risk.',
        gap: 'The revenue share tied to this customer is unknown.',
        review: 'Recheck concentration when customer revenue shares are disclosed.',
        challenge: 'How much revenue would be exposed if the customer left?',
        amendment: 'Flag the common exposure. Wait for revenue shares before estimating its size.',
    },
];

function card(title: string, prompt: string, correct: string, wrong: string[], hint: string, answer: number): Question {
    const options = [...wrong];
    options.splice(answer, 0, correct);
    return { title, prompt, options, answer, data: [], hint, notes: options.map((_, i) => i === answer ? correct : hint) };
}

export function CommitteeGame({ progress, onChange, playSound }: {
    progress: GameProgress; onChange: (value: GameProgress) => void; playSound: (win: boolean) => void;
}) {
    const [choices, setChoices] = useState([-1, -1, -1]);
    const { pitch, decisions, index } = progress;
    if (pitch === undefined || !decisions) return <div className={styles.brief}>
        <p>Set a research priority for each company. Any mix is valid. You have time for one follow-up before the meeting.</p>
        <div className={styles.grid}>
            {companies.map((item, i) => <label key={item.name}><strong>{item.name}</strong>{item.brief}
                <select value={choices[i]} onChange={e => setChoices(choices.map((v, j) => i === j ? Number(e.target.value) : v))}>
                    <option value={-1} disabled>Choose a priority</option>
                    {actions.map((label, j) => <option value={j} key={label}>{label}</option>)}
                </select>
            </label>)}
        </div>
        <h3>Lock your brief and ask one question</h3>
        <div className={styles.tabs}>{companies.map((item, i) =>
            <button key={item.name} type="button" disabled={choices.includes(-1)} onClick={() => onChange({ ...progress, decisions: choices, pitch: i })}>{item.ask}</button>)}</div>
    </div>;

    const firm = companies[pitch];
    const unopened = companies.filter((_, i) => i !== pitch);
    const cards = [
        card('The evidence', 'What can you defend from the file?', firm.claim, [firm.trap, 'This guarantees a higher share price.'], 'Compare the filing with the initial claim, one number or name at a time.', pitch),
        card('The unknown', 'What still limits the conclusion?', firm.gap, ['The name of the business is missing.', 'The follow-up proves the headline in full.'], 'Look for a detail that the follow-up did not supply.', 2),
        card('The review', 'Which condition would test this case?', firm.review, ['Wait for the same press release to be shared twice.', 'Close the file on the next green trading day.'], 'Pick a new observation that could change your conclusion.', 0),
        ...unopened.map((item, i) => card(item.name, item.brief + ' Which limit belongs in the brief?', item.limit,
            companies.filter(f => f !== item).map(f => f.limit), 'Which specific input is missing from this pitch?', i + 1)),
        card('Committee challenge · 18 June', firm.challenge + ' Choose your amendment.', firm.amendment, [firm.trap, 'The other two pitches settle this issue.'], 'Keep the original observation and limit the claim to what you can show.', 1),
    ];
    return <>
        <QuestionGame scene="research" cards={cards} progress={progress} playSound={playSound}
            onChange={next => onChange(index === cards.length ? next : { ...next, pitch, decisions })}
            activity={<div className={styles.file}><small>Your brief · {actions[decisions[pitch]]}</small>
                <h3>{firm.name}</h3><p>{firm.brief}</p><strong>{firm.file}</strong></div>} />
        {index === cards.length && <div className={styles.brief}>
            <h3>Meeting record</h3>
            <p><strong>{firm.name} · Original brief</strong> {actions[decisions[pitch]]}. {firm.claim} {firm.gap}</p>
            <p><strong>18 June · Amendment</strong> {firm.amendment} {firm.review}</p>
            <div className={styles.grid}>{companies.map((item, i) => <div key={item.name}>
                <strong>{item.name} · {actions[decisions[i]]}</strong>{item.file} {item.gap}
            </div>)}</div>
        </div>}
    </>;
}
