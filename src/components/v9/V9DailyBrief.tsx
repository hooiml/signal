'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import { ActionIconButton } from '@/components/ActionIconButton';
import type { MarketRegion, SignalConfig } from '@/lib/signal-config';
import { timeZone, useBriefDay } from './useBriefDay';
import { useV9MarketSignal, type SignalSlot } from './useV9MarketSignal';
import { V9SettingsSourceHealth } from './V9SettingsSourceHealth';
import type { BriefEnhancements } from './V10BriefTools';
import { useBriefEvidence, type BriefWorkspace } from './useBriefEvidence';
import styles from './v9-daily-brief.module.css';

const dateLabel = new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

const V9BriefContent = dynamic(() => import('./V9BriefContent').then(module => module.V9BriefContent), {
    loading: () => <div className={styles.body} role="status">Loading market brief…</div>,
});

type Props = BriefWorkspace & {
    enhancements?: BriefEnhancements;
    market: MarketRegion | null;
    onChange: (market: MarketRegion | null) => void;
    config: SignalConfig;
    ready: boolean;
    online: boolean;
    pulse: SignalSlot | null;
    onRetryPulse: () => void;
};

export function V9DailyBrief({ market, onChange, config, ready, online, pulse, onRetryPulse, enhancements, ...workspace }: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const { day, revision, retryBrief } = useBriefDay(pulse !== null, online, onRetryPulse);
    const selected = market ?? config.market;
    const shared = selected === config.market ? pulse : null;
    const other = useV9MarketSignal({ ...config, market: selected,
        enableSocial: enhancements && selected !== config.market ? enhancements.otherSource : config.enableSocial },
        ready && online && !shared && !!market, revision);
    const evidence = useBriefEvidence(workspace, market, day, online);

    useEffect(() => {
        if (!market || !dialog.current) return;
        if (!dialog.current.open) dialog.current.showModal();
    }, [market]);

    function closeBrief() {
        // The native close event is queued and can arrive after a quick reopen.
        dialog.current?.close();
        onChange(null);
    }

    return <dialog ref={dialog} className={styles.drawer} aria-labelledby="daily-brief-title"
        onCancel={event => { event.preventDefault(); closeBrief(); }}
        onClick={event => { if (event.target === event.currentTarget) closeBrief(); }}>
        {market && <div className={styles.sheet}>
            <header>
                <div className={styles.heading}>
                    <div><small>{enhancements && 'Brief for '}{day && dateLabel.format(new Date(day + 'T12:00:00+08:00'))} · MYT</small>
                        <h2 id="daily-brief-title">Daily market brief</h2></div>
                    <ActionIconButton icon="close" label="Close daily market brief" onClick={closeBrief} />
                </div>
                <div role="group" aria-label="Brief market" className={styles.switcher}>
                    {(['US', 'MY'] as const).map(value => <button key={value} type="button" aria-pressed={market === value}
                        onClick={() => onChange(value)}>{value === 'US' ? 'US Market' : 'Malaysia · Bursa'}</button>)}
                </div>
            </header>
            {online ? <V9BriefContent market={market} day={day} ready={ready} slot={shared ?? other}
                workspace={workspace} evidence={evidence} enhancements={enhancements} closeBrief={closeBrief}
                retry={shared ? onRetryPulse : retryBrief} /> : <>
                <div className={styles.body} tabIndex={0}>
                    <p role="status">You’re offline. Reconnect to load the latest brief.</p>
                    {enhancements && <V9SettingsSourceHealth theme={enhancements.isDark ? 'dark' : 'light'} />}
                </div>
                <footer>{enhancements ? <button type="button" disabled>Save brief (.md)</button> : <span>Today starts at midnight MYT</span>}
                    <button type="button" onClick={closeBrief}>Close</button>
                </footer>
            </>}
        </div>}
    </dialog>;
}
