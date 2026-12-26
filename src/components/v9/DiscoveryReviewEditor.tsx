'use client';

import { useEffect, useRef, useState } from 'react';
import { discoveryReviewText, downloadDiscoveryReview, scanLines, type DiscoveryOrigin, type DiscoveryReview } from './discover-research-origin';
import { parseReviewFile, rationaleLimit, reviewAssessments, reviewFileBytes, reviewFilePreview, reviewHistoryOutcome, reviewLimit, type ReviewFile } from './discovery-review-file';
import ui from './discovery-review.module.css';
import styles from './v9-workspace.module.css';
import discover from './v9-discover.module.css';

export type ResearchOriginProps = {
    origin: DiscoveryOrigin;
    review: DiscoveryReview;
    onReview: (review: DiscoveryReview) => void;
};

function ReviewHistory({ file, current }: { file: ReviewFile; current?: DiscoveryOrigin }) {
    const rankingVersion = file.origin.rankingVersion;
    const differentRanking = !rankingVersion || (current && current.rankingVersion !== rankingVersion)
        || file.decisions.some(decision => decision.scan.rankingVersion !== rankingVersion);
    return <section className={ui.history} aria-label="Review history" tabIndex={-1}>
        <h3>US · {file.origin.symbol} · From your file</h3>
        <p>File contents are unverified. Your notes stay separate from the current scan.</p>
        {differentRanking && <p>Ranking versions differ or are unknown. Compare ranks and scores with caution.</p>}
        <details>
            <summary>Original evidence · {file.origin.generatedAt.slice(0, 10)}</summary>
            <pre>{scanLines(file.origin).join('\n')}</pre>
        </details>
        {file.decisions.map(({ recordedAt, review, scan }, index) => {
            const comparison = reviewHistoryOutcome(file.decisions, index, current);
            return <div key={recordedAt}>
                <strong>My decision · {review.assessment || 'Not assessed'}</strong>
                <p className={styles.quickPeekMeta}>{recordedAt}</p>
                {review.rationale && <p className={ui.note}>{review.rationale}</p>}
                <details>
                    <summary>Evidence at review · {scan.summary}</summary>
                    <pre>{scanLines(scan).join('\n')}</pre>
                </details>
                <p>{comparison ? <>
                    {comparison.source === 'saved' ? 'From a later saved scan' : 'From the current preview'} · {comparison.outcome}
                </> : 'No comparable price observed after this decision.'}</p>
            </div>;
        })}
        {current ? <>
            <strong>Current preview · {current.summary}</strong>
            <p>{current.group} · {current.generatedAt}</p>
            <details>
                <summary>Current evidence</summary>
                <pre>{scanLines(current).join('\n')}</pre>
            </details>
        </> : <p>This stock has no current preview here.</p>}
    </section>;
}

const blank = { rationale: '', assessment: '' };

