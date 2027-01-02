# Signal design decisions

## V10 production review

| Decision | Alternative | Why | Trade-off | Version and evidence |
| --- | --- | --- | --- | --- |
| Keep the previous score, its date and Retry together during refresh failures. Show the brief date in MYT and the score date in UTC. | Put the failure under the chart. | A phone user can see whether the displayed reading is current. | The warning takes space when a request fails. | V10 · [Market and keyboard checks](../scripts/v10-refinements-qa.mjs) |
| Separate Watchlist membership from note status. Label annual growth and missing quarterly comparisons. | Show Saved for the listing above a draft and Unknown for a missing figure. | A saved listing can have unsaved text. An annual figure cannot fill a missing quarter. | Period labels may wrap. | V10 · [Research checks](../scripts/v10106-qa.mjs) |
| Show quote matching and retry in the currency summary and explain guest review limits. | Send readers to Portfolio evidence to diagnose a missing price. | An unmatched holding needs a Watchlist entry before a quote request can run. | Matching still requires confirmation. | V10 · [Portfolio checks](../scripts/v10-portfolio-states-qa.mjs) |
| Put the tracked check beside the queue and the history warning beside History. Render heatmap contents when opening the disclosure. | Put status below the results and populate the expanded area later. | Unchecked stocks differ from a completed check with zero alerts. Rankings need their final position before a jump. | A long heatmap adds work when opened. | V10 · [Discover checks](../scripts/v10-discover-qa.mjs) and [rank jumps](../scripts/v1050-qa.mjs) |

## Learn games

