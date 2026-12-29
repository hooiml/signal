import { useId, useState } from 'react';
import type { ChallengeProps } from './NewsChallenge';
import styles from './news.module.css';
import editorial from './editorial.module.css';

const verdicts = ['Keep', 'Qualify', 'Reject'] as const;
type Verdict = typeof verdicts[number];
type Clause = readonly [text: string, verdict: Verdict, note: string];
type HeadlineCase = {
    evidence: string[];
    clauses: [Clause, Clause, Clause];
    rewrite: string;
};

const headlines: HeadlineCase[] = [
    {
        evidence: [
            'The S&P 500 gained 9.52% on 9 April 2025.',
            'Higher US tariff rates were paused for 90 days for many partners. A 10% rate remained for many, and China was treated separately.',
            'VIX fell from 52.33 to 33.62. The VIX-only Pulse exercise rose from 21 to 32.',
        ],
        clauses: [
            ['S&P 500 jumps 9.52%', 'Keep', 'The gain is directly measured from the two closes.'],
            ['as US tariffs are paused', 'Qualify', 'Limit this to higher rates for many partners and mention the 90-day window.'],
            ['and market risk is over', 'Reject', 'A rally and a lower VIX show relief. The closing VIX reading was still elevated.'],
        ],
        rewrite: 'S&P 500 jumps 9.52% after a 90-day pause in higher tariffs for many partners. Duties remain, and volatility is still elevated.',
    },
    {
        evidence: [
            'On 10 April 2025 the KLCI closed 4.47% higher. Bursa reported 1,075 gainers and 183 decliners across the market.',
            'The partial Pulse exercise reads 68 using the same KLCI move. The previous US replay of 32 is based on VIX.',
        ],
        clauses: [
            ['Malaysia is safer than the US', 'Reject', 'The Pulse exercises use different inputs and sessions. They cannot rank safety.'],
            ['as the KLCI closes 4.47% higher', 'Keep', 'This is the reported close-to-close change.'],
            ['and the index has 1,075 gainers', 'Qualify', 'Keep the count and attribute it to the wider Bursa market.'],
        ],
        rewrite: 'KLCI closes 4.47% higher, with 1,075 gainers and 183 decliners across Bursa.',
    },
    {
        evidence: [
            'The 2 April 2025 US order announced a 10% baseline alongside separate country rates, exceptions and different effective dates.',
            'At the 4 April close, the S&P 500 had fallen 5.97% and VIX had risen to 45.31.',
        ],
        clauses: [
            ['US sets a 10% tariff on every import', 'Qualify', 'The baseline was 10%. The order also specifies exceptions, separate rates and different effective dates.'],
            ['and the S&P 500 falls 5.97% on Friday', 'Keep', 'The 4 April close-to-close return supports this clause.'],
            ['with another drop certain next session', 'Reject', 'The high VIX reading captures implied volatility and cannot tell you the sign of the next return.'],
        ],
        rewrite: 'S&P 500 falls 5.97% Friday after the US announces a 10% baseline tariff, separate country rates and exceptions.',
    },
    {
        evidence: [
            'The August 2022 CPI release reported gasoline down 10.6% during August and overall prices up 8.3% from a year earlier.',
            'On the release day, the S&P 500 closed 4.32% lower and VIX moved from 23.87 to 27.27.',
        ],
        clauses: [
            ['US prices fall 10.6% in August', 'Qualify', 'The 10.6% drop applies to gasoline over one month. The broader figure uses a year-over-year comparison.'],
            ['so rate cuts are guaranteed', 'Reject', 'The CPI release covers observed prices. A policy decision requires separate evidence.'],
            ['as the S&P 500 closes 4.32% lower', 'Keep', 'The release-day index return is reported independently of the CPI breakdown.'],
        ],
        rewrite: 'S&P 500 closes 4.32% lower on CPI release day. August gasoline fell 10.6% during the month, while overall prices were 8.3% higher year over year.',
    },
];

type ClockCase = {
    cutoff: string;
    items: [string, string, string, string, string];
    order: [number, number, number, number];
    discard: number;
    note: string;
};

