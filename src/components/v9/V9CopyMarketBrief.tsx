'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import { useState } from 'react';
import type { MarketInternalsPayload } from '@/app/api/signals/internals/route';
import { buildDisplayedMarketBrief, type DisplayedMarketSnapshot } from '@/lib/market-brief-markdown';
import type { SignalConfig } from '@/lib/signal-config';
import styles from './v9-workspace.module.css';

export function V9CopyMarketBrief({ config, snapshot, getInternals }: {
    readonly config: SignalConfig;
    readonly snapshot: DisplayedMarketSnapshot;
    readonly getInternals: () => MarketInternalsPayload | null;
}) {
    const [feedback, setFeedback] = useState('');

    async function copy() {
        setFeedback('');
        try {
            await navigator.clipboard.writeText(buildDisplayedMarketBrief(config, snapshot, getInternals()));
            setFeedback('Market brief copied.');
        } catch {
            setFeedback('Could not copy the Market brief.');
        }
    }

    return (
        <div className={styles.v9BriefCopy}>
            <ActionIconButton icon="copy" label="Copy Market Brief (Markdown)" className={styles.textLink}
                disabled={snapshot.kind === 'archive' && snapshot.loading} onClick={copy} />
            <span role="status">{feedback}</span>
        </div>
    );
}
