import {
    calculateMultipleBridgeV03,
    calculatePortfolioExposuresV03,
    calculateScenarioV03,
    calculateValuationMetricsV03,
    calculateWeightedScenarioValueV03,
    scenarioProbabilityTotalV03,
    type LearnModuleIdV03,
    type ScenarioV03,
} from '@/lib/learn/v0-3';
import { dollars, millions, multiple, percent, select, signed, slider, thousands, type Practice } from './foundationPractice';

const ratioIds = ['price-sales', 'ev-sales', 'price-fcf'] as const;

function ticketScenarios(weak: number, steady: number, strong: number): readonly ScenarioV03[] {
    const cases = [
        { id: 'bear', name: 'Weak', probability: weak, earningsPower: 1.5, multipleLow: 9, multipleHigh: 11, revenueGrowth: -8, margin: 6 },
        { id: 'base', name: 'Steady', probability: steady, earningsPower: 2.5, multipleLow: 11, multipleHigh: 13, revenueGrowth: 2, margin: 9 },
        { id: 'bull', name: 'Strong', probability: strong, earningsPower: 3.5, multipleLow: 13, multipleHigh: 15, revenueGrowth: 9, margin: 14 },
    ] as const;
    return cases.map(row => ({ ...row, trigger: '', risk: '', provenance: 'Fictional exercise' }));
}

const catalystExpectations = [
    { title: 'June · 1,250 repairs', actual: 1325, forecast: 1250 },
    { title: 'July · 1,400 repairs', actual: 1400, forecast: 1400 },
    { title: 'August · 1,600 repairs', actual: null, forecast: 1600 },
];

const newsClaims = [
    { headline: 'The national basket rose 2.7% over the year.', desk: 0, reason: 'The release measures the basket’s change over the past year.' },
    { headline: 'A clothing shop may pay less to borrow next year.', desk: 1, reason: 'Borrowing costs would also depend on lender terms and future rates.' },
    { headline: 'Every household now pays 2.7% more in rent.', desk: 2, reason: 'The basket covers several costs. It cannot establish each household’s rent bill.' },
];

const decisionTests = [
    'Compare help requests after a trial',
    'Read last year’s purchase invoice',
    'Ask why the other teams signed',
];

