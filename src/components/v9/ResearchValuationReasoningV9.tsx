'use client';

import { formatResearchPrice } from '@/lib/research/price-format';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import { useEffect, useMemo, useState } from 'react';
import { OwnerAccessNotice } from '@/components/OwnerAccessNotice';
import { ownerAccessIssue, type OwnerAccessIssue } from '@/lib/owner-access-client';
import { normalizeResearchListingSymbol, researchListingKey } from '@/lib/research/listing-identity';
import type { ResearchMarket } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import {
    createResearchValuationPlan,
    discountRateSensitivity,
    evaluateResearchValuationPlan,
    epsReportingBases,
    parseResearchValuationPlan,
    researchValuationSensitivity,
    type EpsProvenance,
    type ResearchValuationPlan,
} from '@/lib/research/research-valuation-plan';
import { calculateResearchMemoryValuation } from '@/lib/research/research-memory-valuation';
import { useV10 } from './v9-navigation';
import { V1059ImpliedGrowth } from './V1059ImpliedGrowth';
import styles from './research-valuation-v9.module.css';

type Props = {
    readonly ticker: string;
    readonly market: ResearchMarket;
    readonly snapshot: ResearchSnapshot | null;
    /** Local-only exploration mode for guests or unsaved stocks (no owner API calls or saves). */
    readonly localOnly?: boolean;
};

type PlanState = { status: 'loading' | 'unavailable' | 'ready' } | { status: 'assignment'; legacyPlan: ResearchValuationPlan };

const inputNumber = (value: number | null) => (value !== null && Number.isFinite(value) ? value : '');
const axisNumber = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 15 });
const gapNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const assignmentRequiredCode = 'VALUATION_ASSIGNMENT_REQUIRED';

const responseFields = async (response: Response): Promise<{ code?: unknown; data?: unknown }> => {
    const payload: unknown = await response.json().catch(() => null);
    return typeof payload === 'object' && payload !== null && !Array.isArray(payload) ? payload : {};
};

const planForTicker = (data: unknown, ticker: string) => {
    const plan = parseResearchValuationPlan(data);
    if (plan.ticker !== ticker) throw new Error('Valuation assumptions did not match the selected stock.');
    return plan;
};

export const ResearchValuationReasoningV9 = (props: Props) => {
    const ticker = normalizeResearchListingSymbol(props.ticker);
    const key = `${researchListingKey(props.market, ticker)}:${props.localOnly ? 'local' : 'owner'}`;
    const snapshot = props.snapshot;
    const v10 = useV10();
    return <>
        {v10 && snapshot?.market === props.market && normalizeResearchListingSymbol(snapshot.symbol) === ticker
            && <V1059ImpliedGrowth key={`${key}:${snapshot.fetchedAt}`} snapshot={snapshot} />}
        <ListingValuationReasoning key={key} {...props} ticker={ticker} />
    </>;
};

