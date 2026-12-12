'use client';

import { useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { createWatchlistItemV6 } from '@/components/v6/research-records-v6';
import { applyResearchSnapshotV6 } from '@/components/v6/research-snapshot-v6';
import { getResearchActionV6, type ResearchThemeV6 } from '@/components/v6/research-v6';
import { formatResearchTimestamp } from '@/lib/research/metric-provenance';
import { savedReviewContext } from '@/lib/research/due-review';
import { freezeReviewFinancials } from '@/lib/research/review-financials';
import type { AcceptedResearchEvidence, ResearchRecord } from '@/lib/types/research';
import type { ResearchSnapshot } from '@/lib/types/research-snapshot';
import type { useV9OwnerResearch } from './useV9OwnerResearch';
import { useV9ResearchBenchmark } from './useV9ResearchBenchmark';
import { ResearchLoadingBody } from './V9ResearchLoading';
import styles from './v9-workspace.module.css';
import researchStyles from './v9-research.module.css';

const OverviewPanel = dynamic(() => import('@/components/v6/OverviewPanelV6').then(module => module.OverviewPanelV6),
    { loading: () => <ResearchLoadingBody label="Loading review editor…" /> });
const SavedDecisionTimeline = dynamic(() => import('./V9SavedDecisionTimeline').then(module => module.V9SavedDecisionTimeline),
    { loading: () => <ResearchLoadingBody label="Loading decision timeline…" /> });

export function V9ResearchDecisionTimeline({ record }: { readonly record: ResearchRecord }) {
    const [open, setOpen] = useState(false);
    return <details className={researchStyles.timelineDisclosure} onToggle={event => setOpen(event.currentTarget.open)}>
        <summary>Saved decision timeline · {record.reviewHistory.length} {record.reviewHistory.length === 1 ? 'review' : 'reviews'}</summary>
        {open && <SavedDecisionTimeline records={[record]} />}
    </details>;
}

export const fmtPrice = (value: number | null, currency?: string | null): string => {
    if (value === null || !Number.isFinite(value)) return 'Unavailable';
    return `${currency ? `${currency} ` : ''}${value.toFixed(2)}`;
};

export function V9DueComparison({ record, snapshot, title, detail, actions }: {
    record: ResearchRecord;
    snapshot: ResearchSnapshot | null;
    title: string;
    detail: string;
    actions?: ReactNode;
}) {
    const priorReview = savedReviewContext(record);
    return <section className={`${styles.card} ${styles.dueBanner}`} aria-label="Review due comparison" data-testid="v9-due-review">
        <div className={styles.dueHead}>
            <div><h2>{title}</h2><p>{detail}</p></div>
            {actions && <div className={styles.dueActions}>{actions}</div>}
        </div>
        <div className={styles.dueGrid}>
            <div>
                <small>Saved review price</small>
                <strong>{priorReview?.journal.observedPrice != null ? fmtPrice(priorReview.journal.observedPrice, priorReview.journal.observedCurrency ?? snapshot?.quote.currency) : 'Not recorded'}</strong>
                <span>{priorReview ? `Reviewed ${priorReview.reviewedAt.slice(0, 10)}` : 'No prior snapshot'}</span>
            </div>
            <div>
                <small>Current market price</small>
                <strong>{fmtPrice(snapshot?.quote.price ?? null, snapshot?.quote.currency)}</strong>
                <span>Observed {formatResearchTimestamp(snapshot?.quote.observedAt ?? null)}</span>
            </div>
            <div>
                <small>Saved thesis</small>
                <p className={styles.dueThesis}>{priorReview?.thesis?.trim() || record.whyInterested.trim() || record.notes.trim() || 'No thesis recorded yet.'}</p>
            </div>
        </div>
    </section>;
}

export function V9ReviewPanel({ record, snapshot, theme, writer, stagedEvidence = null, onClearStagedEvidence, saveLabel, completesSchedule }: {
    record: ResearchRecord;
    snapshot: ResearchSnapshot | null;
    theme: ResearchThemeV6;
    writer: ReturnType<typeof useV9OwnerResearch>;
    stagedEvidence?: AcceptedResearchEvidence | null;
    onClearStagedEvidence?: () => void;
    saveLabel?: string;
    completesSchedule?: boolean;
}) {
    const [editing, setEditing] = useState(true);
    const benchmark = useV9ResearchBenchmark(snapshot, true);
    const comparison = benchmark.snapshot?.benchmark;
    const item = createWatchlistItemV6(record, 0);
    const ticker = snapshot ? applyResearchSnapshotV6(item, snapshot) : item;
    const initial = editing && completesSchedule
        ? { ...record, decisionJournal: { ...record.decisionJournal, nextReviewAt: null } }
        : record;
    return <OverviewPanel ticker={ticker} action={getResearchActionV6(ticker)} theme={theme} record={initial}
        benchmark={benchmark.loading ? null : comparison ?? null} observedCurrency={snapshot?.quote.currency ?? null}
        startReview={editing} showEarningsReviewPreset stagedEvidence={stagedEvidence} workflowTemplateId={null} saving={writer.saving}
        saveLabel={saveLabel} saveError={writer.error} saveAccessIssue={writer.accessIssue} onReviewChange={next => {
            setEditing(next);
            if (!next && stagedEvidence) onClearStagedEvidence?.();
        }}
        onSave={draft => writer.save({
            ...draft,
            reviewFinancials: snapshot ? freezeReviewFinancials(snapshot, Date.now()) : undefined,
            ...(comparison?.baselineReturnPercent != null && {
                decisionJournal: { ...draft.decisionJournal, benchmarkLabel: comparison.baselineName, benchmarkReturnPercent: comparison.baselineReturnPercent },
            }),
        })} />;
}
