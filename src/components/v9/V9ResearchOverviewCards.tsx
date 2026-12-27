'use client';

import { useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import type { ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import {
    annualMarginComparison,
    annualMarginSeries,
    annualShareSeries,
    balanceGapDetail,
    balanceSheetCushion,
    cashDebtDisplay,
    compactFinancialAmount,
    compactShareCount,
    entryGuardrailDistances,
    financialPercentage,
    positionPlanPriceContext,
} from '@/lib/research/financial-display';
import { overviewMetricGap } from '@/lib/research/overview-metric-gap';
import { V9SegmentedPill } from './V9Primitives';
import styles from './v9-workspace.module.css';
import researchStyles from './v9-research.module.css';

type FinancialsMode = 'revenue' | 'margins' | 'cushion';

const FINANCIALS_MODE_OPTIONS: readonly { readonly value: FinancialsMode; readonly label: string }[] = [
    { value: 'revenue', label: 'Revenue & FCF' },
    { value: 'margins', label: 'Margins %' },
    { value: 'cushion', label: 'Cushion & Shares' },
];

const isPositive = (value: number | null | undefined): value is number =>
    typeof value === 'number' && Number.isFinite(value) && value > 0;

function AnnualBars({ mode, columns, rows }: {
    readonly mode: FinancialsMode;
    readonly columns: readonly string[];
    readonly rows: readonly {
        period: string;
        values: readonly (number | null)[];
        display: readonly string[];
        change?: number | null;
    }[];
}) {
    const [selected, setSelected] = useState<string>();
    const [hovered, setHovered] = useState<string>();
    const active = rows.find(row => row.period === (hovered ?? selected))
        ?? rows.reduce((latest, row) => row.period > latest.period ? row : latest);
    const magnitude = (value: number) => mode === 'margins' ? Math.abs(value) : Math.max(0, value);
    const max = Math.max(1, ...rows.flatMap(row => row.values.map(value => magnitude(value ?? 0))));
    const scale = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
    const negativeMargins = mode === 'margins' && rows.some(row => row.values.some(value => value !== null && value < 0));
    return <>
        <div className={styles.finReading} aria-hidden="true">
            <strong>FY {active.period.slice(0, 4)}</strong>
            {active.display.map((value, i) => <span key={columns[i]}>
                {mode === 'cushion' ? i === 1 && 'YoY ' : <i data-series={i === 0 ? 'primary' : mode} />}
                {value}
            </span>)}
        </div>
        <div className={researchStyles.financialPlot} data-mode={mode} onPointerLeave={() => setHovered(undefined)}>
            {rows.map(({ period, values, display, change }) => (
                <button type="button" key={period} className={styles.finCol}
                    aria-label={`${period}. ${columns.map((name, i) => `${name} ${display[i]}`).join(', ')}`}
                    aria-pressed={active.period === period}
                    onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(period); }}
                    onFocus={() => { setHovered(undefined); setSelected(period); }}
                    onClick={() => setSelected(period)}>
                    <span className={styles.finPair} aria-hidden="true">
                        {values.map((value, i) => <span key={columns[i]}
                            data-series={i === 0 ? 'primary' : mode}
                            data-negative={value !== null && value < 0 || undefined}
                            style={{ height: `${magnitude(value ?? 0) / max * 100}%` }} />)}
                    </span>
                    <small>{period.slice(0, 4)}</small>
                    {mode === 'margins' && <span className={styles.finSubValue}>
                        {values[1] !== null ? display[1] : display[0]}
                    </span>}
                    {mode === 'cushion' && <span className={styles.shareDelta}
                        data-tone={change == null || change === 0 ? 'neutral' : change < 0 ? 'up' : 'down'}>
                        {change == null ? '—' : `${change >= 0 ? '+' : ''}${change.toFixed(1)}%`}
                    </span>}
                </button>
            ))}
            <div className={styles.finAxis} aria-hidden="true">
                {[max, max / 2, 0].map(v => <span key={v}>{scale.format(v)}{mode === 'margins' && '%'}</span>)}
            </div>
        </div>
        {negativeMargins && <p className={styles.finNote}>Bar height shows magnitude. Red marks negative margins.</p>}
        <details className={styles.finChartData}>
            <summary>View chart data</summary>
            <table>
                <caption>Annual financials chart data</caption>
                <thead>
                    <tr><th scope="col">Fiscal period</th>{columns.map(column => <th scope="col" key={column}>{column}</th>)}</tr>
                </thead>
                <tbody>
                    {rows.map(({ period, display: values }) => (
                        <tr key={period}>
                            <th scope="row">{period}</th>
                            {columns.map((column, index) => <td key={column}>{values[index]}</td>)}
                        </tr>
                    ))}
                </tbody>
            </table>
        </details>
    </>;
}