export const investingPractices = {
    'valuation-metrics': {
        intro: 'The printworks has $91m of market value, $21m debt and $7m cash.',
        controls: [select('Gauge to fit', ['Price / Sales', 'EV / Sales', 'Price / FCF']), select('Cash year', ['FCF $7m', 'FCF $0m'])],
        read: ([gauge, cashYear]) => {
            const fcf = cashYear ? 0 : 7;
            const metrics = calculateValuationMetricsV03({ marketCap: 91, enterpriseValue: 105, revenue: 35, freeCashFlow: fcf, ebitda: 12, bookValue: 39 });
            return {
                metrics: [['Inputs', ['$91m / $35m', '$105m / $35m', `$91m / ${millions(fcf)}`][gauge]], ['Gauge', multiple(metrics[ratioIds[gauge]])]],
                note: ['Sales alone say little about profit.', 'EV includes net debt. Sales still say little about margins.', fcf ? 'This FCF is one year’s reading.' : 'Zero FCF leaves the gauge unavailable.'][gauge],
            };
        },
    },
    'multiple-change': {
        intro: 'A factory starts at $2.50 EPS and 14×. Turn both cranks. It pays a $1.40 dividend.',
        controls: [slider('Ending EPS', 1, 5, 3.5, dollars, .5), slider('Ending multiple', 5, 18, 9, value => multiple(value))],
        read: ([endingEps, endingMultiple]) => {
            const result = calculateMultipleBridgeV03({ startingEps: 2.5, endingEps, startingMultiple: 14, endingMultiple, dividends: 1.4 });
            return result ? {
                metrics: [['Start → end price', `${dollars(result.startingPrice)} → ${dollars(result.endingPrice)}`], ['Total return', percent(result.totalReturnPercent)]],
                note: `EPS ${signed(result.earningsContributionPercent)} pp · Multiple ${signed(result.multipleContributionPercent)} pp · Dividend +4 pp.`,
            } : {};
        },
    },
    'business-quality': {
        intro: 'A linen service bills $250k a year. Remove a contract and compare what remains with a $200k model.',
        controls: [select('Remove a contract', ['Keep all', 'Hotel · $95k', 'Clinic · $45k', 'Gym · $30k'])],
        read: ([contract]) => {
            const left = 250 - [0, 95, 45, 30][contract];
            return { metrics: [['Annual billing left', thousands(left)], ['vs. model', left < 200 ? `${thousands(200 - left)} below` : `${thousands(left - 200)} above`]] };
        },
    },
    'capital-allocation': {
        intro: 'Split $70k between a project, a buyback and loan cash. Then reveal the bill.',
        controls: [slider('Project', 0, 30, 20, thousands, 5), slider('Buyback', 0, 40, 15, thousands, 5)],
        reveal: {
            action: 'Reveal loan bill', retry: 'Reallocate cash',
            preview: ([project, buyback]) => ({ metrics: [['Set aside for the loan', thousands(70 - project - buyback)]] }),
        },
        read: ([project, buyback]) => {
            const cash = 70 - project - buyback;
            return {
                metrics: [['Cash left', thousands(cash)], ['Loan due tomorrow', '$32k']],
                note: cash < 32 ? `The workshop needs ${thousands(32 - cash)} more before the deadline.` : `The workshop covers the loan and keeps ${thousands(cash - 32)}.`,
            };
        },
    },
    'rates-yields': {
        intro: 'Two capsules pay $150 each. Change the required annual return for both.',
        controls: [slider('Required return', 0, 12, 6, percent), select('Later delivery', ['4 years', '7 years', '12 years'])],
        read: ([rate, date]) => {
            const discount = 1 + rate / 100;
            const later = [4, 7, 12][date];
            return { metrics: [['1 year · today’s value', dollars(150 / discount)], [`${later} years · today’s value`, dollars(150 / discount ** later)]] };
        },
    },
    'inflation-cycle': {
        intro: 'Route a story after a release puts annual basket inflation at 2.7%.',
        controls: [select('Headline', ['Basket prices', 'Future borrowing', 'Every tenant’s rent']), select('Desk', ['Reported fact', 'Possible effect', 'Needs evidence'])],
        reveal: {
            action: 'Check the headline', retry: 'Route another story',
            preview: ([claim]) => ({ note: newsClaims[claim].headline }),
        },
        read: ([claim, desk]) => {
            const item = newsClaims[claim];
            return { metrics: [['Routing', item.desk === desk ? 'Fits the desk' : ['Use reported fact', 'Use possible effect', 'Needs more evidence'][item.desk]]], note: item.reason };
        },
    },
    'narrative-evidence': {
        intro: 'A drone launch gets one trade bulletin and several rewrites. Pull in a test lab to compare.',
        controls: [slider('Bulletin rewrites', 0, 9, 4), select('Test lab', ['No report', 'Independent report'])],
        read: ([rewrites, lab]) => ({
            metrics: [['Stories in the pile', `${1 + rewrites + lab}`], ['Original sources', `${1 + lab}`]],
            note: lab ? 'The lab ran its own flight checks. The rewrites still trace to the bulletin.' : 'Every rewrite still traces to the same bulletin.',
        }),
    },
    catalysts: {
        intro: 'Pin a repair-chain booking forecast to its release date before opening the report.',
        controls: [select('Report to open', catalystExpectations.map(item => item.title))],
        reveal: { action: 'Lift the curtain', retry: 'Check another date' },
        read: ([month]) => {
            const { actual, forecast } = catalystExpectations[month];
            if (actual === null) return { note: 'The August report is still pending. The forecast remains unresolved.' };
            return { metrics: [['Bookings reported', actual.toLocaleString('en-US')], ['Against forecast', actual === forecast ? 'Match' : `${signed(actual - forecast)} above`]] };
        },
    },
    'investment-thesis': {
        intro: 'A reusable-box service expects smaller losses. Set a maximum loss per box for September.',
        controls: [slider('Maximum loss per box', .2, .8, .5, dollars, .1)],
        reveal: { action: 'Lock rule & read report', retry: 'Test another rule' },
        read: ([limit]) => ({
            metrics: [['Locked maximum', dollars(limit)], ['September loss', '$0.55 per box'], ['Rule', .55 > limit ? 'Breached' : 'Still open']],
            note: 'This release tests the loss rule for one month.',
        }),
    },
    scenarios: {
        intro: 'Allocate 100 tickets across three earnings cases, then compare their price ranges.',
        controls: [slider('Weak tickets', 0, 100, 25, undefined, 5), slider('Steady tickets', 0, 100, 45, undefined, 5), slider('Strong tickets', 0, 100, 20, undefined, 5)],
        reveal: {
            action: 'Show scenario values', retry: 'Move tickets',
            preview: ([weak, steady, strong]) => ({ metrics: [['Tickets allocated', `${weak + steady + strong} / 100`]] }),
        },
        read: ([weak, steady, strong]) => {
            const scenarios = ticketScenarios(weak, steady, strong);
            const total = scenarioProbabilityTotalV03(scenarios);
            const weighted = calculateWeightedScenarioValueV03(scenarios);
            const metrics = scenarios.map(scenario => {
                const range = calculateScenarioV03(scenario);
                return [scenario.name, range ? `${dollars(range.impliedLow)}–${dollars(range.impliedHigh)}` : 'Unavailable'] as const;
            });
            return {
                metrics,
                note: weighted === null ? `You placed ${total} tickets. Set the total to 100 to see a weighted midpoint.` : `Weighted midpoint ${dollars(weighted)} using your ticket weights.`,
            };
        },
    },
    'portfolio-construction': {
        intro: 'Split 100 tokens across a food packer, a railway and a local clinic. The first two share one port.',
        controls: [slider('Food packer', 0, 60, 30, percent, 5), select('Group by', ['Sector', 'Shared risk'])],
        read: ([food, grouping]) => {
            const exposures = calculatePortfolioExposuresV03([
                { ticker: 'Packer', weight: food, sector: 'Food', factor: 'Port traffic' },
                { ticker: 'Railway', weight: 35, sector: 'Rail', factor: 'Port traffic' },
                { ticker: 'Clinic', weight: 65 - food, sector: 'Health', factor: 'Local demand' },
            ], grouping ? 'factor' : 'sector');
            return { metrics: exposures.map(({ key, weight }) => [key, percent(weight)] as const) };
        },
    },
    'investment-risk': {
        intro: 'A rental firm’s shares peaked at $72. The firm has $96m of assets and $60m of debt before a hit.',
        controls: [select('Rescue report', ['Trading price', 'Cash from sale', 'Owner equity']), slider('Stress hit', 0, 50, 25, percent, 5)],
        read: ([report, hit]) => {
            const stressedQuote = 72 * (1 - hit / 100);
            switch (report) {
                case 0: return { metrics: [['Current share price', dollars(stressedQuote)], ['Peak drawdown', percent(hit)]] };
                case 1: return { metrics: [['Last quoted share price', '$72'], ['Bid after stress', dollars(stressedQuote)]], note: `One immediate sale raises ${dollars(72 - stressedQuote)} less than the last quote.` };
                default: {
                    const assets = 96 * (1 - hit / 100);
                    return {
                        metrics: [['Assets after stress', millions(assets)], ['Assets less debt', millions(assets - 60)]],
                        note: assets < 60 ? 'Asset values now fall short of the debt balance.' : 'Debt stays fixed at $60m during the drill.',
                    };
                }
            }
        },
    },
    'behavioral-finance': {
        intro: '“Three teams signed for the tool, so it must save us time.” Pick a check before the trial ends.',
        controls: [select('Test to run', decisionTests)],
        reveal: { action: 'Lock test & reveal', retry: 'Try a different check' },
        read: ([test]) => ({
            metrics: [['Trial result', 'Help requests fell from 34 to 22']],
            note: ['Requests fell. Check time spent and a comparable group to test the time claim.', 'A past invoice measures price. It leaves the time claim open.', 'Other teams’ reasons can guide questions. Measure time in your own workflow.'][test],
        }),
    },
    'decision-journal': {
        intro: 'Seal a June renewal prediction for a reading club. Add August evidence beside it.',
        controls: [slider('June confidence', 20, 90, 65, percent, 5), select('Members renew by October', ['At least 225', 'At least 275', 'At least 325'])],
        reveal: { action: 'Seal & open August note', retry: 'Write a fresh practice entry' },
        read: ([confidence, threshold]) => ({
            metrics: [['June entry', `${[225, 275, 325][threshold]} renewals · ${percent(confidence)} confidence`], ['August note', 'Two clubs moved their dues to December']],
            note: 'Record any revised confidence as an August update and keep June’s test visible.',
        }),
    },
} satisfies Record<LearnModuleIdV03, Practice>;
