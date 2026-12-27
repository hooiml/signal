import { calculateEpsV01, calculatePeV01, type LearnModuleIdV01 } from '@/lib/learn/v0-1';
import {
    calculateDerivedMetricsV02,
    calculateIncomeWaterfallV02,
    createFinancialMetricValuesV02,
    createFinancialSnapshotV02,
    type FinancialMetricValuesV02,
    type LearnModuleIdV02,
} from '@/lib/learn/v0-2';
import { dollars, millions, multiple, percent, select, signed, slider, thousands, type Practice } from './foundationPractice';

const earnings = (income: number, shares: number) => {
    const eps = calculateEpsV01(income, shares);
    return eps === null ? 'Unavailable' : dollars(eps);
};

const headlineClippings = [
    {
        claim: 'The ferry carried 1,340 riders in April.',
        check: 'The April boarding log counts 1,340 rides. It may count a rider more than once.',
    },
    {
        claim: 'The ferry expects 1,800 rides in July.',
        check: 'The April interview records the operator’s July estimate. July boardings are still unknown.',
    },
    {
        claim: 'The new schedule caused every extra ride.',
        check: 'A boarding log and an interview cannot isolate the schedule’s effect on demand.',
    },
] as const;

export const valuationPractices = {
    evidence: {
        intro: 'File a ferry headline under its best available source.',
        controls: [select('Clipping', ['April ridership', 'July estimate', 'Schedule effect']), select('File under', ['Boarding log', 'Operator interview', 'Unverified'])],
        reveal: {
            action: 'Check the source', retry: 'File another clipping',
            preview: ([clipping]) => ({ note: headlineClippings[clipping].claim }),
        },
        read: ([clipping, source]) => ({
            metrics: [['Filing', source === clipping ? 'Closest available source' : ['Use the boarding log', 'Use the interview', 'Mark unverified'][clipping]]],
            note: headlineClippings[clipping].check,
        }),
    },
    eps: {
        intro: 'Split $42m of studio profit across the average diluted share count. A sale added $7m.',
        controls: [slider('Shares', 5, 14, 7, value => `${value}m`), select('Sale gain', ['Include $7m', 'Exclude $7m'])],
        read: ([shares, exclude]) => {
            const profit = exclude ? 35 : 42;
            return { metrics: [['Profit to split', millions(profit)], [exclude ? 'EPS without sale' : 'Reported EPS', earnings(profit, shares)]] };
        },
    },
    pe: {
        intro: 'Change the price and annual earnings for a bookshop, then try a loss year.',
        controls: [slider('Share price', 12, 78, 54, dollars, 3), slider('Annual EPS', -3, 9, 4.5, dollars, .5)],
        read: ([price, eps]) => ({
            metrics: [['Trailing P/E', multiple(calculatePeV01(price, eps))]],
            note: eps > 0 ? 'The multiple counts dollars of price per dollar of annual earnings.' : 'A meaningful P/E needs positive earnings.',
        }),
    },
    'forward-pe': {
        intro: 'The share price stays at $77. Swap the forecast underneath it.',
        controls: [select('Forecast edition', ['February · $5.50 EPS', 'April · $3.85 EPS', 'July · withdrawn'])],
        read: ([edition]) => ({
            metrics: [['Share price', '$77'], ['Forward P/E', multiple(calculatePeV01(77, [5.5, 3.85, 0][edition]))]],
            note: edition === 2 ? 'July has no full-year EPS estimate to divide by.' : 'The estimate is for the same upcoming fiscal year.',
        }),
    },
    growth: {
        intro: 'Move the first outfit’s starting EPS. The second goes from $2.50 to $3.25.',
        controls: [slider('First outfit start', 0, 5.5, 4.5, dollars, .5), select('Compare in', ['Dollars', 'Percent'])],
        read: ([start, relative]) => {
            const gain = 5.5 - start;
            return { metrics: [
                ['First outfit → $5.50', relative ? (start > 0 ? percent(gain / start * 100) : 'Undefined at $0') : dollars(gain)],
                ['Second outfit → $3.25', relative ? '30%' : '$0.75'],
            ] };
        },
    },
    expectations: {
        intro: 'The craft fair sold 2,400 tickets last year. Set the forecast before checking this year’s sales.',
        controls: [slider('Forecast tickets', 2300, 3500, 3100, value => `${value.toLocaleString('en-US')}`, 100)],
        reveal: { action: 'Open the sales report', retry: 'Try another forecast' },
        read: ([forecast]) => ({
            metrics: [['Actual sales', '2,800'], ['vs. forecast', signed(2800 - forecast)], ['vs. last year', '+400']],
        }),
    },
} satisfies Record<LearnModuleIdV01, Practice>;

function statementMetrics(values: Partial<FinancialMetricValuesV02>, price: number | null = null) {
    const snapshot = createFinancialSnapshotV02({
        id: 'game-workshop', companyId: 'game-workshop', companyName: 'Practice Workshop',
        fiscalPeriod: 'FY 2025', reportedAt: '2026-02-02', knownAsOf: '2026-02-02', currency: 'USD',
        values: createFinancialMetricValuesV02(values),
    });
    return calculateDerivedMetricsV02(snapshot, price);
}

