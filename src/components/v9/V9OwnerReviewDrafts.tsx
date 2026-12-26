'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ReviewDraftContext, useOwnerReviewDrafts } from '@/components/v6/useReviewDraft';
import type { V9Href } from './v9-navigation';
import styles from './v9-workspace.module.css';

export function V9OwnerReviewDrafts({ workspace, children, active, href }: {
    workspace: 'owner' | 'checking' | 'guest';
    active: string | null;
    href: V9Href;
    children: ReactNode;
}) {
    const { drafts, update } = useOwnerReviewDrafts();
    const hidden = Object.entries(drafts).filter(([key]) => key !== active);
    return <ReviewDraftContext.Provider value={workspace === 'owner' ? { drafts, update } : null}>
        {workspace === 'owner' && hidden.length > 0 && <aside className={styles.todayBanner} aria-label="Unsaved reviews">
            <span>Unsaved reviews stay in this tab until reload.</span>
            {hidden.map(([key, { draft: { market, symbol } }]) => (
                <Link key={key} className={styles.textLink} href={href('research', { market, ticker: symbol, tab: 'review' })}>
                    Resume {market} {symbol}
                </Link>
            ))}
        </aside>}
        {children}
    </ReviewDraftContext.Provider>;
}