const clocks: ClockCase[] = [
    {
        cutoff: '6 August 2024, Bursa closing brief',
        items: [
            'Tuesday’s US close',
            'Monday’s Bursa close at 1,536.48',
            'Tuesday’s Bursa close at 1,574.39',
            'Friday’s US close at 5,346.56',
            'Monday’s US close at 5,186.33',
        ],
        order: [3, 1, 4, 2],
        discard: 0,
        note: 'At Monday’s Bursa close, Friday was the latest US close. The Monday US session came later. The same time-zone rule puts Tuesday’s US close beyond the cutoff.',
    },
    {
        cutoff: '9 April 2025, Bursa closing brief',
        items: [
            'Monday’s Bursa close at 1,443.80',
            'US tariff order on 2 April',
            'Thursday’s Bursa close',
            'Wednesday’s Bursa close at 1,400.59',
            'Friday’s US close at 5,074.08',
        ],
        order: [1, 4, 0, 3],
        discard: 2,
        note: 'The US order preceded Friday’s US sell-off and Monday’s Bursa close. The drop from Monday’s close to Wednesday’s spans two sessions. Thursday’s close is beyond the cutoff.',
    },
    {
        cutoff: '10 April 2025, Bursa closing brief',
        items: [
            'Wednesday’s US close at 5,456.90',
            'Friday’s 9:10 am Bursa quote',
            'Tuesday’s US close at 4,982.77',
            'Thursday’s Bursa close at 1,463.13',
            'Wednesday’s Bursa close at 1,400.59',
        ],
        order: [2, 4, 0, 3],
        discard: 1,
        note: 'Wednesday’s US close came after Wednesday’s Bursa close and before Thursday’s Bursa session. Friday’s morning quote arrived later and only describes trading at 9:10 am.',
    },
    {
        cutoff: '27 February 2025, US closing brief',
        items: [
            'NVIDIA publishes results on 26 February',
            'NVIDIA’s fiscal quarter ends on 26 January',
            'S&P 500 closes on 28 February',
            'NVIDIA shares fall amid DeepSeek reports on 27 January',
            'S&P 500 closes at 5,861.57 on 27 February',
        ],
        order: [1, 3, 0, 4],
        discard: 2,
        note: 'The fiscal quarter ended a month before publication. Match each piece of evidence to when it became available. The 28 February close belongs to a later brief.',
    },
];

type File = readonly [title: string, contents: string, feedback: string];
type Unknown = readonly [text: string, feedback: string];
type EvidenceCase = {
    brief: string;
    followUp: string;
    files: [File, File, File];
    best: number;
    unknowns: [Unknown, Unknown, Unknown];
    answer: number;
    next: string;
};