export function V9AnnualFinancialsCard({
    snapshot,
    financialsHref,
    fmtCompact,
    backToSummary,
}: {
    readonly snapshot: ResearchSnapshot;
    readonly financialsHref: string;
    readonly fmtCompact: (value: number | null, currency?: string | null) => string;
    readonly backToSummary?: ReactNode;
}) {
    const [mode, setMode] = useState<FinancialsMode>('revenue');
    const fundamentals = snapshot.fundamentals;
    const sourceLabel = fundamentals.source ?? 'Provider statements';

    const annuals = useMemo(() => (fundamentals.history ?? []).slice(-5), [fundamentals.history]);
    const hasNegativeFcf = useMemo(
        () => annuals.some(a => a.freeCashFlow !== null && a.freeCashFlow < 0),
        [annuals],
    );

    const grossSeries = useMemo(() => annualMarginSeries(fundamentals, 'grossMarginPercent'), [fundamentals]);
    const opSeries = useMemo(() => annualMarginSeries(fundamentals, 'operatingMarginPercent'), [fundamentals]);
    const grossComp = useMemo(() => annualMarginComparison(fundamentals, 'grossMarginPercent'), [fundamentals]);
    const opComp = useMemo(() => annualMarginComparison(fundamentals, 'operatingMarginPercent'), [fundamentals]);

    const marginPeriods = useMemo(() => {
        const map = new Map<string, { reportingPeriod: string; gross: number | null; operating: number | null }>();
        for (const pt of grossSeries?.points ?? []) {
            map.set(pt.reportingPeriod, { reportingPeriod: pt.reportingPeriod, gross: pt.value, operating: null });
        }
        for (const pt of opSeries?.points ?? []) {
            const existing = map.get(pt.reportingPeriod);
            if (existing) existing.operating = pt.value;
            else map.set(pt.reportingPeriod, { reportingPeriod: pt.reportingPeriod, gross: null, operating: pt.value });
        }
        return [...map.values()]
            .sort((a, b) => Date.parse(a.reportingPeriod) - Date.parse(b.reportingPeriod))
            .slice(-5);
    }, [grossSeries, opSeries]);

    const cushion = useMemo(() => balanceSheetCushion(fundamentals), [fundamentals]);
    const shareSeries = useMemo(() => annualShareSeries(fundamentals, snapshot.chart), [fundamentals, snapshot.chart]);
    const sharePoints = useMemo(() => (shareSeries?.points ?? []).slice(-5), [shareSeries]);

    const subtitle = mode === 'revenue'
        ? `Revenue vs Free Cash Flow (${sourceLabel})`
        : mode === 'margins'
            ? `Gross & Operating Margins (${sourceLabel})`
            : `Balance Sheet Cushion & Share Count (${sourceLabel})`;

    const hasLatestMargins = fundamentals.grossMarginPercent !== null || fundamentals.operatingMarginPercent !== null;

    return (
        <section id={backToSummary ? 'v10-annual-financials' : undefined} tabIndex={backToSummary ? -1 : undefined}
            className={`${styles.card} ${researchStyles.financialSummary}`} aria-label="Annual financials" data-testid="v9-annual-financials">
            <div className={styles.sectionHead}>
                <div>
                    <h2>Annual Financials</h2>
                    <p>{subtitle}</p>
                </div>
                <div className={styles.finHeadActions}>
                    <div data-testid="v9-annual-financials-modes">
                        <V9SegmentedPill
                            ariaLabel="Annual financials view"
                            size="sm"
                            value={mode}
                            options={FINANCIALS_MODE_OPTIONS}
                            onChange={setMode}
                        />
                    </div>
                    <Link className={styles.textLink} href={financialsHref}>Financials &amp; valuation →</Link>
                </div>
            </div>
            {backToSummary}

            {mode === 'revenue' && (
                annuals.length > 0 ? (
                    <>
                        <div className={styles.finLegend}>
                            <span><i className={styles.finSwatchRev} aria-hidden="true" />Revenue</span>
                            <span><i className={styles.finSwatchFcf} aria-hidden="true" />Free Cash Flow</span>
                        </div>
                        <AnnualBars
                            mode="revenue"
                            columns={['Revenue', 'Free cash flow']}
                            rows={annuals.map(period => ({
                                period: period.reportingPeriod,
                                values: [period.annualRevenue, period.freeCashFlow],
                                display: [fmtCompact(period.annualRevenue, period.currency), fmtCompact(period.freeCashFlow, period.currency)],
                            }))}
                        />
                        {hasNegativeFcf && (
                            <p className={styles.finNote}>
                                Negative free cash flow years are floored at the baseline; check exact values in Financials &amp; valuation.
                            </p>
                        )}
                    </>
                ) : (
                    <p className={styles.finEmpty}>
                        Multi-year financial history was not returned for this listing.
                    </p>
                )
            )}

            {mode === 'margins' && (
                marginPeriods.length > 0 ? (
                    <>
                        <div className={styles.finLegendRow}>
                            <div className={styles.finLegend}>
                                {grossSeries && <span><i className={styles.finSwatchGross} aria-hidden="true" />Gross Margin %</span>}
                                {opSeries && <span><i className={styles.finSwatchOp} aria-hidden="true" />Operating Margin %</span>}
                            </div>
                            <div className={styles.finDeltaBadges}>
                                {grossComp && (
                                    <span
                                        className={styles.toneBadge}
                                        data-tone={grossComp.deltaPercentagePoints > 0 ? 'up' : grossComp.deltaPercentagePoints < 0 ? 'down' : 'neutral'}
                                    >
                                        Gross {grossComp.deltaPercentagePoints >= 0 ? '+' : ''}{grossComp.deltaPercentagePoints.toFixed(1)} pp YoY
                                    </span>
                                )}
                                {opComp && (
                                    <span
                                        className={styles.toneBadge}
                                        data-tone={opComp.deltaPercentagePoints > 0 ? 'up' : opComp.deltaPercentagePoints < 0 ? 'down' : 'neutral'}
                                    >
                                        Operating {opComp.deltaPercentagePoints >= 0 ? '+' : ''}{opComp.deltaPercentagePoints.toFixed(1)} pp YoY
                                    </span>
                                )}
                            </div>
                        </div>
                        <AnnualBars
                            mode="margins"
                            columns={['Gross margin', 'Operating margin']}
                            rows={marginPeriods.map(period => ({
                                period: period.reportingPeriod,
                                values: [period.gross, period.operating],
                                display: [financialPercentage(period.gross), financialPercentage(period.operating)],
                            }))}
                        />
                    </>
                ) : hasLatestMargins ? (
                    <div className={styles.finFallbackGrid}>
                        {([
                            ['grossMarginPercent', 'Latest Gross Margin'],
                            ['operatingMarginPercent', 'Latest Operating Margin'],
                        ] as const).map(([metric, label]) => {
                            const gap = overviewMetricGap(snapshot, metric);
                            return <div className={styles.finFallbackTile} key={metric}>
                                <small>{label}</small>
                                <strong>{gap?.status === 'not-applicable' ? 'Not applicable' : financialPercentage(fundamentals[metric])}</strong>
                                {gap && <small>{gap.reason}{gap.context && ` ${gap.context}`}</small>}
                            </div>;
                        })}
                        <p className={styles.finNote}>
                            Comparable multi-year margin history was not supplied for this listing.
                        </p>
                    </div>
                ) : (
                    <p className={styles.finEmpty}>
                        Comparable multi-year margin history was not supplied for this listing.
                    </p>
                )
            )}

            {mode === 'cushion' && (
                <div className={styles.cushionGrid}>
                    <div className={styles.cushionPanel}>
                        <div className={styles.cushionHead}>
                            <strong>Balance-sheet cushion</strong>
                            {cushion && (() => {
                                const net = cashDebtDisplay(cushion.netCash, cushion.currency);
                                const tone = cushion.posture === 'net-cash' ? 'up' : cushion.posture === 'net-debt' ? 'down' : 'neutral';
                                return (
                                    <span className={styles.toneBadge} data-tone={tone}>
                                        {net.label}: {net.amount}
                                    </span>
                                );
                            })()}
                        </div>
                        {cushion ? (
                            <div className={styles.cushionRows}>
                                <small>Reported {cushion.reportingPeriod}</small>
                                <div className={styles.cushionRow}>
                                    <div>
                                        <span>Cash &amp; equivalents</span>
                                        <b>{compactFinancialAmount(cushion.cash, cushion.currency)}</b>
                                    </div>
                                    <div className={styles.cushionTrack}>
                                        <span className={styles.cushionFillCash} style={{ width: `${cushion.cashWidthPercent}%` }} />
                                    </div>
                                </div>
                                <div className={styles.cushionRow}>
                                    <div>
                                        <span>Total debt</span>
                                        <b>{compactFinancialAmount(cushion.debt, cushion.currency)}</b>
                                    </div>
                                    <div className={styles.cushionTrack}>
                                        <span className={styles.cushionFillDebt} style={{ width: `${cushion.debtWidthPercent}%` }} />
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <p className={styles.finEmpty}>
                                Net cash unavailable. {balanceGapDetail(fundamentals)}
                            </p>
                        )}
                    </div>

                    <div className={styles.cushionPanel}>
                        <div className={styles.cushionHead}>
                            <strong>{shareSeries ? shareSeries.shareBasisLabel : 'Share count trend'}</strong>
                            {shareSeries && shareSeries.cumulativeChangePercent !== null && (
                                <span
                                    className={styles.toneBadge}
                                    data-tone={shareSeries.posture === 'buyback' ? 'up' : shareSeries.posture === 'dilution' ? 'down' : 'neutral'}
                                >
                                    {shareSeries.cumulativeChangePercent >= 0 ? '+' : ''}
                                    {shareSeries.cumulativeChangePercent.toFixed(2)}% ({shareSeries.startPeriod.slice(0, 4)}–{shareSeries.endPeriod.slice(0, 4)})
                                </span>
                            )}
                        </div>
                        {shareSeries && sharePoints.length > 0 ? (
                            <AnnualBars
                                mode="cushion"
                                columns={[shareSeries.shareBasisLabel, 'Annual change']}
                                rows={sharePoints.map(point => ({
                                    period: point.reportingPeriod,
                                    values: [point.shares],
                                    display: [compactShareCount(point.shares), financialPercentage(point.shareChangePercent)],
                                    change: point.shareChangePercent,
                                }))}
                            />
                        ) : (
                            <p className={styles.finEmpty}>
                                Comparable multi-year share counts were not supplied.
                            </p>
                        )}
                    </div>
                </div>
            )}
        </section>
    );
}

