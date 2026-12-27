"use client";

import { useEffect, useId, useRef, useState } from "react";
import { bakeryBalances, bakeryQuestions, bakeryReceipts } from "@/lib/learn/games/bakery";
import type { GameProgress } from "@/lib/learn/games/progress";
import { GameArt } from "./GameArt";
import { drawBakeryToken } from "./artPixels";
import styles from "./bakery.module.css";

const balanceLabels = ["Cash", "Profit", "Debt"] as const;
const balanceNames = ["Cash", "Today’s profit", "Bank debt"] as const;
const tokenKinds = ["cash", "profit", "debt"] as const;
const directions = [
  { label: "Up", icon: "up", value: 1 },
  { label: "Same", icon: "same", value: 0 },
  { label: "Down", icon: "down", value: -1 },
] as const;

const iconPaths = {
  up: "M12 19V5m-6 6 6-6 6 6",
  same: "M5 9h14M5 15h14",
  down: "M12 5v14m-6-6 6 6 6-6",
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  ledger: "M5 3h14v18H5a2 2 0 0 1 0-4h14M7 3v14m3-10h6m-6 4h6",
  receipt: "M4 22V2l4 2 4-2 4 2 4-2v20l-4-2-4 2-4-2zM8 9h8m-8 5h5",
  flag: "M5 22V3m0 1c5-4 9 4 15 0v10c-6 4-10-4-15 0",
  undo: "M9 4 4 9l5 5M4 9h10a5 5 0 0 1 0 10h-2",
  hint: "M9 18h6m-5 4h4m-5-7c0-2-3-3-3-7a6 6 0 0 1 12 0c0 4-3 5-3 7",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  check: "m5 12 4 4L19 6",
  cross: "m6 6 12 12M6 18 18 6",
};

function Icon({ name }: { name: keyof typeof iconPaths }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={iconPaths[name]} />
    </svg>
  );
}

function Token({ kind, large = false }: { kind: (typeof tokenKinds)[number]; large?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (context) drawBakeryToken(context, kind);
  }, [kind]);
  return <canvas ref={canvas} width={16} height={16} className={large ? styles.badge : styles.token} aria-hidden="true" />;
}

type BakeryGameProps = {
  progress: GameProgress;
  onChange: (next: GameProgress) => void;
  playSound: (win: boolean) => void;
  onLesson?: () => void;
};

