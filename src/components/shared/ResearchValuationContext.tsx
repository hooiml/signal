'use client';

import { useEffect, useMemo, useState } from 'react';
import { financialPercentage, positionPlanPriceContext } from '@/lib/research/financial-display';
import { historicalValuationBand, historicalValuationWindow, type ValuationMetricKey, type ValuationWindow } from '@/lib/research/historical-valuation-window';
import { useV10 } from '@/components/v9/v9-navigation';
import { parseHistoricalValuationResponse } from '@/lib/research/historical-valuation-input';
import type {
    HistoricalValuationMetric,
    HistoricalValuationReport,
} from '@/lib/types/historical-valuation';
import type { ResearchMarket, ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import { date, number, price } from './research-connected-data';
import { MetricGlossary } from './MetricGlossary';
import type { LearnMetric } from '@/lib/learn/metric-links';
import base from './market.module.css';
import connected from './research-connected.module.css';
import { V8EmptyState } from './Primitives';

const historicalMetrics: readonly {
    readonly id: ValuationMetricKey;
    readonly label: string;
    readonly glossary?: LearnMetric;
    readonly suffix: string;
    readonly snapshotKey: 'priceEarnings' | 'priceSales' | 'freeCashFlowYieldPercent';
}[] = [
    { id: 'priceEarnings', label: 'P/E', glossary: 'pe', suffix: '×', snapshotKey: 'priceEarnings' },
    { id: 'priceSales', label: 'Price / sales', suffix: '×', snapshotKey: 'priceSales' },
    { id: 'freeCashFlowYield', label: 'FCF yield', glossary: 'fcf-yield', suffix: '%', snapshotKey: 'freeCashFlowYieldPercent' },
];

const signedPercent = (value: number | null): string =>
    value === null ? 'Unavailable' : `${value > 0 ? '+' : ''}${financialPercentage(value)}`;

const metricDisplay = (metric: HistoricalValuationMetric, suffix: string): string =>
    metric.value === null ? 'Unavailable' : `${number(metric.value, suffix)}`;

export function PositionPlanComparison({
    record,
    snapshot,
}: {
    readonly record: ResearchRecord;
    readonly snapshot: ResearchSnapshot | null;
}) {
    const context = useMemo(
        () => positionPlanPriceContext(record.positionPlan, snapshot?.quote, snapshot?.technicals),
        [record.positionPlan, snapshot?.quote, snapshot?.technicals],
    );
    if (!context) return null;
    return (
        <div className={connected.planComparison} data-testid="position-plan-comparison">
            <div className={connected.planComparisonHeader}>
                <span className={base.eyebrow}>Same-currency comparison · {context.currency}</span>
                <strong>Returned price vs your saved plan levels</strong>
                <p>Percentage distance is measured from the latest returned price ({price(context.currentPrice, context.currency)}). These are your saved thresholds, not fair-value targets.</p>
            </div>
            <div
                className={connected.planRuler}
                role="img"
                aria-label={`Price comparison ruler in ${context.currency}: ${context.markers.map(marker => `${marker.label} ${price(marker.price, context.currency)}`).join('; ')}`}
            >
                <div className={connected.planRulerTrack} aria-hidden="true">
                    {context.markers.map(marker => (
                        <span
                            key={marker.id}
                            className={connected.planRulerPin}
                            data-pin={marker.id}
                            style={{ left: `${marker.offsetPercent}%` }}
                            title={`${marker.label}: ${price(marker.price, context.currency)}`}
                        />
                    ))}
                </div>
                <div className={connected.planRulerScale} aria-hidden="true">
                    <span>{price(context.scaleLow, context.currency)}</span>
                    <span>{price(context.scaleHigh, context.currency)}</span>
                </div>
            </div>
            <ul className={connected.planMarkerLegend}>
                {context.markers.map(marker => (
                    <li key={marker.id} data-pin={marker.id}>
                        <span><i aria-hidden="true" />{marker.label}</span>
                        <b>{price(marker.price, context.currency)}</b>
                        <small>{marker.deltaFromCurrentPercent === null
                            ? (marker.id === 'current' ? 'Reference price' : '52-week bound')
                            : `${signedPercent(marker.deltaFromCurrentPercent)} vs current`}</small>
                    </li>
                ))}
            </ul>
        </div>
    );
}

export function HistoricalValuationV8({
    symbol,
    market,
    snapshot,
}: {
    readonly symbol: string;
    readonly market: ResearchMarket;
    readonly snapshot: ResearchSnapshot | null;
}) {
    const [open, setOpen] = useState(false);
    const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
    const [report, setReport] = useState<HistoricalValuationReport | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [retryKey, setRetryKey] = useState(0);
    const [metricKey, setMetricKey] = useState<ValuationMetricKey>('priceEarnings');
    const [years, setYears] = useState<ValuationWindow>('all');
    const v10 = useV10();
    const [receivedAt, setReceivedAt] = useState(0);

    useEffect(() => {
        setReport(null);
        setError(null);
        setState('idle');
    }, [symbol, market]);

    useEffect(() => {
        if (!open) return;
        const controller = new AbortController();
        const load = async () => {
            setState('loading');
            setError(null);
            try {
                const response = await fetch(
                    `/api/research/valuation-history/${encodeURIComponent(symbol)}?market=${market}`,
                    { signal: controller.signal },
                );
                const payload: unknown = await response.json();
                if (!response.ok) {
                    const msg = typeof payload === 'object' && payload !== null && !Array.isArray(payload) && 'error' in payload && typeof payload.error === 'string'
                        ? payload.error
                        : 'Historical valuation is unavailable.';
                    throw new Error(msg);
                }
                const parsed = parseHistoricalValuationResponse(payload);
                if (parsed.symbol !== symbol || parsed.market !== market) {
                    throw new Error('Returned historical valuation did not match the selected security.');
                }
                if (controller.signal.aborted) return;
                setReceivedAt(Date.now());
                setReport(parsed);
                setState('ready');
            } catch (caught) {
                if (caught instanceof DOMException && caught.name === 'AbortError') return;
                setError(caught instanceof Error ? caught.message : 'Historical valuation is unavailable.');
                setState('error');
            }
        };
        void load();
        return () => controller.abort();
    }, [open, retryKey, symbol, market]);

    const selectedMetric = historicalMetrics.find(item => item.id === metricKey) ?? historicalMetrics[0];
    const comparison = useMemo(() => report && historicalValuationWindow(report, metricKey, years), [report, metricKey, years]);
    const { chronological = [], stats } = comparison ?? {};
    const band = v10 && report?.symbol === symbol && report.market === market && comparison
        ? historicalValuationBand(report, comparison.filings, metricKey, receivedAt) : null;
    const currentMultiple = snapshot?.valuation[selectedMetric.snapshotKey] ?? null;
    const missingPeriodFacts = report?.observations.length === 0 && report.capabilities.periodCorrectFundamentals.status === 'unavailable';
    const emptyWindowMessage = missingPeriodFacts
        ? 'Filing-aligned valuation needs period-correct filing facts, which this response does not supply.'
        : 'No retained filings fall within this window. Inspect coverage and source details.';

    return (
        <details
            className={connected.evidence}
            data-testid="v8-historical-valuation"
            onToggle={event => setOpen(event.currentTarget.open)}
        >
            <summary>Compare with filing-aligned historical valuation {market === 'MY' ? '(US SEC 10-K boundary)' : '(SEC 10-K)'}</summary>
            <div className={connected.historicalValuation}>
                {state === 'loading' && <p role="status">Loading filing-aligned historical valuation observations…</p>}
                {state === 'error' && (
                    <div className={connected.warning} role="alert">
                        <p>{error}</p>
                        <button type="button" className={base.secondaryButton} onClick={() => setRetryKey(value => value + 1)}>Retry historical valuation</button>
                    </div>
                )}
                {state === 'ready' && report && comparison && (
                    <>
                        <details open={report.observations.length > 0}>
                        <summary>Coverage and source details</summary>
                        <p>Annual filing observations pair facts from one SEC 10-K accession with the first daily close strictly after its filed date. They are discrete historical observations, not continuous daily multiples or fair-value targets.</p>
                        <div className={connected.capabilityGrid}>
                            {([
                                ['Historical prices', report.capabilities.historicalPrices],
                                ['Period-correct fundamentals', report.capabilities.periodCorrectFundamentals],
                                ['Analyst revisions', report.capabilities.analystEstimateRevisions],
                            ] as const).map(([label, capability]) => (
                                <div key={label} className={connected.capabilityCard}>
                                    <div className={connected.capabilityTop}>
                                        <strong>{label}</strong>
                                        <span className={connected.assessmentBadge} data-state={capability.status}>{capability.status}</span>
                                    </div>
                                    <p>{capability.detail}</p>
                                </div>
                            ))}
                        </div>
                        {report.warnings.length > 0 && (
                            <div className={connected.warning} role="status">
                                <p>{report.warnings.join(' ')}</p>
                            </div>
                        )}
                        </details>
                        {market === 'MY' ? (
                            <V8EmptyState data-testid="v8-historical-valuation-empty" message={report.capabilities.periodCorrectFundamentals.detail} />
                        ) : (
                            <>
                                <div className={connected.historicalControls}>
                                    <fieldset className={base.segment}>
                                        <legend className={base.visuallyHidden}>Historical valuation metric</legend>
                                        {historicalMetrics.map(item => (
                                            <MetricGlossary
                                                key={item.id}
                                                metric={item.glossary}
                                                buttonProps={{ 'aria-pressed': metricKey === item.id, onClick: () => setMetricKey(item.id) }}
                                            >
                                                {item.label}
                                            </MetricGlossary>
                                        ))}
                                    </fieldset>
                                    <fieldset className={base.segment}>
                                        <legend className={base.visuallyHidden}>Filing date window</legend>
                                        {(['all', 3, 5] as const).map(window => (
                                            <button type="button" key={window} aria-pressed={years === window} onClick={() => setYears(window)}>
                                                {window === 'all' ? 'All retained' : `${window} years`}
                                            </button>
                                        ))}
                                    </fieldset>
                                </div>
                                <p>SEC filing dates {comparison.start ? `from ${date(comparison.start)}` : 'from earliest retained'} through {date(comparison.end)}, inclusive (report date, UTC).</p>
                                <p>{chronological.length} of {comparison.filings.length} {selectedMetric.label} filing observations calculable.
                                    {chronological.length > 0 && ` First usable filing: ${date(chronological[0].observation.filedAt)}. Last usable filing: ${date(chronological[chronological.length - 1].observation.filedAt)}.`}
                                </p>
                                <div className={connected.historicalSummaryStrip}>
                                    <div><span>Current snapshot <MetricGlossary metric={selectedMetric.glossary}>{selectedMetric.label}</MetricGlossary></span><strong>{number(currentMultiple, selectedMetric.suffix)}</strong></div>
                                    <div><span>Filing low</span><strong>{number(stats?.low ?? null, selectedMetric.suffix)}</strong></div>
                                    <div><span>Filing median</span><strong>{number(stats?.median ?? null, selectedMetric.suffix)}</strong></div>
                                    <div><span>Filing high</span><strong>{number(stats?.high ?? null, selectedMetric.suffix)}</strong></div>
                                </div>
                                {v10 && stats && (band ? <section className={connected.filingBand} aria-label="Original filing range">
                                    <strong>{selectedMetric.label} at the latest original filing · {number(band.latest, selectedMetric.suffix)}</strong>
                                    <div className={connected.filingScale} aria-hidden="true">
                                        <i style={{ left: `${band.medianPosition}%` }} />
                                        <b style={{ left: `${band.latestPosition}%` }} />
                                    </div>
                                    <div className={connected.filingLabels}>
                                        <span>Low {number(band.low, selectedMetric.suffix)}</span>
                                        <span>Median {number(band.median, selectedMetric.suffix)}</span>
                                        <span>High {number(band.high, selectedMetric.suffix)}</span>
                                    </div>
                                    <p>{band.count} consecutive original 10-K filings from {band.first.fiscalPeriodEnd} to {band.last.fiscalPeriodEnd}.
                                        The dot marks the {band.last.priceDate} close after the <a href={band.last.filingUrl} target="_blank" rel="noreferrer">{band.last.filedAt} filing</a>.
                                        The line marks the median. Amendments appear separately below.</p>
                                </section> : <p>A range needs three consecutive original 10-K filings with aligned USD prices, shares and {selectedMetric.label} inputs.</p>)}
                                {!stats && <V8EmptyState data-testid="v8-historical-valuation-empty" message={comparison.filings.length
                                    ? `None of the retained filings in this window has a usable ${selectedMetric.label}.`
                                    : emptyWindowMessage} />}
                                {chronological.length > 0 && stats && (
                                    <div
                                        className={connected.historicalBars}
                                        role="img"
                                        aria-label={`${selectedMetric.label} filing observations for ${symbol}: ${chronological.map(item => `${item.observation.fiscalPeriodEnd} ${number(item.value, selectedMetric.suffix)}`).join(', ')}`}
                                    >
                                        {chronological.map(({ observation, value }) => {
                                            const height = Math.max(14, Math.round(Math.abs(value) / stats.maxMag * 100));
                                            return (
                                                <div key={observation.id} className={connected.historicalBarCol}>
                                                    <span className={connected.historicalBarValue}>{number(value, selectedMetric.suffix)}</span>
                                                    <span className={connected.historicalBarTrack}>
                                                        <i
                                                            className={connected.historicalBarFill}
                                                            data-amended={observation.isAmendment ? 'true' : 'false'}
                                                            data-negative={value < 0 ? 'true' : 'false'}
                                                            style={{ height: `${height}%` }}
                                                        />
                                                    </span>
                                                    <small>{observation.fiscalPeriodEnd.slice(0, 4)}{observation.isAmendment ? '*' : ''}</small>
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                                {comparison.filings.length > 0 && <div className={connected.tableScroll} tabIndex={0} role="region" aria-label="Historical filing valuation observations">
                                    <table>
                                        <caption>Discrete post-filing observations · * indicates a 10-K/A amendment</caption>
                                        <thead>
                                            <tr>
                                                <th scope="col">Fiscal period</th>
                                                <th scope="col">Filed / form</th>
                                                <th scope="col">Post-filing close</th>
                                                <th scope="col"><MetricGlossary metric="pe" /></th>
                                                <th scope="col">Price / sales</th>
                                                <th scope="col"><MetricGlossary metric="fcf-yield" /></th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {comparison.filings.map(obs => (
                                                <tr key={obs.id}>
                                                    <th scope="row">{date(obs.fiscalPeriodEnd)}</th>
                                                    <td>
                                                        {date(obs.filedAt)} · <a className={base.textButton} href={obs.filingUrl} target="_blank" rel="noopener noreferrer">{obs.form} ↗</a>
                                                    </td>
                                                    <td>{obs.priceDate ? `${date(obs.priceDate)} · ${price(obs.price, obs.priceCurrency)}` : 'Unavailable'}</td>
                                                    <td title={obs.priceEarnings.unavailableReason ?? obs.priceEarnings.formula}>{metricDisplay(obs.priceEarnings, '×')}</td>
                                                    <td title={obs.priceSales.unavailableReason ?? obs.priceSales.formula}>{metricDisplay(obs.priceSales, '×')}</td>
                                                    <td title={obs.freeCashFlowYield.unavailableReason ?? obs.freeCashFlowYield.formula}>{metricDisplay(obs.freeCashFlowYield, '%')}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>}
                            </>
                        )}
                    </>
                )}
            </div>
        </details>
    );
}
