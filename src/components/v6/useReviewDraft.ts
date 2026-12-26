import { createContext, useContext, useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { researchListingKey } from '@/lib/research/listing-identity';
import type { ResearchRecord } from '@/lib/types/research';

type ReviewDraft = { baseline: ResearchRecord; draft: ResearchRecord; step: number };
export type ReviewDrafts = Record<string, ReviewDraft>;
export const ReviewDraftContext = createContext<{
    drafts: ReviewDrafts;
    update: Dispatch<SetStateAction<ReviewDrafts>>;
} | null>(null);

/** Keep owner edits in the workspace only. Hidden reviews also need an unload warning. */
export function useOwnerReviewDrafts() {
    const [drafts, update] = useState<ReviewDrafts>({});
    const dirty = Object.keys(drafts).length > 0;
    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);
    return { drafts, update, dirty };
}

/** Editors outside a review workspace keep local state. */
export function useReviewDraft(prepare: () => ResearchRecord, editing: boolean) {
    const shared = useContext(ReviewDraftContext);
    const [prepared] = useState(prepare);
    const [local, setLocal] = useState(prepared);
    const [localStep, setLocalStep] = useState(0);
    const key = researchListingKey(prepared.market, prepared.symbol);
    const session = editing ? shared : null;
    const retained = session?.drafts[key];
    const draft = retained?.draft ?? local;
    const step = retained?.step ?? localStep;

    function setDraft(change: (record: ResearchRecord) => ResearchRecord) {
        if (!session) return setLocal(change);
        session.update(previous => {
            const baseline = previous[key]?.baseline ?? prepared;
            const next = change(previous[key]?.draft ?? prepared);
            const result = { ...previous };
            if (JSON.stringify(next) === JSON.stringify(baseline)) delete result[key];
            else result[key] = { baseline, draft: next, step };
            return result;
        });
    }

    function setStep(next: number) {
        setLocalStep(next);
        session?.update(previous => previous[key]
            ? { ...previous, [key]: { ...previous[key], step: next } }
            : previous);
    }

    function clear() {
        session?.update(previous => {
            // A late save must not clear newer typing after a navigation.
            if (previous[key]?.draft !== draft) return previous;
            const result = { ...previous };
            delete result[key];
            return result;
        });
    }
    return { draft, setDraft, step, setStep, clear, dirty: !!retained, shared: !!session };
}
