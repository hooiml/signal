'use client';

import { useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import type { AcceptedResearchEvidence, ResearchRecord } from '@/lib/types/research';
import type { ResearchBenchmark } from '@/lib/types/research-snapshot';
import { calculatePositionPlanRisk, positionPlanCurrencyIssue, positionPlanPriceFields, positionPlanValueCount } from '@/lib/research/position-plan';
import { formatResearchPrice, researchPriceCurrency } from '@/lib/research/price-format';
import { personalReviewDate } from '@/lib/research/review-lifecycle';
import type { OwnerAccessIssue } from '@/lib/owner-access-client';
import { OwnerAccessNotice } from '@/components/OwnerAccessNotice';
import { useReviewDraft } from './useReviewDraft';
import type { ResearchFindingTarget } from '@/lib/types/research-assistant';
import {
    getResearchWorkflowTemplate,
    type ResearchWorkflowTemplateId,
    type ResearchWorkflowTextField,
} from '@/lib/research/workflow-queue';
import {
    getResearchStrategyTemplate,
    researchStrategyTemplates,
    type ResearchStrategyTemplateId,
} from '@/lib/research/research-strategy-templates';
import { ResearchAssistantV6 } from './ResearchAssistantV6';
import { ResearchEarningsReviewPreset } from './ResearchEarningsReviewPreset';
import { checklistLabelsV6, getThemeV6, type ResearchActionV6, type ResearchThemeV6 } from './research-v6';

const checklistKeys = [
    'understandBusiness', 'revenueGrowingOrStable', 'marginsHealthyOrImproving',
    'debtManageable', 'freeCashFlowPositiveOrImproving', 'valuationReasonable',
    'catalystOrCompoundingReason', 'downsideAcceptable', 'betterThanCashOrIndex',
] as const satisfies readonly (keyof ResearchRecord['checklist'])[];

const targetLabels: Record<ResearchFindingTarget, string> = {
    whyInterested: 'Why interested', bullCase: 'Bull case', bearCase: 'Bear case',
    thesisBreak: 'Thesis invalidation', buyTrigger: 'Buy trigger', sellTrigger: 'Sell trigger', notes: 'Review notes',
};

const workflowTextFields: readonly { readonly key: ResearchWorkflowTextField; readonly label: string }[] = [
    { key: 'whyInterested', label: 'Why interested' },
    { key: 'bullCase', label: 'Bull case' },
    { key: 'bearCase', label: 'Bear case' },
    { key: 'thesisBreak', label: 'Thesis invalidation' },
    { key: 'buyTrigger', label: 'Buy trigger' },
    { key: 'sellTrigger', label: 'Sell trigger' },
    { key: 'notes', label: 'Review notes' },
];

const reviewSteps = ['Thesis', 'Evidence', 'Decision'] as const;

const detailText = (value: string) => value.trim() || 'Not recorded';

const detailChoice = (value: string) => value.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');

type ResearchEditorV6Props = {
    readonly initial: ResearchRecord;
    readonly theme: ResearchThemeV6;
    readonly saving: boolean;
    readonly error: string | null;
    readonly saveAccessIssue?: OwnerAccessIssue | null;
    readonly onSave: (record: ResearchRecord) => Promise<boolean>;
    readonly saveLabel?: string;
    readonly decision: ResearchActionV6;
    readonly observedPrice: number | null;
    readonly observedCurrency?: string | null;
    readonly benchmark: ResearchBenchmark | null;
    readonly startEditing?: boolean;
    readonly showEarningsReviewPreset?: boolean;
    readonly stagedEvidence?: AcceptedResearchEvidence | null;
    readonly workflowTemplateId?: ResearchWorkflowTemplateId | null;
    readonly onReviewChange: (change: 'editing' | 'cancelled' | 'saved') => void;
};

const prepareReviewDraft = (initial: ResearchRecord, decision: ResearchActionV6, observedPrice: number | null, observedCurrency: string | null, benchmark: ResearchBenchmark | null, stagedEvidence: AcceptedResearchEvidence | null): ResearchRecord => ({
    ...initial,
    acceptedEvidence: stagedEvidence
        ? [...initial.acceptedEvidence.filter((item) => item.id !== stagedEvidence.id), stagedEvidence].slice(-50)
        : initial.acceptedEvidence,
    decisionJournal: {
        ...initial.decisionJournal,
        decision,
        observedPrice,
        observedCurrency,
        benchmarkLabel: benchmark?.baselineReturnPercent !== null && benchmark?.baselineReturnPercent !== undefined ? benchmark.baselineName : null,
        benchmarkReturnPercent: benchmark?.baselineReturnPercent ?? null,
        priorReviewId: initial.reviewHistory[0]?.id ?? null,
        priorOutcome: 'unresolved',
        outcomeNote: '',
    },
});

export const ResearchEditorV6 = ({ initial, theme, saving, error, saveAccessIssue = null, saveLabel = 'Save review', onSave, decision, observedPrice, observedCurrency = null, benchmark, startEditing = false, showEarningsReviewPreset, stagedEvidence = null, workflowTemplateId = null, onReviewChange }: ResearchEditorV6Props) => {
    const review = useReviewDraft(() => startEditing ? prepareReviewDraft(initial, decision, observedPrice, observedCurrency, benchmark, stagedEvidence) : initial, startEditing);
    const { draft, setDraft, step: reviewStep, setStep: setReviewStep } = review;
    const [isEditing, setIsEditing] = useState(startEditing);
    const [assistantOpened, setAssistantOpened] = useState(false);
    const stepHeading = useRef<HTMLHeadingElement>(null);
    const changeStep = (step: number) => {
        setReviewStep(step);
        requestAnimationFrame(() => stepHeading.current?.focus());
    };
    const [isExpanded, setIsExpanded] = useState(startEditing);
    const [showPlanCurrencyIssue, setShowPlanCurrencyIssue] = useState(false);
    const [strategyTemplateId, setStrategyTemplateId] = useState<ResearchStrategyTemplateId>('core');
    const latestDraft = useRef(draft);
    useLayoutEffect(() => { latestDraft.current = draft; }, [draft]);
    const styles = getThemeV6(theme);
    const workflowTemplate = workflowTemplateId ? getResearchWorkflowTemplate(workflowTemplateId) : null;
    const strategyTemplate = getResearchStrategyTemplate(strategyTemplateId);
    const visibleTextFields = workflowTemplate
        ? workflowTextFields.filter((fieldDefinition) => workflowTemplate.fields.includes(fieldDefinition.key))
        : workflowTextFields;
    const isDirty = useMemo(() => review.shared ? review.dirty : JSON.stringify(draft) !== JSON.stringify(initial), [draft, initial, review.shared, review.dirty]);
    const completedChecklist = checklistKeys.filter((key) => draft.checklist[key]).length;
    const positionRisk = calculatePositionPlanRisk(draft.positionPlan, { price: observedPrice, currency: observedCurrency });
    const planCurrencyIssue = positionPlanCurrencyIssue(initial.positionPlan, draft.positionPlan);
    const planPrice = (value: number | null) => value === null ? 'Not set' : formatResearchPrice(value, draft.positionPlan.currency);
    // Suggest the quote currency only for a plan that had no saved prices; legacy prices stay unlabelled until the user chooses.
    const suggestedPlanCurrency = positionPlanPriceFields.every((key) => initial.positionPlan[key] === null) ? researchPriceCurrency(observedCurrency) : null;
    const field = 'w-full rounded-md border px-3 py-2 text-sm outline-none focus:border-emerald-500 ' + (theme === 'light' ? 'border-slate-300 bg-white text-slate-950' : 'border-[#334354] bg-[#0b1118] text-[#eef2f7]');
    const updateText = (key: 'whyInterested' | 'bullCase' | 'bearCase' | 'buyTrigger' | 'sellTrigger' | 'thesisBreak' | 'targetBuyZone' | 'notes', value: string) => setDraft((current) => ({ ...current, [key]: value }));
    const setNextReviewDate = (date: string) => setDraft((current) => ({
        ...current, decisionJournal: { ...current.decisionJournal, nextReviewAt: date || null },
    }));

    const applyFinding: ComponentProps<typeof ResearchAssistantV6>['onApply'] = ({ finding, sources, mode }) => setDraft((current) => {
        const id = `${current.symbol}:${finding.target}:${finding.id}`;
        const alreadyAccepted = current.acceptedEvidence.some((item) => item.id === id);
        const existing = current[finding.target].trim();
        const acceptedEvidence = {
            id,
            title: finding.title,
            summary: finding.summary,
            target: finding.target,
            tone: finding.tone,
            mode,
            acceptedAt: new Date().toISOString(),
            sources,
        };
        return {
            ...current,
            [finding.target]: alreadyAccepted ? current[finding.target] : existing ? `${existing}\n\n${finding.summary}` : finding.summary,
            acceptedEvidence: [...current.acceptedEvidence.filter((item) => item.id !== id), acceptedEvidence].slice(-50),
        };
    });
    const handleSave = async () => {
        if (planCurrencyIssue) {
            setShowPlanCurrencyIssue(true);
            return;
        }
        const saved = await onSave(draft);
        if (saved) {
            const unchanged = latestDraft.current === draft;
            review.clear();
            if (!unchanged) return;
            setStrategyTemplateId('core');
            setIsEditing(false);
            setIsExpanded(false);
            onReviewChange('saved');
        }
    };
    const handleCancel = () => {
        review.clear();
        if (!review.shared) setDraft(() => initial);
        setShowPlanCurrencyIssue(false);
        setStrategyTemplateId('core');
        setIsEditing(false);
        setIsExpanded(false);
        onReviewChange('cancelled');
    };
    const beginReview = () => {
        onReviewChange('editing');
    };
    const renderDetail = (label: string, value: string, className = '') => (
        <div className={className}>
            <dt className={'text-xs font-medium ' + styles.textMuted}>{label}</dt>
            <dd className={'mt-1 whitespace-pre-wrap text-sm leading-5 ' + styles.textPrimary}>{value}</dd>
        </div>
    );

    return (
        <section data-testid="research-decision-journal" data-surface-tier="secondary" className={'rounded-lg border p-4 ' + styles.panelSecondary}>
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    {isEditing ? (
                        <h2 className={'text-base font-bold ' + styles.textPrimary}>Review {draft.symbol}</h2>
                    ) : (
                        <button
                            type="button"
                            data-testid="research-journal-toggle"
                            aria-expanded={isExpanded}
                            aria-controls="research-journal-details"
                            onClick={() => setIsExpanded((current) => !current)}
                            className={'flex min-h-10 items-center gap-2 rounded text-left text-base font-bold transition-colors hover:text-emerald-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 ' + styles.textPrimary}
                        >
                            <span>Research journal</span>
                            <svg aria-hidden="true" viewBox="0 0 20 20" className={'size-4 transition-transform duration-200 ' + (isExpanded ? 'rotate-180' : '')} fill="none" stroke="currentColor" strokeWidth="1.75">
                                <path d="m5 7.5 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                        </button>
                    )}
                    <p className={'text-xs leading-5 ' + styles.textMuted}>{isEditing
                        ? `Update what changed. Existing values are kept, and nothing is saved until you choose ${saveLabel}.`
                        : `Saved decision: ${detailChoice(draft.decisionJournal.decision)} · ${completedChecklist}/${checklistKeys.length} checks · ${personalReviewDate(draft) ? `personal review ${personalReviewDate(draft)}` : 'no personal review recorded'}`}</p>
                </div>
                {!isEditing ? (
                    <button type="button" onClick={beginReview} data-testid="submit-research-review" className="min-h-10 rounded-md bg-emerald-600 px-4 text-xs font-bold text-white transition-colors hover:bg-emerald-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500">
                        Review research
                    </button>
                ) : null}
            </div>

            {!isEditing && isExpanded ? (
                <>
                    <div id="research-journal-details">
                    <section className={'mt-5 border-t pt-4 ' + styles.divider} aria-labelledby="thesis-triggers-title">
                        <h3 id="thesis-triggers-title" className={'text-sm font-semibold ' + styles.textSecondary}>Thesis and triggers</h3>
                        <dl className="mt-3 grid gap-4 min-[900px]:grid-cols-2">
                            {renderDetail('Why interested', detailText(draft.whyInterested))}
                            {renderDetail('Bull case', detailText(draft.bullCase))}
                            {renderDetail('Bear case', detailText(draft.bearCase))}
                            {renderDetail('Thesis invalidation', detailText(draft.thesisBreak))}
                            {renderDetail('Buy trigger', detailText(draft.buyTrigger))}
                            {renderDetail('Sell trigger', detailText(draft.sellTrigger))}
                            {renderDetail('Review notes', detailText(draft.notes), 'min-[900px]:col-span-2')}
                        </dl>
                    </section>
                    <section className={'mt-4 border-t pt-4 ' + styles.divider} aria-labelledby="structured-monitoring-summary-title">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 id="structured-monitoring-summary-title" className={'text-sm font-semibold ' + styles.textSecondary}>Structured monitoring</h3>
                            <span className={'text-xs ' + styles.textMuted}>Saved separately from thesis text</span>
                        </div>
                        <p className={'mt-2 text-xs leading-5 ' + styles.textMuted}>Fixed numeric rules are edited from Monitoring rules in the Research overview. They are review prompts only and never change this thesis, decision, or checklist.</p>
                        <p className={'mt-2 text-sm ' + styles.textPrimary}>
                            {draft.monitoringRules.structuredTriggers.rules.length === 0
                                ? 'No structured rules configured'
                                : `${draft.monitoringRules.structuredTriggers.rules.filter((rule) => rule.enabled).length} active · ${draft.monitoringRules.structuredTriggers.rules.filter((rule) => !rule.enabled).length} disabled`}
                        </p>
                        {draft.monitoringRules.structuredTriggers.migrationState === 'invalid-recovered'
                            ? <p role="alert" className={'mt-2 text-xs font-semibold ' + styles.risk}>Malformed legacy rules were recovered as an empty set. Review and save replacements explicitly.</p>
                            : null}
                    </section>
                    <section className={'mt-4 border-t pt-4 ' + styles.divider} aria-labelledby="research-state-title">
                        <h3 id="research-state-title" className={'text-sm font-semibold ' + styles.textSecondary}>Research state</h3>
                        <dl className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                            {renderDetail('Thesis strength', detailChoice(draft.thesisStrength))}
                            {renderDetail('Valuation', detailChoice(draft.valuationState))}
                            {renderDetail('Target buy zone', detailText(draft.targetBuyZone))}
                            {renderDetail('Position', detailChoice(draft.positionState))}
                            {renderDetail('Price in buy zone', draft.inBuyZone ? 'Yes' : 'No')}
                        </dl>
                    </section>
                    <section className={'mt-4 border-t pt-4 ' + styles.divider} aria-labelledby="saved-decision-title">
                        <h3 id="saved-decision-title" className={'text-sm font-semibold ' + styles.textSecondary}>Saved decision</h3>
                        <dl className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                            {renderDetail('Saved decision', draft.decisionJournal.decision)}
                            {renderDetail('Decision confidence', detailChoice(draft.decisionJournal.confidence))}
                            {renderDetail('Price recorded at review', draft.decisionJournal.observedPrice === null ? 'Not recorded' : formatResearchPrice(draft.decisionJournal.observedPrice, draft.decisionJournal.observedCurrency))}
                            {renderDetail('Next review', draft.decisionJournal.nextReviewAt ?? 'Not scheduled')}
                            {draft.decisionJournal.priorReviewId ? renderDetail('Prior decision outcome', detailChoice(draft.decisionJournal.priorOutcome)) : null}
                            {draft.decisionJournal.outcomeNote ? renderDetail('Outcome note', draft.decisionJournal.outcomeNote, 'sm:col-span-2 xl:col-span-5') : null}
                        </dl>
                    </section>
                    <section className={'mt-4 border-t pt-4 ' + styles.divider} aria-labelledby="position-plan-title">
                        <div className="flex flex-wrap items-center justify-between gap-2"><h3 id="position-plan-title" className={'text-sm font-semibold ' + styles.textSecondary}>Position plan</h3><span className={'text-xs ' + styles.textMuted}>Planning only · no transaction tracking</span></div>
                        <dl className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                            {renderDetail('Planned allocation', draft.positionPlan.plannedAllocationPercent === null ? 'Not set' : `${draft.positionPlan.plannedAllocationPercent}%`)}
                            {renderDetail('Average cost', planPrice(draft.positionPlan.averageCost))}
                            {renderDetail('Planned entry', planPrice(draft.positionPlan.plannedEntryPrice))}
                            {renderDetail('Invalidation price', planPrice(draft.positionPlan.invalidationPrice))}
                            {renderDetail('Portfolio at risk', positionRisk ? `${positionRisk.portfolioRiskPercent}%` : 'Needs allocation, reference, and lower invalidation')}
                        </dl>
                    </section>
                    <section className={'mt-4 border-t pt-4 ' + styles.divider} aria-labelledby="investment-checklist-title">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 id="investment-checklist-title" className={'text-sm font-semibold ' + styles.textSecondary}>Investment checklist</h3>
                            <span className={'text-xs ' + styles.textMuted}>{completedChecklist}/{checklistKeys.length} complete</span>
                        </div>
                        <ul className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                            {checklistKeys.map((key) => (
                                <li key={key} className={'flex min-h-10 items-start gap-2 text-xs leading-5 ' + styles.textSecondary}>
                                    <span aria-label={draft.checklist[key] ? 'Complete' : 'Open'} className={'shrink-0 font-semibold ' + (draft.checklist[key] ? styles.positive : styles.textMuted)}>{draft.checklist[key] ? '✓' : 'Open'}</span>
                                    <span>{checklistLabelsV6[key]}</span>
                                </li>
                            ))}
                        </ul>
                    </section>
                    {error ? <p role="alert" className={'mt-4 text-xs ' + styles.risk}>{error}</p> : null}
                    </div>
                </>
            ) : (
                null
            )}

            {draft.acceptedEvidence.length > 0 && (isEditing || isExpanded) ? (
                <section hidden={isEditing && reviewStep !== 1} className={'mt-4 border-b pb-4 ' + styles.divider} aria-labelledby="accepted-evidence-title">
                    <div className="flex items-center justify-between gap-3">
                        <h3 id="accepted-evidence-title" className={'text-sm font-semibold ' + styles.textSecondary}>Accepted evidence</h3>
                        <span className={'text-xs ' + styles.textMuted}>{draft.acceptedEvidence.length} retained finding{draft.acceptedEvidence.length === 1 ? '' : 's'}</span>
                    </div>
                    <ul className={'mt-2 divide-y ' + styles.divider}>
                        {draft.acceptedEvidence.map((item) => (
                            <li key={item.id} className="py-3">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className={'text-xs font-bold ' + styles.textPrimary}>{item.title} <span className={'font-medium ' + styles.textMuted}>· {targetLabels[item.target]}</span></p>
                                        <p className={'mt-1 text-xs leading-5 ' + styles.textSecondary}>{item.summary}</p>
                                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                                            {item.sources.map((source) => (
                                                <a key={source.id + source.sourceUrl} href={source.sourceUrl} target="_blank" rel="noreferrer" className={'text-xs underline decoration-dotted underline-offset-2 ' + styles.textMuted}>
                                                    {source.label}: {source.value} · {source.source}{source.reportingPeriod ? ` · ${source.reportingPeriod}` : ''}
                                                </a>
                                            ))}
                                        </div>
                                    </div>
                                    {isEditing ? <button type="button" disabled={saving} onClick={() => setDraft((current) => ({ ...current, acceptedEvidence: current.acceptedEvidence.filter((candidate) => candidate.id !== item.id) }))} className={'min-h-10 shrink-0 px-2 text-xs font-semibold disabled:opacity-50 ' + styles.risk} aria-label={`Remove evidence ${item.title}`}>Remove</button> : null}
                                </div>
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}
            {isEditing && stagedEvidence ? <p role="status" className={'mt-3 rounded border p-3 text-xs leading-5 ' + styles.panelUtility + ' ' + styles.textSecondary}>
                Staged evidence is attached to this draft. No thesis field was changed; reconcile the relevant wording below, then save or cancel the review.
            </p> : null}
            {isEditing && reviewStep === 0 && workflowTemplate ? <div role="status" className={'mt-3 rounded border p-3 text-xs leading-5 ' + styles.panelUtility}>
                <p className={'font-bold ' + styles.textPrimary}>{workflowTemplate.name} template</p>
                <p className={'mt-1 ' + styles.textSecondary}>{workflowTemplate.description}</p>
                <p className={'mt-1 ' + styles.textMuted}>Use the template guidance to focus your Thesis review; supporting fields remain in More thesis details. Evidence checks and your decision follow in the next steps.</p>
            </div> : null}
            {isEditing ? <>
            <nav aria-label="Review steps" className="mt-4 grid grid-cols-3 gap-2">
                {reviewSteps.map((label, index) => <button key={label} type="button" aria-current={reviewStep === index ? 'step' : undefined} disabled={saving} onClick={() => changeStep(index)} className={'min-h-11 rounded-md border px-2 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-emerald-500 ' + (reviewStep === index ? styles.selectedRow : styles.row)}>
                    <span className="mr-1" aria-hidden="true">{index + 1}.</span>{label}
                </button>)}
            </nav>
            <h3 ref={stepHeading} tabIndex={-1} className={'mt-5 text-base font-semibold outline-none ' + styles.textPrimary}>Step {reviewStep + 1} of 3 · {reviewSteps[reviewStep]}</h3>
            <p className={'mt-1 text-xs leading-5 ' + styles.textMuted}>{reviewStep === 0 ? 'Why does this security interest you, and what would change your mind?' : reviewStep === 1 ? 'Check the evidence you have. Leave a check open when you are unsure.' : 'Review your personal assessment. Scheduling, outcome tracking and position sizing are optional.'}</p>
            <fieldset disabled={saving} className="min-w-0">
            <div hidden={reviewStep !== 0} data-review-step="thesis">
            <div className="mt-4 grid gap-3 min-[900px]:grid-cols-2">
                {visibleTextFields.filter(({ key }) => ['whyInterested', 'bullCase', 'thesisBreak'].includes(key)).map((fieldDefinition) => <label key={fieldDefinition.key} className={'text-xs font-medium ' + styles.textMuted}>{fieldDefinition.label}
                    <span data-strategy-prompt={fieldDefinition.key} className={'mt-1 block min-h-10 text-[11px] font-normal leading-5 ' + styles.textSecondary}>{strategyTemplate.fieldPrompts[fieldDefinition.key]}</span>
                    <textarea value={draft[fieldDefinition.key]} onChange={(event) => updateText(fieldDefinition.key, event.target.value)} rows={3} className={'mt-1 ' + field} />
                </label>)}
            </div>
            <details open={Boolean(workflowTemplate)} className={'mt-4 rounded-md border p-3 ' + styles.panelUtility}>
                <summary className="min-h-8 cursor-pointer text-sm font-semibold">More thesis details · risks, triggers and notes</summary>
            <div className="mt-4 grid gap-3 min-[900px]:grid-cols-2">
                {visibleTextFields.filter(({ key }) => !['whyInterested', 'bullCase', 'thesisBreak'].includes(key)).map((fieldDefinition) => <label key={fieldDefinition.key} className={'text-xs font-medium ' + styles.textMuted}>{fieldDefinition.label}
                    <span data-strategy-prompt={fieldDefinition.key} className={'mt-1 block min-h-10 text-[11px] font-normal leading-5 ' + styles.textSecondary}>{strategyTemplate.fieldPrompts[fieldDefinition.key]}</span>
                    <textarea value={draft[fieldDefinition.key]} onChange={(event) => updateText(fieldDefinition.key, event.target.value)} rows={3} className={'mt-1 ' + field} />
                </label>)}
            </div>
            </details>
            <details className={'mt-3 rounded-md border p-3 ' + styles.panelUtility}>
                <summary className="min-h-8 cursor-pointer text-sm font-semibold">Optional strategy guidance</summary>
            <section data-testid="research-strategy-template" className={'mt-3 rounded border p-3 ' + styles.panelUtility} aria-labelledby="strategy-template-title">
                <div className="grid gap-3 min-[760px]:grid-cols-[minmax(0,220px)_1fr]">
                    <label className={'text-xs font-medium ' + styles.textMuted}><span id="strategy-template-title">Strategy template</span>
                        <select aria-label="Strategy template" value={strategyTemplateId} onChange={(event) => setStrategyTemplateId(event.target.value as ResearchStrategyTemplateId)} className={'mt-1 ' + field}>
                            {researchStrategyTemplates.map((template) => <option key={template.id} value={template.id}>{template.name}</option>)}
                        </select>
                    </label>
                    <div aria-live="polite">
                        <p className={'text-sm font-semibold ' + styles.textPrimary}>{strategyTemplate.name}</p>
                        <p className={'mt-1 text-xs leading-5 ' + styles.textSecondary}>{strategyTemplate.description}</p>
                        <p className={'mt-1 text-[11px] leading-5 ' + styles.textMuted}>Session-only guidance. Selecting a lens does not edit narrative fields, toggle checklist items, or save a strategy classification.</p>
                    </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2" aria-label="Strategy evidence focus">
                    {strategyTemplate.evidenceFocus.map((item) => <span key={item} className={'rounded border px-2 py-1 text-[11px] ' + styles.row + ' ' + styles.textSecondary}>{item}</span>)}
                </div>
            </section>
            </details>
            </div>
            <div hidden={reviewStep !== 1} data-review-step="evidence">
            <fieldset className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                <legend className={'mb-2 text-xs font-semibold ' + styles.textMuted}>Investment checklist</legend>
                {checklistKeys.map((key) => (
                    <label key={key} className={'flex min-h-10 items-start gap-2 text-xs leading-5 ' + styles.textSecondary}>
                        <input type="checkbox" checked={draft.checklist[key]} onChange={(event) => setDraft((current) => ({ ...current, checklist: { ...current.checklist, [key]: event.target.checked } }))} className="mt-1" />
                        {checklistLabelsV6[key]}
                    </label>
                ))}
            </fieldset>
            <details onToggle={(event) => { if (event.currentTarget.open) setAssistantOpened(true); }} className={'mt-4 rounded-md border p-3 ' + styles.panelUtility}>
                <summary className="min-h-8 cursor-pointer text-sm font-semibold">Find supporting evidence · optional assistant</summary>
                {assistantOpened ? <ResearchAssistantV6 symbol={draft.symbol} market={draft.market} theme={theme} onApply={applyFinding} /> : null}
            </details>
            </div>
            <div hidden={reviewStep !== 2} data-review-step="decision">
            <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <label className={'text-xs font-medium ' + styles.textMuted}>Thesis strength
                    <select value={draft.thesisStrength} onChange={(event) => setDraft((current) => ({ ...current, thesisStrength: event.target.value === 'unknown' ? 'unknown' : event.target.value === 'high' ? 'high' : event.target.value === 'low' ? 'low' : 'medium' }))} className={'mt-1 ' + field}>
                        <option value="unknown">Not recorded</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
                    </select>
                </label>
                <label className={'text-xs font-medium ' + styles.textMuted}>Valuation
                    <select value={draft.valuationState} onChange={(event) => setDraft((current) => ({ ...current, valuationState: event.target.value === 'cheap' ? 'cheap' : event.target.value === 'fair' ? 'fair' : event.target.value === 'expensive' ? 'expensive' : 'unknown' }))} className={'mt-1 ' + field}>
                        <option value="unknown">Unknown</option><option value="cheap">Cheap</option><option value="fair">Fair</option><option value="expensive">Expensive</option>
                    </select>
                </label>
                <label className={'text-xs font-medium ' + styles.textMuted}>Target buy zone
                    <input value={draft.targetBuyZone} onChange={(event) => updateText('targetBuyZone', event.target.value)} className={'mt-1 ' + field} />
                </label>
                <div className="flex flex-col justify-end gap-2 pb-1">
                    <label className={'flex min-h-10 items-center gap-2 text-xs font-medium ' + styles.textSecondary}><input type="checkbox" checked={draft.positionState === 'owned'} onChange={(event) => setDraft((current) => ({ ...current, positionState: event.target.checked ? 'owned' : 'not-owned' }))} />Owned</label>
                    <label className={'flex min-h-10 items-center gap-2 text-xs font-medium ' + styles.textSecondary}><input type="checkbox" checked={draft.inBuyZone} onChange={(event) => setDraft((current) => ({ ...current, inBuyZone: event.target.checked }))} />Price is in buy zone</label>
                </div>
            </div>
            <details className={'mt-4 rounded-md border p-3 ' + styles.panelUtility}>
                <summary className="min-h-11 cursor-pointer text-sm font-semibold">Optional decision tracking{draft.decisionJournal.nextReviewAt ? ` · review ${draft.decisionJournal.nextReviewAt}` : ''}</summary>
                <p className={'mt-1 text-xs leading-5 ' + styles.textMuted}>Schedule a reminder or record confidence and outcomes only when useful. Existing values are retained while this is closed.</p>
            <fieldset className={'mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2 xl:grid-cols-5 ' + styles.divider}>
                <legend className={'mb-2 text-xs font-semibold ' + styles.textMuted}>Decision record</legend>
                <label className={'text-xs font-medium ' + styles.textMuted}>Calculated decision
                    <input value={draft.decisionJournal.decision} readOnly className={'mt-1 ' + field} />
                </label>
                <label className={'text-xs font-medium ' + styles.textMuted}>Confidence
                    <select value={draft.decisionJournal.confidence} onChange={(event) => setDraft((current) => ({ ...current, decisionJournal: { ...current.decisionJournal, confidence: event.target.value === 'unrecorded' ? 'unrecorded' : event.target.value === 'high' ? 'high' : event.target.value === 'low' ? 'low' : 'medium' } }))} className={'mt-1 ' + field}>
                        <option value="unrecorded">Not recorded</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
                    </select>
                </label>
                <label className={'text-xs font-medium ' + styles.textMuted}>Observed price
                    <input value={draft.decisionJournal.observedPrice ?? ''} readOnly className={'mt-1 ' + field} />
                </label>
                <div className="min-w-0">
                    <label className={'block text-xs font-medium ' + styles.textMuted}>Next review date
                        <input type="date" value={draft.decisionJournal.nextReviewAt ?? ''} onChange={(event) => setNextReviewDate(event.target.value)} className={'mt-1 ' + field} />
                    </label>
                    {showEarningsReviewPreset && reviewStep === 2 && <ResearchEarningsReviewPreset
                        symbol={draft.symbol} market={draft.market} styles={styles} onApply={setNextReviewDate} />}
                </div>
                {draft.decisionJournal.priorReviewId ? <>
                    <label className={'text-xs font-medium ' + styles.textMuted}>Prior decision outcome
                        <select value={draft.decisionJournal.priorOutcome} onChange={(event) => setDraft((current) => ({ ...current, decisionJournal: { ...current.decisionJournal, priorOutcome: event.target.value === 'correct' ? 'correct' : event.target.value === 'mixed' ? 'mixed' : event.target.value === 'incorrect' ? 'incorrect' : 'unresolved' } }))} className={'mt-1 ' + field}>
                            <option value="unresolved">Unresolved</option><option value="correct">Correct</option><option value="mixed">Mixed</option><option value="incorrect">Incorrect</option>
                        </select>
                    </label>
                    <label className={'text-xs font-medium sm:col-span-1 xl:col-span-5 ' + styles.textMuted}>Outcome note
                        <input value={draft.decisionJournal.outcomeNote} maxLength={1000} onChange={(event) => setDraft((current) => ({ ...current, decisionJournal: { ...current.decisionJournal, outcomeNote: event.target.value } }))} className={'mt-1 ' + field} />
                    </label>
                </> : <p className={'self-end text-xs leading-5 sm:col-span-2 xl:col-span-5 ' + styles.textMuted}>Save the first decision before evaluating an outcome. Later reviews will link their assessment to this snapshot.</p>}
            </fieldset>
            </details>
            <details className={'mt-4 rounded-md border p-3 ' + styles.panelUtility}>
                <summary className="min-h-8 cursor-pointer text-sm font-semibold">Optional position plan · {positionPlanValueCount(draft.positionPlan)} values recorded</summary>
                <p className={'mt-1 text-xs leading-5 ' + styles.textMuted}>Use this only if you want to plan allocation and downside. Existing values are kept when this section is closed.</p>
            <fieldset className={'mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2 xl:grid-cols-5 ' + styles.divider}>
                <legend className={'mb-2 text-xs font-semibold ' + styles.textMuted}>Position plan</legend>
                {([
                    ['plannedAllocationPercent', 'Planned allocation %', 100],
                    ['averageCost', 'Average cost', 1_000_000_000],
                    ['plannedEntryPrice', 'Planned entry price', 1_000_000_000],
                    ['invalidationPrice', 'Invalidation price', 1_000_000_000],
                ] as const).map(([key, label, max]) => <label key={key} className={'text-xs font-medium ' + styles.textMuted}>{label}
                    <input type="number" min="0" max={max} step="0.01" value={draft.positionPlan[key] ?? ''} onChange={(event) => setDraft((current) => {
                        const value = event.target.value === '' ? null : Number(event.target.value);
                        const suggestCurrency = key !== 'plannedAllocationPercent' && value !== null && !current.positionPlan.currency && suggestedPlanCurrency;
                        return { ...current, positionPlan: { ...current.positionPlan, [key]: value, ...(suggestCurrency ? { currency: suggestedPlanCurrency } : {}) } };
                    })} className={'mt-1 ' + field} />
                </label>)}
                <label className={'text-xs font-medium ' + styles.textMuted}>Price currency
                    <input value={draft.positionPlan.currency ?? ''} maxLength={3} placeholder="e.g. USD" autoComplete="off" aria-invalid={showPlanCurrencyIssue && planCurrencyIssue !== null} aria-describedby="position-plan-currency-help" onChange={(event) => setDraft((current) => ({ ...current, positionPlan: { ...current.positionPlan, currency: event.target.value.trim() === '' ? null : event.target.value } }))} className={'mt-1 ' + field} />
                </label>
                <p id="position-plan-currency-help" className={'text-xs leading-5 sm:col-span-2 xl:col-span-5 ' + (showPlanCurrencyIssue && planCurrencyIssue ? styles.risk : styles.textMuted)}>{showPlanCurrencyIssue && planCurrencyIssue ? planCurrencyIssue : 'Applies to average cost, planned entry and invalidation. Signal never converts between currencies; older prices without a currency stay marked as not recorded.'}</p>
                <p className={'text-xs leading-5 sm:col-span-2 xl:col-span-5 ' + styles.textMuted}>{positionRisk ? `${positionRisk.downsidePercent.toFixed(1)}% downside from ${positionRisk.referencePrice.toFixed(2)} implies approximately ${positionRisk.portfolioRiskPercent.toFixed(2)}% of portfolio at risk.` : 'Risk needs an allocation and an invalidation below cost, planned entry or a quote in the same currency.'}</p>
            </fieldset>
            </details>
            </div>
            </fieldset>
            {saveAccessIssue && <OwnerAccessNotice issue={saveAccessIssue} resource="Saved research" preserveDraft saveLabel={saveLabel} />}
            <div data-review-actions className={'sticky bottom-3 z-10 mt-4 flex flex-wrap items-center justify-end gap-3 rounded-md border px-3 py-2 backdrop-blur ' + styles.row}>
                <p role={error || (showPlanCurrencyIssue && planCurrencyIssue) ? 'alert' : 'status'} aria-live="polite" className={'mr-auto text-xs ' + (error || (showPlanCurrencyIssue && planCurrencyIssue) ? styles.risk : isDirty ? styles.textSecondary : styles.textMuted)}>
                    {error ?? (showPlanCurrencyIssue && planCurrencyIssue ? planCurrencyIssue : isDirty ? 'Unsaved changes' : 'No unsaved changes')}
                </p>
                <button type="button" disabled={saving} onClick={handleCancel} className={'min-h-10 rounded-md border px-4 py-2 text-xs font-bold disabled:opacity-50 ' + styles.row}>Cancel</button>
                {reviewStep > 0 ? <button type="button" disabled={saving} onClick={() => changeStep(reviewStep - 1)} className={'min-h-11 rounded-md border px-4 text-xs font-bold ' + styles.row}>Back</button> : null}
                {reviewStep < 2 ? <button type="button" disabled={saving} onClick={() => changeStep(reviewStep + 1)} className="min-h-11 rounded-md bg-emerald-500 px-4 text-xs font-bold text-slate-950">Continue to {reviewSteps[reviewStep + 1]}</button> : <button type="button" disabled={saving} onClick={() => void handleSave()} className="min-h-10 rounded-md bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500 active:scale-95 disabled:opacity-50">
                    {saving ? 'Saving...' : saveLabel}
                </button>}
            </div>
            </> : null}
        </section>
    );
};
