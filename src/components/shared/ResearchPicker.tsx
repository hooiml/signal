'use client';

import { useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useV10, V9Navigation } from '@/components/v9/v9-navigation';
import tools from '@/components/v9/v10-discover-tools.module.css';
import { discoveryEarningsUnavailable, financialInputsText, nextCatalystText, valuationScreenText } from '@/components/v9/discovery-evidence-text';
import { discoveryTechnicalRiskEvidence } from '@/lib/research/discovery-score';
import {
    addPickerRun,
    buildPickerCandidateBrief,
    buildPickerRejectionSummary,
    createPickerRun,
    explainPickerSelection,
    pickerCohortEvidence,
    pickerObservedMovePercent,
    pickerRunDueAt,
    pickerRunSummary,
    pickerSessionPrices,
    removePickerRun,
    resolvePickerSessionRun,
    type PickerConfig,
    type PickerCandidate,
    type PickerRun,
    type PickerRuleCheck,
    type PickerSelectionDecision,
} from '@/lib/research/picker';
import { downloadPickerBasket, fetchPickerCharts, loadPickerRuns, onPickerRunsCleared, updatePickerRuns } from '@/lib/research/picker-client';
import {
    addPickerPreset,
    loadPickerPresets,
    PICKER_PRESETS_CLEARED_EVENT,
    PICKER_PRESETS_STORAGE_KEY,
    removePickerPreset,
    savePickerPresets,
    type PickerPreset,
} from '@/lib/research/picker-presets';
import type { DiscoveryScan } from './ResearchDiscover';
import { direction, ScanStatus, signedPercent } from './ResearchTrending';
import { DiscoveryLoadingRows } from '../v9/DiscoveryScanSummary';
import { retrievedAt } from './research-connected-data';
import styles from './research-discover.module.css';
import pickerStyles from './research-picker.module.css';

const defaultConfig: PickerConfig = { horizon: '1M', riskProfile: 'balanced', minimumScore: 60, pickCount: 5, maximumPerSector: 2, excludeSavedSymbols: false };
const outcome = (value: number | null) => value === null ? 'Unavailable' : signedPercent(value);
const noLivePrices: ReadonlyMap<string, number> = new Map();
const ruleStatusLabels: Record<PickerRuleCheck['status'], string> = {
    passed: 'Passed',
    failed: 'Failed',
    'missing-input': 'Missing input',
    'not-evaluated': 'Not evaluated',
};
const inputGapLabels = { 'quality-unavailable': 'business quality', 'valuation-unavailable': 'valuation' } as const;
type TradingRiskEvidence = ReturnType<typeof discoveryTechnicalRiskEvidence>;

function Select<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void }) {
    return <label>{label}<select value={String(value)} onChange={event => { const next = options.find(([option]) => String(option) === event.target.value); if (next) onChange(next[0]); }}>{options.map(([option, text]) => <option key={String(option)} value={String(option)}>{text}</option>)}</select></label>;
}

function PickerRuleAudit({ decision, risk, children }: { decision: PickerSelectionDecision; risk?: TradingRiskEvidence; children?: ReactNode }) {
    const missingChecks = risk?.checks.filter(check => check.status === 'missing');
    return <details className={styles.pickerAudit}>
        <summary>{risk ? `Why ${decision.symbol} was picked` : `Rule audit for ${decision.symbol}`}</summary>
        {children}
        <dl>{decision.rules.map(rule => <div key={rule.code}>
            <dt>{rule.label}</dt>
            <dd data-rule-status={rule.status}>{ruleStatusLabels[rule.status]}</dd>
        </div>)}</dl>
        {decision.evidenceLimitations.length > 0 && <p className={styles.meta}>
            Evidence unavailable for {decision.evidenceLimitations.map(code => inputGapLabels[code]).join(' and ')}.
        </p>}
        {missingChecks && missingChecks.length > 0 && <ul className={pickerStyles.missingChecks}>
            {missingChecks.map(check => <li key={check.key}>{check.label} was unavailable.</li>)}
        </ul>}
    </details>;
}

