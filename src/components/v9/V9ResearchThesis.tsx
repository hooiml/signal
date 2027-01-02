import Link from 'next/link';
import { useMemo } from 'react';
import { OwnerAccessNotice } from '@/components/OwnerAccessNotice';
import type { dueReviewReasons } from '@/lib/research/due-review';
import { researchFactorDirectionLabels, researchFactorTaxonomy } from '@/lib/research/factor-exposure';
import type { ResearchRecord } from '@/lib/types/research';
import type { useV9OwnerResearch } from './useV9OwnerResearch';
import type { V10ListingVisit } from './useV10ListingVisit';
import { visitHasDevelopments } from './V10ResearchChanges';
import { useV10 } from './v9-navigation';
import { fmtPrice } from './V9ResearchReview';
import styles from './v9-workspace.module.css';
import researchStyles from './v9-research.module.css';
import refinementStyles from './v10-research-refinements.module.css';

export function V9ResearchThesis({
    workspace, symbol, savedRecord, equity, loading, recordsLoaded,
    dueReasons, todayUtc, panelHref, writer, saveOwnerStock, guestNote, listingVisit,
}: {
    readonly workspace: 'checking' | 'guest' | 'owner';
    readonly symbol: string;
    readonly savedRecord: ResearchRecord | null;
    readonly equity: boolean;
    readonly loading: boolean;
    readonly recordsLoaded: boolean;
    readonly dueReasons: ReturnType<typeof dueReviewReasons>;
    readonly todayUtc: string;
    readonly listingVisit: V10ListingVisit;
    readonly panelHref: (tab: 'review' | 'evidence' | 'monitoring' | 'valuation') => string;
    readonly writer: Pick<ReturnType<typeof useV9OwnerResearch>, 'saving' | 'error' | 'accessIssue'>;
    readonly saveOwnerStock: () => Promise<void>;
    readonly guestNote: {
        readonly noteDraft: string;
        readonly dirtyNote: boolean;
        readonly saving: boolean;
        readonly conflictingNote: string | null;
        readonly saveError: string;
        readonly saveStatus: string;
        readonly editNote: (text: string) => void;
        readonly handleSaveNote: () => Promise<void>;
        readonly keepNoteDraft: () => Promise<void>;
        readonly discardNote: () => Promise<void>;
    };
}) {
    const v10 = useV10();
    const owner = workspace === 'owner';
    const ownerRecord = owner ? savedRecord : null;
    const readinessItems = useMemo(() => {
        if (!ownerRecord) return [];
        const hasThesis = Boolean(ownerRecord.whyInterested.trim() || ownerRecord.notes.trim());
        const citationCount = ownerRecord.documentEvidence.citations.length + ownerRecord.acceptedEvidence.length;
        const triggerCount = ownerRecord.monitoringRules.structuredTriggers.rules.filter(rule => rule.enabled).length;
        const hasPlan = ownerRecord.positionPlan.plannedEntryPrice !== null || ownerRecord.positionPlan.invalidationPrice !== null;
        const reviewStatus = dueReasons.length > 0
            ? (dueReasons.some(r => r.date < todayUtc) ? 'Overdue' : 'Due today')
            : ownerRecord.decisionJournal.nextReviewAt
                ? `Next ${ownerRecord.decisionJournal.nextReviewAt.slice(0, 10)}`
                : 'Unscheduled';
        return [
            { label: 'Thesis', value: hasThesis ? 'Recorded' : 'Not written', tone: hasThesis ? 'up' : 'neutral', tab: 'review' as const },
            { label: 'Cited evidence', value: citationCount > 0 ? `${citationCount} saved` : 'None yet', tone: citationCount > 0 ? 'up' : 'neutral', tab: 'evidence' as const },
            { label: 'Monitoring rules', value: triggerCount > 0 ? `${triggerCount} active` : 'None active', tone: triggerCount > 0 ? 'up' : 'neutral', tab: 'monitoring' as const },
            { label: 'Position plan', value: hasPlan ? 'Entry / stop set' : 'Not set', tone: hasPlan ? 'up' : 'neutral', tab: 'review' as const },
            { label: 'Review cadence', value: reviewStatus, tone: dueReasons.length > 0 ? 'down' : ownerRecord.decisionJournal.nextReviewAt ? 'up' : 'neutral', tab: 'review' as const },
        ];
    }, [dueReasons, ownerRecord, todayUtc]);
    const {
        noteDraft, dirtyNote, saving, conflictingNote, saveError, saveStatus,
        editNote, handleSaveNote, keepNoteDraft, discardNote,
    } = guestNote;
    const showNoteConflict = dirtyNote && conflictingNote !== null;
    const hasSavedNote = Boolean(savedRecord?.notes.trim());
    const noteStatus = v10
        ? (hasSavedNote ? 'Note saved in this browser.' : 'No note saved.')
        : saveStatus || `${noteDraft.length}/5000`;
    const thesisFields = ownerRecord ? [
        ['Why interested', ownerRecord.whyInterested], ['Bull case', ownerRecord.bullCase],
        ['Bear case', ownerRecord.bearCase], ['Thesis invalidation', ownerRecord.thesisBreak],
    ].filter(([, text]) => text.trim()) : [];
    const assumptions = ownerRecord?.factorAssumptions.assumptions ?? [];
    const developments = visitHasDevelopments(listingVisit);
    const comparison = listingVisit.comparison;
    const prompts = [
        comparison?.annual && (comparison.annual.newPeriod || comparison.annual.moves.length > 0)
            && 'Check the latest annual figures against your business assumptions.',
        comparison?.earnings && 'Use the earnings calendar to plan when you’ll revisit your estimates.',
        comparison?.price && (ownerRecord ? 'Compare the price move with your entry or invalidation level.' : 'Check the price move against your note.'),
    ].filter(Boolean);

    return (
        <section id={v10 ? 'v10-my-research' : undefined} tabIndex={v10 ? -1 : undefined}
            className={`${styles.card} ${researchStyles.thesis}`} aria-label="Thesis and note">
            <div className={styles.sectionHead}>
                <div>
                    <h2>{v10 ? 'My research' : 'Your Thesis & Note'}</h2>
                    {(!v10 || (!ownerRecord && workspace !== 'guest')) && (
                        <p>{owner ? 'Owner workspace record' : workspace === 'guest' ? 'Saved locally in this browser' : 'Loading saved research…'}</p>
                    )}
                </div>
                {v10 && ownerRecord ? <Link href={panelHref('review')} className={styles.textLink}>Review →</Link>
                    : savedRecord && <span className={styles.toneBadge} data-tone="up">{v10 ? 'On Watchlist' : 'Saved'}</span>}
            </div>
            {owner ? (
                <div style={{ display: 'grid', gap: 12 }}>
                    {v10 && ownerRecord && <dl className={researchStyles.researchRecordLines}>
                        <div><dt>Entry target</dt><dd>{ownerRecord.positionPlan.plannedEntryPrice == null
                            ? 'Not set' : fmtPrice(ownerRecord.positionPlan.plannedEntryPrice, ownerRecord.positionPlan.currency)}</dd></div>
                        <div><dt>Research note</dt><dd>{ownerRecord.notes.trim() ? 'Recorded' : 'Not written'}</dd></div>
                    </dl>}
                    <p style={{ margin: 0, color: 'var(--muted)', fontSize: 13 }}>
                        {savedRecord?.notes?.trim() || (v10 && thesisFields.length ? 'No additional research note.' : 'No thesis note written yet for this stock.')}
                    </p>
                    {v10 && (thesisFields.length > 0 || assumptions.length > 0) && <details className={refinementStyles.guide}>
                        <summary>Saved thesis and assumptions</summary>
                        <dl className={refinementStyles.authored}>
                            {thesisFields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
                            {assumptions.map(item => <div key={item.factor}>
                                <dt>{researchFactorTaxonomy[item.factor].label}</dt>
                                <dd>{researchFactorDirectionLabels[item.direction]} · {item.materiality}{item.evidenceDate && ` · ${item.evidenceDate}`}</dd>
                                {item.evidenceNote && <dd>{item.evidenceNote}</dd>}
                            </div>)}
                        </dl>
                    </details>}
                    {readinessItems.length > 0 && (
                        <div className={styles.readinessList} aria-label="Research readiness summary" data-testid="v9-research-readiness">
                            {readinessItems.map(item => (
                                <Link key={item.label} href={panelHref(item.tab)} className={styles.readinessRow}>
                                    <span>{item.label}</span>
                                    <strong data-tone={item.tone}>{item.value} →</strong>
                                </Link>
                            ))}
                        </div>
                    )}
                    {savedRecord
                        ? <Link className={styles.primaryBtn} href={panelHref('review')}>Edit saved research</Link>
                        : <button type="button" className={styles.primaryBtn} disabled={!recordsLoaded || writer.saving || loading} onClick={() => void saveOwnerStock()}>{writer.saving ? 'Saving…' : 'Save stock'}</button>}
                    {savedRecord && !equity && <Link className={styles.textLink} href={panelHref('valuation')}>Your valuation assumptions</Link>}
                    {!savedRecord && writer.error && <p role="alert">{writer.error}</p>}
                    {!savedRecord && writer.accessIssue && <OwnerAccessNotice issue={writer.accessIssue} resource="Saved research" />}
                </div>
            ) : workspace === 'guest' && (
                <div style={{ display: 'grid', gap: 10 }}>
                    <textarea
                        rows={5}
                        maxLength={5000}
                        aria-label="Research note"
                        value={noteDraft}
                        onChange={event => editNote(event.target.value)}
                            placeholder={`What is your thesis for ${symbol}?`}
                        style={{
                            width: '100%',
                            padding: 12,
                            borderRadius: 10,
                            border: '1px solid var(--line)',
                            background: 'var(--surface-subtle)',
                            color: 'var(--ink)',
                            font: 'inherit',
                            resize: 'vertical',
                        }}
                    />
                    {showNoteConflict && (
                        <div style={{ display: 'grid', gap: 6, fontSize: 13 }}>
                            <span role="alert">The saved note changed in another tab. Keep your draft to edit or save it, or reload the saved note.</span>
                            <strong>Saved note</strong>
                            <p style={{ margin: 0, maxHeight: 160, overflowY: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: 'var(--muted)' }}>
                                {conflictingNote || 'No note saved.'}
                            </p>
                        </div>
                    )}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 12, color: saveError ? 'var(--down)' : 'var(--muted)' }}>
                            <span role={saveError ? 'alert' : 'status'}>{saveError || (dirtyNote ? 'Unsaved changes' : noteStatus)}</span>
                            {!saveError && dirtyNote && ` · ${noteDraft.length}/5000`}
                        </span>
                        {showNoteConflict && <button type="button" className={styles.ghostBtn} disabled={saving} onClick={keepNoteDraft}>Keep my draft</button>}
                        {dirtyNote && <button type="button" className={styles.ghostBtn} disabled={saving} onClick={discardNote}>
                            {showNoteConflict ? 'Reload saved note' : 'Discard changes'}
                        </button>}
                        <button type="button" className={styles.primaryBtn} disabled={saving || showNoteConflict || (!!savedRecord && !dirtyNote)} onClick={handleSaveNote}>
                            {saving ? 'Saving…' : savedRecord ? 'Update note' : 'Save to watchlist'}
                        </button>
                    </div>
                </div>
            )}
            {v10 && savedRecord && (hasSavedNote || thesisFields.length > 0 || assumptions.length > 0
                || !!ownerRecord?.reviewHistory.length) && <section className={refinementStyles.thesis} aria-labelledby="v10-thesis-developments">
                <h3 id="v10-thesis-developments">Developments to review</h3>
                <p>{developments ? prompts.join(' ') : ownerRecord?.reviewHistory.length
                    ? 'Compare current evidence with the assumptions and conditions in your completed review.'
                    : 'Return to this listing to compare new readings with the evidence available today.'}</p>
                <div className={refinementStyles.thesisLinks}>
                    {developments && <a href="#v10-listing-changes">Changes since your last visit</a>}
                    {!!ownerRecord?.reviewHistory.length && <a href="#v10-since-review">Changes since your review</a>}
                    {ownerRecord && equity && <Link href={panelHref('valuation')}>Valuation assumptions</Link>}
                </div>
            </section>}
        </section>
    );
}
