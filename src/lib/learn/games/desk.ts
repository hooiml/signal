export interface Question {
    title: string;
    data: readonly string[];
    prompt: string;
    options: readonly string[];
    answer: number;
    hint: string;
    notes: readonly string[];
}

// Illustrative cases from the Market Desk prototype.
export const deskRounds = [
    {
        name: "Market maths",
        title: "Market Morning",
        symbol: "chart",
        board: "Market snapshot",
        place: "9:30 AM",
        cards: [
            {
                title: "Back where we started?",
                data: ["Start", "$100", "Monday", "−20%", "Tuesday", "+20%"],
                prompt: "A share starts at $100. It falls 20% on Monday and gains 20% on Tuesday. Where does it finish?",
                options: [
                    "$100",
                    "$96",
                    "$104",
                ],
                answer: 1,
                hint: "Monday leaves you with $80. Which amount should Tuesday’s gain be based on?",
                notes: [
                    "The two percentages act on different prices. Try adding 20% of Monday’s closing price.",
                    "Monday takes $20 off. Tuesday adds 20% of $80, or $16. You finish at $96, down $4 overall.",
                    "Work in order. First subtract $20 from $100, then take 20% of the smaller amount.",
                ],
            },
            {
                title: "A record with a catch",
                data: ["Last year", "$2.00", "Forecast", "$2.60", "Reported", "$2.40"],
                prompt: "A company reports its highest earnings per share yet. Which headline also respects the forecast made before the report?",
                options: [
                    "Earnings fell from last year.",
                    "Earnings beat the forecast by 20%.",
                    "Earnings grew but missed the forecast.",
                ],
                answer: 2,
                hint: "Use last year’s figure for growth and the forecast for the surprise.",
                notes: [
                    "Compare the reported $2.40 with last year’s $2.00. Which is bigger?",
                    "The 20% gain uses last year as the starting point. Check the forecast column.",
                    "Earnings per share grew 20% from $2.00 to $2.40. The forecast was $2.60, so the report came in $0.20 short.",
                ],
            },
            {
                title: "What does 20× mean?",
                data: ["Price", "$40", "Annual EPS", "$2", "P/E", "20×"],
                prompt: "The price-to-earnings ratio is 20×. What can you actually tell from that number?",
                options: [
                    "The price is 20 times annual earnings per share.",
                    "The share price will grow 20% next year.",
                    "The company pays out $20 per share.",
                ],
                answer: 0,
                hint: "No crystal ball on this desk. Which two figures make up P/E?",
                notes: [
                    "$40 divided by $2 of annual earnings per share gives 20×. A forecast needs its own assumptions.",
                    "A multiple compares two amounts. Where would a forecast for next year come from?",
                    "Look for a dividend amount. Earnings and payouts are different figures.",
                ],
            },
            {
                title: "The missing multiple",
                data: ["Share price", "$18", "Annual EPS", "−$2", "Year", "2025"],
                prompt: "The company reported a loss. How should Signal’s Learn exercise display the usual P/E comparison?",
                options: [
                    "0×",
                    "Unavailable",
                    "9×",
                ],
                answer: 1,
                hint: "Signal checks for positive earnings before using this ratio.",
                notes: [
                    "Zero would look like a measured multiple. Check whether this comparison is meaningful.",
                    "With earnings per share at or below zero, Signal leaves the ordinary P/E comparison unavailable.",
                    "Dropping the minus sign turns a loss into a profit. Keep the sign when evaluating the inputs.",
                ],
            },
            {
                title: "Growing into a lower price",
                data: ["Old price", "$40", "New EPS", "$2.40", "New P/E", "15×"],
                prompt: "Annual earnings per share rise from $2 to $2.40, while the multiple drops from 20× to 15×. What price do those new figures imply?",
                options: [
                    "$36",
                    "$48",
                    "$40",
                ],
                answer: 0,
                hint: "Multiply the new earnings per share by the new multiple.",
                notes: [
                    "$2.40 × 15 = $36. Earnings grew, but the lower multiple more than offset that growth in this example.",
                    "$48 uses the old 20× multiple. Try the new one.",
                    "Both inputs changed. Check their product before leaving the price unchanged.",
                ],
            },
            {
                title: "The benchmark race",
                data: ["Basket", "+8%", "VOO", "+11%", "Period", "1 mo"],
                prompt: "Your practice basket gained 8% over the same month that its benchmark gained 11%. How did the basket do relative to VOO?",
                options: [
                    "It led by 3 percentage points.",
                    "It lost 3% of its starting value.",
                    "It trailed by 3 percentage points.",
                ],
                answer: 2,
                hint: "Subtract the benchmark return from the basket return. Keep the sign.",
                notes: [
                    "The basket gained less. Which side of zero should its relative result be on?",
                    "The basket itself gained 8%. Separate that gain from the difference between the two returns.",
                    "8% − 11% = −3 percentage points. The basket grew while falling behind the benchmark.",
                ],
            },
        ],
    },
    {
        name: "Signal score",
        title: "Inside the Score",
        symbol: "dial",
        board: "Signal snapshot",
        place: "12:00 PM",
        cards: [
            {
                title: "What does 72 mean?",
                data: ["Score", "72 / 100", "Earlier", "68 / 100", "Change", "+4 pts"],
                prompt: "Signal shows 72 in Momentum mode. A friend says there’s a 72% chance the market rises tomorrow. What do you tell them?",
                options: [
                    "Yes, it gives tomorrow’s odds.",
                    "It means 72% of stocks rose.",
                    "It summarises the current indicators.",
                ],
                answer: 2,
                hint: "What does the score measure today? Think about the difference between a reading and a probability.",
                notes: [
                    "A score out of 100 can describe conditions without measuring odds.",
                    "The score combines indicator readings. It doesn’t count rising stocks.",
                    "72 is Leaning positive in Momentum mode. The four-point change compares readings. Neither number gives tomorrow’s odds.",
                ],
            },
            {
                title: "Switch the lens",
                data: ["Score", "72 / 100", "Lower edge", "65", "Next tier", "85"],
                prompt: "Keep the same inputs and switch from Momentum to Contrarian. What will the market headline show?",
                options: [
                    "72 · Leaning negative",
                    "28 · Leaning negative",
                    "72 · Strongly positive",
                ],
                answer: 0,
                hint: "Open the score dial. Compare the two labels at 72.",
                notes: [
                    "The score stays 72. Momentum reads strength, while Contrarian treats the same optimism as a possible crowding concern.",
                    "The switch changes how Signal interprets the number. It doesn’t subtract it from 100.",
                    "Check both the selected mode and the threshold for a strong reading.",
                ],
            },
            {
                title: "One point matters",
                data: ["Earlier", "64", "Now", "65", "Move", "+1 pt"],
                prompt: "In Momentum mode, which change happens when the displayed score moves from 64 to 65?",
                options: [
                    "Both readings are Neutral.",
                    "Neutral becomes Leaning positive.",
                    "It jumps to Strongly positive.",
                ],
                answer: 1,
                hint: "Slide the dial slowly across the upper end of the neutral band.",
                notes: [
                    "The neutral range ends at 64. Check the label on the other side.",
                    "40 through 64 is Neutral. The next tier starts at 65. Crossing a label boundary by one point still represents a small numerical move.",
                    "The strongest positive tier starts at 85. Which one comes first?",
                ],
            },
            {
                title: "A quiet data feed",
                data: ["VIX score", "40", "Its weight", "40%", "Missing", "60%"],
                prompt: "With US social sentiment enabled, only the VIX reading is available. It scores 40 and carries 40% at a VIX reading of 22. What does Signal do with the missing 60%?",
                options: [
                    "Use a neutral 50 for that share.",
                    "Treat every missing reading as zero.",
                    "Give the one input all the weight.",
                ],
                answer: 0,
                hint: "A blank reading gives no evidence for either direction. Which value sits halfway up the scale?",
                notes: [
                    "40 × 40% + 50 × 60% = 46. Only 40% of the configured weight is observed. Turning off a source in settings would instead redistribute its weight.",
                    "A zero would introduce an extreme reading where there was no observation.",
                    "The VIX observation keeps its 40% weight. What fills the remaining share?",
                ],
            },
            {
                title: "A jump in volatility",
                data: ["US VIX", "30 → 31", "Base VIX weight", "40%", "Social", "Enabled"],
                prompt: "The US volatility index (VIX) rises from 30 to 31. With social sentiment enabled and all four inputs available, what happens to the score weights?",
                options: [
                    "The weights stay the same.",
                    "Every input gets equal weight.",
                    "VIX gains a little weight and the other inputs keep a share.",
                ],
                answer: 2,
                hint: "The VIX weight starts rising above 25 and reaches its cap at 40. Look for the effect of one more point.",
                notes: [
                    "Both readings fall within the 25–40 VIX ramp. Check what moving along that ramp does.",
                    "The ramp gives volatility a larger share. Compare that with an equal split.",
                    "VIX gains about 1.3 percentage points of weight, from 46.7% to 48%. Put/call, the AAII survey and social sentiment keep contributing.",
                ],
            },
            {
                title: "A different market",
                data: ["Market", "Malaysia", "Scored inputs", "4", "News", "Enabled"],
                prompt: "Malaysia has four scored inputs with news enabled. Which carries the most weight?",
                options: [
                    "Currency volatility",
                    "KLCI 52-week trend",
                    "News sentiment",
                ],
                answer: 1,
                hint: "Look for the input that uses the local index’s 52-week range position and daily momentum.",
                notes: [
                    "The USD/MYR volatility proxy has a 30% weight. Another input has a larger share.",
                    "KLCI 52-week trend gets 35%, USD/MYR volatility 30%, Bursa stock breadth 20% and news 15%. AAII is a US input.",
                    "Enabled news gets 15%. Compare that weight with the local index input.",
                ],
            },
        ],
    },
    {
        name: "Research",
        title: "The Research Desk",
        symbol: "zoom",
        board: "Desk notes",
        place: "4:00 PM",
        cards: [
            {
                title: "Four voices weigh in",
                data: ["Included", "4", "Agree", "3", "Alignment", "75%"],
                prompt: "Signal says three of four included indicators agree with the market reading. What does the 75% measure?",
                options: [
                    "The share of indicators pointing the same way.",
                    "The percentage of correct past forecasts.",
                    "The share of the score’s weight observed.",
                ],
                answer: 0,
                hint: "Count matching directions. Each included indicator has one vote for this measure.",
                notes: [
                    "Alignment counts three matching directions out of four. Coverage uses weights, and historical outcomes are a separate question.",
                    "The comparison is between indicators at one point in time. No later outcome has been used.",
                    "Weights measure coverage. Here the display counts how many indicators agree.",
                ],
            },
            {
                title: "Where did the change come from?",
                data: ["Earlier", "58", "Latest", "66", "Move", "+8 pts"],
                prompt: "You have two comparable snapshots. Which control in Signal’s market view helps explain the eight-point move?",
                options: [
                    "Open a company’s Peers tab.",
                    "Start a Stock Picker basket.",
                    "Open What changed? from the points change beside the score.",
                ],
                answer: 2,
                hint: "Follow the comparison between the two market snapshots.",
                notes: [
                    "Peers compares companies. You’re investigating a change in the market reading.",
                    "A new basket starts an experiment. You want the evidence behind an existing move.",
                    "The points change opens What changed? Check changes in weighted inputs and fallback, and check that both snapshots include enough detail.",
                ],
            },
            {
                title: "Check the source",
                data: ["Included", "3", "Weight", "65%", "Fallback", "35%"],
                prompt: "You want to see which market inputs were available and when they were updated. Where would you look first?",
                options: [
                    "Discover → Calendar",
                    "Review indicator evidence",
                    "Research → Valuation",
                ],
                answer: 1,
                hint: "Look for the section that separates observed weight from the fallback share.",
                notes: [
                    "A calendar lists events. It won’t explain the evidence used for this score.",
                    "Review indicator evidence in Market Pulse takes you to the input evidence. Check each observation date, the scored weight and the fallback share.",
                    "Valuation focuses on a company. This question is about the market inputs.",
                ],
            },
            {
                title: "Follow the filing",
                data: ["Company", "Pine", "Report", "Q2", "Year", "2025"],
                prompt: "A fictional US company, Pine, appears in a scan. You want the original report behind a claim. Which Research tab would you check first?",
                options: [
                    "Chart & technicals",
                    "Peers",
                    "Filings",
                ],
                answer: 2,
                hint: "A price chart can show when a move happened. Which tab holds company documents?",
                notes: [
                    "A chart shows price history. The report itself is a separate source.",
                    "Peers helps compare businesses. You need this company’s document.",
                    "Check Filings for the original document and its date. If the report is missing, leave the claim unverified.",
                ],
            },
            {
                title: "A crowded basket",
                data: ["Sector cap", "2", "Already in", "2", "New pick", "1"],
                prompt: "You set a limit of two companies per sector in Stock Picker. Two technology names are already in. A third passes the other rules. What happens?",
                options: [
                    "Its high score overrides the limit.",
                    "It stays out because the sector is full.",
                    "It replaces the first technology name.",
                ],
                answer: 1,
                hint: "A passing score is only one condition. How many slots are still available in this sector?",
                notes: [
                    "A high score can’t create another sector slot.",
                    "The sector cap is already reached. The picker skips that candidate even if it clears the score requirement.",
                    "The sector check skips a candidate when the slots are full. It doesn’t evict an earlier selection.",
                ],
            },
            {
                title: "Pressing start",
                data: ["Names", "5", "Horizon", "1 mo", "Benchmark", "VOO"],
                prompt: "You start a paper basket in Signal’s Stock Picker. What has actually happened?",
                options: [
                    "The browser records a practice comparison.",
                    "A broker buys all five stocks.",
                    "Signal guarantees a better result than VOO.",
                ],
                answer: 0,
                hint: "Hold your paws! Does a paper basket send an order anywhere?",
                notes: [
                    "Stock Picker records a practice basket and compares its observed result with VOO when the required prices are available. If browser storage is unavailable, it keeps the basket for the current session.",
                    "Look for the word “paper.” This is a tracking exercise.",
                    "A benchmark gives you a comparison. It cannot guarantee the outcome.",
                ],
            },
        ],
    },
] as const;
