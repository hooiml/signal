'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useReviewDay } from '@/lib/research/use-review-day';
import {
    actions, breakdown, confidenceLevels, fileLimit, importJournal, journalBytes, journalText,
    mergeJournal, mistakeTags, recurringMistakes, reviewQueue, type Entry, type Journal,
} from './decision-journal';
import ui from './decision-journal.module.css';

function percent(change: number) {
    return (change > 0 ? '+' : '') + change.toFixed(2) + '%';
}

function Summary({ rows }: { rows: ReturnType<typeof reviewQueue> }) {
    const repeats = recurringMistakes(rows.map(row => row.entry));
    return <details>
        <summary>Strategy, confidence and recurring mistakes</summary>
        <p>Measured / total decisions by action. Mean price change needs five measured decisions per group and horizon.
            Imported assessments have no trade direction and only count toward tags.</p>
        {(['strategy', 'confidence'] as const).map(field => {
            const groups = breakdown(rows, field);
            return <div key={field}>
                <h4>{field === 'strategy' ? 'Strategy' : 'Personal confidence'}</h4>
                {!groups.length && <p>No Buy, Avoid or Watch decisions yet.</p>}
                {groups.map(group => <div className={ui.line} key={group.label}>
                    <strong>{group.label}</strong>
                    {group.samples.map(({ days, measured, mean }) => <span key={days}>{days}d · {measured}/{group.total}
                        {mean !== null && ' · ' + percent(mean)}</span>)}
                </div>)}
            </div>;
        })}
        <h4>Recurring mistakes</h4>
        <p>{repeats.map(([tag, count]) => tag + ' × ' + count).join(' · ') || 'No tags on two or more decisions.'}</p>
    </details>;
}

const empty: Journal = { entries: [], prices: [] };