function PickerMatch({ pick, decision, risk, id }: { pick: PickerCandidate; decision: PickerSelectionDecision; risk: TradingRiskEvidence; id: string }) {
    const flagged = risk.checks.filter(check => check.status === 'flagged');
    const missingChecks = risk.checks.filter(check => check.status === 'missing');
    const scoredGaps = missingChecks.filter(check => check.countedAsFlag);
    const missing = decision.rules.filter(rule => rule.status === 'missing-input');
    const riskLevel = pick.risk[0].toUpperCase() + pick.risk.slice(1);
    return <span id={id} className={styles.brief}>
        <span className={pickerStyles.riskChecks} data-warning={flagged.length > 0 || scoredGaps.length > 0 || undefined}>
            <span className={pickerStyles.riskCounts}>
                {flagged.length > 0 && <strong>{flagged.length} {flagged.length === 1 ? 'warning' : 'warnings'}</strong>}
                {missingChecks.length > 0 && <span>{missingChecks.length} {missingChecks.length === 1 ? 'check' : 'checks'} missing</span>}
                {flagged.length === 0 && missingChecks.length === 0 && <span>No warnings</span>}
                {!risk.coverageRecorded && <span>(estimated)</span>}
            </span>
            {flagged.map(check => <small key={check.key}>
                {check.key === 'volumeSpikeRatio' ? `Peak volume ${check.value} avg` : `${check.label} ${check.value}`} · Flagged {check.rule[0].toLowerCase()}{check.rule.slice(1)}
            </small>)}
            {scoredGaps.map(check =>
                <small key={check.key}>{check.label} · Missing data still added risk points.</small>)}
        </span>
        <small>{riskLevel} risk · {pick.qualityScore === null && 'Quality unavailable · '}{financialInputsText(pick.qualityCoverage)}</small>
        <small>{valuationScreenText(pick.valuation)}</small>
        {missing.map(rule => <small key={rule.code}>Could not verify · {rule.label}</small>)}
    </span>;
}