const evidenceCases: EvidenceCase[] = [
    {
        brief: 'US, 13 March 2023. After Silicon Valley Bank fails, your editor asks whether another bank could meet a run on deposits. Open the file that best clarifies what the SVB response tells you.',
        files: [
            ['Treasury yield series', 'The US ten-year yield fell from 3.70% to 3.55%.', 'A government yield cannot tell you how a specific bank can fund outflows.'],
            ['Joint SVB resolution statement', 'Authorities said depositors would have access to all their money Monday. Shareholders and certain unsecured debtholders were excluded.', 'This identifies the protection extended in the SVB resolution and who it covered.'],
            ['S&P 500 closing record', 'The index ended 0.15% lower at 3,855.76.', 'A broad-market return cannot establish a bank’s ability to meet withdrawals.'],
        ],
        best: 1,
        followUp: 'What would you need to assess the other bank’s ability to meet withdrawals?',
        unknowns: [
            ['Whether SVB shareholders were protected by the resolution.', 'SVB’s resolution cannot establish the other bank’s funding position.'],
            ['How much cash the other bank can raise quickly relative to vulnerable deposits.', ''],
            ['Whether the S&P 500 can measure that bank’s cash on hand.', 'The S&P 500 measures broad equity prices. The question is how much funding this bank could mobilize.'],
        ],
        answer: 1,
        next: 'Ask for the other bank’s deposit mix and liquid resources. SVB’s resolution describes the protections in that case.',
    },
    {
        brief: 'US, 27 January 2025. Reports about DeepSeek raise questions about spending on computing power. Open the file closest to the claim that customers will cut chip orders.',
        files: [
            ['DeepSeek market report', 'NVIDIA shares fell roughly 17% as reports about the new model raised questions about future spending.', 'The report identifies the demand concern and records a price reaction.'],
            ['S&P 500 closing record', 'The index closed down 1.46% at 6,012.28.', 'The broad index helps size the sell-off and contains no customer spending figures.'],
            ['VIX closing record', 'VIX rose from 14.85 to 17.90.', 'VIX gauges implied equity volatility and cannot measure chip purchases.'],
        ],
        best: 0,
        followUp: 'What would directly test the claim about future demand for chips?',
        unknowns: [
            ['Whether implied volatility can tell you how many chips customers will buy.', 'VIX captures uncertainty about equity prices. Look for evidence that measures purchases.'],
            ['Whether a one-day stock move guarantees that orders fell.', 'The stock move shows how investors reacted. Orders require a separate observation.'],
            ['Whether customers actually changed their chip orders or budgets.', ''],
        ],
        answer: 2,
        next: 'Check customer orders and capital spending plans. Price and VIX reflect the market reaction, while orders and budgets address demand.',
    },
    {
        brief: 'US, 27 February 2025. An editor wants to say NVIDIA beat quarterly revenue expectations. Open the best file for establishing what NVIDIA reported for the quarter.',
        files: [
            ['S&P 500 closing record', 'The index lost 1.59% on 27 February.', 'The index gives market context and cannot establish one company’s reported revenue.'],
            ['VIX closing record', 'VIX rose from 19.10 to 21.13.', 'VIX drives this case’s partial Pulse reading and contains no company revenue input.'],
            ['NVIDIA quarterly release', 'NVIDIA reported $39.3bn in quarterly revenue including $35.6bn in Data Center revenue. The quarter ended on 26 January.', 'The release gives the actual result for the exact quarter.'],
        ],
        best: 2,
        followUp: 'What baseline would you need to measure a revenue surprise?',
        unknowns: [
            ['What analysts expected for that same quarter before the release.', ''],
            ['Whether dividing Data Center revenue by reported revenue measures the surprise.', 'That calculation gives the Data Center share of actual revenue. A surprise needs a prior comparison.'],
            ['Whether a falling S&P 500 rules out a beat.', 'A falling index can coexist with a beat. Check the figures for this company and period.'],
        ],
        answer: 0,
        next: 'Compare reported revenue with a dated, pre-release estimate for the same quarter. The Data Center share describes the revenue mix.',
    },
    {
        brief: 'Malaysia, 7 April 2025. The KLCI sold off. Your editor asks how widely losses spread across Bursa. Open the file with the most direct evidence on participation.',
        files: [
            ['KLCI closing record', 'The index ended at 1,443.80, down 4.01%.', 'An index return can be pulled by larger constituents and gives no count of declining stocks.'],
            ['Bursa market report', 'Bursa reported 1,296 decliners and 122 gainers.', 'Exchange-wide counts directly show how broadly declines outnumbered advances.'],
            ['US tariff order', 'The US announced a 10% baseline alongside separate rates, exceptions and different effective dates.', 'The order describes a policy change and contains no market breadth figures.'],
        ],
        best: 1,
        followUp: 'What would you need to calculate Signal’s tracked breadth input?',
        unknowns: [
            ['Whether a 4.01% index decline means exactly 4.01% of listings fell.', 'The percentage change measures the index level. For breadth, count stocks in the group of interest.'],
            ['How many Bursa listings fell that session.', 'The full exchange and the stocks tracked by Signal are different groups.'],
            ['How many of Signal’s monitored stocks rose or fell that session.', ''],
        ],
        answer: 2,
        next: 'Get same-session up and down counts for Signal’s monitored universe. Bursa’s broader count adds independent context, while the partial Pulse reading uses the KLCI change.',
    },
];

