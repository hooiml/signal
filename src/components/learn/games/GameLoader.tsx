'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import styles from './games.module.css';

export type HostProps = { game: string | null; navigate: (id: string | null) => void; cashFlow: () => void };

export function GameDialog({ children, close }: { children: ReactNode; close: () => void }) {
    const ref = useRef<HTMLDialogElement>(null);
    useLayoutEffect(() => {
        const dialog = ref.current!;
        dialog.showModal();
        return () => dialog.close();
    }, []);
    return <dialog ref={ref} aria-labelledby="game-title" className={styles.dialog}
        onCancel={event => { event.preventDefault(); close(); }}
        onKeyDown={event => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                event.stopPropagation();
            }
        }}>{children}</dialog>;
}

export function GameLoader(props: HostProps) {
    const [Host, setHost] = useState<typeof import('./GameHost').default>();
    const [failed, setFailed] = useState(false);
    const [retry, setRetry] = useState(0);
    useEffect(() => {
        let live = true;
        import('./GameHost').then(module => {
            if (live) setHost(() => module.default);
        }).catch(() => { if (live) setFailed(true); });
        return () => { live = false; };
    }, [retry]);
    if (Host) return <Host {...props} />;
    if (!props.game) return null;
    const close = () => props.navigate(null);
    return <GameDialog close={close}>
        <div className={styles.content}>
            <h2 id="game-title" role="status">{failed ? 'Couldn’t open games' : 'Opening games…'}</h2>
            <button type="button" className={styles.link} onClick={close}>Back to lesson</button>
            {failed && <button type="button" className={styles.link} onClick={() => { setFailed(false); setRetry(retry + 1); }}>Try again</button>}
        </div>
    </GameDialog>;
}
