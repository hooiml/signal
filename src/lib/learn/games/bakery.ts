type Balance = [cash: number, profit: number, debt: number];

type Receipt = {
  time: string;
  title: string;
  event: string;
  description: [before: string, amount: string, after: string];
  delta: Balance;
  hint: string;
  cues: [string, string, string];
  explanation: string;
};

export const bakeryReceipts: Receipt[] = [
  {
    time: "8:00 AM",
    title: "A morning loan",
    event: "Bank loan",
    description: ["The bank deposits a ", "$100 loan", " into your bakery’s account. You’ll pay it back next month."],
    delta: [100, 0, 100],
    hint: "Think about what you received and what you promised to return. Did you sell any bread?",
    cues: [
      "The deposit just arrived. Do you have more money available?",
      "Did you earn the $100 from a sale, or borrow it?",
      "Will the bakery have to return that $100 to the bank?",
    ],
    explanation: "You received $100 and owe the bank $100. Borrowing adds cash without earning a profit.",
  },
  {
    time: "10:30 AM",
    title: "A café delivery",
    event: "Delivery",
    description: ["You deliver ", "$60 of bread", " to a café. The café will pay later today. There’s no extra cost for this delivery."],
    delta: [0, 60, 0],
    hint: "A business can earn a sale before the customer pays. Look at when the bread changed hands.",
    cues: [
      "The café has the bread. Has its payment arrived yet?",
      "The bread was delivered. When did the bakery earn the sale?",
      "The café owes you money. Did your bank loan change?",
    ],
    explanation: "You earned $60 when you delivered the bread. The café still owes you the money, so cash stays at $200.",
  },
  {
    time: "2:00 PM",
    title: "Time for payday",
    event: "Wages",
    description: ["You pay your helper ", "$40 in cash", " for today’s shift. This is the bakery’s only expense today."],
    delta: [-40, -40, 0],
    hint: "Wages are a cost of running the bakery. Think about where the payment came from.",
    cues: [
      "Your helper left with $40 from the till. How much is left?",
      "Wages are an expense. What happens to earnings after expenses?",
      "You paid the helper. Did you also repay the bank?",
    ],
    explanation: "Wages reduce both cash and profit by $40. The $60 sale minus $40 in wages leaves $20 in profit.",
  },
  {
    time: "4:30 PM",
    title: "The café pays up",
    event: "Collection",
    description: ["The café pays ", "$60 in cash", " for the bread you delivered this morning. You hand over a receipt."],
    delta: [60, 0, 0],
    hint: "Think back to the 10:30 AM delivery. Which part of the sale did you already record?",
    cues: [
      "The café handed you $60. Where did it go?",
      "Look back at the morning delivery. Would you be counting the same sale twice?",
      "Your customer paid you. Has the bank received anything?",
    ],
    explanation: "The $60 is now in the till. You recorded the sale this morning, so collecting it adds no new profit.",
  },
];

export const bakeryQuestions = [
  {
    label: "Closing time",
    title: "What did we earn?",
    description: ["“We have ", "$220", " in cash,” says the baker. “Did we make all that today?” Choose the best summary."],
    choices: [
      "We made $220 because that’s what we have now.",
      "We made $20 from a $60 sale after $40 in wages.",
      "We made $120 from the loan and the sale after wages.",
    ],
    answer: 1,
    hint: "Look for the sale you earned and the wages you paid today.",
    cues: [
      "Remember the $100 already in the till when you opened.",
      "",
      "The loan has to be repaid. Did it come from selling bread?",
    ],
    explanation: "Cash includes opening money and borrowed money. Profit only includes what you earned after costs.",
  },
  {
    label: "Bonus round",
    title: "A birthday pre-order",
    description: ["A new day, a new customer. They pay ", "$90 today", " for bread you’ll bake and deliver next week. What happens today?"],
    choices: [
      "Cash and profit both go up by $90.",
      "Cash and bank debt both go up by $90.",
      "Cash goes up by $90. You owe bread to the customer.",
    ],
    answer: 2,
    hint: "Think about when the customer pays and when you will earn the sale.",
    cues: [
      "The customer has paid, but when will you deliver the bread?",
      "The customer is waiting for an order. Did you borrow from the bank?",
      "",
    ],
    explanation: "The $90 is a customer advance. You have the cash today and will earn the sale when you deliver the bread.",
  },
] as const;

export const bakeryBalances = bakeryReceipts.reduce<Balance[]>((rows, { delta }) => {
  const [cash, profit, debt] = rows[rows.length - 1];
  rows.push([cash + delta[0], profit + delta[1], debt + delta[2]]);
  return rows;
}, [[100, 0, 0]]);
