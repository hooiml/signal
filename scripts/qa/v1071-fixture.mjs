import { isolatedSnapshot } from '../harness/research-improvements-regression.mjs';
import { healthFixture } from './v1026-fixture.mjs';

const { load } = isolatedSnapshot();
const { parseSecCompanyFacts } = load('src/lib/research/sec-edgar.ts');

export function growthFixture(fetched, count = 6, edit = () => {}) {
    const response = healthFixture(fetched, 'US');
    const { data } = response;
    const facts = values => ({ units: { USD: values.slice(0, count).map((val, i) => ({
        val, start: `${2024 - i}-07-01`, end: `${2025 - i}-06-30`, filed: `${2025 - i}-08-15`,
        form: '10-K', fp: 'FY', accn: `0000000001-${25 - i}-000001`,
    })) } });
    const gaap = {
        Revenues: facts([1000, 990, 980, 970, 960, 950, 940]),
        NetIncomeLoss: facts([80, 72, 65, 40, 30, 20, 10]),
    };
    edit(gaap);
    data.fundamentals = parseSecCompanyFacts({ facts: { 'us-gaap': gaap, dei: {
        EntityCommonStockSharesOutstanding: { units: { shares: [{ val: 100, end: '2025-10-01',
            filed: '2025-10-10', form: '10-Q', fp: 'Q3', accn: '0000000001-25-000002' }] } },
    } } });
    const secShare = data.fundamentals.metricProvenance.shares.secShare;
    Object.assign(data.quote, { observedAt: fetched, price: 10 });
    Object.assign(data.valuation, { marketCap: 1000, priceEarnings: 12.5, priceSales: 1,
        freeCashFlowYieldPercent: null, netCash: null, reportingPeriod: '2025-06-30',
        source: 'Yahoo Finance + SEC EDGAR', shareSource: 'SEC EDGAR', shareCount: 100,
        shareBasis: 'SEC outstanding shares', shareDate: secShare.reportingDate, secShare });
    data.chart.provenance.splits.coverage.endDate = fetched.slice(0, 10);
    return response;
}