export function DiscoveryReviewEditor({ origin, current, returned }: {
    origin: DiscoveryOrigin; current?: DiscoveryOrigin; returned?: ResearchOriginProps;
}) {
    const [file, setFile] = useState<ReviewFile>();
    const [draft, setDraft] = useState(blank);
    const [revisit, setRevisit] = useState(blank);
    const review = file ? revisit : returned?.review ?? draft;
    const update = file ? setRevisit : returned?.onReview ?? setDraft;
    const [preview, setPreview] = useState<{ text: string; format: 'json' | 'txt' }>();
    const [status, setStatus] = useState('');
    const [reading, setReading] = useState(false);
    const input = useRef<HTMLInputElement>(null);
    const editor = useRef<HTMLDetailsElement>(null);
    const previewRef = useRef<HTMLPreElement>(null);
    const rationaleRef = useRef<HTMLTextAreaElement>(null);
    useEffect(() => {
        if (preview) previewRef.current?.focus();
    }, [preview]);
    useEffect(() => {
        if (file) editor.current?.querySelector('section')?.focus();
    }, [file]);

    async function open(selected: File) {
        setStatus('');
        if (selected.size > reviewFileBytes) return setStatus('Choose a review file up to 256 KB.');
        setReading(true);
        try {
            const saved = parseReviewFile(await selected.text(), origin.symbol);
            if (!saved) return setStatus(`Choose a valid Signal review JSON file for US · ${origin.symbol}.`);
            setFile(saved);
        } catch {
            setStatus('Could not read this file. Try choosing it again.');
        } finally {
            setReading(false);
        }
    }

    function prepare() {
        if (!review.assessment && !review.rationale.trim()) return setStatus('Add a rationale or choose an assessment first.');
        if (review.rationale.length > rationaleLimit) return setStatus('Keep the JSON rationale within 4,000 characters.');
        const text = reviewFilePreview(origin, current ?? origin, review, file);
        if (!text) return setStatus('Cannot add this review. Check scan dates, your device clock and the 256 KB limit.');
        setStatus('');
        setPreview({ text, format: 'json' });
    }

    function download() {
        if (!preview) return;
        try {
            // Download exactly the file reviewed, even if the scan refreshes.
            downloadDiscoveryReview(file?.origin ?? origin, preview.text, preview.format);
            setPreview(undefined);
            setStatus('Download requested. Check your browser’s downloads.' + (preview.format === 'json' ? ' Open the new file to continue its history.' : ''));
        } catch {
            setStatus('Could not start the download. Copy the preview or try again.');
        }
    }
    const full = file?.decisions.length === reviewLimit;
    return <details ref={editor} className={`${discover.qualityDetail} ${ui.review}`} onToggle={event => {
        if (!event.currentTarget.open) { setPreview(undefined); setStatus(''); }
    }}>
        <summary>{returned ? 'Keep a copy of this scan' : 'Review this scan or reopen a file'}</summary>
        <p className={styles.quickPeekMeta}>JSON includes private notes and scan evidence in plain text. Open only trusted files. Nothing syncs.{' '}
            {returned ? 'Leaving this list clears your original draft. Closing this view clears reopened reviews.'
                : 'Closing the preview clears your draft and any open file.'}</p>
        {preview ? <>
            <pre ref={previewRef} tabIndex={0} aria-label="Download preview">{preview.text}</pre>
            <div className={styles.quickPeekActions}>
                <button type="button" className={styles.quickPeekSecondary} onClick={() => {
                    setPreview(undefined); setStatus('');
                    requestAnimationFrame(() => rationaleRef.current?.focus());
                }}>Back to edit</button>
                <button type="button" className={styles.quickPeekPrimary} onClick={download}>Confirm download</button>
            </div>
        </> : <>
            {file ? <>
                <ReviewHistory file={file} current={current} />
                <button type="button" className={styles.quickPeekSecondary} onClick={() => {
                    setFile(undefined); setRevisit(blank); setStatus('');
                    requestAnimationFrame(() => rationaleRef.current?.focus());
                }}>Close file and discard new notes</button>
            </> : <>
                <input hidden ref={input} type="file" accept=".json,application/json" aria-label="Review JSON file" onChange={event => {
                    const selected = event.target.files?.[0];
                    event.target.value = '';
                    if (selected) void open(selected);
                }} />
                <button type="button" className={styles.quickPeekSecondary} disabled={reading} onClick={() => input.current?.click()}>
                    {reading ? 'Reading…' : 'Open review JSON'}
                </button>
            </>}
            {full ? <p>This file has reached 20 decisions. Close it to start a new history.</p> : <>
                {file && <h3>Add a new decision</h3>}
                <label>My rationale (optional)
                    <textarea ref={rationaleRef} rows={3} autoComplete="off" spellCheck={false} value={review.rationale} onChange={event => {
                        setStatus(''); update({ ...review, rationale: event.target.value });
                    }} />
                </label>
                <label>My thesis assessment
                    <select value={review.assessment} onChange={event => {
                        setStatus(''); update({ ...review, assessment: event.target.value });
                    }}>
                        <option value="">Not assessed</option>
                        {reviewAssessments.map(value => <option key={value}>{value}</option>)}
                    </select>
                </label>
                {returned && !file && <p className={styles.quickPeekMeta}>Review download creates a text copy. Choose JSON to reopen it later.</p>}
                <div className={styles.quickPeekActions}>
                    {returned && !file && <button type="button" className={styles.quickPeekSecondary} disabled={reading} onClick={() => {
                        setStatus('');
                        setPreview({ text: discoveryReviewText(origin, current, review), format: 'txt' });
                    }}>Review download</button>}
                    <button type="button" className={styles.quickPeekSecondary} disabled={reading} onClick={prepare}>Preview JSON download</button>
                </div>
            </>}
        </>}
        {status && <p role="status">{status}</p>}
    </details>;
}