| Decision | Alternative | Why | Trade-off | Version and evidence |
| --- | --- | --- | --- | --- |
| Open practice over the current lesson. Keep a searchable **All games** library in Learn. | Navigate to a separate games page. | Learners can test a concept and return to their edited example without losing their place. | Games have no shareable URL. | [28 December 2026 · Learn games](learn-games.md) |
| Save game rounds locally and keep lesson completion manual. | Keep attempts only while the page is open. | Learners can return to a case and retry mistakes without changing a journal or marking a lesson complete. | Results belong to the browser profile and do not sync across devices. | [28 December 2026 · Progress checks](../scripts/harness/learn-games-regression.mjs) |
| Keep News Replay in the lesson dialog and lock each decision before showing later evidence. | Reveal the full timeline upfront. | Learners can compare their reasoning with the outcome without hindsight affecting their earlier answers. | Changing an answer requires restarting the round. | [29 December 2026 · News Replay](learn-games.md#news-replay) |
| Use dated market observations and label the single-input score exercise, including missing weight. | Display a historical score without a verified archive. | The exercise separates what was measured from what the model assumes. | The exercise cannot establish indicator agreement or validate forecasts. | [Case bank](../src/lib/learn/games/news-cases.json) |

## Discover, Research and Portfolio in V10.109–V10.117

| Decision | Alternative | Why | Trade-off | Version and evidence |
| --- | --- | --- | --- | --- |
| Plot the filtered group and keep the list available. | Plot every symbol in the scan count. | Only returned, measured stocks have coordinates. Opening a point keeps its published rank. | Missing coordinates keep some companies off the plot. | [Discover map](V10_109.md) |
| Apply the earlier margin to the sales change, then the current sales to the margin change. | Attribute the full profit difference to revenue growth. | The two amounts explain the reported change in operating income. | A different calculation order would divide the combined effect differently. | [Operating profit](V10_110.md) |
| Compare fixed spans within the next 30 calendar days by priced value. | Rank dates by company count. | One large position can outweigh several smaller positions. | Estimates and missing dates limit the comparison. | [Earnings concentration](V10_111.md) |
| Sort saved price levels by distance and keep the direction visible. | Mark a price crossing from the latest quote. | One dated quote establishes distance only. | Listings need a comparable owner plan and quote. | [Plan distances](V10_112.md) |
| Index bank profits to a shared positive base and show the MYR amounts. | Chart the two latest reported amounts side by side. | Readers can compare growth across companies of different sizes. | A valid pair may have too little shared history. | [Bursa bank growth](V10_113.md) |
| Compare both baskets over identical price intervals. | Compare the candidate with the previously displayed full sample. | A shorter candidate history could otherwise change the result by itself. | Fewer intervals may qualify. | [Candidate fit](V10_114.md) |
| Accept a hypothetical loss in the selected account currency. | Try percentage drops until one is close. | Readers can test an amount directly against selected exposure. | The result assumes other prices stay fixed. | [Reverse stress](V10_115.md) |
| Replay today's basket over recorded Pulse periods. | Treat current positions as historical transactions. | A reader can test a hypothetical basket without rewriting performance. | Results depend on available matched history. | [Portfolio replay](V10_116.md) |
| Compare Bursa and currency changes only when both observation dates align. | Match observations by array position. | Market holidays and missing quotes can change the length of a return. | A short series can leave too few pairs. | [Ringgit comparison](V10_117.md) |

## Discover and Stock Research in V10.101–V10.108

| Decision | Alternative | Why | Trade-off | Version and evidence |
| --- | --- | --- | --- | --- |
| Allow a server lead of up to 30 seconds when checking a Bursa pair. | Require the device clock to be ahead of both snapshots. | A small clock difference hid valid annual figures in production. | Larger leads block the comparison. A fast device can expire prices early. | [V10.101](V10_101.md) |
| Offer Match scan dates on the 3M chart for a verified Discover handoff. | Change the ranking window for all scans. | The reader can reproduce the scan return and keep the usual chart range. | Old scans or updated quotes may lack matching evidence. | [V10.102](V10_102.md) |
| Put Trending refresh and scan feedback beside the dates. | Repeat refresh controls in the summary and ideas. | Expired ideas and fresh scans with no matches need different explanations. | Refresh lives at the top of the list. | [V10.103](V10_103.md) |
| Explain financial gaps in each affected row. | Show only the number of reported inputs. | Cash and debt together supply a single comparison. Seven inputs can still leave a check unusable. | Rows with gaps take more space. | [V10.104](V10_104.md) |
| Count distinct verified trading dates over the same rank history window. | Count calendar dates of scan requests. | Several scans can reflect one trading session. | Partial session metadata leaves only scan counts. | [V10.105](V10_105.md) |
| Show quarterly sales growth and operating margin change together in the summary. | Lead with sales growth alone. | Readers can inspect a counterpoint and open either calculation in place. | A gap in the latest slot stays unknown. | [V10.106](V10_106.md) |
| Label the start and low of the largest decline and describe recovery in Chart tools. | Label the starting point Peak. | A later high can exceed the pre-drop close. | Recovery is limited to the displayed dates. | [V10.107](V10_107.md) |
| Compare absolute gaps across shared quarters and identify changes in the leader. | Show only the latest aligned period. | A dated comparison makes narrowing and crossover visible. | Missing quarters can separate two matches. The comparison flags skips. | [V10.108](V10_108.md) |

## V10 workspace review · 27 December 2026

| Decision | Alternative | Why | Trade-off | Version and evidence |
| --- | --- | --- | --- | --- |
| Put **View rankings** beside the scan count and start narrow lists with one idea. | Stack all the ideas before the ranking groups. | Readers can go straight to the active group and still open the count for its definition. | Seeing all ideas on a phone takes another tap. | [Discover checks](../scripts/v1050-qa.mjs) |
| Show the evidence limit and share of score weight directly under the gauge. | Put coverage after the market context. | One observed input can account for much more than a quarter of a four-input score. | The comparison link follows the coverage panel. | [Pulse checks](../scripts/v102-pulse-qa.mjs) |
| Link the summary to available price levels, quarters and annual figures. Collapse unused personal tools and keep earnings dates visible. | Always show the blank editor and activity list. | A reader can inspect a figure and return to the same summary without switching stocks. | Opening unused tools takes a tap. **Add note** opens the editor directly. | [Overview](../src/components/v9/V9ResearchOverview.tsx) |
| Align summary labels and values on their first line. | Use the baseline of a wrapped link. | A two-line label stays aligned with its value on a phone and in the desktop side column. | Wrapped labels leave space below shorter values. | [Summary rows](../src/components/v9/v9-research.module.css) |
| Label temporary tracking **Track for this visit** and keep **Open full research** on its own row. | Stack three full-width actions. | Readers can distinguish tracking from saving and see more of Preview. | The secondary actions wrap when space is tight. | [Preview checks](../scripts/v10-discover-qa.mjs) |

## Discover and Stock Research in V10.88–V10.100

| Decision | Alternative | Why | Trade-off | Version and evidence |
| --- | --- | --- | --- | --- |
| Start with Annual and offer Quarterly for a US pair. | Match the latest fiscal labels. | Actual dates identify when both companies operated over the same span. | The common period may be older or unavailable. | [V10.88](V10_88.md) |
| Link the summary to quarterly results and open figures from a single point. | Show every filing and calculation on Overview. | A reader can check one number and return to it without another request. | Inspecting another point requires closing the first. | [V10.89](V10_89.md) |
| Open an editable question from a reversal and require a direction and Save. | Save a suggested test automatically. | The reader decides what to check and keeps any draft in progress. | An unfinished draft stays out of the inbox. | [V10.90](V10_90.md) |
| Show the current miss or the reason a departure is uncertain. | Treat each absence as a failed rule. | Incomplete scans and rank changes do not prove a threshold crossing. | A previous value may be unavailable. | [V10.91](V10_91.md) |
| Count stocks recovered by removing one rule while keeping the other filters. | Relax the screen automatically. | A guest can inspect a candidate without disturbing the ranked list. | Stocks missing two rules are excluded from these counts. | [V10.92](V10_92.md) |
| Show net change first and expand to explain which edits mattered. | List every possible rule combination. | Two edits let readers see when one change would be insufficient. | A combination can be valid even when an edit alone cannot be tested. | [V10.93](V10_93.md) |
| Count verified scans separately from unknowns for each saved screen. | Divide matches by every visit. | Missing evidence would depress the match rate. | Five retained scans give a short history. | [V10.94](V10_94.md) |
| Expand a sector to show the contribution and average without each stock. | Add all contributors to every tile. | A reader can identify a single outsized move while scanning compact tiles. | The verified sample can be smaller than the tile's measured group. | [V10.95](V10_95.md) |
| Check the saved quarter in loaded history and label late checks. | Use the newest report for a missed target. | A later quarter answers a different question. | A target outside the four slots can remain unresolved. | [V10.96](V10_96.md) |
| Flag opposing cash and profit changes only for equal spans. | Compare every available year-to-date reading. | Unequal durations can change the comparison. | Some 52/53-week periods lack a change summary. | [V10.97](V10_97.md) |
| Select a valuation cell and show one set of assumptions with Reset. | Display all ending earnings estimates at once. | The required growth rate stays tied to the selected horizon and multiple. | Historical comparisons require a matching three- or five-year series. | [V10.98](V10_98.md) |
| Restore a Bursa pair and sector in the same tab and ask for fresh readings. | Restore old quotes alongside the selection. | The guest keeps the exact listings without mistaking old prices for new ones. | Getting current figures takes an explicit action. | [V10.99](V10_99.md) |
| Offer up to three shared annual MYR periods with usable figures. | Pair companies by each one's latest year. | The same reporting date and industry give readers a comparable basis. | A valid pair of stocks may have no common year. | [V10.100](V10_100.md) |
