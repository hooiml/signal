'use client';

import { ActionIconButton } from '@/components/ActionIconButton';
import dynamic from 'next/dynamic';
import { useEffect, useId, useRef, useState } from 'react';
import type { ResearchThemeV6 } from '@/components/v6/research-v6';
import styles from '@/components/shared/settings.module.css';

const SourceHealth = dynamic(() => import('@/components/v6/SourceHealthDashboardV6').then(module => module.SourceHealthDashboardV6),
    { loading: () => <p role="status">Loading source health…</p> });

export function V9SettingsSourceHealth({ theme }: { readonly theme: ResearchThemeV6 }) {
    const [open, setOpen] = useState(false);
    const trigger = useRef<HTMLButtonElement>(null);
    const panel = useRef<HTMLDivElement>(null);
    const id = useId();

    useEffect(() => {
        if (open) panel.current?.focus();
    }, [open]);

    function close() {
        setOpen(false);
        trigger.current?.focus();
    }

    return <section className={styles.section} aria-label="Source health" onKeyDown={event => {
        if (open && event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            close();
        }
    }}>
        <div><button type="button" ref={trigger} aria-controls={id} aria-expanded={open}
            onClick={() => open ? close() : setOpen(true)}>Source health</button></div>
        <div id={id} ref={panel} hidden={!open} role="region" aria-label="Source health report" tabIndex={-1}>
            {open && <>
                <SourceHealth theme={theme} inSettings />
                <ActionIconButton icon="close" label="Close source health" onClick={close} />
            </>}
        </div>
    </section>;
}