function HeadlineChallenge({ puzzle, solved, onCheck }: {
    puzzle: HeadlineCase;
    solved: boolean;
    onCheck: ChallengeProps['onCheck'];
}) {
    const groupId = useId();
    const [marks, setMarks] = useState<(Verdict | undefined)[]>([undefined, undefined, undefined]);
    const [checked, setChecked] = useState<(Verdict | undefined)[]>([]);

    return <div className={styles.board}>
        <section className={styles.paper}>
            <p className={styles.eyebrow}>Evidence at the desk</p>
            <ul className={editorial.evidence}>{puzzle.evidence.map(fact => <li key={fact}>{fact}</li>)}</ul>
        </section>
        <section className={styles.ticket}>
            <h3>Edit each clause</h3>
            <p className={styles.muted}>Keep a supported claim, qualify one that needs a narrower wording, or reject an unsupported conclusion.</p>
            <div className={editorial.stack}>
                {puzzle.clauses.map(([clause, answer, note], index) => {
                    const mistake = checked[index] && marks[index] === checked[index] && checked[index] !== answer;
                    return <fieldset key={clause} className={editorial.clause} data-testid={`editorial-clause-${index}`} disabled={solved}>
                        <legend>{clause}</legend>
                        <div className={styles.row}>
                            {verdicts.map(verdict => <label key={verdict} className={editorial.mark}>
                                <input type="radio" name={`${groupId}-${index}`} value={verdict}
                                    checked={(solved ? answer : marks[index]) === verdict}
                                    onChange={() => setMarks(marks.map((mark, slot) => slot === index ? verdict : mark))} />
                                {verdict}
                            </label>)}
                        </div>
                        <div aria-live="polite">
                            {solved ? <p className={styles.muted}>{note}</p>
                                : mistake && <p className={styles.negative}>{note}</p>}
                        </div>
                    </fieldset>;
                })}
            </div>
            <div aria-live="polite">{solved && <p className={styles.positive}><strong>Ready to publish.</strong> {puzzle.rewrite}</p>}</div>
            {!solved && <button type="button" className={styles.action} disabled={marks.some(mark => !mark)}
                onClick={() => {
                    setChecked(marks);
                    onCheck(puzzle.clauses.every((clause, index) => marks[index] === clause[1]));
                }}>Check headline</button>}
        </section>
    </div>;
}

function ClockChallenge({ puzzle, solved, onCheck }: {
    puzzle: ClockCase;
    solved: boolean;
    onCheck: ChallengeProps['onCheck'];
}) {
    const [slots, setSlots] = useState<number[]>([-1, -1, -1, -1, -1]);
    const [feedback, setFeedback] = useState('');
    const order = solved ? [...puzzle.order, puzzle.discard] : slots;
    const labels = ['Earliest', 'Second', 'Third', 'Latest before cutoff', 'Discard'];

    function checkTimeline() {
        if (slots[4] !== puzzle.discard) {
            setFeedback('The discarded item could already appear in the brief. Find the observation from after the stated cutoff.');
            onCheck(false);
            return;
        }
        const mismatch = puzzle.order.findIndex((item, index) => slots[index] !== item);
        const correct = mismatch === -1;
        setFeedback(correct ? '' : `Check position ${mismatch + 1}. Compare the session or publication order before placing “${puzzle.items[slots[mismatch]]}”.`);
        onCheck(correct);
    }

    return <div className={styles.board}>
        <section className={styles.paper}>
            <p className={styles.eyebrow}>Reporting cutoff</p>
            <h3>{puzzle.cutoff}</h3>
            <ul className={editorial.evidence}>{puzzle.items.map(item => <li key={item}>{item}</li>)}</ul>
        </section>
        <section className={styles.ticket}>
            <h3>Build the timeline</h3>
            <p className={styles.muted}>Order the four observations available by the cutoff. Discard the observation that came later. Clear a slot to use its observation elsewhere.</p>
            <div className={editorial.stack}>
                {labels.map((label, index) => <label className={editorial.slot} key={label}>
                    <span>{label}</span>
                    <select data-testid={index === 4 ? 'editorial-discard' : `editorial-clock-${index}`}
                        value={order[index]} disabled={solved} onChange={event => {
                            const item = Number(event.currentTarget.value);
                            setSlots(slots.map((previous, slot) => slot === index ? item : previous));
                            setFeedback('');
                        }}>
                        <option value={-1}>Choose an observation</option>
                        {puzzle.items.map((item, itemIndex) => <option key={item} value={itemIndex}
                            disabled={order.includes(itemIndex) && order[index] !== itemIndex}>{item}</option>)}
                    </select>
                </label>)}
            </div>
            <div aria-live="polite">
                {solved ? <p className={styles.positive}><strong>Timeline filed.</strong> {puzzle.note}</p>
                    : feedback && <p className={styles.negative}>{feedback}</p>}
            </div>
            {!solved && <button type="button" className={styles.action} disabled={slots.includes(-1)}
                onClick={checkTimeline}>Check timeline</button>}
        </section>
    </div>;
}

