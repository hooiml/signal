'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActionIconButton } from '@/components/ActionIconButton';
import type { MarketReplaySummary } from '@/lib/types/market-replay';
import { marketTimestampLabel } from '@/lib/market-display';
import styles from './v10-market.module.css';

const icons = {
    compare: 'M3 5h3l12 14h3m-4-4 4 4-4 4M3 19h3l4-5m4-4 4-5h3m-4-4 4 4-4 4',
    settings: 'M4 6h6m6 0h4M4 12h11m4 0h1M4 18h2m6 0h8M10 6a3 3 0 1 0 6 0 3 3 0 1 0-6 0Zm5 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0Zm-9 6a3 3 0 1 0 6 0 3 3 0 1 0-6 0Z',
    calendar: 'M4 5h16v15H4zM7 3v4m10-4v4M4 9h16M8 13h2m4 0h2m-8 3h2',
};

export function V10MarketIcon({ name }: { name: keyof typeof icons }) {
    return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>;
}

type Section = 'Reading' | 'History' | 'Inputs' | 'Context';

export function V10MarketSections({ hasReading, hasHistory, advanced, onHistory, onContext, onAdvanced }: {
    hasReading: boolean; hasHistory: boolean; advanced: boolean; onHistory: () => void; onContext: () => void; onAdvanced: () => void;
}) {
    const [active, setActive] = useState<Section>('Reading');
    const navigation = useRef<HTMLElement>(null);
    useEffect(() => {
        let frame = 0;
        function sync() {
            frame = 0;
            const nav = navigation.current;
            if (!nav || !nav.offsetWidth) return;
            const anchor = Math.max(nav.getBoundingClientRect().bottom + 16, window.innerHeight * .28);
            const targets: [Section, string][] = [
                ['Reading', 'v10-market-reading'], ['History', 'v10-market-history'],
                ['Inputs', 'v10-market-inputs'], ['Context', 'investigation'],
            ];
            let top = -Infinity;
            let section: Section = 'Reading';
            for (const [name, id] of targets) {
                const element = document.getElementById(id);
                if (!element?.offsetHeight) continue;
                const y = element.getBoundingClientRect().top;
                if (y <= anchor && y > top) {
                    section = name;
                    top = y;
                }
            }
            setActive(section);
        }
        function schedule() {
            if (!frame) frame = requestAnimationFrame(sync);
        }
        schedule();
        window.addEventListener('scroll', schedule, true);
        window.addEventListener('resize', schedule);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('scroll', schedule, true);
            window.removeEventListener('resize', schedule);
        };
    }, [hasHistory, hasReading, advanced]);
    const focus = (id: string) => {
        const target = document.getElementById(id);
        target?.scrollIntoView({ block: 'start' });
        target?.focus({ preventScroll: true });
    };
    const sections: { label: Section; enabled: boolean; open: () => void }[] = [
        { label: 'Reading', enabled: true, open: () => focus('v10-market-reading') },
        { label: 'History', enabled: hasHistory, open: onHistory },
        { label: 'Inputs', enabled: hasReading, open: () => focus('v10-market-inputs') },
        { label: 'Context', enabled: hasReading, open: onContext },
    ];
    return <nav ref={navigation} className={styles.sections} aria-label="Market Pulse sections">
        {sections.map(({ label, enabled, open }) => <button key={label} type="button" disabled={!enabled}
            aria-current={active === label ? 'location' : undefined} onClick={() => { setActive(label); open(); }}>{label}</button>)}
        <button type="button" aria-label="Advanced Market" aria-pressed={advanced} onClick={onAdvanced} disabled={!hasReading}><V10MarketIcon name="settings" /></button>
    </nav>;
}

export function V10MarketArchiveTools({ summaries, previewDate, error, loading, onRequest, onRetry, onReplay, onIntraday, onAlerts, children }: {
    summaries?: readonly MarketReplaySummary[]; previewDate?: string; error: string; loading: boolean;
    onRequest: () => void; onRetry: () => void; onReplay: (row: MarketReplaySummary, outcomes: boolean) => void;
    onIntraday: () => void; onAlerts?: () => void; children?: ReactNode;
}) {
    const [outcomes, setOutcomes] = useState(false);
    const [choice, setChoice] = useState('');
    const dialog = useRef<HTMLDialogElement>(null);
    const trigger = useRef<HTMLButtonElement>(null);
    const options = summaries?.filter(row => row.origin === 'observed' && row.hasFullEvidence).sort((a, b) => b.date.localeCompare(a.date)) ?? [];
    const selected = options.find(row => row.date === choice) ?? options.find(row => row.date === previewDate) ?? options[0];
    const title = outcomes ? 'Same-score outcomes' : 'Recorded replay';

    function open(button: HTMLButtonElement, showOutcomes: boolean) {
        trigger.current = button;
        setChoice('');
        setOutcomes(showOutcomes);
        onRequest();
        dialog.current?.showModal();
    }

    return <div className={styles.archiveTools}>
        <div aria-label="Market history tools" className={styles.archiveLinks}>
            <button type="button" onClick={event => open(event.currentTarget, false)} aria-haspopup="dialog">Recorded replay</button>
            <button type="button" onClick={onIntraday}>Intraday archive</button>
            <button type="button" onClick={event => open(event.currentTarget, true)} aria-haspopup="dialog">Same-score outcomes</button>
            {onAlerts && <button type="button" onClick={onAlerts}>Market alerts</button>}
        </div>
        <div className={styles.archiveCallout} data-testid="score-history-late-content">{children}</div>
        <dialog className={styles.archiveDialog} ref={dialog} aria-labelledby="v10-market-archive-title" onClose={() => trigger.current?.focus()}>
            <header><h2 id="v10-market-archive-title">{title}</h2><ActionIconButton icon="close" label={`Close ${title.toLowerCase()}`} onClick={() => dialog.current?.close()} /></header>
            {selected ? <>
                <label>Recorded observation<select value={selected.date} onChange={event => setChoice(event.target.value)}>
                    {options.map(row => <option key={row.date} value={row.date}>{marketTimestampLabel(row.date)} · {row.score}/100</option>)}
                </select></label>
                <button type="button" className={styles.archiveOpen} onClick={() => { dialog.current?.close(); onReplay(selected, outcomes); }}>{outcomes ? 'Compare outcomes' : 'Replay observation'}</button>
            </> : <p role="status">{loading ? 'Checking archived observations…' : error || 'No observed snapshots with full evidence are available for this configuration.'}</p>}
            {error && <button type="button" className={styles.archiveOpen} onClick={onRetry}>Retry archive</button>}
        </dialog>
    </div>;
}