export function BakeryGame({ progress, onChange, playSound, onLesson }: BakeryGameProps) {
  const { index, solved, missed, pick, hint, checked, best } = progress;
  const count = bakeryReceipts.length;
  const end = count + bakeryQuestions.length;
  const receipt = bakeryReceipts[index];
  const question = bakeryQuestions[index - count];
  const card = receipt ?? question;
  const posted = Math.min(count, index + Number(solved));
  const ledgerId = useId();
  const gradeId = useId();
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const focusTarget = useRef<"heading" | "next" | null>(null);

  useEffect(() => {
    const target = focusTarget.current === "heading" ? heading.current : focusTarget.current === "next" ? nextButton.current : null;
    focusTarget.current = null;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
  }, [index, solved]);

  useEffect(() => {
    if ((checked || hint) && !solved) feedbackRef.current?.scrollIntoView({ block: "nearest" });
  }, [checked, hint, solved, pick]);

  // Each base-4 digit represents one receipt balance. Zero means unanswered.
  const digits = balanceLabels.map((_, row) => Math.floor((pick ?? 0) / 4 ** row) % 4);
  const chosenAll = digits.every(Boolean);
  const errors = receipt?.delta.map((delta, row) => directions[digits[row] - 1]?.value !== Math.sign(delta));
  const firstError = errors?.findIndex(Boolean) ?? -1;
  let feedback: { title: string; copy: string; tone: "success" | "warning" } | undefined;

  if (card && solved) {
    feedback = { title: receipt ? "Receipt posted!" : "That’s right!", copy: card.explanation, tone: "success" };
  } else if (card && hint) {
    feedback = { title: "A little clue", copy: card.hint, tone: "warning" };
  } else if (receipt && checked && !chosenAll) {
    feedback = { title: "Choose all three directions.", copy: "Make a prediction for each balance, even if you think it stays the same.", tone: "warning" };
  } else if (receipt && checked && firstError >= 0) {
    feedback = { title: `Check ${balanceNames[firstError].toLowerCase()} again.`, copy: receipt.cues[firstError], tone: "warning" };
  } else if (question && checked && pick !== undefined) {
    feedback = { title: "Take another look.", copy: question.cues[pick], tone: "warning" };
  }

  function go(nextIndex: number, nextMissed = missed) {
    playSound(false);
    focusTarget.current = "heading";
    onChange({ index: nextIndex, solved: false, missed: nextMissed, best });
  }

  function grade(correct: boolean, nextPick = pick) {
    playSound(correct);
    if (correct) focusTarget.current = "next";
    const nextMissed = correct || missed.includes(index) ? missed : [...missed, index];
    onChange({ ...progress, pick: nextPick, solved: correct, missed: nextMissed, checked: true, hint: false });
  }

  const nextLabel = ["Next receipt", "Next receipt", "Next receipt", "Close the bakery", "Try the bonus round", "See shift summary"][index];

  return (
    <div className={styles.bakery}>
      <div className={styles.layout}>
        <section className={styles.shop} aria-label="Bakery and balances">
          <div className={styles.scene}>
            <GameArt scene="bakery" happy={solved || index === end} step={index} />
            <span className={styles.clock}><Icon name="sun" />{receipt?.time ?? "5:00 PM"}</span>
          </div>
          <div className={styles.balancesCard}>
            <div className={styles.balanceHead}>
              <h3>Bakery balances</h3>
              <button
                type="button"
                className={styles.link}
                aria-expanded={ledgerOpen}
                aria-controls={ledgerId}
                onClick={() => { playSound(false); setLedgerOpen(!ledgerOpen); }}
              >
                <Icon name="ledger" /> {ledgerOpen ? "Hide ledger" : "View ledger"}
              </button>
            </div>
            <dl className={styles.balances} aria-live="polite" aria-atomic="true">
              {balanceNames.map((label, row) => (
                <div key={label} className={styles.metric}>
                  <dt><Token kind={tokenKinds[row]} />{label}</dt>
                  <dd>${bakeryBalances[posted][row]}</dd>
                  {!!(solved && receipt?.delta[row]) && (
                    <dd className={styles.delta}>
                      {receipt.delta[row] < 0 ? "−" : "+"}${Math.abs(receipt.delta[row])}
                    </dd>
                  )}
                </div>
              ))}
            </dl>
            <div id={ledgerId} hidden={!ledgerOpen} className={styles.ledger}>
              <h3>Friday’s ledger</h3>
              <table>
                <thead><tr><th scope="col">Event</th><th scope="col">Cash</th><th scope="col">Profit</th><th scope="col">Debt</th></tr></thead>
                <tbody>
                  {bakeryBalances.slice(0, posted + 1).map(([cash, profit, debt], row) => (
                    <tr key={row}>
                      <th scope="row">{bakeryReceipts[row - 1]?.event ?? "Opening"}</th>
                      <td>${cash}</td><td>${profit}</td><td>${debt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>{posted === 4
                ? "The café has paid its invoice. You still owe the bank $100."
                : posted >= 2
                  ? "The café still owes you $60 for the morning delivery."
                  : "The bakery started with $100 cash and no bank loan."}</p>
            </div>
          </div>
        </section>
        <section className={styles.ticket} aria-label="Your decision">
          <div className={styles.ticketHead}>
            <span className={styles.tag}>
              <Icon name={receipt ? "receipt" : "flag"} />
              {receipt ? `Receipt 0${index + 1} of 04` : question?.label ?? "Friday’s results"}
            </span>
            <button
              type="button"
              className={styles.link}
              aria-label="Undo last receipt"
              disabled={posted === 0}
              onClick={() => go(posted - 1)}
            >
              <Icon name="undo" /> Undo
            </button>
          </div>
          {card ? (
            <>
              <h3 ref={heading} tabIndex={-1} className={styles.title}>{card.title}</h3>
              <p className={styles.copy}>{card.description[0]}<strong>{card.description[1]}</strong>{card.description[2]}</p>
              {(!solved || receipt) && (
                <div className={styles.question}>
                  {receipt && <strong>What changes?</strong>}
                  {!solved && (
                    <button
                      type="button"
                      className={styles.link}
                      aria-expanded={!!hint}
                      onClick={() => { playSound(false); onChange({ ...progress, hint: !hint }); }}
                    >
                      <Icon name="hint" /> Hint
                    </button>
                  )}
                </div>
              )}
              <div className={styles.answers}>
                <span id={`${gradeId}-right`} hidden>Correct</span>
                <span id={`${gradeId}-wrong`} hidden>Try again</span>
                {receipt ? balanceLabels.map((label, row) => (
                  <div className={styles.row} role="group" aria-label={balanceNames[row]} key={label}>
                    <span>{label}</span>
                    {directions.map(({ label: direction, icon }, column) => {
                      const selected = digits[row] === column + 1;
                      const graded = selected && checked && chosenAll;
                      return (
                        <button
                          key={direction}
                          type="button"
                          className={styles.pick}
                          data-state={graded ? (errors?.[row] ? "wrong" : "right") : undefined}
                          aria-describedby={graded ? `${gradeId}-${errors?.[row] ? "wrong" : "right"}` : undefined}
                          aria-pressed={selected}
                          disabled={solved}
                          onClick={() => {
                            playSound(false);
                            onChange({ ...progress, pick: (pick ?? 0) + (column + 1 - digits[row]) * 4 ** row, checked: false, hint: false });
                          }}
                        >
                          <Icon name={graded ? (errors?.[row] ? "cross" : "check") : icon} />
                          {direction}
                        </button>
                      );
                    })}
                  </div>
                )) : question?.choices.map((choice, column) => (
                  <button
                    key={choice}
                    type="button"
                    className={styles.option}
                    aria-pressed={pick === column}
                    data-state={pick === column ? (solved ? "right" : "wrong") : undefined}
                    disabled={solved}
                    onClick={() => grade(column === question.answer, column)}
                  >
                    <span aria-hidden="true">{pick === column ? <Icon name={solved ? "check" : "cross"} /> : String.fromCharCode(65 + column)}</span>
                    {choice}
                  </button>
                ))}
              </div>
              <div ref={feedbackRef} role="status" className={styles.feedback} data-tone={feedback?.tone}>
                {feedback && <><strong>{feedback.title}</strong>{feedback.copy}</>}
              </div>
              {solved ? (
                <button type="button" ref={nextButton} className={styles.primary} onClick={() => go(index + 1)}>
                  {nextLabel}<Icon name="arrow" />
                </button>
              ) : receipt && (
                <button
                  type="button"
                  className={styles.primary}
                  onClick={() => {
                    if (chosenAll) grade(firstError < 0);
                    else {
                      playSound(false);
                      onChange({ ...progress, checked: true, hint: false });
                      feedbackRef.current?.scrollIntoView({ block: "nearest" });
                    }
                  }}
                >
                  Check answer <Icon name="arrow" />
                </button>
              )}
            </>
          ) : (
            <>
              <div className={styles.ribbon}><Token kind="profit" large /></div>
              <h3 ref={heading} tabIndex={-1} className={`${styles.title} ${styles.center}`}>Shift complete!</h3>
              <p className={`${styles.copy} ${styles.center}`}>Four receipts balanced and one bonus solved. You earned <strong>$20</strong> for the bakery today.</p>
              <dl className={styles.summary}>
                <div><dt>Opening cash + loan + collection − wages</dt><dd>$220</dd></div>
                <div><dt>Sale − wages</dt><dd>$20</dd></div>
                <div><dt>Bank loan still owed</dt><dd>$100</dd></div>
              </dl>
              <p className={styles.note}>You can receive cash before earning a sale, or earn a sale before receiving the cash.</p>
              <button type="button" className={styles.primary} onClick={() => go(0, [])}>Play again <Icon name="arrow" /></button>
              {onLesson && <button type="button" className={styles.lesson} onClick={() => { playSound(false); onLesson(); }}>Go to cash flow lesson <Icon name="arrow" /></button>}
            </>
          )}
        </section>
      </div>
      <p className={styles.footer}><Icon name="ledger" /> This simplified exercise counts only the events shown.</p>
    </div>
  );
}
