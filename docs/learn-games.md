# Learn games

Open **All games** at the top of Learn or use **Open games** in Commands. Each of the 45 course concepts and five market metric destinations also offers practice. **Back to lesson** and Escape close the dialog. The underlying lesson stays mounted. The Bakery recap also offers an explicit jump to the cash-flow lesson.

## What to play

- **Friday at the Bakery** starts with $100 cash. Post four receipts, compare cash with profit and bank debt, then work through an advance payment. Undo preserves the first-attempt record.
- **The Market Desk** has three six-question rounds. Market Morning covers returns and expectations. Inside the Score compares two readings of the same score. The Research Desk covers evidence, selection and paper baskets.
- **60 topic games** cover valuation (6), business (9), investing (14), trading (16), market metrics (5) and Inside Signal (10). Each has a separate practice example and four questions. Changing the practice inputs leaves the question figures fixed.
- **The committee meeting** asks you to prioritize three companies and spend one follow-up question. Defend a claim, identify an unknown, set a review condition, explain what the two unopened files limit, then amend the brief. All research priorities are allowed.

All cases are illustrative. The practice tools use local examples. The games do not place orders, write to research, submit journals, create baskets or request live market data.

## Progress

A first try means a correct answer before any wrong submission on that question. A hint is free. Restart affects one round and preserves its best result. Finishing each group earns an achievement. **Clear progress** requires confirmation and removes all game results on this browser profile. Course completion remains manual.

`signal-learn-games-v1` stores version 1, the latest round ID and per-round progress in local storage. The committee saves its locked choices. Scratch controls in the optional practice panels reset on leaving the game. When storage is unavailable, the games retain progress while Learn stays mounted. There is no account sync or analytics.

## Content and checks

The catalogue lives in [packs.json](../src/lib/learn/games/packs.json). Each entry points to a file of the same ID under [cards](../src/lib/learn/games/cards). A card has an ID, prompt, three choices, a zero-based answer, a hint and an explanation. The player loads one pack on demand and rotates the choices on replay. The practice views are in [games](../src/components/learn/games). Keep topic IDs aligned with the course and metric registries. Replace the round ID or migrate its stored state if an edit would invalidate a saved answer.

Run the [Learn checks](TESTING.md) after changes. Check new numerical examples against the underlying calculator, including missing data and boundary values. For an editorial pilot, use a fresh example after practice and ask the learner which input is still missing. A repeated first-try score alone cannot show transfer to a new case.