export const businessPractices = {
    revenue: {
        intro: 'A grocer reports $116m in sales after $90m last year. Toggle the extra layers.',
        controls: [select('Sales basis', ['Reported', 'Exclude new stores', 'Same stores & rates'])],
        read: ([basis]) => {
            const sales = [116, 103, 96][basis];
            return {
                metrics: [['Sales this year', millions(sales)], ['Growth vs. $90m', percent((sales - 90) / 90 * 100)]],
                note: ['Includes $13m from a purchase and a $7m currency lift.', 'The $13m purchase is out. Currency is still in.', 'Both the purchase and the currency lift are out.'][basis],
            };
        },
    },
    'income-statement': {
        intro: 'A prop shop sells $84k. Reroute a $7k crew bill within the statement.',
        controls: [select('Post the crew bill to', ['Cost of sales', 'Operating expenses'])],
        read: ([operating]) => {
            const costs = operating ? 28 : 35;
            const waterfall = calculateIncomeWaterfallV02({
                revenue: 84, grossMarginPercent: (84 - costs) / 84 * 100, operatingExpenses: operating ? 23 : 16,
                interestExpense: 3, taxRatePercent: 20, dilutedShares: 7,
            });
            return { metrics: [['Gross profit', thousands(waterfall.grossProfit)], ['Operating income', thousands(waterfall.operatingIncome)], ['Net income', thousands(waterfall.netIncome)]] };
        },
    },
    margins: {
        intro: 'Ticket sales move. Each room keeps its own rent and per-ticket costs.',
        controls: [slider('Ticket sales', 0, 75, 45, thousands, 5), select('Room', ['Main hall', 'Studio'])],
        read: ([sales, room]) => {
            const fixed = room ? 9 : 18;
            const variableRate = room ? 55 : 30;
            const waterfall = calculateIncomeWaterfallV02({
                revenue: sales, grossMarginPercent: 100 - variableRate, operatingExpenses: fixed,
                interestExpense: 0, taxRatePercent: 0, dilutedShares: 1,
            });
            return {
                metrics: [['Operating profit', thousands(waterfall.operatingIncome)], ['Operating margin', sales > 0 ? percent(waterfall.operatingIncome / sales * 100) : 'No sales']],
                note: `Fixed costs are ${thousands(fixed)}. Variable costs take ${percent(variableRate)} of sales.`,
            };
        },
    },
    'balance-sheet': {
        intro: 'A saddle shop has $6k cash, $14k stock and $9k arriving Friday. Move the $11k bill.',
        controls: [select('Bill due', ['Thursday', 'Friday after receipt', 'Monday'])],
        read: ([due]) => ({
            metrics: [['Cash at deadline', thousands(due ? 15 : 6)], ['At payment', due ? '$4k left' : '$5k short']],
            note: 'Stock stays on the shelf. Only collections add to the till.',
        }),
    },
    'cash-flow': {
        intro: 'Send cash from customers, a loan and equipment through three channels.',
        controls: [slider('Equipment paid', 0, 48, 18, thousands, 3), select('Loan received', ['Off', '+$24k financing'])],
        read: ([capex, loan]) => ({
            metrics: [['Operating cash', '$33k'], ['Investing cash', thousands(-capex)], ['Free cash flow', thousands(33 - capex)], ['Cash change', thousands(33 - capex + (loan ? 24 : 0))]],
        }),
    },
    'debt-resilience': {
        intro: 'A dock has $20k cash, a $37k principal bill and $29k arriving in June.',
        controls: [slider('Operating income', 0, 63, 42, thousands, 3), select('Principal due', ['May', 'July'])],
        read: ([income, due]) => {
            const coverage = statementMetrics({ operatingIncome: income, interestExpense: 14 }).interestCoverage.value;
            return { metrics: [['Coverage of $14k interest', multiple(coverage)], ['Principal deadline', due ? '$12k left' : '$17k short']] };
        },
    },
    roic: {
        intro: 'A kiln earns $18k after tax on $120k invested. Add a $70k line and test its profit.',
        controls: [slider('New line annual profit', 0, 28, 7, thousands, .5), select('Capital to measure', ['New line only', 'Entire workshop'])],
        read: ([profit, combined]) => {
            const afterTax = combined ? 18 + profit : profit;
            const capital = combined ? 190 : 70;
            return { metrics: [['After-tax operating profit', thousands(afterTax)], ['Invested capital', thousands(capital)], ['Return', percent(afterTax / capital * 100)]] };
        },
    },
    dilution: {
        intro: 'A $27m profit year begins with 9m shares. Staff get 3m more. Pick the issue date.',
        controls: [select('Issue month', ['April', 'July', 'October']), select('Shares to compare', ['Year average', 'Year end'])],
        read: ([issue, closing]) => {
            const shares = closing ? 12 : [11.25, 10.5, 9.75][issue];
            return {
                metrics: [['Share count', `${shares}m`], [closing ? 'At year-end count' : 'Annual diluted EPS', earnings(27, shares)]],
                note: closing ? 'A closing count is a point in time. Compare with the weighted year average.' : 'This simplified average weights each count by the months it was outstanding.',
            };
        },
    },
    'statement-connections': {
        intro: 'A fabricator posts $72m sales, $9m net income and $14m operating cash flow.',
        controls: [slider('Equipment paid', 0, 16, 6, millions, 2), select('Share price', ['$33', 'Price feed unplugged'])],
        read: ([capex, unplugged]) => {
            const fcf = 14 - capex;
            const metrics = statementMetrics({ revenue: 72, netIncome: 9, sharesDiluted: 3, freeCashFlow: fcf }, unplugged ? null : 33);
            const fcfYield = metrics.fcfYield.value;
            return { metrics: [['EPS', earnings(9, 3)], ['FCF', millions(fcf)], ['P/E', multiple(metrics.pe.value)], ['FCF yield', fcfYield === null ? 'Unavailable' : percent(fcfYield)]] };
        },
    },
} satisfies Record<LearnModuleIdV02, Practice>;