const PIN_TONE: Record<'invalidation' | 'entry' | 'cost' | 'current', string> = {
    invalidation: 'down',
    entry: 'brand',
    cost: 'neutral',
    current: 'ink',
};

type EntrySelection =
    | { readonly key: string; readonly kind: 'example' }
    | { readonly key: string; readonly kind: 'temporary'; readonly value: number };

export function V9EntryGuardrailCard({
    snapshot,
    ownerRecord,
    reviewHref,
    fmtPrice,
}: {
    readonly snapshot: ResearchSnapshot;
    readonly ownerRecord: ResearchRecord | null;
    readonly reviewHref: string;
    readonly fmtPrice: (value: number | null, currency?: string | null) => string;
}) {
    const livePrice = snapshot.quote.price;
    const low52 = snapshot.technicals.low52Week;
    const high52 = snapshot.technicals.high52Week;

    const planContext = useMemo(
        () => positionPlanPriceContext(ownerRecord?.positionPlan, snapshot.quote, snapshot.technicals),
        [ownerRecord?.positionPlan, snapshot.quote, snapshot.technicals],
    );

    const has52Range = isPositive(low52) && isPositive(high52) && (high52 ?? 0) > (low52 ?? 0);
    const selectionKey = `${snapshot.market}:${snapshot.symbol}`;
    const [selection, setSelection] = useState<EntrySelection | null>(null);
    const sliderRef = useRef<HTMLInputElement>(null);

    if (!isPositive(livePrice) || (!has52Range && !planContext)) {
        return null;
    }

    const planHasPrices = Boolean(
        ownerRecord && (
            ownerRecord.positionPlan.plannedEntryPrice !== null
            || ownerRecord.positionPlan.averageCost !== null
            || ownerRecord.positionPlan.invalidationPrice !== null
        ),
    );
    const currencyMismatch = planHasPrices && !planContext;

    const minCandidates = [has52Range ? low52 : null, planContext?.scaleLow].filter(isPositive);
    const maxCandidates = [has52Range ? high52 : null, planContext?.scaleHigh].filter(isPositive);
    const sliderMin = Math.max(0.01, Math.floor(Math.min(...minCandidates) * 100) / 100);
    const sliderMax = Math.max(sliderMin + 0.01, Math.ceil(Math.max(...maxCandidates) * 100) / 100);
    const sliderStep = sliderMax - sliderMin >= 1000 ? 1 : 0.01;

    const savedEntry = planContext && isPositive(ownerRecord?.positionPlan.plannedEntryPrice)
        ? ownerRecord!.positionPlan.plannedEntryPrice!
        : null;
    const savedInvalidation = planContext && isPositive(ownerRecord?.positionPlan.invalidationPrice)
        ? ownerRecord!.positionPlan.invalidationPrice!
        : null;
    const savedCost = planContext && isPositive(ownerRecord?.positionPlan.averageCost)
        ? ownerRecord!.positionPlan.averageCost!
        : null;

    const currentSelection = selection?.key === selectionKey ? selection : null;
    const exampleBase = Number((livePrice * 0.9).toFixed(2));
    const exampleMin = has52Range ? Math.max(sliderMin, low52) : sliderMin;
    const exampleMax = has52Range ? Math.max(exampleMin, high52) : sliderMax;
    const exampleTarget = Math.max(exampleMin, Math.min(exampleMax, exampleBase));
    const activeTarget = currentSelection?.kind === 'temporary'
        ? Math.max(sliderMin, Math.min(sliderMax, currentSelection.value))
        : currentSelection?.kind === 'example' ? exampleTarget : savedEntry;

    const { quoteToTargetPercent: gapPct, targetToEntryPercent: vsEntryPct,
        invalidationBufferPercent: stopBufferPct, targetToCostPercent: vsCostPct } =
        entryGuardrailDistances(activeTarget, livePrice, savedEntry, savedInvalidation, savedCost);

    const pinSpan = sliderMax - sliderMin || 1;
    const trackPins = planContext
        ? planContext.markers
            .filter((marker): marker is typeof marker & { id: 'invalidation' | 'entry' | 'cost' | 'current' } =>
                marker.id === 'invalidation' || marker.id === 'entry' || marker.id === 'cost' || marker.id === 'current')
            .map(marker => ({
                ...marker,
                leftPercent: Math.max(2, Math.min(98, ((marker.price - sliderMin) / pinSpan) * 100)),
                tone: PIN_TONE[marker.id],
            }))
        : [];

    let targetLabel = 'No target selected';
    let subtitle = null;
    if (currentSelection?.kind === 'temporary') {
        targetLabel = 'Temporary entry target';
        subtitle = 'Exploring · not saved';
    } else if (currentSelection?.kind === 'example') {
        targetLabel = 'Example entry target';
        subtitle = 'Starts 10% below the current quote.';
        if (exampleTarget !== exampleBase) {
            subtitle = `Starts 10% below the current quote, limited to the ${has52Range ? '52-week' : 'slider'} range.`;
        }
    } else if (savedEntry !== null) {
        targetLabel = 'Saved entry target';
        subtitle = 'From your saved position plan. Slider changes are temporary.';
    }

    const targetZone = ownerRecord?.targetBuyZone?.trim() || null;

    return (
        <section className={styles.card} aria-label="Target entry guardrail" data-testid="v9-entry-guardrail">
            <div className={styles.sectionHead}>
                <div>
                    <h2>Target Entry Guardrail</h2>
                    {subtitle && <p>{subtitle}</p>}
                </div>
                {gapPct !== null && (
                    <span className={styles.toneBadge} data-tone={gapPct <= 0 ? 'up' : 'neutral'}>
                        {gapPct >= 0 ? `${gapPct.toFixed(1)}% above` : `${Math.abs(gapPct).toFixed(1)}% below`} target
                    </span>
                )}
            </div>

            <div className={styles.guardrailTargetRow}>
                <span>{targetLabel}</span>
                {activeTarget !== null && <strong>{fmtPrice(activeTarget, snapshot.quote.currency)}</strong>}
            </div>

            {savedEntry === null && (
                <div className={styles.guardrailActions}>
                    <button
                        type="button"
                        className={styles.ghostBtn}
                        onClick={() => setSelection(currentSelection ? null : { key: selectionKey, kind: 'example' })}
                    >
                        {currentSelection ? 'Clear target' : 'Show example'}
                    </button>
                </div>
            )}

            {trackPins.length > 0 && (
                <div className={styles.guardrailPins} data-testid="v9-guardrail-pins" aria-label="Saved position plan markers">
                    {trackPins.map(pin => (
                        <span
                            key={pin.id}
                            className={styles.guardrailPin}
                            data-pin={pin.id}
                            data-tone={pin.tone}
                            style={{ left: `${pin.leftPercent.toFixed(2)}%` }}
                            title={`${pin.label}: ${fmtPrice(pin.price, snapshot.quote.currency)}`}
                        />
                    ))}
                </div>
            )}

            {activeTarget !== null && (
                <input
                    ref={sliderRef}
                    type="range"
                    className={styles.guardrailSlider}
                    min={sliderMin}
                    max={sliderMax}
                    step={sliderStep}
                    value={Math.max(sliderMin, Math.min(sliderMax, activeTarget))}
                    onChange={event => setSelection({ key: selectionKey, kind: 'temporary', value: Number(event.target.value) })}
                    aria-label="Target entry price"
                    aria-valuetext={`${targetLabel}, ${fmtPrice(activeTarget, snapshot.quote.currency)}`}
                />
            )}

            <div className={styles.guardrailRange}>
                <span>{has52Range ? `52W Low ${fmtPrice(low52, snapshot.quote.currency)}` : `Min ${fmtPrice(sliderMin, snapshot.quote.currency)}`}</span>
                <span>Now {fmtPrice(livePrice, snapshot.quote.currency)}</span>
                <span>{has52Range ? `52W High ${fmtPrice(high52, snapshot.quote.currency)}` : `Max ${fmtPrice(sliderMax, snapshot.quote.currency)}`}</span>
            </div>

            {trackPins.length > 0 && (
                <div className={styles.guardrailLegend}>
                    {trackPins.map(pin => (
                        <span key={pin.id} className={styles.guardrailLegendItem} data-tone={pin.tone}>
                            <i aria-hidden="true" />
                            <span>{pin.label}: <b>{fmtPrice(pin.price, snapshot.quote.currency)}</b></span>
                        </span>
                    ))}
                </div>
            )}

            {(vsEntryPct !== null || stopBufferPct !== null || vsCostPct !== null) && (
                <div className={styles.guardrailDistances} data-testid="v9-guardrail-distances">
                    {vsEntryPct !== null && (
                        <span>
                            vs. Saved entry: <b>{vsEntryPct >= 0 ? '+' : ''}{vsEntryPct.toFixed(1)}%</b>
                        </span>
                    )}
                    {stopBufferPct !== null && (
                        <span>
                            Stop buffer: <b>{stopBufferPct >= 0 ? `${stopBufferPct.toFixed(1)}% above stop` : `${Math.abs(stopBufferPct).toFixed(1)}% below stop`}</b>
                        </span>
                    )}
                    {vsCostPct !== null && (
                        <span>
                            vs. Avg cost: <b>{vsCostPct >= 0 ? '+' : ''}{vsCostPct.toFixed(1)}%</b>
                        </span>
                    )}
                </div>
            )}

            {targetZone && (
                <p className={styles.guardrailNote}>
                    Saved target zone: <b>{targetZone}</b>
                </p>
            )}

            {currencyMismatch && (
                <p className={styles.v9Caution} data-testid="v9-guardrail-currency-mismatch">
                    Saved plan currency does not match quote currency — markers hidden.
                </p>
            )}

            {ownerRecord && (
                <div className={styles.guardrailActions}>
                    {savedEntry !== null && currentSelection && (
                        <button
                            type="button"
                            className={styles.ghostBtn}
                            onClick={() => {
                                setSelection(null);
                                sliderRef.current?.focus();
                            }}
                        >
                            Reset to saved plan
                        </button>
                    )}
                    <Link className={styles.textLink} href={reviewHref}>Edit plan →</Link>
                </div>
            )}
        </section>
    );
}