// V8 Stock Picker: the existing picker rules applied to the shared Trend Discovery scan, with browser-local paper baskets measured against VOO.
export function ResearchPickerV8({
    scan,
    savedSymbols,
    onSelect,
    onSaveToWatchlist,
}: {
    scan: DiscoveryScan;
    savedSymbols?: readonly string[];
    onSelect: (symbol: string) => void;
    onSaveToWatchlist?: (symbol: string, name: string) => Promise<{ ok: boolean; error?: string }>;
}) {
    const isV9 = Boolean(useContext(V9Navigation));
    const v10 = useV10();
    const listId = useId();
    const [config, setConfig] = useState<PickerConfig>(defaultConfig);
    const [runs, setRuns] = useState<readonly PickerRun[]>([]);
    const [presets, setPresets] = useState<readonly PickerPreset[]>([]);
    const [presetStatus, setPresetStatus] = useState<'ready' | 'invalid' | 'unavailable'>('ready');
    const [presetName, setPresetName] = useState('');
    const [rulesOpen, setRulesOpen] = useState(false);
    const [presetMessage, setPresetMessage] = useState('');
    const [presetFormOpen, setPresetFormOpen] = useState(false);
    const presetToggle = useRef<HTMLButtonElement>(null);
    const presetInput = useRef<HTMLInputElement>(null);
    const [savingSymbol, setSavingSymbol] = useState<string | null>(null);
    const [rowSaveError, setRowSaveError] = useState('');
    const [outcomeAttempt, setOutcomeAttempt] = useState(0);
    const [starting, setStarting] = useState(false);
    const [message, setMessage] = useState('');
    const basketClearRevision = useRef(0);
    const startRequest = useRef<AbortController | null>(null);
    const update = <K extends keyof PickerConfig>(key: K) => (value: PickerConfig[K]) => setConfig(current => ({ ...current, [key]: value }));
    useEffect(() => {
        if (presetFormOpen) presetInput.current?.focus();
    }, [presetFormOpen]);

    const savedSet = useMemo(
        () => new Set(savedSymbols?.map(symbol => symbol.trim().toUpperCase())),
        [savedSymbols],
    );

    useEffect(() => {
        const refreshPresets = () => {
            if (!isV9) return;
            const loaded = loadPickerPresets();
            setPresets(loaded.presets);
            setPresetStatus(loaded.status);
            setPresetMessage(loaded.status === 'ready' ? '' : loaded.error);
        };
        const unsubscribeBaskets = onPickerRunsCleared(() => {
            basketClearRevision.current += 1;
            startRequest.current?.abort();
            setRuns(loadPickerRuns());
            setMessage('');
        });
        const onStorage = (event: StorageEvent) => {
            if (event.key === null || event.key === PICKER_PRESETS_STORAGE_KEY) refreshPresets();
        };
        const timer = window.setTimeout(() => {
            setRuns(loadPickerRuns());
            refreshPresets();
        }, 0);
        window.addEventListener(PICKER_PRESETS_CLEARED_EVENT, refreshPresets);
        window.addEventListener('storage', onStorage);
        return () => {
            window.clearTimeout(timer);
            unsubscribeBaskets();
            window.removeEventListener(PICKER_PRESETS_CLEARED_EVENT, refreshPresets);
            window.removeEventListener('storage', onStorage);
            startRequest.current?.abort();
        };
    }, [isV9]);

    const trace = useMemo(() => scan.data ? explainPickerSelection(scan.data, config, { savedSymbols }) : null, [scan.data, config, savedSymbols]);
    const rejections = trace ? buildPickerRejectionSummary(trace) : [];
    const decisionsBySymbol = new Map(trace?.decisions.map(decision => [decision.symbol, decision]));
    const cohort = pickerCohortEvidence(scan.data?.performance ?? [], config.horizon);
    useEffect(() => {
        const pending = runs.filter(run => run.entrySessionDate && !run.benchmark.outcome);
        if (!pending.length) return;
        const controller = new AbortController();
        const revision = basketClearRevision.current;
        const now = new Date().toISOString();
        const due = pending.filter(run => pickerRunDueAt(run) <= now);
        const future = pending.map(run => Date.parse(pickerRunDueAt(run))).filter(time => time > Date.parse(now));
        const timer = future.length ? window.setTimeout(() => setOutcomeAttempt(value => value + 1),
            Math.min(Math.min(...future) - Date.parse(now), 2_147_483_647)) : undefined;
        if (due.length) {
            const symbols = due.flatMap(run => run.picks.map(pick => pick.symbol));
            void fetchPickerCharts(symbols, controller.signal).then(async charts => {
                const isCurrent = () => !controller.signal.aborted && revision === basketClearRevision.current;
                const result = await updatePickerRuns(current => current.map(run => resolvePickerSessionRun(run, charts, now)), isCurrent);
                if (result && isCurrent()) setRuns(current =>
                    JSON.stringify(result.runs) === JSON.stringify(current) ? current : result.runs);
            });
        }
        return () => { window.clearTimeout(timer); controller.abort(); };
    }, [runs, outcomeAttempt]);

    async function removeBasket(id: string) {
        const revision = basketClearRevision.current;
        const isCurrent = () => revision === basketClearRevision.current;
        const result = await updatePickerRuns(current => removePickerRun(current, id), isCurrent);
        if (result && isCurrent()) setRuns(result.runs);
    }

    async function startBasket() {
        if (scan.enrichmentPending || !scan.data || !trace?.selected.length || startRequest.current) return;
        const revision = basketClearRevision.current;
        const controller = new AbortController();
        startRequest.current = controller;
        setStarting(true);
        setMessage('');
        const createdAt = new Date().toISOString();
        const symbols = trace.selected.map(pick => pick.symbol);
        const charts = await fetchPickerCharts(symbols, controller.signal);
        const isCurrent = () => !controller.signal.aborted && revision === basketClearRevision.current;
        if (!isCurrent()) {
            startRequest.current = null;
            if (revision !== basketClearRevision.current) setStarting(false);
            return;
        }
        const entry = pickerSessionPrices(charts, symbols, createdAt);
        if (!entry) {
            startRequest.current = null;
            setStarting(false);
            setMessage('A shared USD closing price is unavailable for one or more picks or VOO. Try again later.');
            return;
        }
        const picks = trace.selected.flatMap(pick => {
            const price = entry.prices.get(pick.symbol);
            return price === undefined ? [] : [{ ...pick, price }];
        });
        const run = createPickerRun(createdAt, scan.data.generatedAt, config, picks, {
            entrySessionDate: entry.date, benchmarkEntryPrice: entry.prices.get('VOO'),
        });
        const result = await updatePickerRuns(current => addPickerRun(current, run), isCurrent);
        startRequest.current = null;
        setStarting(false);
        if (!result || !isCurrent()) return;
        setRuns(result.runs);
        setMessage(result.saved ? `Paper basket started with ${picks.length} ${picks.length === 1 ? 'stock' : 'stocks'} and VOO at the ${entry.date} close.`
            : 'Paper basket kept for this session only because browser storage is unavailable.');
    }

    function handleSavePreset() {
        try {
            const next = addPickerPreset(presets, presetName, config, new Date().toISOString());
            setPresets(next);
            setPresetName('');
            const stored = savePickerPresets(next);
            setPresetStatus(stored.ok ? 'ready' : 'unavailable');
            setPresetMessage(stored.ok ? 'Preset saved on this device.' : (stored.error ?? 'Preset kept for this session only.'));
            setPresetFormOpen(false);
            presetToggle.current?.focus();
        } catch (cause) {
            setPresetMessage(cause instanceof Error ? cause.message : 'Unable to save preset.');
        }
    }

    function handleDeletePreset(id: string) {
        const next = removePickerPreset(presets, id);
        setPresets(next);
        const stored = savePickerPresets(next);
        setPresetStatus(stored.ok ? 'ready' : 'unavailable');
        setPresetMessage(stored.ok ? 'Preset removed.' : (stored.error ?? 'Preset removed for this session only.'));
    }

    async function handleSaveCandidate(symbol: string, name: string) {
        if (!onSaveToWatchlist) return;
        setSavingSymbol(symbol);
        setRowSaveError('');
        const outcomeResult = await onSaveToWatchlist(symbol, name);
        setSavingSymbol(null);
        if (!outcomeResult.ok && outcomeResult.error) {
            setRowSaveError(outcomeResult.error);
        }
    }

    const exclusions = trace && rejections.length > 0 && <details className={styles.small}>
        <summary><span>Why other stocks were left out</span>
            {isV9 && <span>{rejections.map(item => `${item.label} (${item.count})`).join(' · ')}</span>}
        </summary>
        <ul>{rejections.map(item => <li key={item.code}><b>{item.label}</b> · {item.count}{item.exampleSymbols.length ? ` (${item.exampleSymbols.join(', ')})` : ''}</li>)}</ul>
        {isV9 && trace.decisions.filter(decision => decision.outcome === 'excluded').map(decision =>
            <PickerRuleAudit key={decision.symbol} decision={decision} />)}
    </details>;

    const rules = <>
        {isV9 ? <div className={pickerStyles.intro}>
            <div className={pickerStyles.introHead}>
                <h3>{v10 ? 'Selection rules' : 'Test Trending stocks'}</h3>
                <button ref={presetToggle} type="button" aria-expanded={presetFormOpen}
                    aria-controls={presetFormOpen ? `${listId}-preset-form` : undefined}
                    onClick={() => setPresetFormOpen(open => !open)}>Save preset</button>
            </div>
            <p className={`${styles.meta} ${pickerStyles.introNote}`}>Practice only. Some rules may be unverified. Scores don’t predict returns.</p>
        </div> : <p className={styles.meta}>Set a rule and the Picker builds a diversified shortlist from the current trend scan. Scores describe current trend, quality and risk evidence; they are not a probability, price target or buy recommendation.</p>}
        <div className={styles.controls} data-picker-controls={isV9 || undefined}>
            <Select label="Measure over" value={config.horizon} options={[['1D', '1 day'], ['1W', '1 week'], ['1M', '1 month']]} onChange={update('horizon')} />
            <Select label="Risk profile" value={config.riskProfile} options={[['conservative', 'Conservative'], ['balanced', 'Balanced']]} onChange={update('riskProfile')} />
            <Select label="Minimum score" value={config.minimumScore} options={[[60, '60'], [70, '70'], [80, '80']]} onChange={update('minimumScore')} />
            <Select label="Picks" value={config.pickCount} options={[[3, '3'], [5, '5'], [10, '10']]} onChange={update('pickCount')} />
            <Select label="Per sector" value={config.maximumPerSector} options={[[1, '1'], [2, '2'], [3, '3'], [10, 'No cap']]} onChange={update('maximumPerSector')} />
            <label className={styles.check}><input type="checkbox" checked={config.excludeSavedSymbols} onChange={event => update('excludeSavedSymbols')(event.target.checked)} />Skip saved securities</label>
        </div>
        {isV9 && (presetFormOpen || presets.length > 0 || presetMessage) && (
            <section className={`${styles.presetBar} ${pickerStyles.presets}`} data-testid="picker-presets-bar" aria-label="Saved picker presets">
                {(presetFormOpen || presets.length > 0) && <div className={styles.presetHead}>
                    <div>
                        <strong>Saved presets</strong>
                        <span className={styles.meta}> · Saved on this device</span>
                    </div>
                    {presetFormOpen && <form id={`${listId}-preset-form`} className={styles.presetForm} onSubmit={event => { event.preventDefault(); handleSavePreset(); }}>
                        <label htmlFor={`${listId}-preset-name`}>Preset name</label>
                        <input
                            id={`${listId}-preset-name`}
                            ref={presetInput}
                            type="text"
                            maxLength={40}
                            placeholder="e.g. Low risk 80+"
                            value={presetName}
                            onChange={event => setPresetName(event.target.value)}
                        />
                        <button type="submit" className={styles.secondary} disabled={!presetName.trim()}>
                            Save preset
                        </button>
                    </form>}
                </div>}
                {presets.length > 0 && (
                    <div className={styles.presetList}>
                        {presets.map(preset => (
                            <div key={preset.id} className={styles.presetChip}>
                                <button
                                    type="button"
                                    className={styles.presetApply}
                                    onClick={() => { setConfig({ ...preset.config }); setPresetMessage(`Applied “${preset.name}”.`); }}
                                >
                                    {preset.name}
                                </button>
                                <button
                                    type="button"
                                    className={styles.presetRemove}
                                    aria-label={`Delete preset ${preset.name}`}
                                    onClick={() => handleDeletePreset(preset.id)}
                                >
                                    ×
                                </button>
                            </div>
                        ))}
                    </div>
                )}
                {presetMessage && (
                    <p role={presetStatus === 'invalid' ? 'alert' : 'status'} className={styles.meta}>{presetMessage}</p>
                )}
            </section>
        )}
    </>;

    const shortlist = !scan.data || !trace ? <><ScanStatus scan={scan} />
            {isV9 && !scan.error && <DiscoveryLoadingRows view="picker" />}</> : <section aria-label="Picker shortlist" className={v10 ? tools.shortlist : undefined}>
            <div className={`${styles.resultHead}${isV9 ? ` ${pickerStyles.resultHead}` : ''}`}>
                {v10 ? <p>{trace.selected.length} of {config.pickCount} selected <small>{trace.counts.scanned} screened</small></p>
                    : isV9 ? <p>{trace.selected.length} of {trace.counts.scanned} Trending {trace.counts.scanned === 1 ? 'stock' : 'stocks'} selected</p>
                    : <p className={styles.meta}>{trace.selected.length} of {trace.counts.scanned} ranked Trending candidates selected</p>}
                <button className={styles.primary} disabled={scan.enrichmentPending || !trace.selected.length || starting} onClick={() => void startBasket()}>{starting ? 'Capturing entry prices…' : 'Start paper basket'}</button>
            </div>
            {scan.enrichmentPending && <p role="status" className={styles.meta}>Ranked picks are ready. Start a paper basket once the scan completes.</p>}
            {(!v10 || message) && <p role="status" className={styles.meta}>{message}</p>}
            {rowSaveError && <p role="alert" className={styles.meta}>{rowSaveError}</p>}
            {isV9 && !v10 && exclusions}
            {trace.selected.length === 0 ? <p>No stocks meet this rule. Lower the minimum score, switch to Balanced, raise the sector cap, or include saved securities.</p>
                : <ol className={`${styles.picks} ${v10 ? tools.picks : ''}`}>{trace.selected.map((pick, index) => {
                    const brief = buildPickerCandidateBrief(pick);
                    const decision = decisionsBySymbol.get(pick.symbol);
                    const risk = isV9 && decision ? discoveryTechnicalRiskEvidence(pick) : undefined;
                    const matchId = `${listId}-match-${index}`;
                    const isSaved = savedSet.has(pick.symbol.trim().toUpperCase());
                    const move = <span className={styles.move} data-direction={direction(pick.momentum3MonthPercent)}><small>3M </small>{signedPercent(pick.momentum3MonthPercent)}</span>;
                    const earnings = isV9 && <small id={`${matchId}-earnings`} className={styles.screenSummary} data-scan-earnings="">{nextCatalystText(pick,
                        scan.enrichmentPending || !!scan.earningsPending, discoveryEarningsUnavailable(scan.data), scan.retainedAt)}</small>;
                    const match = risk && decision ? <PickerMatch pick={pick} decision={decision} risk={risk} id={matchId} />
                        : <span className={styles.brief}><span>{brief.support}</span>
                            <small>{brief.riskOrUnknown} · evidence {brief.evidenceStatus}</small>
                        </span>;
                    const rowButton = (
                        <button type="button" onClick={() => onSelect(pick.symbol)} aria-label={`Read ${pick.symbol}, ${pick.name}`}
                            aria-describedby={v10 ? `${matchId}-summary` : isV9 && decision ? `${matchId} ${matchId}-earnings` : undefined}>
                            <span className={styles.rank}>{index + 1}</span>
                            <span className={styles.name}>
                                <span className={styles.titleLine}>
                                    <b>{pick.symbol}</b>
                                    {isV9 && isSaved && <span className={styles.savedBadge} data-testid="picker-saved-badge">Saved</span>}
                                </span>
                                <small>{pick.name}{!v10 && ` · ${pick.sector}`}</small>
                                {!v10 && earnings}
                            </span>
                            <span className={styles.score}><b>{pick.discoveryScore}</b>
                                {isV9 && <span data-score-meter="" aria-hidden="true"><i style={{ width: `${pick.discoveryScore}%` }} /></span>}
                                <small>{isV9 ? 'Score' : pick.outlook}</small>
                            </span>
                            {move}
                            {v10 ? <span id={`${matchId}-summary`} className={tools.pickSummary}>
                                <span>{pick.risk} risk</span>
                                {(risk?.checks.some(check => check.status === 'missing') || Boolean(decision?.evidenceLimitations.length))
                                    && <span>Evidence incomplete</span>}
                            </span> : match}
                        </button>
                    );

                    if (!isV9) {
                        return <li key={pick.symbol}>{rowButton}</li>;
                    }

                    return (
                        <li key={pick.symbol} className={styles.pickerRowWrap}>
                            {rowButton}
                            {!v10 && <div className={styles.rowActions}>
                                <button
                                    type="button"
                                    className={styles.rowActionLink}
                                    onClick={() => onSelect(pick.symbol)}
                                >
                                    Open in Research
                                </button>
                                {onSaveToWatchlist && (
                                    <button
                                        type="button"
                                        className={styles.rowActionSave}
                                        disabled={isSaved || savingSymbol === pick.symbol}
                                        onClick={() => void handleSaveCandidate(pick.symbol, pick.name)}
                                    >
                                        {isSaved ? 'Saved ✓' : savingSymbol === pick.symbol ? 'Saving…' : 'Save to Watchlist'}
                                    </button>
                                )}
                            </div>}
                            {decision && <PickerRuleAudit decision={decision} risk={risk}>
                                {v10 && <>
                                    <span className={tools.pickDetail}>{pick.sector} · {earnings}</span>
                                    {match}
                                    {onSaveToWatchlist && !isSaved && <button type="button" className={styles.secondary}
                                        disabled={savingSymbol === pick.symbol} onClick={() => void handleSaveCandidate(pick.symbol, pick.name)}>
                                        {savingSymbol === pick.symbol ? 'Saving…' : 'Save to Watchlist'}
                                    </button>}
                                </>}
                            </PickerRuleAudit>}
                        </li>
                    );
                })}</ol>}
            {(!isV9 || v10) && exclusions}
            {!scan.enrichmentPending && <p className={styles.meta}>Past Top-10 cohort over {config.horizon}: {cohort.averageReturnPercent === null ? 'still collecting' : `${signedPercent(cohort.averageReturnPercent)} average, ${cohort.positiveRatePercent ?? '—'}% positive across ${cohort.trackedCount} names`}. Observational history, excludes fees, not a forecast.</p>}
        </section>;

    return <div className={styles.picker}>
        {v10 ? <div className={tools.pickerLayout}>
            <div className={tools.pickerSummary}>
                <span>{config.horizon} · {config.riskProfile} · {config.minimumScore}+ · {config.maximumPerSector === 10 ? 'No sector cap' : `${config.maximumPerSector}/sector`}{config.excludeSavedSymbols ? ' · Unsaved only' : ''}</span>
                <button type="button" className={styles.secondary} aria-expanded={rulesOpen} aria-controls={`${listId}-rules`}
                    onClick={() => setRulesOpen(value => !value)}>{rulesOpen ? 'Hide rules' : 'Rules'}</button>
            </div>
            <aside className={tools.pickerRules} id={`${listId}-rules`} aria-label="Stock Picker rules" data-open={rulesOpen || undefined}>{rules}</aside>
            <div className={tools.pickerResults}>{shortlist}</div>
        </div> : <>{rules}{shortlist}</>}
        <section aria-label="Paper baskets" className={styles.baskets}>
            <h3>Paper baskets</h3>
            <p className={styles.meta}>Saved in this browser. Picks and VOO use the same US closing date at each endpoint. Each endpoint uses the latest shared close before its New York calendar date. If no new session has closed by the deadline, the basket waits for the next completed session.</p>
            {runs.length === 0 ? <p className={styles.meta}>No paper basket yet.</p> : runs.map(run => {
                const summary = pickerRunSummary(run, noLivePrices, new Date().toISOString());
                const state = !run.entrySessionDate ? 'Older basket' : summary.state === 'resolved' ? 'Resolved' : summary.state === 'due' ? 'Closing prices pending' : `Measures ${retrievedAt(summary.dueAt)}`;
                return <details key={run.id} className={styles.basket}>
                    <summary><span><b>{run.picks.length} {run.picks.length === 1 ? 'pick' : 'picks'} ·{run.config.horizon} · {run.config.riskProfile}</b><small>Started {retrievedAt(run.createdAt)} · {state}</small></span><span className={styles.move} data-direction={summary.averageReturnPercent === null ? 'flat' : direction(summary.averageReturnPercent)}>{outcome(summary.averageReturnPercent)}</span></summary>
                    {run.entrySessionDate ? <p className={styles.meta}>Entry close {run.entrySessionDate}{run.benchmark.outcome && ` · Exit close ${run.benchmark.outcome.observedAt.slice(0, 10)}`}</p>
                        : <p className={styles.meta}>Older basket. Recorded prices can come from different dates.</p>}
                    {run.entrySessionDate && summary.state === 'due' && <button type="button" className={styles.secondary} onClick={() => setOutcomeAttempt(value => value + 1)}>Retry closing prices</button>}
                    <p className={styles.meta}>VOO {outcome(summary.benchmarkReturnPercent)} · relative {outcome(summary.relativeReturnPercent)} · positive names {summary.positiveRatePercent === null ? '—' : `${summary.positiveRatePercent}%`}</p>
                    <ul className={styles.basketRows}>{run.picks.map(pick => {
                        const observed = pick.outcome?.price ?? null;
                        const move = pickerObservedMovePercent(pick.price, observed);
                        return <li key={pick.symbol}><button className={styles.link} onClick={() => onSelect(pick.symbol)}>{pick.symbol}</button><span>${pick.price.toFixed(2)} → {observed === null ? '—' : `$${observed.toFixed(2)}`}</span><span className={styles.move} data-direction={move === null ? 'flat' : direction(move)}>{outcome(move)}</span></li>;
                    })}</ul>
                    {isV9 && <button type="button" className={styles.secondary} onClick={() => downloadPickerBasket(run)}>Download Markdown</button>}
                    <button type="button" className={styles.secondary} onClick={() => void removeBasket(run.id)}>Remove basket</button>
                </details>;
            })}
        </section>
    </div>;
}