function ListingValuationReasoning({ ticker, market, snapshot, localOnly = false }: Props) {
    const v10 = useV10();
    const endpoint = `/api/research/valuation-plan/${encodeURIComponent(ticker)}?market=${market}`;
    const listing = `${ticker} (${market})`;
    const [plan, setPlan] = useState<ResearchValuationPlan>(() => createResearchValuationPlan(ticker));
    const [planState, setPlanState] = useState<PlanState>({ status: localOnly ? 'ready' : 'loading' });
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [accessIssue, setAccessIssue] = useState<OwnerAccessIssue | null>(null);
    const [sensitivityCase, setSensitivityCase] = useState('base');
    const [sensitivityComparison, setSensitivityComparison] = useState<'case' | 'price'>('case');
    const [edited, setEdited] = useState(false);

    const retryLoad = () => {
        setPlanState({ status: 'loading' });
        setMessage(null);
        setAccessIssue(null);
        setLoadAttempt(attempt => attempt + 1);
    };

    useEffect(() => {
        if (localOnly) return;
        const controller = new AbortController();
        const load = async () => {
            try {
                const response = await fetch(endpoint, { cache: 'no-store', signal: controller.signal });
                const { code, data } = await responseFields(response);
                if (controller.signal.aborted) return;
                const issue = ownerAccessIssue(response.status, code);
                if (issue) {
                    setAccessIssue(issue);
                    setPlanState({ status: 'unavailable' });
                    return;
                }
                if (response.status === 409 && code === assignmentRequiredCode) {
                    setPlanState({ status: 'assignment', legacyPlan: planForTicker(data, ticker) });
                    return;
                }
                if (!response.ok) throw new Error('Valuation assumptions are unavailable.');
                setPlan(planForTicker(data, ticker));
                setPlanState({ status: 'ready' });
            } catch (error) {
                if (controller.signal.aborted) return;
                setMessage(error instanceof Error ? error.message : 'Valuation assumptions are unavailable.');
                setPlanState({ status: 'unavailable' });
            }
        };
        void load();
        return () => controller.abort();
    }, [endpoint, loadAttempt, localOnly, ticker]);

    const quote = snapshot?.market === market && normalizeResearchListingSymbol(snapshot.symbol) === ticker ? snapshot.quote : null;
    const quotePrice = quote?.price ?? null;
    const currency = quote?.currency ?? null;

    const evaluation = useMemo(() => {
        try {
            return { result: evaluateResearchValuationPlan(plan, quotePrice, currency), error: null as string | null };
        } catch (error) {
            return { result: null, error: error instanceof Error ? error.message : 'Check the valuation assumptions.' };
        }
    }, [plan, quotePrice, currency]);
    const result = evaluation.result;
    const marketPrice = result?.comparableMarketPrice ?? null;
    const epsCurrency = result?.plan.epsProvenance.currency ?? null;
    const selectedCase = v10 ? result?.scenarioResults.find(scenario => scenario.id === sensitivityCase) : undefined;
    const selectedInputs = selectedCase && result?.plan.scenarios.find(scenario => scenario.id === selectedCase.id);
    const selectedCalculation = selectedInputs ? calculateResearchMemoryValuation(selectedInputs) : null;
    const compareMarket = marketPrice !== null && sensitivityComparison === 'price';
    const sensitivityReference = compareMarket ? marketPrice : selectedCase?.presentValue ?? null;
    const sensitivity = researchValuationSensitivity(result, sensitivityCase);
    const rates = v10 ? discountRateSensitivity(result, sensitivityCase) : null;

    const rangePlot = useMemo(() => {
        if (!result || !result.scenarioResults.length) return null;
        const pvs = result.scenarioResults.map(item => item.presentValue).filter(val => Number.isFinite(val) && val > 0);
        if (!pvs.length) return null;
        const allVals = marketPrice && marketPrice > 0 ? [...pvs, marketPrice] : pvs;
        const minRaw = Math.min(...allVals);
        const maxRaw = Math.max(...allVals);
        const span = maxRaw - minRaw || Math.max(1, maxRaw * 0.2);
        const domainMin = Math.max(0, minRaw - span * 0.12);
        const domainMax = maxRaw + span * 0.12;
        const pctFor = (val: number) => Math.max(4, Math.min(96, ((val - domainMin) / (domainMax - domainMin || 1)) * 100));
        const lowPv = Math.min(...pvs);
        const highPv = Math.max(...pvs);
        return {
            leftPct: pctFor(lowPv),
            widthPct: Math.max(2, pctFor(highPv) - pctFor(lowPv)),
            marketPct: marketPrice && marketPrice > 0 ? pctFor(marketPrice) : null,
            points: result.scenarioResults.map(item => ({
                id: item.id,
                label: item.label,
                value: item.presentValue,
                pct: pctFor(item.presentValue),
            })),
        };
    }, [marketPrice, result]);

    const updateShared = (key: 'currentEps' | 'years' | 'annualDiscountRatePct', value: string) => {
        const number = value.trim() !== '' ? Number(value) : key === 'currentEps' ? null : NaN;
        const updatedAt = new Date().toISOString();
        setEdited(true);
        setPlan(current => ({
            ...current, [key]: number, updatedAt,
            epsProvenance: key === 'currentEps' ? { ...current.epsProvenance, capturedAt: updatedAt } : current.epsProvenance,
        }));
    };

    const updateProvenance = (change: Partial<EpsProvenance>) => {
        const updatedAt = new Date().toISOString();
        setEdited(true);
        setPlan(current => ({ ...current, updatedAt, epsProvenance: { ...current.epsProvenance, ...change, capturedAt: updatedAt } }));
    };

    const updateScenario = (id: string, key: 'epsCagrPct' | 'terminalPe', value: string) => {
        const number = value.trim() === '' ? NaN : Number(value);
        setEdited(true);
        setPlan((current) => ({
            ...current,
            scenarios: current.scenarios.map((scenario) => scenario.id === id ? { ...scenario, [key]: number } : scenario),
            updatedAt: new Date().toISOString(),
        }));
    };

    const save = async (assignLegacy = false) => {
        if (localOnly || saving || planState.status !== (assignLegacy ? 'assignment' : 'ready')) return;
        setSaving(true);
        setMessage(null);
        setAccessIssue(null);
        const failure = assignLegacy ? 'Could not assign saved assumptions. Reload valuation assumptions and try again.' : 'Could not save valuation assumptions.';
        try {
            const body = assignLegacy ? { assignLegacy: true } : parseResearchValuationPlan({ ...plan, assumptionsStatus: 'authored', updatedAt: new Date().toISOString() });
            const response = await fetch(endpoint, {
                method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
            });
            const { code, data } = await responseFields(response);
            const issue = ownerAccessIssue(response.status, code);
            if (issue) { setAccessIssue(issue); return; }
            if (response.status === 409 && code === assignmentRequiredCode) {
                setPlanState({ status: 'assignment', legacyPlan: planForTicker(data, ticker) });
                return;
            }
            if (!response.ok) throw new Error(failure);
            const savedPlan = planForTicker(data, ticker);
            setPlan(current => assignLegacy || current === plan ? savedPlan : { ...current, assumptionsStatus: savedPlan.assumptionsStatus });
            setPlanState({ status: 'ready' });
            setMessage(assignLegacy ? 'Valuation assumptions assigned.' : 'Valuation assumptions saved.');
        } catch (error) {
            setMessage(error instanceof Error ? error.message : failure);
        } finally {
            setSaving(false);
        }
    };

    if (planState.status === 'loading') return <section data-testid="valuation-reasoning-v9" aria-busy="true" className={styles.section}><p className={styles.status}>Loading valuation reasoning…</p></section>;
    if (planState.status === 'unavailable') return <section data-testid="valuation-reasoning-v9" className={styles.section}>
        <div className={styles.titleGroup}><h3>Valuation reasoning · {listing}</h3></div>
        {accessIssue ? <OwnerAccessNotice issue={accessIssue} resource="Saved valuation model" onRetry={retryLoad} /> : <>
            <p role="status" className={styles.status}>{message ?? 'Valuation assumptions could not be loaded.'}</p>
            <button type="button" onClick={retryLoad} className={styles.retryBtn}>Retry valuation assumptions</button>
        </>}
    </section>;

    if (planState.status === 'assignment') {
        const { legacyPlan } = planState;
        return <section data-testid="valuation-reasoning-v9" className={styles.section} aria-label={`Valuation reasoning for ${listing}`} aria-busy={saving}>
            <div className={styles.titleGroup}>
                <h3>Assign saved valuation assumptions</h3>
                <p>This saved plan for {ticker} has no market. Review its assumptions before assigning it to {listing}. To assign it to another listing, open that listing first.</p>
            </div>
            <dl className={styles.inputGrid}>
                <div className={styles.field}><dt>Current EPS</dt><dd>{legacyPlan.currentEps ?? 'Not entered'}</dd></div>
                <div className={styles.field}><dt>EPS source</dt><dd>{legacyPlan.epsProvenance.source ?? 'Source not recorded'}</dd></div>
                <div className={styles.field}><dt>Forecast years</dt><dd>{legacyPlan.years}</dd></div>
                <div className={styles.field}><dt>Discount rate</dt><dd>{legacyPlan.annualDiscountRatePct}%</dd></div>
                {legacyPlan.scenarios.map(scenario => <div className={styles.field} key={scenario.id}>
                    <dt>{scenario.label}</dt><dd>{scenario.epsCagrPct}% EPS growth · {scenario.terminalPe}× terminal P/E</dd>
                </div>)}
            </dl>
            <div className={styles.footerRow}>
                <button type="button" onClick={() => void save(true)} disabled={saving} className={styles.saveBtn}>{saving ? 'Assigning…' : `Assign to ${listing}`}</button>
                <button type="button" onClick={retryLoad} disabled={saving} className={styles.retryBtn}>Reload valuation assumptions</button>
            </div>
            {accessIssue && <OwnerAccessNotice issue={accessIssue} resource="Saved valuation model" />}
            {message && <p role="status" className={styles.status}>{message}</p>}
        </section>;
    }

    const caseControl = <label className={styles.field}>
        <span>Sensitivity case</span>
        <select className={styles.input} value={sensitivityCase} onChange={event => setSensitivityCase(event.target.value)}>
            {plan.scenarios.map(scenario => <option key={scenario.id} value={scenario.id}>{scenario.label}</option>)}
        </select>
    </label>;

    return (
        <section data-testid="valuation-reasoning-v9" className={styles.section} aria-label={`Valuation reasoning for ${listing}`}>
            {!localOnly && accessIssue && <OwnerAccessNotice issue={accessIssue} resource="Saved valuation model" preserveDraft saveLabel="Save assumptions" />}
            <div className={styles.header}>
                <div className={styles.titleGroup}>
                    <h3>{v10 ? 'Scenario assumptions and sensitivity' : "Valuation reasoning · What assumptions make today's price reasonable?"}</h3>
                    <p>{v10 ? 'Enter earnings per share and its reporting basis. Each case uses a different annual earnings growth rate and exit P/E over the same forecast and discount period.'
                        : 'This is an assumption model, not a fair-value oracle. Current EPS is explicit because Signal does not infer forward earnings from trailing P/E.'}</p>
                </div>
                <div className={styles.priceMeta}>
                    <span>Market price · {listing}</span>
                    <strong>{formatResearchPrice(quotePrice, currency)}</strong>
                    <span>Quote observed · {formatResearchTimestamp(quote?.observedAt)}</span>
                    <span>Quote retrieved · {formatResearchTimestamp(quote ? snapshot?.fetchedAt : null)}</span>
                </div>
            </div>

            <div className={styles.inputGrid}>
                <label className={styles.field}>
                    <span>Current EPS</span>
                    <input aria-label="Current EPS" type="number" step="any" inputMode="decimal" value={inputNumber(plan.currentEps)} onChange={(event) => updateShared('currentEps', event.target.value)} className={styles.input} placeholder="Enter evidence-backed EPS" />
                </label>
                <label className={styles.field}>
                    <span>EPS currency</span>
                    <input className={styles.input} value={plan.epsProvenance.currency ?? ''} maxLength={3} placeholder="e.g. MYR" onChange={event => updateProvenance({ currency: event.target.value || null })} />
                </label>
                <label className={styles.field}>
                    <span>EPS reporting basis</span>
                    <select className={styles.input} value={plan.epsProvenance.basis ?? ''} onChange={event => updateProvenance({ basis: epsReportingBases.find(basis => basis === event.target.value) ?? null })}>
                        <option value="">Select basis</option>
                        {epsReportingBases.map(basis => <option key={basis} value={basis}>{basis[0].toUpperCase() + basis.slice(1)}</option>)}
                    </select>
                </label>
                <label className={styles.field}>
                    <span>EPS period or forecast horizon</span>
                    <input className={styles.input} value={plan.epsProvenance.period ?? ''} maxLength={120} placeholder="e.g. FY 2025" onChange={event => updateProvenance({ period: event.target.value || null })} />
                </label>
                <label className={styles.field}>
                    <span>EPS source or reference</span>
                    <input className={styles.input} value={plan.epsProvenance.source ?? ''} maxLength={500} placeholder="Filing, estimate or reference" onChange={event => updateProvenance({ source: event.target.value || null })} />
                </label>
            </div>
            <p className={styles.status}>
                {!plan.epsProvenance.source?.trim() && <>Source not recorded · </>}
                EPS captured · {formatResearchTimestamp(plan.epsProvenance.capturedAt)}
            </p>
            <p className={styles.status}>{plan.assumptionsStatus === 'example'
                ? 'Forecast years, discount rate, growth rates and terminal multiples start as examples. Edit them or save to adopt them.'
                : 'Your valuation assumptions.'}
                {(edited || plan.assumptionsStatus === 'authored') && <> Plan edited · {formatResearchTimestamp(plan.updatedAt)}</>}
            </p>
            <div className={styles.inputGrid}>
                <label className={styles.field}>
                    <span>Forecast years</span>
                    <input aria-label="Forecast years" type="number" min="1" max="10" value={inputNumber(plan.years)} onChange={(event) => updateShared('years', event.target.value)} className={styles.input} />
                </label>
                <label className={styles.field}>
                    <span>Discount rate %</span>
                    <input aria-label="Discount rate percent" type="number" step="any" inputMode="decimal" value={inputNumber(plan.annualDiscountRatePct)} onChange={(event) => updateShared('annualDiscountRatePct', event.target.value)} className={styles.input} />
                </label>
            </div>

            {evaluation.error && <p role="alert" className={styles.error}>{evaluation.error} Adjust the assumptions before saving.</p>}
            {result?.comparisonIssue && <p className={styles.notice}>{result.comparisonIssue}</p>}

            {v10 && plan.currentEps === null && <p className={styles.notice}>Enter a sourced starting EPS to calculate scenario values.</p>}
            {plan.currentEps === null && !v10 ? (
                <p className={styles.notice}>Enter a current EPS supported by your source before scenario values are calculated. This prevents trailing P/E from being silently re-labeled as forward earnings evidence.</p>
            ) : (
                <>
                    {rangePlot && (
                        <div
                            className={styles.rangeVisual}
                            role="img"
                            aria-label={`Scenario value range from ${rangePlot.points.map(p => `${p.label} ${formatResearchPrice(p.value, epsCurrency)}`).join(', ')}${marketPrice ? `, compared with market price ${formatResearchPrice(marketPrice, currency)}` : ''}.`}
                        >
                            <div className={styles.rangeHead}>
                                <strong>Scenario present-value range{marketPrice !== null && ' vs. market price'}</strong>
                                <span>Discounted at {plan.annualDiscountRatePct}% over {plan.years}y</span>
                            </div>
                            <div className={styles.rangeTrackWrap}>
                                {rangePlot.marketPct !== null && (
                                    <span className={styles.rangePinLabel} data-pos="top" style={{ left: `${rangePlot.marketPct}%` }}>
                                        Market {formatResearchPrice(marketPrice, currency)}
                                    </span>
                                )}
                                <div className={styles.rangeTrack}>
                                    <span className={styles.rangeSpan} style={{ left: `${rangePlot.leftPct}%`, width: `${rangePlot.widthPct}%` }} />
                                    {rangePlot.points.map(pt => (
                                        <span key={pt.id} className={styles.rangePin} style={{ left: `${pt.pct}%` }} title={`${pt.label}: ${formatResearchPrice(pt.value, epsCurrency)}`} />
                                    ))}
                                    {rangePlot.marketPct !== null && (
                                        <span className={styles.rangePin} data-kind="market" style={{ left: `${rangePlot.marketPct}%` }} title={`Market price: ${formatResearchPrice(marketPrice, currency)}`} />
                                    )}
                                </div>
                                {rangePlot.points.map(pt => (
                                    <span key={pt.id} className={styles.rangePinLabel} data-pos="bottom" style={{ left: `${pt.pct}%` }}>
                                        {pt.label}
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}

                    {v10 && <h4 className={styles.caseHeading}>Compare Bear, Base and Bull</h4>}
                    <div className={styles.scenarioGrid}>
                        {plan.scenarios.map((scenario) => {
                            const evaluated = result?.scenarioResults.find((item) => item.id === scenario.id);
                            const gapTone = evaluated && evaluated.gapPct !== null ? (evaluated.gapPct >= 0 ? 'up' : 'down') : undefined;
                            return (
                                <article key={scenario.id} className={styles.scenarioCol}>
                                    <div className={styles.scenarioHead}>
                                        <strong>{scenario.label}</strong>
                                        <span className={styles.scenarioValue}>{evaluated ? formatResearchPrice(evaluated.presentValue, epsCurrency) : v10 ? 'Awaiting inputs' : '—'}</span>
                                    </div>
                                    <div className={styles.scenarioInputs}>
                                        <label className={styles.field}>
                                            <span>{v10 ? 'Annual EPS growth %' : 'EPS CAGR %'}</span>
                                            <input aria-label={`${scenario.label} EPS CAGR percent`} type="number" step="any" inputMode="decimal" value={inputNumber(scenario.epsCagrPct)} onChange={(event) => updateScenario(scenario.id, 'epsCagrPct', event.target.value)} className={styles.input} />
                                        </label>
                                        <label className={styles.field}>
                                            <span>{v10 ? 'Exit P/E' : 'Terminal P/E'}</span>
                                            <input aria-label={`${scenario.label} terminal PE`} type="number" step="any" inputMode="decimal" value={inputNumber(scenario.terminalPe)} onChange={(event) => updateScenario(scenario.id, 'terminalPe', event.target.value)} className={styles.input} />
                                        </label>
                                    </div>
                                    {evaluated && (
                                        <p className={styles.scenarioFoot}>
                                            Terminal EPS {evaluated.terminalEps.toFixed(2)}
                                            {evaluated.gapPct !== null && (
                                                <> · <span className={styles.scenarioGap} data-tone={gapTone}>scenario value {evaluated.gapPct >= 0 ? '+' : ''}{evaluated.gapPct.toFixed(1)}% vs market</span></>
                                            )}
                                        </p>
                                    )}
                                </article>
                            );
                        })}
                    </div>
                </>
            )}

            <section className={styles.sensitivity} aria-label="Valuation sensitivity">
                <div className={styles.header}>
                    <div className={styles.titleGroup}>
                        <h3>Valuation sensitivity</h3>
                        {sensitivity && <p>Present value per share with starting EPS {plan.currentEps}, a {plan.years}-year horizon and a {plan.annualDiscountRatePct}% discount rate. {v10
                            ? 'Each step changes annual EPS growth by 2 percentage points or the exit P/E by 2×.' : 'The center is the selected case.'}</p>}
                    </div>
                    {v10 ? <div className={styles.sensitivityControls}>
                        {caseControl}
                        {marketPrice !== null && <label className={styles.field}>
                            <span>Compare with</span>
                            <select className={styles.input} value={sensitivityComparison}
                                onChange={event => setSensitivityComparison(event.target.value === 'price' ? 'price' : 'case')}>
                                <option value="case">Selected case</option>
                                <option value="price">Market price</option>
                            </select>
                        </label>}
                    </div> : caseControl}
                </div>
                {sensitivity ? <>
                    <table className={styles.sensitivityTable} aria-label={`${sensitivity.label} valuation sensitivity`}>
                        {v10 && sensitivityReference !== null && <caption>
                            Difference vs {compareMarket ? 'market price' : `${sensitivity.label} case`} · {formatResearchPrice(sensitivityReference, epsCurrency)}
                        </caption>}
                        <thead><tr>
                            <th scope="col">EPS growth</th>
                            {sensitivity.terminalPes.map(pe => <th key={pe} scope="col">P/E {axisNumber.format(pe)}×</th>)}
                        </tr></thead>
                        <tbody>{sensitivity.rows.map((row, r) => <tr key={row.epsCagrPct}>
                            <th scope="row">{axisNumber.format(row.epsCagrPct)}%</th>
                            {row.values.map((value, c) => {
                                const center = r === 1 && c === 1;
                                const difference = v10 && sensitivityReference !== null && sensitivityReference > 0 && value !== null
                                    ? (value - sensitivityReference) / sensitivityReference * 100 : null;
                                return <td key={sensitivity.terminalPes[c]} className={center ? styles.centerValue : undefined}>
                                    {formatResearchPrice(value, epsCurrency)}
                                    {difference !== null && <small className={styles.cellDifference}>{gapNumber.format(difference)}%{center && ' · Selected case'}</small>}
                                </td>;
                            })}
                        </tr>)}</tbody>
                    </table>
                    {sensitivity.rows.some(row => row.values.includes(null)) && <p className={styles.status}>Unavailable cells fall outside the model’s growth or terminal P/E limits.</p>}
                    {v10 && (rates ? <div className={styles.calculation} aria-label="Discount rate sensitivity" role="group">
                        <strong>{sensitivity.label} case · Discount rate sensitivity</strong>
                        <p>Present value per share if only the discount rate changes by two percentage points.</p>
                        <div className={styles.scenarioGrid}>
                            {rates.map(({ annualDiscountRatePct, presentValue }, index) => <div key={index} className={styles.scenarioCol}>
                                <span>{axisNumber.format(annualDiscountRatePct)}%{index === 1 && ' · Selected'}</span>
                                <strong>{presentValue === null ? 'Outside 0–50% range' : formatResearchPrice(presentValue, epsCurrency)}</strong>
                            </div>)}
                        </div>
                    </div> : <p className={styles.status}>Enter the EPS currency to compare discount rates.</p>)}
                </> : <p className={styles.status}>Valuation sensitivity unavailable. Enter valid assumptions for the scenarios above.</p>}
                {v10 && <details className={styles.calculation}>
                    <summary>View calculation</summary>
                    <ol>
                        <li>Project earnings per share using starting EPS × (1 + annual growth rate)<sup>years</sup>.</li>
                        <li>Multiply projected EPS by exit P/E to get the share value at the end of the forecast.</li>
                        <li>Divide that value by (1 + annual discount rate)<sup>years</sup> to get present value per share.</li>
                    </ol>
                    {selectedInputs && selectedCalculation && <p><strong>{selectedInputs.label} case</strong> · Projected EPS {formatResearchPrice(selectedCalculation.terminalEps, epsCurrency)}
                        {' · '}Value at exit {formatResearchPrice(selectedCalculation.terminalValue, epsCurrency)}
                        {' · '}Present value {formatResearchPrice(selectedCalculation.presentValue, epsCurrency)}</p>}
                </details>}
            </section>

            <div className={styles.footerRow}>
                <div className={styles.impliedBlock}>
                    <strong>{!result || result.impliedEpsCagrPct === null ? 'Implied growth unavailable' : `Market-implied EPS CAGR: ${result.impliedEpsCagrPct.toFixed(1)}%`}</strong>
                    <p>Uses the Base terminal P/E, your forecast horizon and discount rate. Change those assumptions to see how sensitive the implied expectation is.</p>
                </div>
                {localOnly ? (
                    <span className={styles.localTag}>Exploring · not saved</span>
                ) : (
                    <button type="button" onClick={() => void save()} disabled={saving || Boolean(evaluation.error)} className={styles.saveBtn}>{saving ? 'Saving…' : 'Save assumptions'}</button>
                )}
            </div>
            {message && <p role="status" className={styles.status}>{message}</p>}
        </section>
    );
}
