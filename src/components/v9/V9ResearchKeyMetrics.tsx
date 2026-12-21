import { MetricGlossary } from '@/components/shared/MetricGlossary';
import { overviewMetricGap } from '@/lib/research/overview-metric-gap';
import type { ResearchInstrument } from '@/lib/research/instrument-classification';
import { formatResearchPrice } from '@/lib/research/price-format';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import researchStyles from './v9-research.module.css';

export function V9ResearchKeyMetrics({ snapshot, instrument }: { readonly snapshot: ResearchSnapshot; readonly instrument: ResearchInstrument }) {
    if (instrument !== 'EQUITY') {
        const { technicals, quote } = snapshot;
        const marketMetrics = [
            ['low52Week', '52-week closing low', formatResearchPrice(technicals.low52Week, quote.currency), 'Up to 252 available closes'],
            ['high52Week', '52-week closing high', formatResearchPrice(technicals.high52Week, quote.currency), 'Up to 252 available closes'],
            ['averageVolume20', '20-session average volume', technicals.averageVolume20?.toLocaleString() ?? 'Unavailable', 'Reported trading volume'],
        ];
        return <div className={researchStyles.metrics}>
            {marketMetrics.map(([id, label, value, context]) => <div key={id} data-metric={id}>
                <small>{label}</small><strong>{value}</strong><span>{context}</span>
            </div>)}
        </div>;
    }
    const { fundamentals, valuation } = snapshot;
    const tiles = [
        { id: 'priceEarnings', label: 'P/E Ratio', glossary: { metric: 'pe' }, value: valuation.priceEarnings, precision: 1, unit: '×', context: valuation.reportingPeriod ?? 'Reported' },
        { id: 'freeCashFlowYieldPercent', label: 'FCF Yield', glossary: { metric: 'fcf-yield' }, value: valuation.freeCashFlowYieldPercent, precision: 2, unit: '%', context: 'Annual cash flow' },
        { id: 'operatingMarginPercent', label: 'Operating Margin', glossary: { term: 'operating-margin' }, value: fundamentals.operatingMarginPercent, precision: 1, unit: '%', context: fundamentals.reportingPeriod ?? 'Latest fiscal' },
        { id: 'revenueGrowthPercent', label: 'Revenue Growth', glossary: { term: 'revenue-growth' }, value: fundamentals.revenueGrowthPercent, precision: 1, unit: '%', context: 'Year over year' },
    ] as const;

    return <div className={researchStyles.metrics}>
        {tiles.map(({ id, label, glossary, value, precision, unit, context }) => {
            const gap = overviewMetricGap(snapshot, id);
            const display = typeof value === 'number' ? `${id === 'revenueGrowthPercent' && value >= 0 ? '+' : ''}${value.toFixed(precision)}${unit}` : '';
            const reading = gap ? (gap.status === 'not-applicable' ? 'Not applicable' : 'Unavailable') : display;
            const isValuation = id === 'priceEarnings' || id === 'freeCashFlowYieldPercent';
            const period = gap ? gap.reportingPeriod : isValuation ? valuation.reportingPeriod : fundamentals.reportingPeriod;
            const researchReading = id === 'revenueGrowthPercent' ? undefined : {
                market: snapshot.market, ticker: snapshot.symbol, reading,
                ...(period && { reported: period }),
                ...(isValuation && snapshot.quote.observedAt && { observed: snapshot.quote.observedAt }),
            };
            return <div key={id} data-metric={id} data-signal-metric={!gap && display ? id : undefined}>
                <small><MetricGlossary {...glossary} researchReading={researchReading}>{label}</MetricGlossary></small>
                <strong>{reading}</strong>
                {gap ? <>
                    <span>{gap.reason}</span>
                    {gap.context && <span>{gap.context}</span>}
                </> : <span>{context}</span>}
            </div>;
        })}
    </div>;
}