function EvidenceChallenge({ puzzle, choice, onChoose, solved, onCheck }: {
    puzzle: EvidenceCase;
    choice?: ChallengeProps['choice'];
    onChoose: ChallengeProps['onChoose'];
    solved: boolean;
    onCheck: ChallengeProps['onCheck'];
}) {
    const [feedback, setFeedback] = useState('');
    const openedIndex = choice ?? (solved ? puzzle.best : undefined);
    const opened = openedIndex === undefined ? undefined : puzzle.files[openedIndex];

    return <div className={styles.board}>
        <section className={styles.paper}>
            <p className={styles.eyebrow}>One file available to open</p>
            <p>{puzzle.brief}</p>
            <div className={styles.options}>
                {puzzle.files.map(([title], index) => <button type="button" key={title} className={editorial.option}
                    data-testid={`editorial-file-${index}`} aria-pressed={openedIndex === index}
                    tabIndex={opened && openedIndex !== index ? -1 : undefined}
                    aria-disabled={opened !== undefined || solved} onClick={() => {
                        if (!opened && !solved) onChoose(index, index === puzzle.best);
                    }}>{title}</button>)}
            </div>
            <div aria-live="polite">
                {opened && <div className={editorial.opened}>
                    <h3>{opened[0]}</h3>
                    <p>{opened[1]}</p>
                    <p className={openedIndex === puzzle.best ? styles.positive : styles.negative}>{opened[2]}</p>
                </div>}
            </div>
        </section>
        <section className={styles.ticket}>
            <h3>{opened ? puzzle.followUp : 'What remains unknown?'}</h3>
            <p className={styles.muted}>{opened ? 'Choose the information you still need to ask for.' : 'Open one file to unlock the answer choices.'}</p>
            <div className={styles.options}>
                {puzzle.unknowns.map(([unknown, note], index) => <button type="button" key={unknown} className={editorial.option}
                    data-testid={`editorial-unknown-${index}`} disabled={!opened || solved}
                    aria-pressed={solved && index === puzzle.answer} onClick={() => {
                        const correct = index === puzzle.answer;
                        setFeedback(correct ? '' : note);
                        onCheck(correct);
                    }}>{unknown}</button>)}
            </div>
            <div aria-live="polite">
                {solved ? <p className={styles.positive}><strong>Question filed.</strong> {puzzle.next}</p>
                    : feedback && <p className={styles.negative}>{feedback}</p>}
            </div>
        </section>
    </div>;
}

export function EditorialChallenges({ game, index, ...props }: ChallengeProps) {
    if (game === 'news-headline') return <HeadlineChallenge puzzle={headlines[index]} {...props} />;
    if (game === 'news-clock') return <ClockChallenge puzzle={clocks[index]} {...props} />;
    return <EvidenceChallenge puzzle={evidenceCases[index]} {...props} />;
}