export default function DecisionJournal() {
    const [journal, setJournal] = useState(empty);
    const today = useReviewDay();
    const [reading, setReading] = useState(false);
    const [message, setMessage] = useState('');
    const [preview, setPreview] = useState('');
    const input = useRef<HTMLInputElement>(null);
    const rows = reviewQueue(journal, today);
    const due = rows.filter(row => row.status === 'Due').length;

    function apply(next: Journal, status: string) {
        setJournal(next);
        setPreview('');
        setMessage(status);
    }

    async function open(files: File[]) {
        if (!files.length) return;
        if (files.length > fileLimit || files.some(file => file.size > journalBytes)) {
            return setMessage('Choose up to 10 files of 2 MiB each.');
        }
        setPreview('');
        setReading(true);
        setMessage('Reading local files…');
        try {
            const next = importJournal(journal, await Promise.all(files.map(file => file.text())), Date.now());
            apply(next, 'Added ' + (next.entries.length - journal.entries.length) + ' decisions and '
                + (next.prices.length - journal.prices.length) + ' prices. Exact duplicates skipped.');
        } catch (error) {
            setMessage('No files added. ' + (error instanceof Error ? error.message : 'Could not read this selection.'));
        } finally {
            setReading(false);
        }
    }

    function submit(event: FormEvent<HTMLFormElement>, kind: 'decision' | 'price' | Entry) {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const value = (field: string) => String(data.get(field) ?? '').trim();
        const symbol = value('symbol').toUpperCase();
        const mistakes = mistakeTags(value('mistakes'));
        const reviewDate = value('reviewDate');
        const now = Date.now();
        try {
            if (typeof kind === 'object') {
                const entries = journal.entries.map(entry => entry !== kind ? entry : {
                    ...entry, mistakes, reviewDate,
                    reviewedOn: data.has('reviewed') ? entry.reviewedOn ?? new Date(now).toISOString().slice(0, 10) : null,
                });
                apply(mergeJournal(empty, { ...journal, entries }, now), 'Updated review for ' + kind.symbol + '.');
                return;
            }
            const recordedAt = value('date');
            const prices = value('price') ? [{ symbol, observedAt: recordedAt, price: Number(value('price')) }] : [];
            const entries: Entry[] = kind === 'price' ? [] : [{
                symbol, recordedAt, action: value('action') as Entry['action'], assessment: '',
                thesis: value('thesis'), risks: value('risks'), confidence: value('confidence') as Entry['confidence'],
                target: value('target') ? Number(value('target')) : null, invalidation: value('invalidation'),
                strategy: value('strategy'), reviewDate, reviewedOn: null, mistakes,
            }];
            const next = mergeJournal(journal, { entries, prices }, now);
            apply(next, next.entries.length === journal.entries.length && next.prices.length === journal.prices.length
                ? 'Already in this journal.' : 'Added ' + kind + ' for ' + symbol + '.');
            form.reset();
        } catch (error) {
            setMessage(error instanceof Error ? error.message : 'Check the entry and try again.');
        }
    }

    function download() {
        const link = document.createElement('a');
        try {
            const url = URL.createObjectURL(new Blob([preview], { type: 'application/json;charset=utf-8' }));
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            link.href = url;
            link.download = 'signal-decision-journal-' + today + '.json';
            link.click();
            setPreview('');
            setMessage('Download requested. Keep your copy private.');
        } catch {
            setMessage('Download failed. Copy the preview or try again.');
        }
    }

    return <section className={ui.body} aria-label="Local decision journal">
        <p>US stocks · USD · UTC dates. Files and notes stay in this view. Download a copy before leaving or reloading.
            Files are unencrypted and can be edited.</p>
        <fieldset disabled={reading}>
            <div className={ui.line}>
                <input hidden type="file" accept=".json,application/json" multiple ref={input} aria-label="Journal files"
                    onChange={event => {
                        const files = Array.from(event.target.files ?? []);
                        event.target.value = '';
                        void open(files);
                    }} />
                <button type="button" onClick={() => input.current?.click()}>Open JSON files</button>
                <button type="button" disabled={!rows.length && !journal.prices.length}
                    onClick={() => setPreview(journalText(journal))}>Preview export</button>
                <span>{rows.length} {rows.length === 1 ? 'decision' : 'decisions'} · {journal.prices.length} {journal.prices.length === 1 ? 'price' : 'prices'}</span>
            </div>
            <p>Choose up to 10 journals or Discover reviews. Add or update entries before exporting. Unsubmitted drafts stay out of the file.</p>
            {preview && <div>
                <pre aria-label="Journal export preview" tabIndex={0}>{preview}</pre>
                <div className={ui.line}>
                    <button type="button" onClick={download}>Confirm download</button>
                    <button type="button" onClick={() => setPreview('')}>Cancel export</button>
                </div>
            </div>}
            <p role="status">{message}</p>
            <details>
                <summary>New decision</summary>
                <form className={ui.grid} autoComplete="off" onSubmit={event => submit(event, 'decision')}>
                    <label>US ticker<input name="symbol" required maxLength={15} /></label>
                    <label>Decision date<input name="date" type="date" required defaultValue={today} max={today} /></label>
                    <label>Action<select name="action" required defaultValue="">
                        <option value="" disabled>Choose action</option>
                        {actions.map(name => <option key={name}>{name}</option>)}
                    </select></label>
                    <label>Strategy<input name="strategy" required maxLength={60} /></label>
                    <label>Confidence<select name="confidence" required defaultValue="">
                        <option value="" disabled>Choose level</option>
                        {confidenceLevels.map(name => <option key={name}>{name}</option>)}
                    </select></label>
                    <label>Review date<input name="reviewDate" type="date" required /></label>
                    <label>Decision price (USD)<input name="price" type="number" step="any" min="0.0000000001" /></label>
                    <label>Target (USD)<input name="target" type="number" step="any" min="0.0000000001" /></label>
                    <label>Thesis<textarea name="thesis" required maxLength={4000} /></label>
                    <label>Risks<textarea name="risks" maxLength={4000} /></label>
                    <label>Invalidation<textarea name="invalidation" maxLength={4000} /></label>
                    <label>Mistake tags (comma separated)<input name="mistakes" maxLength={420} placeholder="Up to 10, 40 characters each" /></label>
                    <button type="submit">Add decision</button>
                </form>
            </details>
            <details>
                <summary>Add a dated price</summary>
                <form className={ui.grid} autoComplete="off" onSubmit={event => submit(event, 'price')}>
                    <label>Price ticker<input name="symbol" required maxLength={15} /></label>
                    <label>Price date<input name="date" type="date" required max={today} /></label>
                    <label>Observed USD price<input name="price" type="number" min="0.0000000001" step="any" required /></label>
                    <button type="submit">Add price</button>
                </form>
            </details>
            <h3>Review queue · {due} due</h3>
            {!rows.length ? <p>Open a review file or add a decision to begin.</p> : <>
                <p>As of {today}. Exact calendar dates only. Timed reviews need a quote on the same day at or before the decision.
                    Price moves exclude dividends, can reflect splits and do not measure profit or success. Samples are self-selected.</p>
                <Summary rows={rows} />
                {rows.map(({ entry, status, outcomes, baseline }) => <details key={entry.symbol + entry.recordedAt}>
                    <summary>{entry.symbol} · {entry.action} · {status} {entry.reviewedOn || entry.reviewDate}</summary>
                    <p>{entry.recordedAt} · {entry.action === 'Review' ? entry.assessment || 'No assessment'
                        : entry.strategy + ' · ' + entry.confidence + ' confidence'}</p>
                    <p className={ui.notes}>{entry.thesis}</p>
                    {entry.risks && <p className={ui.notes}>Risks · {entry.risks}</p>}
                    {entry.invalidation && <p className={ui.notes}>Invalidation · {entry.invalidation}</p>}
                    {entry.target !== null && <p>Target · USD {entry.target}</p>}
                    <p>{baseline ? 'Baseline · USD ' + baseline.price + ' · ' + baseline.observedAt : 'Missing decision price'}</p>
                    {outcomes.map(({ days, date, end, pending, change }) => <div className={ui.line} key={days}>
                        <strong>{days}d · {date}</strong>
                        <span>{pending ? 'Pending' : change === null ? 'Missing price' : percent(change)}</span>
                        {end && <span>USD {end.price} · {end.observedAt}</span>}
                    </div>)}
                    <form className={ui.grid} autoComplete="off" onSubmit={event => submit(event, entry)}>
                        <label>Next review<input name="reviewDate" type="date" min={entry.recordedAt.slice(0, 10)} required defaultValue={entry.reviewDate} /></label>
                        <label>Mistake tags (comma separated)<input name="mistakes" defaultValue={entry.mistakes.join(', ')} maxLength={420} /></label>
                        <label className={ui.check}><input type="checkbox" name="reviewed" defaultChecked={!!entry.reviewedOn} />Reviewed</label>
                        <button type="submit">Update review</button>
                    </form>
                </details>)}
            </>}
        </fieldset>
    </section>;
}
